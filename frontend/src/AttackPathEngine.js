/**
 * AttackPathEngine.js
 *
 * Pure-JS port of attack_paths.py for the browser.
 * Operates directly on topology.json (no Neo4j required).
 *
 * Mirrors:
 *   - PURDUE_ORDER
 *   - calculate_path_risk()
 *   - shortest_attack_path()
 *   - all_attack_paths()
 *   - enterprise_to_safety_paths()
 *   - lateral_movement_analysis()
 *   - radio_attack_paths()
 *   - vendor_access_paths()
 */

// ============================================================
// PURDUE ORDER  (matches attack_paths.py exactly)
// ============================================================
export const PURDUE_ORDER = {
  "L5 Enterprise":       5,
  "L4 Business":         4,
  "L3.5 Security":       3.5,
  "L3.5 IDMZ":          3.5,
  "L3 Operations":       3,
  "L2 Telecom":          2.8,
  "L2 Station Control":  2.5,
  "L2 Interlocking":     2.2,
  "L1 Telecom":          1.5,
  "L1 Interlocking":     1,
  "L0 Field":            0,
  "Onboard":             0,
};

// ============================================================
// MITRE ATT&CK FOR ICS MAPPINGS
// ============================================================
const MITRE_MAP = {
  unencrypted:      ["T0885 – Commonly Used Port", "T0869 – Standard Application Layer Protocol"],
  cross_zone:       ["T0866 – Exploitation of Remote Services", "T0867 – Lateral Tool Transfer"],
  safety_conduit:   ["T0879 – Damage to Property", "T0882 – Theft of Operational Information"],
  remote_access:    ["T0822 – External Remote Services", "T0853 – Scripting"],
  vendor_access:    ["T0862 – Supply Chain Compromise", "T0842 – Network Sniffing"],
  internet_exposed: ["T0819 – Exploit Public-Facing Application", "T0866 – Exploitation of Remote Services"],
  sil4_traversal:   ["T0879 – Damage to Property", "T0816 – Device Restart/Shutdown"],
  sil3_traversal:   ["T0855 – Unauthorized Command Message"],
  low_trust:        ["T0859 – Valid Accounts", "T0863 – User Execution"],
  radio_exposed:    ["T0838 – Modify Alarm Settings", "T0831 – Manipulation of Control"],
};

// ============================================================
// CLASSIFY RISK  (mirrors classify_risk() in attack_paths.py)
// ============================================================
function classifyRisk(score) {
  if (score >= 160) return "CRITICAL";
  if (score >= 110) return "HIGH";
  if (score >=  60) return "MEDIUM";
  return "LOW";
}

// ============================================================
// BUILD ADJACENCY GRAPH FROM TOPOLOGY JSON
// ============================================================
export function buildGraph(topology) {
  const nodes = {};
  const adj   = {};          // nodeId → [{ target, edge }]

  topology.nodes.forEach((n) => {
    nodes[n.id] = n;
    adj[n.id]   = [];
  });

  topology.connections.forEach((c) => {
    if (!adj[c.source]) adj[c.source] = [];
    adj[c.source].push({ target: c.target, edge: c });
    // undirected – attackers can pivot both ways on many OT links
    if (!adj[c.target]) adj[c.target] = [];
    adj[c.target].push({ target: c.source, edge: c });
  });

  return { nodes, adj };
}

