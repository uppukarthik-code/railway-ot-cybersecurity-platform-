/**
 * Scene3D.jsx
 *
 * Full 3D topology viewer built with React Three Fiber + Drei.
 *
 * Features:
 *  - Purdue Model horizontal slabs (stacked layers in Z)
 *  - Unique 3D geometry per asset type (server box, firewall shield,
 *    radio antenna, PLC cylinder, SIL4 diamond, etc.)
 *  - Glowing edges between nodes (line segments)
 *  - Animated attack path particles flying along path edges
 *  - Click to inspect any asset → details panel
 *  - OrbitControls + custom +/- zoom + WASD pan buttons
 *  - Camera home/reset button
 *  - Bloom + ambient + directional lighting
 */

import {
  useRef, useState, useEffect, useMemo, useCallback, Suspense,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls, Text, Html, Line, Sphere, Box,
  Cylinder, Cone, Torus, Octahedron, Icosahedron,
  Environment, Float, Billboard,
} from "@react-three/drei";
import * as THREE from "three";
import topology from "./data/topology.json";
import { PURDUE_ORDER } from "./AttackPathEngine";

// ── Purdue layer config ──────────────────────────────────────
const LAYERS = [
  { key: "L5 Enterprise",      z:  14,  color: "#1a3a5c", label: "L5 Enterprise IT"      },
  { key: "L4 Business",        z:  10,  color: "#1a3a4a", label: "L4 Business Systems"   },
  { key: "L3.5 Security",      z:   6,  color: "#2a2a1a", label: "L3.5 Security / IDMZ"  },
  { key: "L3.5 IDMZ",          z:   6,  color: "#2a2a1a", label: "L3.5 Security / IDMZ"  },
  { key: "L3 Operations",      z:   2,  color: "#1a2a3a", label: "L3 Operations"          },
  { key: "L2 Telecom",         z:  -2,  color: "#1a3a2a", label: "L2 Telecom"             },
  { key: "L2 Station Control", z:  -2,  color: "#1a3a2a", label: "L2 Station Control"     },
  { key: "L2 Interlocking",    z:  -6,  color: "#3a1a1a", label: "L2 Interlocking"        },
  { key: "L1 Telecom",         z:  -9,  color: "#1a2a1a", label: "L1 Telecom"             },
  { key: "L1 Interlocking",    z: -11,  color: "#2a3a1a", label: "L1 Interlocking"        },
  { key: "L0 Field",           z: -14,  color: "#1a1a2a", label: "L0 Field / Onboard"     },
  { key: "Onboard",            z: -14,  color: "#1a1a2a", label: "L0 Field / Onboard"     },
];

const LAYER_MAP = {};
LAYERS.forEach((l) => { LAYER_MAP[l.key] = l; });

