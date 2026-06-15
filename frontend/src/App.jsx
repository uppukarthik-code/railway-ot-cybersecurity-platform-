/**
 * App.jsx  –  Railway OT Cybersecurity Platform
 *
 * Layout:
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │  TOP BAR                                                     │
 *   ├────────────┬───────────────────────────┬────────────────────┤
 *   │  ATTACK    │   CYTOSCAPE IEC 62443      │  REMEDIATION &    │
 *   │  SIMULATOR │   TOPOLOGY (Purdue Model)  │  CLEARANCE PANEL  │
 *   │  (left)    │                            │  (right)          │
 *   ├────────────┴───────────────────────────┴────────────────────┤
 *   │  STATUS BAR                                                  │
 *   └──────────────────────────────────────────────────────────────┘
 */

import { useEffect, useState, useRef, useCallback } from "react";
import CytoscapeComponent from "react-cytoscapejs";
import cytoscape from "cytoscape";
import elk from "cytoscape-elk";

import topology from "./data/topology.json";
import AttackSimulator  from "./AttackSimulator";
import RemediationPanel from "./RemediationPanel";

cytoscape.use(elk);

// ── Fonts ────────────────────────────────────────────────────
const FONT_LINK = document.createElement("link");
FONT_LINK.rel  = "stylesheet";
FONT_LINK.href = "https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Orbitron:wght@400;700&family=Exo+2:wght@300;400;600&display=swap";
document.head.appendChild(FONT_LINK);

// ── Purdue colour palette ────────────────────────────────────
const PURDUE_COLORS = {
  "L5 Enterprise":      "#d9e2f3",
  "L4 Business":        "#cfe2f3",
  "L3.5 Security":      "#ffe599",
  "L3.5 IDMZ":         "#ffd580",
  "L3 Operations":      "#bdd7ee",
  "L2 Telecom":         "#a2c4c9",
  "L2 Station Control": "#9fc5e8",
  "L2 Interlocking":    "#f4cccc",
  "L1 Telecom":         "#c9d9f0",
  "L1 Interlocking":    "#d9ead3",
  "L0 Field":           "#b6d7a8",
  "Onboard":            "#d9b3ff",
};

function getNodeColor(node) {
  const sil = String(node.functional_safety_level || "").toUpperCase();
  if (sil.includes("SIL4")) return "#ff9999";
  if (sil.includes("SIL3")) return "#ffe599";
  if (node.functional_domain === "Cybersecurity") return "#ffe599";
  return node.zone_color || PURDUE_COLORS[node.purdue_level] || "#cccccc";
}

// ── Build Cytoscape elements ─────────────────────────────────
function buildElements(topo) {
  const elements    = [];
  const purdueLevels = new Set();

  topo.nodes.forEach((n) => purdueLevels.add(n.purdue_level || "Unknown"));

  Array.from(purdueLevels).forEach((level) => {
    elements.push({ data: { id: `group_${level}`, label: level, isGroup: true } });
  });

  topo.nodes.forEach((n) => {
    elements.push({
      data: {
        id:     n.id,
        parent: `group_${n.purdue_level}`,
        label:  `${n.label}\n[${n.type}]\n${n.purdue_level || ""}\n${n.functional_safety_level || n.criticality || ""}`,
        zone:   n.zone,
        purdue: n.purdue_level,
        criticality: n.criticality,
        trusted: n.is_trusted_zone,
        safety:  n.safety_critical,
        color:   getNodeColor(n),
        radio:   n.radio_exposed,
        sil:     n.functional_safety_level,
      },
    });
  });

  topo.connections.forEach((c, i) => {
    elements.push({
      data: {
        id:        c.id || `e_${i}`,
        source:    c.source,
        target:    c.target,
        label:     c.protocol || "",
        encrypted: c.encrypted,
        safety:    c.safety_related,
        crossZone: c.cross_zone,
      },
    });
  });

  return elements;
}