// ============================================================
// CALCULATE PATH RISK  (mirrors calculate_path_risk())
// ============================================================
export function calculatePathRisk(graph, pathIds) {
  let score      = 0;
  const findings = new Set();
  const mitre    = new Set();
  const zones    = new Set();
  const purdues  = [];

  // ── Node risks ──
  pathIds.forEach((id) => {
    const n = graph.nodes[id];
    if (!n) return;

    zones.add(n.zone);
    purdues.push(PURDUE_ORDER[n.purdue_level] ?? 0);

    const sil = String(n.functional_safety_level || "").toUpperCase();

    if (sil.includes("SIL4")) {
      score += 50;
      findings.add("SIL4 asset traversal");
      MITRE_MAP.sil4_traversal.forEach((t) => mitre.add(t));
    } else if (sil.includes("SIL3")) {
      score += 30;
      findings.add("SIL3 asset traversal");
      MITRE_MAP.sil3_traversal.forEach((t) => mitre.add(t));
    }

    if (!n.is_trusted_zone) {
      score += 20;
      findings.add("Low trust asset");
      MITRE_MAP.low_trust.forEach((t) => mitre.add(t));
    }

    if (n.internet_exposed) {
      score += 35;
      findings.add("Internet exposed asset");
      MITRE_MAP.internet_exposed.forEach((t) => mitre.add(t));
    }

    if (n.remote_accessible || n.engineering_access) {
      score += 25;
      findings.add("Remote / engineering accessible asset");
      MITRE_MAP.remote_access.forEach((t) => mitre.add(t));
    }

    if (n.radio_exposed) {
      score += 20;
      findings.add("Radio-exposed asset");
      MITRE_MAP.radio_exposed.forEach((t) => mitre.add(t));
    }
  });

  // ── Edge risks ──
  for (let i = 0; i < pathIds.length - 1; i++) {
    const edgeList = graph.adj[pathIds[i]] || [];
    const edgeObj  = edgeList.find((e) => e.target === pathIds[i + 1]);
    const edge     = edgeObj?.edge;
    if (!edge) continue;

    if (!edge.encrypted) {
      score += 20;
      findings.add("Unencrypted conduit");
      MITRE_MAP.unencrypted.forEach((t) => mitre.add(t));
    }

    if (edge.cross_zone) {
      score += 20;
      findings.add("Cross-zone traversal");
      MITRE_MAP.cross_zone.forEach((t) => mitre.add(t));
    }

    if (edge.safety_related) {
      score += 40;
      findings.add("Safety conduit traversal");
      MITRE_MAP.safety_conduit.forEach((t) => mitre.add(t));
    }

    if (edge.remote_access) {
      score += 30;
      findings.add("Remote access conduit");
      MITRE_MAP.remote_access.forEach((t) => mitre.add(t));
    }

    if (edge.vendor_access) {
      score += 25;
      findings.add("Vendor access conduit");
      MITRE_MAP.vendor_access.forEach((t) => mitre.add(t));
    }
  }

  // ── Multi-layer Purdue escalation ──
  const uniquePurdues = new Set(purdues);
  if (uniquePurdues.size >= 3) {
    score += 30;
    findings.add("Multi-layer Purdue traversal");
  }

  // ── Multi-zone propagation ──
  if (zones.size >= 3) {
    score += 25;
    findings.add("Multi-zone propagation");
  }

  return {
    risk_score: score,
    severity:   classifyRisk(score),
    zones:      [...zones],
    findings:   [...findings],
    mitre:      [...mitre],
  };
}