// ── Asset type → geometry + colour ──────────────────────────
const ASSET_STYLES = {
  enterprise_server:        { shape: "box",      color: "#4488cc", emissive: "#224466", scale: [1.2, 0.8, 1.2] },
  firewall:                 { shape: "octahedron", color: "#ff6622", emissive: "#882211", scale: [1,1,1] },
  vpn_gateway:              { shape: "cylinder", color: "#66aaff", emissive: "#223355", scale: [0.6, 1.4, 0.6] },
  jump_host:                { shape: "box",      color: "#8888cc", emissive: "#333366", scale: [0.9, 0.9, 0.9] },
  data_diode:               { shape: "cone",     color: "#ff8800", emissive: "#663300", scale: [0.8, 1.4, 0.8] },
  siem:                     { shape: "box",      color: "#ffe600", emissive: "#665500", scale: [1.3, 0.6, 1.3] },
  soc_server:               { shape: "box",      color: "#ffaa00", emissive: "#664400", scale: [1.1, 0.7, 1.1] },
  ids_sensor:               { shape: "sphere",   color: "#44ffcc", emissive: "#116655", scale: [0.7, 0.7, 0.7] },
  ips_sensor:               { shape: "sphere",   color: "#44ffaa", emissive: "#115544", scale: [0.7, 0.7, 0.7] },
  vulnerability_scanner:    { shape: "icosahedron", color: "#aaffcc", emissive: "#224433", scale: [0.65, 0.65, 0.65] },
  external_kms_server:      { shape: "torus",    color: "#aa44ff", emissive: "#441188", scale: [0.7, 0.7, 0.3] },
  tms:                      { shape: "box",      color: "#55aaff", emissive: "#224477", scale: [1.4, 0.7, 1.0] },
  nms:                      { shape: "box",      color: "#4499ee", emissive: "#113366", scale: [1.2, 0.6, 1.0] },
  operations_workstation:   { shape: "box",      color: "#88bbff", emissive: "#223355", scale: [0.9, 0.6, 0.9] },
  engineering_workstation:  { shape: "box",      color: "#ffcc44", emissive: "#664411", scale: [0.9, 0.6, 0.9] },
  mpls_router:              { shape: "cylinder", color: "#44ccff", emissive: "#115566", scale: [0.8, 0.8, 0.8] },
  telecom_gateway:          { shape: "cylinder", color: "#66ddff", emissive: "#225566", scale: [0.7, 1.1, 0.7] },
  railway_radio_base_station: { shape: "cone",  color: "#00ffcc", emissive: "#006644", scale: [0.8, 1.6, 0.8] },
  radio_gateway:            { shape: "cone",     color: "#00ee99", emissive: "#005533", scale: [0.7, 1.3, 0.7] },
  s_kavach:                 { shape: "diamond",  color: "#ff3355", emissive: "#aa0022", scale: [1.2, 1.2, 1.2] },
  l_kavach:                 { shape: "diamond",  color: "#ff5577", emissive: "#881133", scale: [1.1, 1.1, 1.1] },
  electronic_interlocking:  { shape: "diamond",  color: "#ff2244", emissive: "#990011", scale: [1.3, 1.3, 1.3] },
  object_controller:        { shape: "cylinder", color: "#ff6688", emissive: "#882244", scale: [0.6, 1.0, 0.6] },
  axle_counter_evaluator:   { shape: "box",      color: "#ffaa88", emissive: "#884422", scale: [0.8, 0.5, 0.8] },
  axle_counter_head:        { shape: "sphere",   color: "#ff9966", emissive: "#663322", scale: [0.5, 0.5, 0.5] },
  track_circuit:            { shape: "box",      color: "#ffcc88", emissive: "#885522", scale: [1.2, 0.3, 0.5] },
  point_machine_controller: { shape: "cylinder", color: "#ffaa55", emissive: "#775522", scale: [0.5, 0.8, 0.5] },
  signal_controller:        { shape: "cylinder", color: "#ffdd44", emissive: "#776611", scale: [0.5, 1.1, 0.5] },
  certificate_authority:    { shape: "torus",    color: "#ddaaff", emissive: "#553388", scale: [0.6, 0.6, 0.25] },
  pki_server:               { shape: "torus",    color: "#cc88ff", emissive: "#442277", scale: [0.6, 0.6, 0.25] },
  onboard_atp:              { shape: "diamond",  color: "#ff88aa", emissive: "#771133", scale: [0.9, 0.9, 0.9] },
};

const DEFAULT_STYLE = { shape: "box", color: "#556677", emissive: "#223344", scale: [1, 1, 1] };

function getStyle(type) { return ASSET_STYLES[type] || DEFAULT_STYLE; }

