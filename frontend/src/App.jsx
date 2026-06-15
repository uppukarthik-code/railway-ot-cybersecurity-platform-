/**
 * App.jsx  –  Railway OT Cybersecurity Platform
 * 3-panel layout: Attack Simulator | 3D Scene | Remediation Panel
 */

import { useEffect, useState, useRef, useCallback } from "react";
import topology from "./data/topology.json";
import AttackSimulator  from "./AttackSimulator";
import RemediationPanel from "./RemediationPanel";
import Scene3D          from "./Scene3D";

// ── Font injection ───────────────────────────────────────────
const FONT_LINK = document.createElement("link");
FONT_LINK.rel  = "stylesheet";
FONT_LINK.href = "https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Orbitron:wght@400;700&family=Exo+2:wght@300;400;600&display=swap";
document.head.appendChild(FONT_LINK);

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
      height: 50, flexShrink: 0,
      background: "linear-gradient(180deg,rgba(0,20,40,.97),rgba(0,10,25,.92))",
      borderBottom: "1px solid rgba(0,229,255,.3)",
      display: "flex", alignItems: "center", padding: "0 20px", gap: 14,
      boxShadow: "0 0 30px rgba(0,229,255,.15)",
    }}>
      <div style={{
        fontFamily: "Orbitron, sans-serif", fontSize: 13, color: "#00e5ff",
        letterSpacing: 3,
      }}>
        ⚡ RailCyberX
      </div>
      <div style={{
        fontSize: 10, color: "rgba(200,230,255,.45)",
        fontFamily: "Share Tech Mono, monospace",
      }}>
        OT Cybersecurity Platform · IEC 62443 · EN 50159 · Purdue Model
      </div>

      {["IEC 62443","EN 50159","Kavach"].map((b) => (
        <div key={b} style={{
          padding: "2px 8px", borderRadius: 2, fontSize: 9,
          fontFamily: "Share Tech Mono, monospace",
          border: "1px solid rgba(0,229,255,.3)",
          background: "rgba(0,229,255,.07)", color: "#00e5ff",
        }}>{b}</div>
      ))}

      {activeSc && (
        <div style={{
          padding: "2px 10px", borderRadius: 2, fontSize: 9,
          fontFamily: "Share Tech Mono, monospace",
          border: "1px solid rgba(255,51,85,.5)",
          background: "rgba(255,51,85,.1)", color: "#ff3355",
        }}>
          ⚡ {activeSc}
        </div>
      )}

      <div style={{ marginLeft: "auto", display: "flex", gap: 20, alignItems: "center" }}>
        <span style={{ fontSize: 10, fontFamily: "Share Tech Mono, monospace", color: "rgba(200,230,255,.4)" }}>
          {nodeCount} assets · {edgeCount} conduits
        </span>
        <span style={{ fontSize: 11, fontFamily: "Share Tech Mono, monospace", color: "#00e5ff" }}>
          {clock}
        </span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// STATUS BAR
