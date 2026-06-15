/**
 * AttackSimulator.jsx
 *
 * Real-time attack path simulation panel that integrates with the
 * existing Cytoscape IEC 62443 / Purdue topology view.
 *
 * Features:
 *  - 6 attack scenarios (IEC 62443 aligned)
 *  - Animated path highlighting on Cytoscape canvas
 *  - Step-by-step path traversal with auto-advance
 *  - Risk scoring + MITRE ATT&CK for ICS mapping
 *  - Zone & Purdue level impact analysis
 *  - Findings panel with severity badges
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { SCENARIOS, buildGraph } from "./AttackPathEngine";
import topology from "./data/topology.json";

// ── Colours ──────────────────────────────────────────────────
const SEV_COLOR = {
  CRITICAL: "#ff3355",
  HIGH:     "#ff8800",
  MEDIUM:   "#ffe600",
  LOW:      "#00ff88",
};

const PURDUE_BG = {
  "L5 Enterprise":      "rgba(217,226,243,.18)",
  "L4 Business":        "rgba(207,226,243,.18)",
  "L3.5 Security":      "rgba(255,229,153,.18)",
  "L3.5 IDMZ":         "rgba(255,180,100,.18)",
  "L3 Operations":      "rgba(189,215,238,.18)",
  "L2 Telecom":         "rgba(162,196,201,.18)",
  "L2 Interlocking":    "rgba(244,204,204,.25)",
  "L1 Telecom":         "rgba(200,220,255,.18)",
  "L1 Interlocking":    "rgba(217,234,211,.18)",
  "L0 Field":           "rgba(182,215,168,.18)",
  "Onboard":            "rgba(217,179,255,.18)",
};

// ── Singleton graph (built once) ────────────────────────────
let _graph = null;
function getGraph() {
  if (!_graph) _graph = buildGraph(topology);
  return _graph;
}

// ─────────────────────────────────────────────────────────────
// SEVERITY BADGE
// ─────────────────────────────────────────────────────────────
function SeverityBadge({ sev }) {
  const col = SEV_COLOR[sev] || "#888";
  return (
    <span style={{
      display: "inline-block",
      padding: "1px 8px",
      borderRadius: 2,
      fontSize: 10,
      fontFamily: "Share Tech Mono, monospace",
      border: `1px solid ${col}`,
      background: `${col}22`,
      color: col,
      letterSpacing: 1,
    }}>
      {sev}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────
// PATH STEP CARD
// ─────────────────────────────────────────────────────────────
function PathStepCard({ step, index, total, isActive }) {
  const purdueColor = PURDUE_BG[step.purdue] || "rgba(255,255,255,.06)";
  const silColor = step.sil?.includes("SIL4") ? "#ff3355"
                 : step.sil?.includes("SIL3") ? "#ff8800"
                 : "#00e5ff";

  return (
    <div style={{
      display: "flex",
      gap: 10,
      padding: "10px 12px",
      marginBottom: 6,
      borderRadius: 4,
      background: isActive ? "rgba(0,229,255,.1)" : "rgba(0,8,20,.6)",
      border: isActive
        ? "1px solid rgba(0,229,255,.5)"
        : "1px solid rgba(0,229,255,.1)",
      transition: "all .3s",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Purdue colour strip */}
      <div style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
        background: purdueColor.includes("rgba") ? silColor : "#555",
      }}/>

      {/* Step number */}
      <div style={{
        minWidth: 22, height: 22, borderRadius: "50%",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 9, fontWeight: 700, flexShrink: 0,
        background: isActive ? "rgba(0,229,255,.2)" : "rgba(255,255,255,.06)",
        border: `1px solid ${isActive ? "#00e5ff" : "#444"}`,
        color: isActive ? "#00e5ff" : "#888",
        fontFamily: "Share Tech Mono, monospace",
        marginLeft: 6,
      }}>
        {index + 1}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: 12, color: isActive ? "#fff" : "rgba(200,230,255,.85)",
          fontWeight: isActive ? 600 : 400,
          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}>
          {step.label}
        </div>
        <div style={{ fontSize: 10, fontFamily: "Share Tech Mono, monospace", marginTop: 2 }}>
          <span style={{ color: "rgba(0,229,255,.6)" }}>{step.purdue}</span>
          {" · "}
          <span style={{ color: "rgba(200,230,255,.5)" }}>{step.zone}</span>
          {step.sil && (
            <span style={{ color: silColor, marginLeft: 6 }}>{step.sil}</span>
          )}
        </div>
        {step.safety && (
          <div style={{
            fontSize: 9, color: "#ff3355", marginTop: 2,
            fontFamily: "Share Tech Mono, monospace",
          }}>
            ⚠ SAFETY CRITICAL
          </div>
        )}
      </div>

      {index < total - 1 && (
        <div style={{
          position: "absolute", right: 10, top: "50%",
          transform: "translateY(-50%)",
          fontSize: 14, color: "rgba(255,51,85,.7)",
        }}>
          →
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// RISK GAUGE
// ─────────────────────────────────────────────────────────────
function RiskGauge({ score, severity }) {
  const pct   = Math.min(100, (score / 200) * 100);
  const color = SEV_COLOR[severity] || "#888";

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{
        display: "flex", justifyContent: "space-between", marginBottom: 4,
        fontFamily: "Share Tech Mono, monospace",
      }}>
        <span style={{ fontSize: 10, color: "rgba(200,230,255,.6)" }}>RISK SCORE</span>
        <span style={{ fontSize: 14, color, fontWeight: 700 }}>{score}</span>
      </div>
      <div style={{
        height: 6, background: "rgba(255,255,255,.08)", borderRadius: 3, overflow: "hidden",
      }}>
        <div style={{
          height: "100%", width: `${pct}%`,
          background: `linear-gradient(90deg, ${color}88, ${color})`,
          borderRadius: 3, transition: "width .8s ease",
          boxShadow: `0 0 8px ${color}`,
        }}/>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────────
export default function AttackSimulator({ cyRef, onHighlight, onClear, onResults, onSelectResult }) {
  const graph = getGraph();

  const [activeScenario,  setActiveScenario]  = useState(null);
  const [results,         setResults]         = useState([]);
  const [selectedResult,  setSelectedResult]  = useState(null);
  const [activeStep,      setActiveStep]      = useState(-1);
  const [isPlaying,       setIsPlaying]       = useState(false);
  const [showFindings,    setShowFindings]    = useState(true);
  const [showMitre,       setShowMitre]       = useState(false);
  const [tab,             setTab]             = useState("paths");   // paths | findings

  const intervalRef = useRef(null);

  // ── Run scenario ──────────────────────────────────────────
  const runScenario = useCallback((scenario) => {
    stopPlayback();
    onClear?.();
    setActiveScenario(scenario.id);
    setSelectedResult(null);
    setActiveStep(-1);
    setTab("paths");

    const raw = scenario.run(graph).slice(0, 10);
    setResults(raw);
    onResults?.(raw, scenario.label);
  }, [graph, onClear]);

  // ── Select a result path ──────────────────────────────────
  const selectResult = useCallback((result) => {
    stopPlayback();
    setSelectedResult(result);
    setActiveStep(-1);
    // highlight all nodes of path
    const ids = result.path.map((s) => s.id);
    onHighlight?.(ids, "all");
    onSelectResult?.(result);
  }, [onHighlight]);

  // ── Playback ──────────────────────────────────────────────
  function startPlayback() {
    if (!selectedResult) return;
    setIsPlaying(true);
    setActiveStep(0);
  }

  function stopPlayback() {
    clearInterval(intervalRef.current);
    setIsPlaying(false);
    setActiveStep(-1);
  }

  // Auto-advance active step
  useEffect(() => {
    if (!isPlaying || !selectedResult) return;

    intervalRef.current = setInterval(() => {
      setActiveStep((prev) => {
        const next = prev + 1;
        if (next >= selectedResult.path.length) {
          clearInterval(intervalRef.current);
          setIsPlaying(false);
          return prev;
        }
        // highlight up to current step
        const ids = selectedResult.path.slice(0, next + 1).map((s) => s.id);
        onHighlight?.(ids, "step");
        return next;
      });
    }, 900);

    return () => clearInterval(intervalRef.current);
  }, [isPlaying, selectedResult, onHighlight]);

  // ── Cleanup on unmount ────────────────────────────────────
  useEffect(() => () => clearInterval(intervalRef.current), []);

  // ── Styles ───────────────────────────────────────────────
  const S = {
    root: {
      height: "100%",
      display: "flex",
      flexDirection: "column",
      fontFamily: "Exo 2, sans-serif",
      color: "rgba(200,230,255,.9)",
    },
    section: {
      padding: "10px 14px",
      borderBottom: "1px solid rgba(0,229,255,.1)",
    },
    sectionTitle: {
      fontFamily: "Orbitron, sans-serif",
      fontSize: 9,
      letterSpacing: 3,
      color: "rgba(0,229,255,.5)",
      textTransform: "uppercase",
      marginBottom: 8,
    },
    scenarioBtn: (active, color) => ({
      display: "flex",
      alignItems: "center",
      gap: 8,
      width: "100%",
      padding: "8px 10px",
      marginBottom: 4,
      border: `1px solid ${active ? color : "rgba(0,229,255,.15)"}`,
      background: active ? `${color}18` : "rgba(0,8,20,.5)",
      borderRadius: 3,
      cursor: "pointer",
      transition: "all .2s",
      textAlign: "left",
      color: active ? color : "rgba(200,230,255,.7)",
    }),
    tabBar: {
      display: "flex",
      borderBottom: "1px solid rgba(0,229,255,.15)",
    },
    tab: (active) => ({
      flex: 1,
      padding: "8px 4px",
      textAlign: "center",
      fontSize: 10,
      fontFamily: "Share Tech Mono, monospace",
      letterSpacing: 1,
      cursor: "pointer",
      color: active ? "#00e5ff" : "rgba(200,230,255,.4)",
      borderBottom: active ? "2px solid #00e5ff" : "2px solid transparent",
      transition: "all .15s",
    }),
    scrollArea: {
      flex: 1,
      overflowY: "auto",
      padding: "10px 12px",
    },
    resultCard: (active) => ({
      padding: "10px 12px",
      marginBottom: 6,
      borderRadius: 4,
      border: `1px solid ${active ? "rgba(255,51,85,.5)" : "rgba(0,229,255,.12)"}`,
      background: active ? "rgba(255,51,85,.07)" : "rgba(0,8,20,.5)",
      cursor: "pointer",
      transition: "all .2s",
    }),
    ctrlBtn: (color, disabled) => ({
      flex: 1,
      padding: "8px 10px",
      border: `1px solid ${disabled ? "rgba(255,255,255,.1)" : color}`,
      background: disabled ? "rgba(255,255,255,.03)" : `${color}18`,
      color: disabled ? "rgba(255,255,255,.25)" : color,
      borderRadius: 3,
      cursor: disabled ? "not-allowed" : "pointer",
      fontFamily: "Share Tech Mono, monospace",
      fontSize: 10,
      letterSpacing: 1,
      transition: "all .15s",
    }),
    badge: (color) => ({
      display: "inline-block",
      padding: "1px 7px",
      borderRadius: 2,
      fontSize: 9,
      fontFamily: "Share Tech Mono, monospace",
      border: `1px solid ${color}55`,
      background: `${color}15`,
      color,
      marginBottom: 3,
    }),
  };

  const activeSc = SCENARIOS.find((s) => s.id === activeScenario);

  // ─────────────────────────────────────────────────────────
  return (
    <div style={S.root}>

      {/* ── HEADER ───────────────────────────────────────── */}
      <div style={{
        padding: "12px 14px 10px",
        borderBottom: "1px solid rgba(0,229,255,.15)",
        background: "rgba(255,51,85,.04)",
      }}>
        <div style={{
          fontFamily: "Orbitron, sans-serif",
          fontSize: 11,
          color: "#ff3355",
          letterSpacing: 3,
          marginBottom: 3,
        }}>
          ⚡ ATTACK PATH SIMULATOR
        </div>
        <div style={{ fontSize: 10, color: "rgba(200,230,255,.5)", fontFamily: "Share Tech Mono, monospace" }}>
          IEC 62443 · Purdue Model · MITRE ATT&CK for ICS
        </div>
      </div>

      {/* ── SCENARIO SELECTOR ────────────────────────────── */}
      <div style={S.section}>
        <div style={S.sectionTitle}>Attack Scenarios</div>
        {SCENARIOS.map((sc) => (
          <button
            key={sc.id}
            style={S.scenarioBtn(activeScenario === sc.id, sc.color)}
            onClick={() => runScenario(sc)}
          >
            <span style={{ fontSize: 14 }}>{sc.icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 600 }}>{sc.label}</div>
              <div style={{
                fontSize: 9,
                color: activeScenario === sc.id ? `${sc.color}cc` : "rgba(200,230,255,.35)",
                fontFamily: "Share Tech Mono, monospace",
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}>
                {sc.mitre_tactic}
              </div>
            </div>
            {activeScenario === sc.id && (
              <span style={{ fontSize: 8, color: sc.color }}>●</span>
            )}
          </button>
        ))}
      </div>

      {/* ── CONTENT AREA ─────────────────────────────────── */}
      {results.length === 0 && !activeScenario && (
        <div style={{
          flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
          flexDirection: "column", gap: 8, padding: 20,
        }}>
          <div style={{ fontSize: 28 }}>🛡</div>
          <div style={{
            fontFamily: "Orbitron, sans-serif", fontSize: 10, color: "rgba(0,229,255,.4)",
            letterSpacing: 2, textAlign: "center",
          }}>
            SELECT AN ATTACK SCENARIO<br/>TO BEGIN SIMULATION
          </div>
          <div style={{
            fontSize: 10, color: "rgba(200,230,255,.3)", textAlign: "center",
            fontFamily: "Share Tech Mono, monospace", marginTop: 4,
          }}>
            Paths computed on live topology.json<br/>
            aligned with IEC 62443 zone model
          </div>
        </div>
      )}

      {(results.length > 0 || selectedResult) && (
        <>
          {/* Tabs */}
          <div style={S.tabBar}>
            <div style={S.tab(tab === "paths")}   onClick={() => setTab("paths")}>PATHS</div>
            <div style={S.tab(tab === "steps")}   onClick={() => setTab("steps")}>STEPS</div>
            <div style={S.tab(tab === "findings")} onClick={() => setTab("findings")}>FINDINGS</div>
          </div>

          {/* ── PATHS TAB ──────────────────────────────── */}
          {tab === "paths" && (
            <div style={S.scrollArea}>
              <div style={{
                fontSize: 10,
                fontFamily: "Share Tech Mono, monospace",
                color: "rgba(200,230,255,.4)",
                marginBottom: 8,
              }}>
                {results.length} path{results.length !== 1 ? "s" : ""} found
                {activeSc && <span style={{ color: activeSc.color }}> · {activeSc.label}</span>}
              </div>

              {results.map((r, i) => {
                const sev   = r.risk?.severity || "LOW";
                const col   = SEV_COLOR[sev];
                const isSel = selectedResult === r;
                return (
                  <div
                    key={i}
                    style={S.resultCard(isSel)}
                    onClick={() => selectResult(r)}
                  >
                    {/* Path header */}
                    <div style={{
                      display: "flex", justifyContent: "space-between",
                      alignItems: "center", marginBottom: 6,
                    }}>
                      <div style={{
                        fontSize: 10, fontFamily: "Share Tech Mono, monospace",
                        color: "rgba(200,230,255,.5)",
                      }}>
                        PATH {i + 1} · {r.hops} HOP{r.hops !== 1 ? "S" : ""}
                      </div>
                      <SeverityBadge sev={sev} />
                    </div>

                    {/* Mini path */}
                    <div style={{
                      fontSize: 10, color: "rgba(200,230,255,.75)",
                      marginBottom: 6, lineHeight: 1.5,
                    }}>
                      <span style={{ color: "#ff3355" }}>
                        {r.path[0]?.label}
                      </span>
                      <span style={{ color: "rgba(255,255,255,.3)", margin: "0 4px" }}>→···→</span>
                      <span style={{ color: col }}>
                        {r.path[r.path.length - 1]?.label}
                      </span>
                    </div>

                    {/* Risk bar */}
                    <div style={{
                      display: "flex", gap: 6, alignItems: "center",
                    }}>
                      <div style={{
                        flex: 1, height: 4,
                        background: "rgba(255,255,255,.06)", borderRadius: 2, overflow: "hidden",
                      }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(100, ((r.risk?.risk_score || 0) / 200) * 100)}%`,
                          background: `linear-gradient(90deg, ${col}88, ${col})`,
                          borderRadius: 2,
                        }}/>
                      </div>
                      <div style={{
                        fontFamily: "Share Tech Mono, monospace",
                        fontSize: 10, color: col, minWidth: 28,
                      }}>
                        {r.risk?.risk_score}
                      </div>
                    </div>

                    {/* Zone badges */}
                    <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 3 }}>
                      {(r.risk?.zones || []).slice(0, 4).map((z) => (
                        <span key={z} style={S.badge("rgba(0,229,255,.7)")}>
                          {z}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── STEPS TAB ──────────────────────────────── */}
          {tab === "steps" && (
            <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
              {!selectedResult ? (
                <div style={{
                  flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
                  flexDirection: "column", gap: 8, padding: 20, color: "rgba(200,230,255,.4)",
                  fontSize: 11, fontFamily: "Share Tech Mono, monospace", textAlign: "center",
                }}>
                  ← Select a path first
                </div>
              ) : (
                <>
                  {/* Controls */}
                  <div style={{
                    padding: "8px 12px",
                    borderBottom: "1px solid rgba(0,229,255,.1)",
                  }}>
                    <RiskGauge
                      score={selectedResult.risk?.risk_score || 0}
                      severity={selectedResult.risk?.severity || "LOW"}
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        style={S.ctrlBtn("#00e5ff", isPlaying)}
                        onClick={startPlayback}
                        disabled={isPlaying}
                      >
                        ▶ SIMULATE
                      </button>
                      <button
                        style={S.ctrlBtn("#ff3355", !isPlaying)}
                        onClick={stopPlayback}
                        disabled={!isPlaying}
                      >
                        ■ STOP
                      </button>
                      <button
                        style={S.ctrlBtn("rgba(200,230,255,.5)", false)}
                        onClick={() => { onClear?.(); setActiveStep(-1); setIsPlaying(false); }}
                      >
                        ↺ RESET
                      </button>
                    </div>
                  </div>

                  {/* Steps scroll */}
                  <div style={S.scrollArea}>
                    <div style={{
                      fontSize: 10,
                      fontFamily: "Share Tech Mono, monospace",
                      color: "rgba(200,230,255,.4)",
                      marginBottom: 8,
                    }}>
                      {selectedResult.hops} hop attack chain
                      {isPlaying && (
                        <span style={{ color: "#ff3355", marginLeft: 8, animation: "blink 1s step-end infinite" }}>
                          ● LIVE
                        </span>
                      )}
                    </div>
                    {selectedResult.path.map((step, i) => (
                      <PathStepCard
                        key={i}
                        step={step}
                        index={i}
                        total={selectedResult.path.length}
                        isActive={isPlaying ? i === activeStep : i <= activeStep}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── FINDINGS TAB ───────────────────────────── */}
          {tab === "findings" && (
            <div style={S.scrollArea}>
              {!selectedResult ? (
                <div style={{
                  padding: 20, color: "rgba(200,230,255,.4)",
                  fontSize: 11, fontFamily: "Share Tech Mono, monospace", textAlign: "center",
                }}>
                  ← Select a path to see findings
                </div>
              ) : (
                <>
                  {/* Findings */}
                  <div style={S.sectionTitle}>IEC 62443 Findings</div>
                  {(selectedResult.risk?.findings || []).map((f, i) => (
                    <div key={i} style={{
                      display: "flex", gap: 8, alignItems: "flex-start",
                      padding: "7px 0",
                      borderBottom: "1px solid rgba(0,229,255,.06)",
                    }}>
                      <span style={{ color: "#ff3355", flexShrink: 0, marginTop: 1 }}>⚠</span>
                      <span style={{ fontSize: 11, color: "rgba(200,230,255,.8)" }}>{f}</span>
                    </div>
                  ))}

                  {/* Zones traversed */}
                  <div style={{ ...S.sectionTitle, marginTop: 14 }}>
                    Zones Traversed ({(selectedResult.risk?.zones || []).length})
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 12 }}>
                    {(selectedResult.risk?.zones || []).map((z) => (
                      <span key={z} style={S.badge("#00e5ff")}>{z}</span>
                    ))}
                  </div>

                  {/* MITRE */}
                  <div style={{ ...S.sectionTitle, marginTop: 4 }}>
                    MITRE ATT&CK for ICS
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {(selectedResult.risk?.mitre || []).map((m, i) => (
                      <div key={i} style={{
                        padding: "5px 9px",
                        borderRadius: 2,
                        background: "rgba(170,68,255,.08)",
                        border: "1px solid rgba(170,68,255,.25)",
                        fontSize: 10,
                        fontFamily: "Share Tech Mono, monospace",
                        color: "#aa44ff",
                      }}>
                        {m}
                      </div>
                    ))}
                  </div>

                  {/* Path nodes */}
                  <div style={{ ...S.sectionTitle, marginTop: 14 }}>
                    Path Assets ({selectedResult.path.length})
                  </div>
                  {selectedResult.path.map((n, i) => (
                    <div key={i} style={{
                      display: "flex", justifyContent: "space-between",
                      padding: "4px 0",
                      borderBottom: "1px solid rgba(0,229,255,.06)",
                      fontSize: 10,
                      fontFamily: "Share Tech Mono, monospace",
                    }}>
                      <span style={{ color: "rgba(200,230,255,.75)" }}>{n.label}</span>
                      <div style={{ display: "flex", gap: 4 }}>
                        {n.sil && (
                          <span style={S.badge(
                            n.sil.includes("SIL4") ? "#ff3355" : "#ff8800"
                          )}>{n.sil}</span>
                        )}
                        {n.safety && (
                          <span style={S.badge("#ff3355")}>VITAL</span>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