// ── Layout positions ─────────────────────────────────────────
function layoutNodes(nodes) {
  // Group by purdue level
  const groups = {};
  nodes.forEach((n) => {
    const key = n.purdue_level || "L0 Field";
    if (!groups[key]) groups[key] = [];
    groups[key].push(n);
  });

  const positions = {};
  Object.entries(groups).forEach(([key, grpNodes]) => {
    const layer = LAYER_MAP[key] || { z: 0 };
    const count = grpNodes.length;
    const cols  = Math.ceil(Math.sqrt(count * 2.5));
    grpNodes.forEach((n, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      positions[n.id] = [
        (col - cols / 2) * 3.8,
        0,
        layer.z,
      ];
      // Offset within layer by row
      positions[n.id][0] += (Math.random() - 0.5) * 0.3;
      positions[n.id][2] = layer.z + row * 0.2;
    });
  });
  return positions;
}

// ─────────────────────────────────────────────────────────────
// PURDUE SLAB (horizontal translucent plane per layer)
// ─────────────────────────────────────────────────────────────
function PurdueSlab({ layer, nodeCount }) {
  const w = Math.max(20, nodeCount * 3.5);
  return (
    <group position={[0, -0.55, layer.z]}>
      <mesh receiveShadow>
        <boxGeometry args={[w, 0.08, 3.2]} />
        <meshStandardMaterial
          color={layer.color}
          transparent opacity={0.45}
          emissive={layer.color}
          emissiveIntensity={0.15}
          roughness={0.8}
        />
      </mesh>
      {/* Glowing border */}
      <lineSegments>
        <edgesGeometry args={[new THREE.BoxGeometry(w, 0.08, 3.2)]} />
        <lineBasicMaterial color="#00e5ff" transparent opacity={0.25} />
      </lineSegments>
      {/* Layer label */}
      <Billboard position={[-w / 2 - 1.5, 0.3, 0]}>
        <Text
          fontSize={0.28}
          color="#00e5ff"
          anchorX="right"
          font="https://fonts.gstatic.com/s/sharetech/v22/7cHtv4Uyi5K0OeZ7bohU8H0JmA.woff"
          outlineColor="#000"
          outlineWidth={0.02}
        >
          {layer.label}
        </Text>
      </Billboard>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────
// 3D NODE MESH
// ─────────────────────────────────────────────────────────────
function NodeMesh({ style, isAttackPath, isActive, isCleared, isSelected, hovered }) {
  const meshRef = useRef();
  const { shape, color, emissive, scale } = style;

  const glowColor = isActive   ? "#ff3355"
                  : isCleared  ? "#00ff88"
                  : isAttackPath ? "#ff6688"
                  : isSelected ? "#00e5ff"
                  : hovered    ? "#88ddff"
                  : color;

  const emissiveI = isActive ? 1.2 : isCleared ? 0.7 : isAttackPath ? 0.5 : isSelected ? 0.4 : hovered ? 0.3 : 0.1;

  useFrame((_, dt) => {
    if (meshRef.current && (isActive || isAttackPath)) {
      meshRef.current.rotation.y += dt * (isActive ? 1.5 : 0.4);
    }
  });

  const mat = (
    <meshStandardMaterial
      color={glowColor}
      emissive={glowColor}
      emissiveIntensity={emissiveI}
      roughness={0.3}
      metalness={0.6}
      transparent
      opacity={isAttackPath && !isActive ? 0.85 : 1}
    />
  );

  const s = scale;

  if (shape === "box")
    return <mesh ref={meshRef} scale={s} castShadow><boxGeometry args={[1, 1, 1]} />{mat}</mesh>;
  if (shape === "sphere")
    return <mesh ref={meshRef} scale={s} castShadow><sphereGeometry args={[0.65, 16, 16]} />{mat}</mesh>;
  if (shape === "cylinder")
    return <mesh ref={meshRef} scale={s} castShadow><cylinderGeometry args={[0.5, 0.5, 1.2, 16]} />{mat}</mesh>;
  if (shape === "cone")
    return <mesh ref={meshRef} scale={s} castShadow><coneGeometry args={[0.55, 1.5, 16]} />{mat}</mesh>;
  if (shape === "octahedron")
    return <mesh ref={meshRef} scale={s} castShadow><octahedronGeometry args={[0.75]} />{mat}</mesh>;
  if (shape === "icosahedron")
    return <mesh ref={meshRef} scale={s} castShadow><icosahedronGeometry args={[0.65, 0]} />{mat}</mesh>;
  if (shape === "torus")
    return <mesh ref={meshRef} scale={s} castShadow><torusGeometry args={[0.55, 0.2, 12, 32]} />{mat}</mesh>;
  if (shape === "diamond")
    return (
      <mesh ref={meshRef} scale={s} castShadow rotation={[0, 0, 0]}>
        <octahedronGeometry args={[0.8]} />{mat}
      </mesh>
    );
  return <mesh ref={meshRef} scale={s} castShadow><boxGeometry args={[1, 1, 1]} />{mat}</mesh>;
}

// ─────────────────────────────────────────────────────────────
// SINGLE ASSET NODE
// ─────────────────────────────────────────────────────────────
function AssetNode({ node, position, onSelect, isAttackPath, isActive, isCleared, selectedId }) {
  const [hovered, setHovered] = useState(false);
  const groupRef = useRef();
  const style    = getStyle(node.type);
  const isSelected = selectedId === node.id;

  // Floating bob animation
  useFrame(({ clock }) => {
    if (groupRef.current) {
      const t = clock.getElapsedTime();
      groupRef.current.position.y = Math.sin(t * 0.8 + position[0] * 0.5) * 0.08;
    }
  });

  const label = node.label?.length > 18 ? node.label.slice(0, 16) + "…" : node.label;

  return (
    <group
      ref={groupRef}
      position={position}
      onClick={(e) => { e.stopPropagation(); onSelect(node); }}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHovered(false); document.body.style.cursor = "auto"; }}
    >
      {/* Glow halo for attack / selected nodes */}
      {(isAttackPath || isSelected || isCleared) && (
        <mesh>
          <sphereGeometry args={[1.1, 16, 16]} />
          <meshStandardMaterial
            color={isActive ? "#ff3355" : isCleared ? "#00ff88" : isSelected ? "#00e5ff" : "#ff6688"}
            transparent opacity={0.12}
            side={THREE.BackSide}
          />
        </mesh>
      )}

      <NodeMesh
        style={style}
        isAttackPath={isAttackPath}
        isActive={isActive}
        isCleared={isCleared}
        isSelected={isSelected}
        hovered={hovered}
      />

      {/* Node label */}
      {(hovered || isSelected || isAttackPath) && (
        <Billboard position={[0, 1.2, 0]}>
          <Text
            fontSize={0.22}
            color={isActive ? "#ff3355" : isCleared ? "#00ff88" : isSelected ? "#00e5ff" : "#ffffff"}
            anchorX="center"
            outlineColor="#000"
            outlineWidth={0.03}
            maxWidth={4}
          >
            {label}
          </Text>
          <Text
            position={[0, -0.28, 0]}
            fontSize={0.14}
            color="rgba(180,220,255,0.7)"
            anchorX="center"
            outlineColor="#000"
            outlineWidth={0.02}
          >
            {node.purdue_level}
          </Text>
        </Billboard>
      )}

      {/* SIL badge */}
      {node.functional_safety_level && (
        <Billboard position={[0, -0.9, 0]}>
          <Text fontSize={0.18} color="#ff3355" anchorX="center" outlineColor="#000" outlineWidth={0.03}>
            {node.functional_safety_level}
          </Text>
        </Billboard>
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────
// EDGE LINES (connections between nodes)
// ─────────────────────────────────────────────────────────────
function EdgeLines({ connections, positions, attackEdgeSet }) {
  return (
    <>
      {connections.map((c, i) => {
        const p0 = positions[c.source];
        const p1 = positions[c.target];
        if (!p0 || !p1) return null;
        const isAttack = attackEdgeSet.has(`${c.source}::${c.target}`) || attackEdgeSet.has(`${c.target}::${c.source}`);
        const col = isAttack ? "#ff3355"
                  : c.encrypted ? "#00ff8888"
                  : c.safety_related ? "#ff880066"
                  : "#00e5ff22";
        const width = isAttack ? 2.5 : c.safety_related ? 2 : 1;
        return (
          <Line
            key={i}
            points={[p0, p1]}
            color={col}
            lineWidth={width}
            dashed={c.cross_zone || isAttack}
            dashSize={isAttack ? 0.3 : 0.5}
            gapSize={isAttack ? 0.15 : 0.3}
          />
        );
      })}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// ANIMATED ATTACK PARTICLES along a path
// ─────────────────────────────────────────────────────────────
function AttackParticle({ pathPositions, speed = 1.2 }) {
  const ref     = useRef();
  const progress = useRef(0);

  useFrame((_, dt) => {
    progress.current += dt * speed;
    const total = pathPositions.length - 1;
    const t     = (progress.current % total);
    const seg   = Math.floor(t);
    const frac  = t - seg;
    if (seg >= total) return;
    const p0 = pathPositions[seg];
    const p1 = pathPositions[seg + 1];
    if (ref.current && p0 && p1) {
      ref.current.position.set(
        p0[0] + (p1[0] - p0[0]) * frac,
        p0[1] + (p1[1] - p0[1]) * frac + 0.2,
        p0[2] + (p1[2] - p0[2]) * frac,
      );
    }
  });

  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.18, 8, 8]} />
      <meshStandardMaterial
        color="#ff3355"
        emissive="#ff3355"
        emissiveIntensity={3}
      />
    </mesh>
  );
}

// ─────────────────────────────────────────────────────────────
// CAMERA CONTROLLER (exposes reset + zoom methods via ref)
// ─────────────────────────────────────────────────────────────
function CameraRig({ controlsRef }) {
  const { camera, gl } = useThree();

  useEffect(() => {
    camera.position.set(0, 28, 22);
    camera.lookAt(0, 0, 0);
  }, [camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.07}
      rotateSpeed={0.55}
      zoomSpeed={0.9}
      panSpeed={0.7}
      minDistance={4}
      maxDistance={90}
      args={[camera, gl.domElement]}
    />
  );
}

// ─────────────────────────────────────────────────────────────
// SCENE INTERNALS
// ─────────────────────────────────────────────────────────────
function SceneContent({
  positions, nodes, connections,
  attackNodeSet, activeNodeId, clearedNodeSet,
  selectedId, onSelect, attackEdgeSet, attackPathPositions,
}) {
  const layerCounts = useMemo(() => {
    const c = {};
    nodes.forEach((n) => {
      const k = n.purdue_level || "L0 Field";
      c[k] = (c[k] || 0) + 1;
    });
    return c;
  }, [nodes]);

  const uniqueLayers = useMemo(() => {
    const seen = new Set();
    return LAYERS.filter((l) => {
      if (seen.has(l.z)) return false;
      seen.add(l.z);
      return true;
    });
  }, []);

  return (
    <>
      {/* Lighting */}
      <ambientLight intensity={0.25} color="#1a2a4a" />
      <directionalLight position={[10, 20, 10]} intensity={0.6} color="#aaddff" castShadow />
      <directionalLight position={[-10, 10, -5]} intensity={0.3} color="#224488" />
      <pointLight position={[0, 15, 0]} intensity={0.4} color="#00e5ff" distance={60} />

      {/* Purdue slabs */}
      {uniqueLayers.map((layer) => (
        <PurdueSlab
          key={layer.z}
          layer={layer}
          nodeCount={layerCounts[layer.key] || 3}
        />
      ))}

      {/* Edges */}
      <EdgeLines connections={connections} positions={positions} attackEdgeSet={attackEdgeSet} />

      {/* Nodes */}
      {nodes.map((n) => {
        const pos = positions[n.id];
        if (!pos) return null;
        return (
          <AssetNode
            key={n.id}
            node={n}
            position={pos}
            onSelect={onSelect}
            isAttackPath={attackNodeSet.has(n.id)}
            isActive={n.id === activeNodeId}
            isCleared={clearedNodeSet.has(n.id)}
            selectedId={selectedId}
          />
        );
      })}

      {/* Attack particles */}
      {attackPathPositions.length > 1 && (
        <>
          <AttackParticle pathPositions={attackPathPositions} speed={1.0} />
          <AttackParticle pathPositions={attackPathPositions} speed={1.6} />
          <AttackParticle pathPositions={attackPathPositions} speed={0.6} />
        </>
      )}

      {/* Grid floor */}
      <gridHelper
        args={[120, 60, "#00e5ff", "#001122"]}
        position={[0, -0.7, -18]}
        rotation={[Math.PI / 2, 0, 0]}
      />
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// CAMERA CONTROLS HUD
// ─────────────────────────────────────────────────────────────
function CameraHUD({ onZoomIn, onZoomOut, onReset, onPan }) {
  const btn = (label, action, color = "#00e5ff") => (
    <button
      onClick={action}
      title={label}
      style={{
        width: 36, height: 36,
        background: "rgba(0,8,20,.9)",
        border: `1px solid ${color}44`,
        borderRadius: 4, color,
        fontSize: label.length === 1 ? 18 : 11,
        cursor: "pointer",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "Share Tech Mono, monospace",
        transition: "all .15s",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = `${color}22`; e.currentTarget.style.borderColor = color; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "rgba(0,8,20,.9)"; e.currentTarget.style.borderColor = `${color}44`; }}
    >
      {label}
    </button>
  );

  return (
    <div style={{
      position: "absolute", bottom: 16, right: 16, zIndex: 30,
      display: "flex", flexDirection: "column", gap: 5,
      userSelect: "none",
    }}>
      {/* Zoom */}
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {btn("+", onZoomIn)}
        {btn("−", onZoomOut)}
      </div>

      {/* Pan */}
      <div style={{ display: "grid", gridTemplateColumns: "36px 36px 36px", gap: 3, marginTop: 4 }}>
        <div/>
        {btn("↑", () => onPan(0,  1))}
        <div/>
        {btn("←", () => onPan(-1, 0))}
        {btn("⌂", onReset, "#ffe600")}
        {btn("→", () => onPan( 1, 0))}
        <div/>
        {btn("↓", () => onPan(0, -1))}
        <div/>
      </div>

      {/* Labels */}
      <div style={{
        fontSize: 8, fontFamily: "Share Tech Mono, monospace",
        color: "rgba(0,229,255,.4)", textAlign: "center", marginTop: 2,
      }}>
        DRAG · SCROLL · ORBIT
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// ASSET INSPECTOR PANEL (HTML overlay inside canvas)
// ─────────────────────────────────────────────────────────────
function AssetInspector({ node, onClose }) {
  if (!node) return null;
  const style  = getStyle(node.type);
  const silCol = node.functional_safety_level?.includes("SIL4") ? "#ff3355"
               : node.functional_safety_level?.includes("SIL3") ? "#ff8800"
               : "#00e5ff";

  const rows = [
    ["ID",          node.id],
    ["Type",        node.type],
    ["Zone",        node.zone],
    ["Purdue",      node.purdue_level],
    ["Criticality", node.criticality],
    ["SIL",         node.functional_safety_level || "—"],
    ["Safety",      node.safety_critical ? "✓ VITAL" : "Non-vital"],
    ["Trusted",     node.is_trusted_zone  ? "✓ Yes"   : "✗ No"],
    ["Radio Exp.",  node.radio_exposed    ? "⚠ Yes"   : "No"],
    ["Eng. Access", node.engineering_access ? "⚠ Yes" : "No"],
    ["Internet",    node.internet_exposed ? "⚠ Yes"   : "No"],
  ];

  return (
    <div style={{
      position: "absolute", top: 12, right: 12, zIndex: 40,
      width: 270,
      background: "rgba(0,5,18,.97)",
      border: `1px solid ${style.color}66`,
      borderRadius: 6,
      boxShadow: `0 0 30px ${style.color}33, 0 4px 40px rgba(0,0,0,.9)`,
      fontFamily: "Share Tech Mono, monospace",
      overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{
        background: `${style.color}18`,
        borderBottom: `1px solid ${style.color}33`,
        padding: "10px 14px",
        display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        <div>
          <div style={{
            fontFamily: "Orbitron, sans-serif", fontSize: 9,
            color: style.color, letterSpacing: 2, marginBottom: 3,
          }}>
            ASSET INSPECTOR
          </div>
          <div style={{ fontSize: 12, color: "#fff", fontWeight: 600 }}>
            {node.label}
          </div>
        </div>
        <button
          onClick={onClose}
          style={{
            background: "rgba(255,51,85,.1)", border: "1px solid rgba(255,51,85,.4)",
            color: "#ff3355", borderRadius: 3, cursor: "pointer",
            padding: "3px 8px", fontSize: 14, lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>

      {/* Rows */}
      <div style={{ padding: "10px 14px" }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{
            display: "flex", justifyContent: "space-between",
            padding: "3px 0",
            borderBottom: "1px solid rgba(0,229,255,.06)",
            fontSize: 10,
          }}>
            <span style={{ color: "rgba(200,230,255,.4)" }}>{k}</span>
            <span style={{
              color: k === "SIL" ? silCol : "#00e5ff",
              maxWidth: 160, textAlign: "right",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {v || "—"}
            </span>
          </div>
        ))}

        {/* Notes */}
        {node.notes && (
          <div style={{
            marginTop: 8, fontSize: 10, color: "rgba(200,230,255,.5)",
            lineHeight: 1.55, borderTop: "1px solid rgba(0,229,255,.1)", paddingTop: 8,
          }}>
            {node.notes}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// LEGEND
// ─────────────────────────────────────────────────────────────
function Legend() {
  const items = [
    { color: "#ff3355", label: "SIL4 / Active Attack" },
    { color: "#ff8800", label: "Attack Path" },
    { color: "#00ff88", label: "Cleared / Safe" },
    { color: "#00e5ff", label: "Selected Asset" },
    { color: "#ffcc44", label: "Engineering Access" },
    { color: "#28a745", label: "Encrypted Edge" },
    { color: "#ff4444", label: "Unencrypted Edge" },
  ];
  return (
    <div style={{
      position: "absolute", bottom: 16, left: 16, zIndex: 30,
      background: "rgba(0,5,18,.88)",
      border: "1px solid rgba(0,229,255,.15)",
      borderRadius: 4, padding: "10px 12px",
      fontFamily: "Share Tech Mono, monospace",
    }}>
      <div style={{
        fontSize: 8, color: "rgba(0,229,255,.5)",
        letterSpacing: 2, marginBottom: 7,
        fontFamily: "Orbitron, sans-serif",
      }}>
        LEGEND
      </div>
      {items.map((item) => (
        <div key={item.label} style={{
          display: "flex", alignItems: "center", gap: 7,
          marginBottom: 5, fontSize: 9, color: "rgba(200,230,255,.7)",
        }}>
          <div style={{
            width: 10, height: 10, borderRadius: 2,
            background: item.color,
            boxShadow: `0 0 5px ${item.color}`,
            flexShrink: 0,
          }}/>
          {item.label}
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// MAIN EXPORT
// ─────────────────────────────────────────────────────────────
export default function Scene3D({ attackNodeIds = [], activeNodeId = null, clearedNodeIds = [] }) {
  const nodes       = topology.nodes;
  const connections = topology.connections;

  const positions = useMemo(() => layoutNodes(nodes), [nodes]);

  const [selectedNode, setSelectedNode] = useState(null);
  const controlsRef = useRef();

  // Build sets for fast lookup
  const attackNodeSet  = useMemo(() => new Set(attackNodeIds),   [attackNodeIds]);
  const clearedNodeSet = useMemo(() => new Set(clearedNodeIds),  [clearedNodeIds]);

  // Build attack edge set
  const attackEdgeSet = useMemo(() => {
    const s = new Set();
    for (let i = 0; i < attackNodeIds.length - 1; i++) {
      s.add(`${attackNodeIds[i]}::${attackNodeIds[i + 1]}`);
    }
    return s;
  }, [attackNodeIds]);

  // Positions along attack path for particle animation
  const attackPathPositions = useMemo(() =>
    attackNodeIds.map((id) => positions[id]).filter(Boolean),
  [attackNodeIds, positions]);

  // Camera controls
  const zoom = useCallback((dir) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cam = ctrl.object;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    cam.position.addScaledVector(fwd, dir * 3);
    ctrl.update();
  }, []);

  const pan = useCallback((dx, dy) => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cam = ctrl.object;
    const right = new THREE.Vector3();
    const up    = new THREE.Vector3(0, 1, 0);
    cam.getWorldDirection(right);
    right.cross(up).normalize();
    cam.position.addScaledVector(right, dx * 2);
    cam.position.addScaledVector(up,    dy * 2);
    ctrl.target.addScaledVector(right, dx * 2);
    ctrl.target.addScaledVector(up,    dy * 2);
    ctrl.update();
  }, []);

  const resetCamera = useCallback(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cam = ctrl.object;
    cam.position.set(0, 28, 22);
    ctrl.target.set(0, 0, 0);
    ctrl.update();
  }, []);

  return (
    <div style={{ width: "100%", height: "100%", position: "relative", background: "#020812" }}>
      {/* 3D Canvas */}
      <Canvas
        shadows
        camera={{ position: [0, 28, 22], fov: 52, near: 0.5, far: 500 }}
        gl={{ antialias: true, alpha: false }}
        style={{ background: "#020812" }}
      >
        <Suspense fallback={null}>
          <CameraRig controlsRef={controlsRef} />
          <SceneContent
            positions={positions}
            nodes={nodes}
            connections={connections}
            attackNodeSet={attackNodeSet}
            activeNodeId={activeNodeId}
            clearedNodeSet={clearedNodeSet}
            selectedId={selectedNode?.id}
            onSelect={setSelectedNode}
            attackEdgeSet={attackEdgeSet}
            attackPathPositions={attackPathPositions}
          />
        </Suspense>
      </Canvas>

      {/* Asset Inspector */}
      <AssetInspector node={selectedNode} onClose={() => setSelectedNode(null)} />

      {/* Camera HUD */}
      <CameraHUD
        onZoomIn={() => zoom(1)}
        onZoomOut={() => zoom(-1)}
        onReset={resetCamera}
        onPan={pan}
      />

      {/* Legend */}
      <Legend />

      {/* Node count badge */}
      <div style={{
        position: "absolute", top: 12, left: 12, zIndex: 30,
        fontFamily: "Share Tech Mono, monospace", fontSize: 10,
        color: "rgba(0,229,255,.6)",
        background: "rgba(0,5,18,.7)",
        border: "1px solid rgba(0,229,255,.15)",
        borderRadius: 3, padding: "4px 10px",
      }}>
        {nodes.length} ASSETS · {connections.length} CONDUITS
        {attackNodeIds.length > 0 && (
          <span style={{ color: "#ff3355", marginLeft: 10 }}>
            ⚡ {attackNodeIds.length} IN PATH
          </span>
        )}
      </div>
    </div>
  );
}