// ============================================================
// BFS SHORTEST PATH
// ============================================================
function bfsShortestPath(graph, source, target) {
  const visited = new Set([source]);
  const queue   = [[source]];

  while (queue.length) {
    const path = queue.shift();
    const node = path[path.length - 1];
    if (node === target) return path;

    for (const { target: next } of graph.adj[node] || []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return null;
}

// ============================================================
// DFS ALL SIMPLE PATHS (cutoff = max hops)
// ============================================================
function* dfsAllPaths(graph, current, target, visited, path, cutoff) {
  if (path.length > cutoff + 1) return;
  if (current === target) { yield [...path]; return; }

  for (const { target: next } of graph.adj[current] || []) {
    if (!visited.has(next)) {
      visited.add(next);
      path.push(next);
      yield* dfsAllPaths(graph, next, target, visited, path, cutoff);
      path.pop();
      visited.delete(next);
    }
  }
}

// ============================================================
// FORMAT PATH  (mirrors format_path())
// ============================================================
function formatPath(graph, pathIds) {
  return pathIds.map((id) => {
    const n = graph.nodes[id] || {};
    return {
      id,
      label:       n.label        || id,
      zone:        n.zone         || "",
      purdue:      n.purdue_level || "",
      criticality: n.criticality  || "",
      sil:         n.functional_safety_level || "",
      safety:      n.safety_critical || false,
      trusted:     n.is_trusted_zone || false,
      radio:       n.radio_exposed   || false,
      type:        n.type            || "",
    };
  });
}

// ============================================================
// PUBLIC API – SHORTEST PATH
// ============================================================
export function shortestAttackPath(graph, sourceId, targetId) {
  const path = bfsShortestPath(graph, sourceId, targetId);
  if (!path) return { error: `No path from ${sourceId} to ${targetId}` };

  const risk = calculatePathRisk(graph, path);
  return {
    type:   "shortest_path",
    source: sourceId,
    target: targetId,
    path:   formatPath(graph, path),
    hops:   path.length - 1,
    risk,
  };
}

// ============================================================
// PUBLIC API – ALL PATHS (capped at maxPaths for performance)
// ============================================================
export function allAttackPaths(graph, sourceId, targetId, cutoff = 8, maxPaths = 20) {
  const results = [];
  const gen = dfsAllPaths(graph, sourceId, targetId, new Set([sourceId]), [sourceId], cutoff);

  for (const path of gen) {
    const risk = calculatePathRisk(graph, path);
    results.push({
      source: sourceId,
      target: targetId,
      path:   formatPath(graph, path),
      hops:   path.length - 1,
      risk,
    });
    if (results.length >= maxPaths) break;
  }

  results.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return results;
}

// ============================================================
// SCENARIO: Enterprise → Safety (mirrors enterprise_to_safety_paths)
// ============================================================
export function enterpriseToSafetyPaths(graph) {
  const enterprise = [];
  const sil4nodes  = [];

  Object.entries(graph.nodes).forEach(([id, n]) => {
    if (String(n.purdue_level || "").includes("L5")) enterprise.push(id);
    if (String(n.functional_safety_level || "").toUpperCase().includes("SIL4")) sil4nodes.push(id);
  });

  const findings = [];
  for (const src of enterprise.slice(0, 3)) {
    for (const dst of sil4nodes.slice(0, 3)) {
      const r = shortestAttackPath(graph, src, dst);
      if (!r.error) findings.push(r);
    }
  }
  findings.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return findings;
}

// ============================================================
// SCENARIO: Lateral Movement (mirrors lateral_movement_analysis)
// ============================================================
export function lateralMovementAnalysis(graph) {
  const findings = [];

  Object.entries(graph.nodes).forEach(([srcId, src]) => {
    (graph.adj[srcId] || []).forEach(({ target: dstId, edge }) => {
      const dst    = graph.nodes[dstId];
      const dstSil = String(dst?.functional_safety_level || "").toUpperCase();
      if (!src.is_trusted_zone && dstSil.includes("SIL")) {
        const risk = calculatePathRisk(graph, [srcId, dstId]);
        findings.push({
          source: srcId,
          target: dstId,
          path:   formatPath(graph, [srcId, dstId]),
          hops:   1,
          risk,
          edge,
        });
      }
    });
  });

  findings.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return findings.slice(0, 15);
}

// ============================================================
// SCENARIO: Remote Access Attack
// ============================================================
export function remoteAccessPaths(graph) {
  const remoteEntries = Object.keys(graph.nodes).filter((id) => {
    const n = graph.nodes[id];
    return n.zone === "idmz" || n.type === "vpn_gateway" || n.type === "jump_host";
  });

  const sil4nodes = Object.keys(graph.nodes).filter((id) =>
    String(graph.nodes[id].functional_safety_level || "").toUpperCase().includes("SIL4")
  );

  const findings = [];
  for (const src of remoteEntries) {
    for (const dst of sil4nodes.slice(0, 2)) {
      const r = shortestAttackPath(graph, src, dst);
      if (!r.error) findings.push(r);
    }
  }
  findings.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return findings;
}

// ============================================================
// SCENARIO: Radio / Wireless Attack
// ============================================================
export function radioAttackPaths(graph) {
  const radioNodes = Object.keys(graph.nodes).filter(
    (id) => graph.nodes[id].radio_exposed
  );

  const interlockingNodes = Object.keys(graph.nodes).filter((id) =>
    String(graph.nodes[id].purdue_level || "").includes("Interlocking")
  );

  const findings = [];
  for (const src of radioNodes) {
    for (const dst of interlockingNodes.slice(0, 3)) {
      const r = shortestAttackPath(graph, src, dst);
      if (!r.error) findings.push(r);
    }
  }
  findings.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return findings;
}

// ============================================================
// SCENARIO: Vendor / Supply Chain Attack
// ============================================================
export function vendorAccessPaths(graph) {
  const engNodes = Object.keys(graph.nodes).filter(
    (id) => graph.nodes[id].engineering_access || graph.nodes[id].type === "engineering_workstation"
  );

  const sil4nodes = Object.keys(graph.nodes).filter((id) =>
    String(graph.nodes[id].functional_safety_level || "").toUpperCase().includes("SIL4")
  );

  const findings = [];
  for (const src of engNodes) {
    for (const dst of sil4nodes.slice(0, 3)) {
      if (src !== dst) {
        const r = shortestAttackPath(graph, src, dst);
        if (!r.error) findings.push(r);
      }
    }
  }
  findings.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return findings;
}

// ============================================================
// SCENARIO: IDMZ Bypass (cross-zone firewall pivot)
// ============================================================
export function idmzBypassPaths(graph) {
  const idmzNodes = Object.keys(graph.nodes).filter(
    (id) => graph.nodes[id].zone === "idmz"
  );

  const otNodes = Object.keys(graph.nodes).filter((id) => {
    const lvl = PURDUE_ORDER[graph.nodes[id].purdue_level] ?? 99;
    return lvl <= 2;
  });

  const findings = [];
  for (const src of idmzNodes) {
    for (const dst of otNodes.slice(0, 3)) {
      const r = shortestAttackPath(graph, src, dst);
      if (!r.error) findings.push(r);
    }
  }
  findings.sort((a, b) => b.risk.risk_score - a.risk.risk_score);
  return findings;
}

// ============================================================
// SCENARIO REGISTRY
// ============================================================
export const SCENARIOS = [
  {
    id:          "enterprise_to_safety",
    label:       "Enterprise → Safety",
    description: "Attacker pivots from L5 Enterprise IT down to SIL4 safety systems",
    color:       "#ff3355",
    icon:        "⚡",
    mitre_tactic:"Lateral Movement → Impact",
    run:         (graph) => enterpriseToSafetyPaths(graph),
  },
  {
    id:          "lateral_movement",
    label:       "Lateral Movement",
    description: "Untrusted asset directly reaches a SIL-rated safety node",
    color:       "#ff8800",
    icon:        "↔",
    mitre_tactic:"Lateral Movement",
    run:         (graph) => lateralMovementAnalysis(graph),
  },
  {
    id:          "remote_access",
    label:       "Remote Access",
    description: "Attack originating from VPN/Jump-Host reaching safety systems",
    color:       "#aa44ff",
    icon:        "🔓",
    mitre_tactic:"Initial Access → Lateral Movement",
    run:         (graph) => remoteAccessPaths(graph),
  },
  {
    id:          "radio_attack",
    label:       "Radio / RF Attack",
    description: "Adversary exploits radio-exposed assets to reach interlocking",
    color:       "#00e5ff",
    icon:        "📡",
    mitre_tactic:"Collection → Lateral Movement",
    run:         (graph) => radioAttackPaths(graph),
  },
  {
    id:          "vendor_supply_chain",
    label:       "Vendor / Supply Chain",
    description: "Compromised engineering workstation used as insider pivot",
    color:       "#ffe600",
    icon:        "🏭",
    mitre_tactic:"Supply Chain → Execution → Impact",
    run:         (graph) => vendorAccessPaths(graph),
  },
  {
    id:          "idmz_bypass",
    label:       "IDMZ Bypass",
    description: "Firewall misconfiguration allows direct OT zone access",
    color:       "#00ff88",
    icon:        "🔥",
    mitre_tactic:"Initial Access → Persistence",
    run:         (graph) => idmzBypassPaths(graph),
  },
];