// ─────────────────────────────────────────────────────────────
// CYTOSCAPE STYLESHEET
// ─────────────────────────────────────────────────────────────
const CY_STYLESHEET = [
  {
    selector: ":parent",
    style: {
      label: "data(label)", "text-valign": "top", "text-halign": "center",
      "font-size": 18, color: "#fff", "font-family": "Orbitron, sans-serif",
      "background-opacity": 0.07, "border-width": 2, "border-color": "#444",
      padding: "28px",
    },
  },
  {
    selector: "node",
    style: {
      label: "data(label)", "text-wrap": "wrap", "text-max-width": 160,
      "text-valign": "center", "text-halign": "center",
      "background-color": "data(color)",
      width: 160, height: 90, shape: "roundrectangle",
      color: "#111", "font-size": 9, "font-family": "Exo 2, sans-serif",
      "border-width": 2, "border-color": "#444",
    },
  },
  {
    selector: "node[trusted = false]",
    style: { "border-color": "#ff4444", "border-width": 3 },
  },
  {
    selector: "node[safety = true]",
    style: { "border-width": 5, "border-color": "#ff3355" },
  },
  {
    selector: "edge",
    style: {
      label: "data(label)", width: 2,
      color: "#ffffff", "font-size": 8, "font-family": "Share Tech Mono, monospace",
      "curve-style": "taxi", "target-arrow-shape": "triangle",
      "line-color": "#666", "target-arrow-color": "#666",
      "taxi-direction": "downward", "taxi-turn": 40,
    },
  },
  {
    selector: "edge[encrypted = true]",
    style: { "line-color": "#28a745", "target-arrow-color": "#28a745" },
  },
  {
    selector: "edge[encrypted = false]",
    style: { "line-color": "#ff4444", "target-arrow-color": "#ff4444", width: 3 },
  },
  {
    selector: "edge[safety = true]",
    style: { width: 5 },
  },
  {
    selector: "edge[crossZone = true]",
    style: { "line-style": "dashed" },
  },
  // ── Attack path highlight classes ───────────────────────
  {
    selector: "node.attack-path",
    style: {
      "border-color": "#ff3355",
      "border-width": 5,
      "background-color": "#ff335518",
      "overlay-color": "#ff3355",
      "overlay-opacity": 0.15,
    },
  },
  {
    selector: "node.attack-active",
    style: {
      "border-color": "#ff3355",
      "border-width": 7,
      "background-color": "#ff335533",
      "overlay-color": "#ff3355",
      "overlay-opacity": 0.35,
    },
  },
  {
    selector: "node.cleared",
    style: {
      "border-color": "#00ff88",
      "border-width": 5,
      "background-color": "#00ff8818",
      "overlay-color": "#00ff88",
      "overlay-opacity": 0.12,
    },
  },
  {
    selector: "node.dimmed",
    style: { opacity: 0.25 },
  },
  {
    selector: "edge.attack-edge",
    style: {
      "line-color": "#ff3355",
      "target-arrow-color": "#ff3355",
      width: 5,
      "line-style": "dashed",
      "line-dash-pattern": [8, 4],
    },
  },
];