// ─────────────────────────────────────────────────────────────
function StatusBar({ pathNodeIds, activeSc }) {
  const items = [
    { dot:"#00ff88", label:"Encrypted" },
    { dot:"#ff4444", label:"Unencrypted" },
    { dot:"#ff3355", label:"Safety Critical / SIL4" },
    { dot:"#ff8800", label:"Attack Path" },
    { dot:"#00e5ff", label:"Selected" },
    { dot:"#ffe600", label:"Engineering Access" },
  ];
  return (
    <div style={{
      height: 28, flexShrink: 0,
      background: "rgba(0,8,20,.95)",
      borderTop: "1px solid rgba(0,229,255,.2)",
      display: "flex", alignItems: "center",
      padding: "0 16px", gap: 18,
      fontFamily: "Share Tech Mono, monospace", fontSize: 10,
      overflow: "hidden",
    }}>
      {items.map((i) => (
        <div key={i.label} style={{ display:"flex", alignItems:"center", gap:5 }}>
          <div style={{ width:7, height:7, borderRadius:"50%", background:i.dot, boxShadow:`0 0 5px ${i.dot}` }}/>
          <span style={{ color:"rgba(200,230,255,.5)" }}>{i.label}</span>
        </div>
      ))}
      {pathNodeIds?.length > 0 && (
        <span style={{ marginLeft:"auto", color:"#ff3355" }}>
          ⚡ PATH: {pathNodeIds.length} nodes active
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// APP
// ─────────────────────────────────────────────────────────────
export default function App() {
  const [attackNodeIds,   setAttackNodeIds]   = useState([]);
  const [activeNodeId,    setActiveNodeId]    = useState(null);
  const [clearedNodeIds,  setClearedNodeIds]  = useState([]);
  const [simResults,      setSimResults]      = useState([]);
  const [selectedResult,  setSelectedResult]  = useState(null);
  const [activeScLabel,   setActiveScLabel]   = useState(null);

  // Called by AttackSimulator when a step advances
  const handleHighlight = useCallback((nodeIds, mode) => {
    setAttackNodeIds(nodeIds);
    if (mode === "step") {
      setActiveNodeId(nodeIds[nodeIds.length - 1] || null);
    } else {
      setActiveNodeId(null);
    }
  }, []);

  const handleClear = useCallback(() => {
    setAttackNodeIds([]);
    setActiveNodeId(null);
    setClearedNodeIds([]);
  }, []);

  const handleResults = useCallback((results, label) => {
    setSimResults(results);
    setSelectedResult(null);
    setActiveScLabel(label);
    handleClear();
  }, [handleClear]);

  const handleSelectResult = useCallback((result) => {
    setSelectedResult(result);
    if (result) {
      const ids = result.path.map((s) => s.id);
      setAttackNodeIds(ids);
      setActiveNodeId(null);
      // Compute cleared nodes from remediation engine
      import("./RemediationEngine").then(({ computeDeviceClearance, buildRecommendations }) => {
        import("./AttackPathEngine").then(({ buildGraph }) => {
          import("./data/topology.json", { assert: { type: "json" } }).then(({ default: topo }) => {
            const graph = buildGraph(topo);
            const clearance = computeDeviceClearance(graph, result);
            setClearedNodeIds(clearance.clearedDevices.map((d) => d.id));
          });
        });
      });
    }
  }, []);

  const PANEL_W = 310;

  return (
    <div style={{
      width: "100vw", height: "100vh",
      display: "flex", flexDirection: "column",
      background: "#020812",
      overflow: "hidden",
      fontFamily: "Exo 2, sans-serif",
    }}>
      <TopBar
        nodeCount={topology.nodes.length}
        edgeCount={topology.connections.length}
        activeSc={activeScLabel}
      />

      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>

        {/* LEFT: Attack Simulator */}
        <div style={{
          width: PANEL_W, flexShrink: 0,
          background: "rgba(0,8,20,.98)",
          borderRight: "1px solid rgba(0,229,255,.12)",
          boxShadow: "2px 0 20px rgba(0,0,0,.8)",
          overflow: "hidden", display: "flex", flexDirection: "column",
        }}>
          <AttackSimulator
            onHighlight={handleHighlight}
            onClear={handleClear}
            onResults={handleResults}
            onSelectResult={handleSelectResult}
          />
        </div>

        {/* CENTRE: 3D Scene */}
        <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
          <Scene3D
            attackNodeIds={attackNodeIds}
            activeNodeId={activeNodeId}
            clearedNodeIds={clearedNodeIds}
          />
        </div>

        {/* RIGHT: Remediation Panel */}
        <div style={{
          width: PANEL_W, flexShrink: 0,
          background: "rgba(0,8,20,.98)",
          borderLeft: "1px solid rgba(0,229,255,.12)",
          boxShadow: "-2px 0 20px rgba(0,0,0,.8)",
          overflow: "hidden", display: "flex", flexDirection: "column",
        }}>
          <RemediationPanel
            selectedResult={selectedResult}
            allResults={simResults}
          />
        </div>

      </div>

      <StatusBar pathNodeIds={attackNodeIds} activeSc={activeScLabel} />
    </div>
  );
}