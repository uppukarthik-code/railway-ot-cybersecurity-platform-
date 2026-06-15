/**
 * RemediationPanel.jsx
 *
 * Shows:
 *  1. IEC 62443 control recommendations for the selected attack path
 *  2. Per-device "Before vs After" risk view — which devices are cleared,
 *     partially hardened, or still at risk
 *  3. Network-wide summary across all paths in the active scenario
 */

import { useMemo } from "react";
import {
  buildRecommendations,
  computeDeviceClearance,
  networkWideSummary,
  EFFORT_COLOR,
} from "./RemediationEngine";
import { buildGraph } from "./AttackPathEngine";
import topology from "./data/topology.json";

// ── Singleton graph ──────────────────────────────────────────
let _graph = null;
function getGraph() {
  if (!_graph) _graph = buildGraph(topology);
  return _graph;
}

// ─────────────────────────────────────────────────────────────
// MINI CIRCULAR GAUGE
// ─────────────────────────────────────────────────────────────
function CircleGauge({ pct, color, size = 56, label }) {
  const r   = (size - 6) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ * (pct / 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
      <svg width={size} height={size}>
        <circle
          cx={size / 2} cy={size / 2} r={r}
          fill="none" stroke="rgba(255,255,255,.07)" strokeWidth={5}
        />
        <circle
          cx={size / 2} cy={size / 2} r={r}
          fill="none" stroke={color} strokeWidth={5}
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dasharray 1s ease" }}
        />
        <text
          x={size / 2} y={size / 2 + 4}
          textAnchor="middle" fill={color}
          fontSize={11} fontFamily="Share Tech Mono, monospace" fontWeight={700}
        >
          {pct}%
        </text>
      </svg>
      {label && (
        <div style={{
          fontSize: 8, color: "rgba(200,230,255,.5)",
          fontFamily: "Share Tech Mono, monospace",
          letterSpacing: 1, textTransform: "uppercase",
        }}>
          {label}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// BEFORE / AFTER SCORE BAR
// ─────────────────────────────────────────────────────────────
function ScoreBar({ before, after, max = 200 }) {
  const pctBefore = Math.min(100, (before / max) * 100);
  const pctAfter  = Math.min(100, (after  / max) * 100);

  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3, fontSize: 9, fontFamily: "Share Tech Mono, monospace" }}>
        <span style={{ color: "rgba(200,230,255,.45)" }}>BEFORE</span>
        <span style={{ color: "rgba(200,230,255,.45)" }}>AFTER</span>
      </div>
      {/* Before bar */}
      <div style={{ height: 5, background: "rgba(255,255,255,.06)", borderRadius: 3, overflow: "hidden", marginBottom: 3 }}>
        <div style={{
          height: "100%", width: `${pctBefore}%`,
          background: "linear-gradient(90deg, #ff330088, #ff3355)",
          borderRadius: 3, transition: "width .8s ease",
        }}/>
      </div>
      {/* After bar */}
      <div style={{ height: 5, background: "rgba(255,255,255,.06)", borderRadius: 3, overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${pctAfter}%`,
          background: pctAfter === 0
            ? "transparent"
            : "linear-gradient(90deg, #00ff8888, #00ff88)",
          borderRadius: 3, transition: "width .8s ease",
        }}/>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3, fontSize: 10, fontFamily: "Share Tech Mono, monospace" }}>
        <span style={{ color: "#ff3355" }}>{before}</span>
        <span style={{ color: after === 0 ? "#00ff88" : "#ffe600" }}>{after}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// DEVICE ROW
// ─────────────────────────────────────────────────────────────
function DeviceRow({ device, showDetail }) {
  const statusColor = device.isCleared  ? "#00ff88"
                    : device.isPartial  ? "#ffe600"
                    : "#ff3355";

  const statusIcon  = device.isCleared  ? "✓"
                    : device.isPartial  ? "◑"
                    : "✗";

  const statusLabel = device.isCleared  ? "CLEARED"
                    : device.isPartial  ? "PARTIAL"
                    : "AT RISK";

  return (
    <div style={{
      padding: "8px 10px",
      marginBottom: 4,
      borderRadius: 3,
      background: device.isCleared
        ? "rgba(0,255,136,.05)"
        : device.isPartial
          ? "rgba(255,230,0,.04)"
          : "rgba(255,51,85,.05)",
      border: `1px solid ${statusColor}28`,
      transition: "all .2s",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {/* Status icon */}
        <div style={{
          width: 20, height: 20, borderRadius: "50%",
          display: "flex", alignItems: "center", justifyContent: "center",
          background: `${statusColor}18`,
          border: `1px solid ${statusColor}55`,
          color: statusColor,
          fontSize: 10, fontWeight: 700, flexShrink: 0,
          fontFamily: "Share Tech Mono, monospace",
        }}>
          {statusIcon}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 11, color: "rgba(200,230,255,.85)",
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
          }}>
            {device.label || device.id}
          </div>
          <div style={{
            fontSize: 9, color: "rgba(200,230,255,.4)",
            fontFamily: "Share Tech Mono, monospace",
          }}>
            {device.zone} · {device.purdue}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
          <span style={{
            fontSize: 8, letterSpacing: 1,
            color: statusColor,
            fontFamily: "Share Tech Mono, monospace",
          }}>
            {statusLabel}
          </span>
          {device.pctReduction > 0 && (
            <span style={{
              fontSize: 9, color: "#00ff88",
              fontFamily: "Share Tech Mono, monospace",
            }}>
              ↓ {device.pctReduction}%
            </span>
          )}
        </div>
      </div>

      {/* Cleared findings */}
      {showDetail && device.cleared?.length > 0 && (
        <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid rgba(0,229,255,.08)" }}>
          {device.cleared.map((c, i) => (
            <div key={i} style={{
              fontSize: 9, color: "#00ff88",
              fontFamily: "Share Tech Mono, monospace",
              display: "flex", alignItems: "center", gap: 4, marginBottom: 2,
            }}>
              <span>✓</span><span>{c}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// RECOMMENDATION CARD
// ─────────────────────────────────────────────────────────────
function RecommendationCard({ rec }) {
  const effortColor = EFFORT_COLOR[rec.effort] || "#888";

  return (
    <div style={{
      padding: "11px 12px",
      marginBottom: 7,
      borderRadius: 4,
      background: "rgba(0,8,20,.6)",
      border: "1px solid rgba(0,229,255,.12)",
      borderLeft: `3px solid ${effortColor}`,
    }}>
      {/* Header row */}
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
        <div style={{
          fontSize: 9, fontFamily: "Share Tech Mono, monospace",
          color: "#aa44ff", letterSpacing: 1,
        }}>
          {rec.id}
        </div>
        <span style={{
          fontSize: 8, padding: "1px 6px", borderRadius: 2,
          border: `1px solid ${effortColor}55`,
          background: `${effortColor}15`,
          color: effortColor,
          fontFamily: "Share Tech Mono, monospace",
          letterSpacing: 1,
        }}>
          {rec.effort}
        </span>
      </div>

      {/* Title */}
      <div style={{
        fontSize: 12, color: "rgba(200,230,255,.9)",
        fontWeight: 600, marginBottom: 4,
      }}>
        {rec.title}
      </div>

      {/* Action */}
      <div style={{
        fontSize: 10, color: "rgba(200,230,255,.65)",
        lineHeight: 1.6, marginBottom: 5,
      }}>
        {rec.action}
      </div>

      {/* Finding + reduction */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        fontSize: 9, fontFamily: "Share Tech Mono, monospace",
      }}>
        <span style={{ color: "rgba(200,230,255,.35)" }}>↳ {rec.finding}</span>
        <span style={{ color: "#00ff88" }}>−{rec.riskReduction} pts</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN PANEL
// ─────────────────────────────────────────────────────────────
export default function RemediationPanel({ selectedResult, allResults }) {
  const graph = getGraph();

  // Compute remediation for selected path
  const pathRem = useMemo(() => {
    if (!selectedResult) return null;
    return {
      ...buildRecommendations(selectedResult),
      clearance: computeDeviceClearance(graph, selectedResult),
    };
  }, [selectedResult]);

  // Network-wide summary across all results
  const networkSummary = useMemo(() => {
    if (!allResults?.length) return null;
    return networkWideSummary(graph, allResults);
  }, [allResults]);

  const S = {
    root: {
      height: "100%",
      display: "flex",
      flexDirection: "column",
      fontFamily: "Exo 2, sans-serif",
      color: "rgba(200,230,255,.9)",
    },
    header: {
      padding: "12px 14px 10px",
      borderBottom: "1px solid rgba(0,255,136,.15)",
      background: "rgba(0,255,136,.03)",
    },
    sectionTitle: {
      fontFamily: "Orbitron, sans-serif",
      fontSize: 9,
      letterSpacing: 3,
      color: "rgba(0,229,255,.5)",
      textTransform: "uppercase",
      marginBottom: 8,
      marginTop: 2,
    },
    scrollArea: {
      flex: 1,
      overflowY: "auto",
      padding: "12px 12px",
    },
    emptyState: {
      flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
      flexDirection: "column", gap: 10, padding: 24,
    },
  };

  return (
    <div style={S.root}>

      {/* ── HEADER ──────────────────────────────────────── */}
      <div style={S.header}>
        <div style={{
          fontFamily: "Orbitron, sans-serif",
          fontSize: 11, color: "#00ff88", letterSpacing: 3, marginBottom: 3,
        }}>
          ✓ REMEDIATION & CLEARANCE
        </div>
        <div style={{
          fontSize: 10, color: "rgba(200,230,255,.5)",
          fontFamily: "Share Tech Mono, monospace",
        }}>
          IEC 62443 Controls · Post-Remediation Device Status
        </div>
      </div>

      {/* ── EMPTY STATE ─────────────────────────────────── */}
      {!selectedResult && !networkSummary && (
        <div style={S.emptyState}>
          <div style={{ fontSize: 28 }}>🛡️</div>
          <div style={{
            fontFamily: "Orbitron, sans-serif", fontSize: 10,
            color: "rgba(0,255,136,.4)", letterSpacing: 2, textAlign: "center",
          }}>
            RUN A SCENARIO AND<br/>SELECT A PATH TO SEE<br/>REMEDIATION PLAN
          </div>
        </div>
      )}

      {/* ── CONTENT ─────────────────────────────────────── */}
      {(pathRem || networkSummary) && (
        <div style={S.scrollArea}>

          {/* ── PATH-LEVEL REMEDIATION ─────────────────── */}
          {pathRem && (
            <>
              {/* Score delta */}
              <div style={S.sectionTitle}>Path Risk Reduction</div>
              <div style={{
                display: "flex", gap: 12, alignItems: "center",
                padding: "12px",
                background: "rgba(0,8,20,.6)",
                border: "1px solid rgba(0,255,136,.15)",
                borderRadius: 4,
                marginBottom: 14,
              }}>
                <CircleGauge
                  pct={pathRem.clearance?.pctReduction || 0}
                  color="#00ff88"
                  label="REDUCED"
                />
                <div style={{ flex: 1 }}>
                  <ScoreBar
                    before={pathRem.before}
                    after={pathRem.after}
                  />
                  <div style={{
                    fontSize: 10, color: "rgba(200,230,255,.5)",
                    fontFamily: "Share Tech Mono, monospace",
                  }}>
                    {pathRem.recs.length} control{pathRem.recs.length !== 1 ? "s" : ""} applied
                    {" · "}
                    <span style={{ color: "#00ff88" }}>
                      −{pathRem.reduction} pts saved
                    </span>
                  </div>
                </div>
              </div>

              {/* Device clearance for selected path */}
              {pathRem.clearance && (
                <>
                  {/* Cleared devices */}
                  {pathRem.clearance.clearedDevices.length > 0 && (
                    <>
                      <div style={S.sectionTitle}>
                        ✓ Devices Cleared ({pathRem.clearance.clearedDevices.length})
                      </div>
                      {pathRem.clearance.clearedDevices.map((d) => (
                        <DeviceRow key={d.id} device={d} showDetail />
                      ))}
                    </>
                  )}

                  {/* Partial */}
                  {pathRem.clearance.partialDevices.length > 0 && (
                    <>
                      <div style={{ ...S.sectionTitle, marginTop: 10 }}>
                        ◑ Partially Hardened ({pathRem.clearance.partialDevices.length})
                      </div>
                      {pathRem.clearance.partialDevices.map((d) => (
                        <DeviceRow key={d.id} device={d} showDetail />
                      ))}
                    </>
                  )}

                  {/* Still at risk */}
                  {pathRem.clearance.unchangedDevices.length > 0 && (
                    <>
                      <div style={{ ...S.sectionTitle, marginTop: 10 }}>
                        ✗ Still At Risk ({pathRem.clearance.unchangedDevices.length})
                      </div>
                      {pathRem.clearance.unchangedDevices.map((d) => (
                        <DeviceRow key={d.id} device={d} showDetail={false} />
                      ))}
                    </>
                  )}
                </>
              )}

              {/* IEC 62443 Controls */}
              <div style={{ ...S.sectionTitle, marginTop: 14 }}>
                IEC 62443 Recommended Controls
              </div>
              {pathRem.recs.map((rec, i) => (
                <RecommendationCard key={i} rec={rec} />
              ))}
            </>
          )}

          {/* ── NETWORK-WIDE SUMMARY ───────────────────── */}
          {networkSummary && (
            <>
              <div style={{
                height: 1,
                background: "rgba(0,229,255,.1)",
                margin: "18px 0 14px",
              }}/>

              <div style={S.sectionTitle}>
                Network-Wide Clearance (All Paths)
              </div>

              {/* Gauges row */}
              <div style={{
                display: "flex", gap: 8, justifyContent: "space-around",
                padding: "14px 8px",
                background: "rgba(0,8,20,.6)",
                border: "1px solid rgba(0,229,255,.1)",
                borderRadius: 4,
                marginBottom: 12,
              }}>
                <CircleGauge
                  pct={networkSummary.clearedDevices.length > 0
                    ? Math.round((networkSummary.clearedDevices.length / networkSummary.allDevices.length) * 100)
                    : 0}
                  color="#00ff88"
                  label="CLEARED"
                />
                <CircleGauge
                  pct={networkSummary.partialDevices.length > 0
                    ? Math.round((networkSummary.partialDevices.length / networkSummary.allDevices.length) * 100)
                    : 0}
                  color="#ffe600"
                  label="PARTIAL"
                />
                <CircleGauge
                  pct={networkSummary.unchangedDevices.length > 0
                    ? Math.round((networkSummary.unchangedDevices.length / networkSummary.allDevices.length) * 100)
                    : 0}
                  color="#ff3355"
                  label="AT RISK"
                />
              </div>

              {/* Network score bar */}
              <ScoreBar
                before={networkSummary.totalBefore}
                after={networkSummary.totalAfter}
                max={Math.max(networkSummary.totalBefore, 1)}
              />

              {/* Legend counts */}
              <div style={{
                display: "flex", gap: 8, marginBottom: 14,
                fontSize: 10, fontFamily: "Share Tech Mono, monospace",
              }}>
                <div style={{ flex: 1, textAlign: "center", color: "#00ff88" }}>
                  {networkSummary.clearedDevices.length} cleared
                </div>
                <div style={{ flex: 1, textAlign: "center", color: "#ffe600" }}>
                  {networkSummary.partialDevices.length} partial
                </div>
                <div style={{ flex: 1, textAlign: "center", color: "#ff3355" }}>
                  {networkSummary.unchangedDevices.length} at risk
                </div>
              </div>

              {/* Cleared devices list */}
              {networkSummary.clearedDevices.length > 0 && (
                <>
                  <div style={S.sectionTitle}>Devices Now Risk-Free</div>
                  {networkSummary.clearedDevices.map((d) => (
                    <DeviceRow key={d.id} device={d} showDetail />
                  ))}
                </>
              )}

              {/* Partial */}
              {networkSummary.partialDevices.length > 0 && (
                <>
                  <div style={{ ...S.sectionTitle, marginTop: 10 }}>
                    Partially Hardened Devices
                  </div>
                  {networkSummary.partialDevices.map((d) => (
                    <DeviceRow key={d.id} device={d} showDetail />
                  ))}
                </>
              )}

              {/* Still at risk */}
              {networkSummary.unchangedDevices.length > 0 && (
                <>
                  <div style={{ ...S.sectionTitle, marginTop: 10 }}>
                    Devices Still Requiring Attention
                  </div>
                  {networkSummary.unchangedDevices.map((d) => (
                    <DeviceRow key={d.id} device={d} showDetail={false} />
                  ))}
                </>
              )}
            </>
          )}

          {/* Bottom spacer */}
          <div style={{ height: 20 }} />
        </div>
      )}
    </div>
  );
}