// ─────────────────────────────────────────────────────────────
// TOP BAR
// ─────────────────────────────────────────────────────────────
function TopBar({ nodeCount, edgeCount, activeSc }) {
  const [clock, setClock] = useState(new Date().toLocaleTimeString());
  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div style={{
      height: 50,
      background: "linear-gradient(180deg, rgba(0,20,40,.97), rgba(0,10,25,.92))",
      borderBottom: "1px solid rgba(0,229,255,.3)",
      display: "flex", alignItems: "center", padding: "0 20px", gap: 16,
      boxShadow: "0 0 30px rgba(0,229,255,.15)",
      flexShrink: 0,
    }}>
      <div style={{
        fontFamily: "Orbitron, sans-serif", fontSize: 13, color: "#00e5ff",
        letterSpacing: 3, textTransform: "uppercase",
      }}>
        ⚡ RailCyberX – OT Cybersecurity Platform
      </div>

      <div style={{
        padding: "2px 8px", borderRadius: 2, fontSize: 9,
        fontFamily: "Share Tech Mono, monospace",
        border: "1px solid rgba(0,255,136,.4)",
        background: "rgba(0,255,136,.1)", color: "#00ff88",
      }}>
        IEC 62443
      </div>
      <div style={{
        padding: "2px 8px", borderRadius: 2, fontSize: 9,
        fontFamily: "Share Tech Mono, monospace",
        border: "1px solid rgba(0,229,255,.3)",
        background: "rgba(0,229,255,.08)", color: "#00e5ff",
      }}>
        EN 50159
      </div>

      {activeSc && (
        <div style={{
          padding: "2px 8px", borderRadius: 2, fontSize: 9,
          fontFamily: "Share Tech Mono, monospace",
          border: "1px solid rgba(255,51,85,.4)",
          background: "rgba(255,51,85,.1)", color: "#ff3355",
          animation: "none",
        }}>
          ⚡ {activeSc} ACTIVE
        </div>
      )}

      <div style={{ marginLeft: "auto", display: "flex", gap: 20 }}>
        <div style={{
          fontSize: 10, fontFamily: "Share Tech Mono, monospace",
          color: "rgba(200,230,255,.5)",
        }}>
          {nodeCount} ASSETS · {edgeCount} CONDUITS
        </div>
        <div style={{
          fontSize: 11, fontFamily: "Share Tech Mono, monospace", color: "#00e5ff",
        }}>
          {clock}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STATUS BAR
// ─────────────────────────────────────────────────────────────
function StatusBar({ selected, pathNodeIds }) {
  const items = [
    { dot: "#00ff88", label: "Encrypted" },
    { dot: "#ff4444", label: "Unencrypted" },
    { dot: "#ff3355", label: "Safety Critical" },
    { dot: "#aa44ff", label: "SIL4" },
    { dot: "#ff8800", label: "SIL3" },
    { dot: "#00e5ff", label: "Attack Path" },
  ];

  return (
    <div style={{
      height: 28,
      background: "rgba(0,8,20,.95)",
      borderTop: "1px solid rgba(0,229,255,.2)",
      display: "flex", alignItems: "center",
      padding: "0 16px", gap: 20,
      fontFamily: "Share Tech Mono, monospace", fontSize: 10,
      flexShrink: 0,
    }}>
      {items.map((item) => (
        <div key={item.label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{
            width: 7, height: 7, borderRadius: "50%",
            background: item.dot, boxShadow: `0 0 5px ${item.dot}`,
          }}/>
          <span style={{ color: "rgba(200,230,255,.55)" }}>{item.label}</span>
        </div>
      ))}
      {selected && (
        <span style={{ marginLeft: "auto", color: "#00e5ff" }}>
          ▶ {selected.label || selected.id}
        </span>
      )}
      {pathNodeIds?.length > 0 && (
        <span style={{ color: "#ff3355" }}>
          PATH: {pathNodeIds.length} nodes
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// APP
// ─────────────────────────────────────────────────────────────
export default function App() {
  const [elements,      setElements]      = useState([]);
  const [selectedNode,  setSelectedNode]  = useState(null);
  const [pathNodeIds,   setPathNodeIds]   = useState([]);
  const [simResults,    setSimResults]    = useState([]);
  const [selectedResult, setSelectedResult] = useState(null);
  const [activeScLabel, setActiveScLabel] = useState(null);
  const [rightTab,      setRightTab]      = useState("remediation"); // remediation

  const cyRef = useRef(null);

  // Build elements once
  useEffect(() => {
    setElements(buildElements(topology));
  }, []);

  // ── cy ref handler ────────────────────────────────────────
  function handleCy(cy) {
    cyRef.current = cy;
    cy.on("tap", "node", (evt) => {
      const d = evt.target.data();
      if (!d.isGroup) setSelectedNode(d);
    });
  }

  // ── Highlight attack path on the Cytoscape graph ─────────
  const highlightPath = useCallback((nodeIds, mode) => {
    const cy = cyRef.current;
    if (!cy) return;

    // Clear previous classes
    cy.nodes().removeClass("attack-path attack-active cleared dimmed");
    cy.edges().removeClass("attack-edge");

    const idSet = new Set(nodeIds);

    cy.nodes().forEach((n) => {
      if (n.data("isGroup")) return;
      if (idSet.has(n.id())) {
        n.addClass(mode === "step" ? "attack-active" : "attack-path");
      } else {
        n.addClass("dimmed");
      }
    });

    // Highlight edges that are in the path sequence
    for (let i = 0; i < nodeIds.length - 1; i++) {
      cy.edges().forEach((e) => {
        if (
          (e.data("source") === nodeIds[i] && e.data("target") === nodeIds[i + 1]) ||
          (e.data("source") === nodeIds[i + 1] && e.data("target") === nodeIds[i])
        ) {
          e.addClass("attack-edge");
        }
      });
    }

    setPathNodeIds(nodeIds);
  }, []);

  // ── Clear highlights ──────────────────────────────────────
  const clearHighlight = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass("attack-path attack-active cleared dimmed");
    cy.edges().removeClass("attack-edge");
    setPathNodeIds([]);
  }, []);

  // ── Mark cleared devices on graph ───────────────────────
  const markCleared = useCallback((clearedIds) => {
    const cy = cyRef.current;
    if (!cy) return;
    clearedIds.forEach((id) => {
      const node = cy.getElementById(id);
      if (node) { node.removeClass("attack-path attack-active dimmed"); node.addClass("cleared"); }
    });
  }, []);

  // ── Handle scenario results from AttackSimulator ─────────
  const handleResults = useCallback((results, scenarioLabel) => {
    setSimResults(results);
    setSelectedResult(null);
    setActiveScLabel(scenarioLabel);
    clearHighlight();
  }, [clearHighlight]);

  // ── Handle path selection ────────────────────────────────
  const handleSelectResult = useCallback((result) => {
    setSelectedResult(result);
    if (result) {
      const ids = result.path.map((s) => s.id);
      highlightPath(ids, "all");
    }
  }, [highlightPath]);

  // ── Panel widths ─────────────────────────────────────────
  const PANEL_W = 310;

  return (
    <div style={{
      width: "100vw", height: "100vh",
      display: "flex", flexDirection: "column",
      background: "#020812", color: "rgba(200,230,255,.9)",
      overflow: "hidden",
    }}>
      {/* TOP BAR */}
      <TopBar
        nodeCount={topology.nodes.length}
        edgeCount={topology.connections.length}
        activeSc={activeScLabel}
      />

      {/* MAIN ROW */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* ── LEFT: Attack Simulator ──────────────────── */}
        <div style={{
          width: PANEL_W,
          flexShrink: 0,
          background: "rgba(0,8,20,.98)",
          borderRight: "1px solid rgba(0,229,255,.12)",
          display: "flex", flexDirection: "column",
          boxShadow: "2px 0 20px rgba(0,0,0,.8)",
          overflow: "hidden",
        }}>
          <AttackSimulator
            cyRef={cyRef}
            onHighlight={highlightPath}
            onClear={clearHighlight}
            onResults={handleResults}
            onSelectResult={handleSelectResult}
          />
        </div>

        {/* ── CENTRE: Cytoscape Topology ──────────────── */}
        <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
          {/* Scanline overlay */}
          <div style={{
            position: "absolute", inset: 0, zIndex: 5, pointerEvents: "none",
            background: "repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,.08) 2px,rgba(0,0,0,.08) 4px)",
          }}/>

          {/* Grid background */}
          <div style={{
            position: "absolute", inset: 0, zIndex: 0,
            backgroundImage: "linear-gradient(rgba(0,200,255,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(0,200,255,.03) 1px,transparent 1px)",
            backgroundSize: "40px 40px",
          }}/>

          <CytoscapeComponent
            cy={handleCy}
            elements={elements}
            style={{ width: "100%", height: "100%", zIndex: 1 }}
            layout={{
              name:    "elk",
              fit:     true,
              padding: 50,
              animate: true,
              elk: {
                algorithm:   "layered",
                direction:   "DOWN",
                spacing:     80,
                edgeRouting: "ORTHOGONAL",
              },
            }}
            stylesheet={CY_STYLESHEET}
          />

          {/* Node inspector tooltip */}
          {selectedNode && (
            <div style={{
              position: "absolute", bottom: 10, left: 10, zIndex: 20,
              background: "rgba(0,8,20,.97)",
              border: "1px solid rgba(0,229,255,.4)",
              borderRadius: 4, padding: "12px 16px",
              maxWidth: 280,
              fontFamily: "Share Tech Mono, monospace",
              boxShadow: "0 0 20px rgba(0,229,255,.2)",
            }}>
              <div style={{
                display: "flex", justifyContent: "space-between", marginBottom: 8,
              }}>
                <div style={{
                  fontFamily: "Orbitron, sans-serif",
                  fontSize: 10, color: "#00e5ff", letterSpacing: 2,
                }}>
                  ASSET INSPECTOR
                </div>
                <span
                  style={{ cursor: "pointer", color: "#ff3355", fontSize: 14 }}
                  onClick={() => setSelectedNode(null)}
                >
                  ×
                </span>
              </div>
              {[
                ["Label",    selectedNode.label?.split("\n")[0]],
                ["Zone",     selectedNode.zone],
                ["Purdue",   selectedNode.purdue],
                ["Criticality", selectedNode.criticality],
                ["Safety",   selectedNode.safety  ? "✓ VITAL" : "Non-vital"],
                ["Trusted",  selectedNode.trusted  ? "✓ Yes"   : "✗ No"],
                ["SIL",      selectedNode.sil      || "N/A"],
              ].map(([k, v]) => (
                <div key={k} style={{
                  display: "flex", justifyContent: "space-between",
                  fontSize: 10, margin: "3px 0",
                }}>
                  <span style={{ color: "rgba(200,230,255,.45)" }}>{k}</span>
                  <span style={{ color: "#00e5ff" }}>{v}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── RIGHT: Remediation Panel ─────────────────── */}
        <div style={{
          width: PANEL_W,
          flexShrink: 0,
          background: "rgba(0,8,20,.98)",
          borderLeft: "1px solid rgba(0,229,255,.12)",
          display: "flex", flexDirection: "column",
          boxShadow: "-2px 0 20px rgba(0,0,0,.8)",
          overflow: "hidden",
        }}>
          <RemediationPanel
            selectedResult={selectedResult}
            allResults={simResults}
          />
        </div>

      </div>

      {/* STATUS BAR */}
      <StatusBar selected={selectedNode} pathNodeIds={pathNodeIds} />
    </div>
  );
}