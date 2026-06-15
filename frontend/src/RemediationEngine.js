/**
 * RemediationEngine.js
 *
 * For every attack-path finding, generates:
 *   - IEC 62443 control recommendations
 *   - Per-device risk-before / risk-after scores
 *   - List of devices that become "cleared" after remediation
 *   - Overall network risk reduction delta
 */

import { PURDUE_ORDER, calculatePathRisk } from "./AttackPathEngine";

// ============================================================
// CONTROL CATALOGUE  (IEC 62443 SR / NIST CSF / EN 50159)
// ============================================================
const CONTROLS = {
  unencrypted: {
    id:       "SR 4.3",
    standard: "IEC 62443",
    title:    "Use of Cryptography",
    action:   "Enforce TLS 1.3 / IPSec on all cross-zone conduits",
    riskReduction: 20,
    effort:   "MEDIUM",
  },
  cross_zone: {
    id:       "SR 5.1",
    standard: "IEC 62443",
    title:    "Network Segmentation",
    action:   "Deploy stateful firewall & conduit inspection at every zone boundary",
    riskReduction: 20,
    effort:   "HIGH",
  },
  safety_conduit: {
    id:       "SR 5.4 / EN 50159",
    standard: "IEC 62443 + EN 50159",
    title:    "Safety Channel Isolation",
    action:   "Isolate safety-related conduits with data-diode or one-way gateway",
    riskReduction: 40,
    effort:   "HIGH",
  },
  remote_access: {
    id:       "SR 1.3",
    standard: "IEC 62443",
    title:    "Account Management",
    action:   "MFA on all remote-access paths; time-limited sessions via Jump Host",
    riskReduction: 30,
    effort:   "LOW",
  },
  vendor_access: {
    id:       "SR 6.2",
    standard: "IEC 62443",
    title:    "Supply Chain Risk Management",
    action:   "Vendor access via isolated VLAN with session recording & approval workflow",
    riskReduction: 25,
    effort:   "MEDIUM",
  },
  internet_exposed: {
    id:       "SR 5.2",
    standard: "IEC 62443",
    title:    "Zone Boundary Protection",
    action:   "Remove internet-facing interfaces; place asset behind DMZ / reverse-proxy",
    riskReduction: 35,
    effort:   "HIGH",
  },
  sil4_traversal: {
    id:       "SR 3.9 / EN 50129",
    standard: "IEC 62443 + EN 50129",
    title:    "Software & Information Integrity",
    action:   "Air-gap or data-diode SIL4 systems; enforce safety network separation",
    riskReduction: 50,
    effort:   "CRITICAL",
  },
  sil3_traversal: {
    id:       "SR 3.9 / EN 50129",
    standard: "IEC 62443 + EN 50129",
    title:    "SIL3 Asset Protection",
    action:   "Enforce strict access control and integrity monitoring on SIL3 assets",
    riskReduction: 30,
    effort:   "HIGH",
  },
  low_trust: {
    id:       "SR 1.1",
    standard: "IEC 62443",
    title:    "Human User Identification & Authentication",
    action:   "Migrate assets to trusted zone; enforce role-based access control",
    riskReduction: 20,
    effort:   "MEDIUM",
  },
  radio_exposed: {
    id:       "SR 2.1 / EN 50159",
    standard: "IEC 62443 + EN 50159",
    title:    "Radio Interface Protection",
    action:   "Encrypt RF channels; implement anti-jamming & authentication on Kavach radio",
    riskReduction: 20,
    effort:   "HIGH",
  },
  multi_purdue: {
    id:       "SR 5.1",
    standard: "IEC 62443",
    title:    "Defence in Depth",
    action:   "Enforce Purdue model segmentation; block lateral movement across 3+ layers",
    riskReduction: 30,
    effort:   "HIGH",
  },
  multi_zone: {
    id:       "SR 5.3",
    standard: "IEC 62443",
    title:    "Security Function Isolation",
    action:   "Enforce zone-and-conduit model; prevent multi-zone propagation",
    riskReduction: 25,
    effort:   "MEDIUM",
  },
};

// Finding text → control key mapping
const FINDING_TO_CONTROL = {
  "Unencrypted conduit":                    "unencrypted",
  "Cross-zone traversal":                   "cross_zone",
  "Safety conduit traversal":               "safety_conduit",
  "Remote access conduit":                  "remote_access",
  "Remote / engineering accessible asset":  "remote_access",
  "Vendor access conduit":                  "vendor_access",
  "Internet exposed asset":                 "internet_exposed",
  "SIL4 asset traversal":                   "sil4_traversal",
  "SIL3 asset traversal":                   "sil3_traversal",
  "Low trust asset":                        "low_trust",
  "Radio-exposed asset":                    "radio_exposed",
  "Multi-layer Purdue traversal":           "multi_purdue",
  "Multi-zone propagation":                 "multi_zone",
};

const EFFORT_ORDER = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const EFFORT_COLOR = {
  LOW:      "#00ff88",
  MEDIUM:   "#ffe600",
  HIGH:     "#ff8800",
  CRITICAL: "#ff3355",
};

// ============================================================
// BUILD RECOMMENDATIONS for a single result (path + risk)
// ============================================================
export function buildRecommendations(result) {
  const seen    = new Set();
  const recs    = [];
  let reduction = 0;

  (result.risk?.findings || []).forEach((finding) => {
    const key     = FINDING_TO_CONTROL[finding];
    const control = CONTROLS[key];
    if (control && !seen.has(key)) {
      seen.add(key);
      reduction += control.riskReduction;
      recs.push({ finding, ...control });
    }
  });

  recs.sort((a, b) => EFFORT_ORDER[b.effort] - EFFORT_ORDER[a.effort]);

  const before = result.risk?.risk_score || 0;
  const after  = Math.max(0, before - reduction);

  return { recs, before, after, reduction };
}

// ============================================================
// COMPUTE DEVICE CLEARANCE
// Determines which devices in the path become risk-free after
// applying all recommended controls.
// ============================================================
export function computeDeviceClearance(graph, result) {
  const path   = result.path || [];
  const before = result.risk?.risk_score || 0;
  const { recs, after } = buildRecommendations(result);

  // Collect control keys that will be applied
  const appliedControlKeys = new Set(
    recs.map((r) => Object.keys(CONTROLS).find((k) => CONTROLS[k].id === r.id || CONTROLS[k].title === r.title))
  );

  const devices = path.map((node) => {
    const n         = graph.nodes[node.id] || {};
    const findings  = [];
    const cleared   = [];
    let   devBefore = 0;
    let   devAfter  = 0;

    // SIL
    const sil = String(n.functional_safety_level || "").toUpperCase();
    if (sil.includes("SIL4")) {
      devBefore += 50;
      findings.push("SIL4 asset traversal");
      if (appliedControlKeys.has("sil4_traversal")) { cleared.push("SIL4 asset traversal"); devAfter += 0; }
      else devAfter += 50;
    } else if (sil.includes("SIL3")) {
      devBefore += 30;
      findings.push("SIL3 asset traversal");
      if (appliedControlKeys.has("sil3_traversal")) { cleared.push("SIL3 asset traversal"); }
      else devAfter += 30;
    }

    // Trust
    if (!n.is_trusted_zone) {
      devBefore += 20;
      findings.push("Low trust asset");
      if (appliedControlKeys.has("low_trust")) cleared.push("Low trust asset");
      else devAfter += 20;
    }

    // Internet
    if (n.internet_exposed) {
      devBefore += 35;
      findings.push("Internet exposed");
      if (appliedControlKeys.has("internet_exposed")) cleared.push("Internet exposed");
      else devAfter += 35;
    }

    // Remote
    if (n.remote_accessible || n.engineering_access) {
      devBefore += 25;
      findings.push("Remote accessible");
      if (appliedControlKeys.has("remote_access")) cleared.push("Remote accessible");
      else devAfter += 25;
    }

    // Radio
    if (n.radio_exposed) {
      devBefore += 20;
      findings.push("Radio exposed");
      if (appliedControlKeys.has("radio_exposed")) cleared.push("Radio exposed");
      else devAfter += 20;
    }

    const isCleared    = devAfter === 0 && devBefore > 0;
    const isPartial    = devAfter > 0 && devAfter < devBefore;
    const pctReduction = devBefore > 0 ? Math.round(((devBefore - devAfter) / devBefore) * 100) : 0;

    return {
      id:           node.id,
      label:        node.label,
      zone:         node.zone,
      purdue:       node.purdue,
      sil:          node.sil,
      safety:       node.safety,
      type:         n.type || "",
      findings,
      cleared,
      devBefore,
      devAfter,
      isCleared,
      isPartial,
      pctReduction,
    };
  });

  const clearedDevices  = devices.filter((d) => d.isCleared);
  const partialDevices  = devices.filter((d) => d.isPartial);
  const unchangedDevices = devices.filter((d) => !d.isCleared && !d.isPartial && d.devBefore > 0);

  return {
    devices,
    clearedDevices,
    partialDevices,
    unchangedDevices,
    totalBefore:    before,
    totalAfter:     after,
    pctReduction:   before > 0 ? Math.round(((before - after) / before) * 100) : 0,
  };
}

// ============================================================
// NETWORK-WIDE REMEDIATION SUMMARY across all results
// ============================================================
export function networkWideSummary(graph, results) {
  const deviceMap = {};  // id → { before, after, label, findings[], cleared[] }

  results.forEach((r) => {
    const clearance = computeDeviceClearance(graph, r);
    clearance.devices.forEach((d) => {
      if (!deviceMap[d.id]) {
        deviceMap[d.id] = {
          id:       d.id,
          label:    d.label,
          zone:     d.zone,
          purdue:   d.purdue,
          sil:      d.sil,
          safety:   d.safety,
          before:   d.devBefore,
          after:    d.devAfter,
          findings: new Set(d.findings),
          cleared:  new Set(d.cleared),
        };
      } else {
        // Merge: accumulate
        deviceMap[d.id].before  += d.devBefore;
        deviceMap[d.id].after   += d.devAfter;
        d.findings.forEach((f) => deviceMap[d.id].findings.add(f));
        d.cleared.forEach((c)  => deviceMap[d.id].cleared.add(c));
      }
    });
  });

  const allDevices = Object.values(deviceMap).map((d) => ({
    ...d,
    findings:     [...d.findings],
    cleared:      [...d.cleared],
    isCleared:    d.after === 0 && d.before > 0,
    isPartial:    d.after > 0 && d.after < d.before,
    pctReduction: d.before > 0 ? Math.round(((d.before - d.after) / d.before) * 100) : 0,
  }));

  return {
    allDevices,
    clearedDevices:   allDevices.filter((d) => d.isCleared),
    partialDevices:   allDevices.filter((d) => d.isPartial),
    unchangedDevices: allDevices.filter((d) => !d.isCleared && !d.isPartial && d.before > 0),
    totalBefore:      allDevices.reduce((s, d) => s + d.before, 0),
    totalAfter:       allDevices.reduce((s, d) => s + d.after, 0),
  };
}

export { CONTROLS, EFFORT_COLOR, EFFORT_ORDER, FINDING_TO_CONTROL };
