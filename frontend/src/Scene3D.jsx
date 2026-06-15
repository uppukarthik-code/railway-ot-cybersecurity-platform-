/**
 * Scene3D.jsx  —  Rebuilt with correct R3F APIs
 *
 * Fixes:
 *  - OrbitControls: no invalid `args` prop
 *  - Camera: placed at [0, 0, 55] looking at origin (straight-on)
 *  - Layout: Y-axis = Purdue level, X-axis = spread within level
 *  - Materials: very bright emissive so nodes are visible without
 *    complex lighting rigs
 *  - No useThree outside Canvas
 *  - Robust edge rendering with simple <Line>
 */

import {
  useRef, useState, useEffect, useMemo, useCallback, Suspense,
} from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Text, Line, Billboard, Float } from "@react-three/drei";
import * as THREE from "three";
import topology from "./data/topology.json";

// ── Purdue Y positions (top = Enterprise, bottom = Field) ────
const PURDUE_Y = {
  "L5 Enterprise":       13,
  "L4 Business":         10,
  "L3.5 Security":        7,
  "L3.5 IDMZ":           7,
  "L3 Operations":        4,
  "L2 Telecom":           1,
  "L2 Station Control":   1,
  "L2 Interlocking":     -2,
  "L1 Telecom":          -5,
  "L1 Interlocking":     -5,
  "L0 Field":            -8,
  "Onboard":             -8,
};

const LAYER_DEFS = [
  { y: 13, label: "L5 Enterprise IT",    color: "#0d2a4a" },
  { y: 10, label: "L4 Business",         color: "#0d2a3a" },
  { y:  7, label: "L3.5 Security / IDMZ",color: "#2a2a0d" },
  { y:  4, label: "L3 Operations",       color: "#0d1a2a" },
  { y:  1, label: "L2 Telecom",          color: "#0d2a1a" },
  { y: -2, label: "L2 Interlocking",     color: "#2a0d0d" },
  { y: -5, label: "L1 Telecom / IL",     color: "#1a2a0d" },
  { y: -8, label: "L0 Field / Onboard",  color: "#0d0d2a" },
];

// ── Asset type → shape + colour ─────────────────────────────
const STYLES = {
  enterprise_server:          { shape: "box",      col: "#3a8fd4", emi: 0.6 },
  firewall:                   { shape: "oct",      col: "#ff5500", emi: 0.9 },
  vpn_gateway:                { shape: "cyl",      col: "#44aaff", emi: 0.7 },
  jump_host:                  { shape: "box",      col: "#7788cc", emi: 0.6 },
  data_diode:                 { shape: "cone",     col: "#ff8800", emi: 0.8 },
  siem:                       { shape: "box",      col: "#ffcc00", emi: 0.8 },
  soc_server:                 { shape: "box",      col: "#ffaa00", emi: 0.7 },
  ids_sensor:                 { shape: "sphere",   col: "#00ffaa", emi: 0.7 },
  ips_sensor:                 { shape: "sphere",   col: "#00ff88", emi: 0.7 },
  vulnerability_scanner:      { shape: "ico",      col: "#aaffcc", emi: 0.6 },
  external_kms_server:        { shape: "torus",    col: "#bb44ff", emi: 0.8 },
  tms:                        { shape: "box",      col: "#44aaff", emi: 0.6 },
  nms:                        { shape: "box",      col: "#3399ee", emi: 0.6 },
  operations_workstation:     { shape: "box",      col: "#7799cc", emi: 0.5 },
  engineering_workstation:    { shape: "box",      col: "#ffcc33", emi: 0.8 },
  mpls_router:                { shape: "cyl",      col: "#33ccff", emi: 0.7 },
  telecom_gateway:            { shape: "cyl",      col: "#55ddff", emi: 0.7 },
  railway_radio_base_station: { shape: "cone",     col: "#00ffcc", emi: 0.9 },
  radio_gateway:              { shape: "cone",     col: "#00ee99", emi: 0.9 },
  s_kavach:                   { shape: "diamond",  col: "#ff2244", emi: 1.2 },
  l_kavach:                   { shape: "diamond",  col: "#ff4466", emi: 1.1 },
  electronic_interlocking:    { shape: "diamond",  col: "#ff1133", emi: 1.3 },
  object_controller:          { shape: "cyl",      col: "#ff5577", emi: 0.8 },
  axle_counter_evaluator:     { shape: "box",      col: "#ff9966", emi: 0.7 },
  axle_counter_head:          { shape: "sphere",   col: "#ff7755", emi: 0.7 },
  track_circuit:              { shape: "box",      col: "#ffbb77", emi: 0.6 },
  point_machine_controller:   { shape: "cyl",      col: "#ffaa44", emi: 0.7 },
  signal_controller:          { shape: "cyl",      col: "#ffdd33", emi: 0.7 },
  certificate_authority:      { shape: "torus",    col: "#cc88ff", emi: 0.7 },
  pki_server:                 { shape: "torus",    col: "#aa66ff", emi: 0.7 },
  onboard_atp:                { shape: "diamond",  col: "#ff7799", emi: 1.0 },
};
const DEF_STYLE = { shape: "box", col: "#446688", emi: 0.5 };
const getStyle = (t) => STYLES[t] || DEF_STYLE;

// ── Layout: Y = Purdue, X = spread in level ─────────────────
function buildLayout(nodes) {
  const groups = {};
  nodes.forEach((n) => {
    const k = n.purdue_level || "L0 Field";
    if (!groups[k]) groups[k] = [];
    groups[k].push(n);
  });

  const pos = {};
  Object.entries(groups).forEach(([key, grp]) => {
    const y   = PURDUE_Y[key] ?? -8;
    const n   = grp.length;
    const gap = Math.min(3.8, 80 / Math.max(n, 1));
    grp.forEach((node, i) => {
      const x = (i - (n - 1) / 2) * gap;
      // Slight Z stagger to avoid perfect overlap
      const z = (i % 3) * 0.4;
      pos[node.id] = [x, y, z];
    });
  });
  return pos;
}

// ─────────────────────────────────────────────────────────────
// DETAILED 3D COMPONENT REPLICAS
// ─────────────────────────────────────────────────────────────

// 1. Server / IT Cabinet (servers, SIEM, SIEM DB)
function ServerModel({ color, emissiveIntensity }) {
  return (
    <group>
      {/* Main Cabinet */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.7, 1.2, 0.7]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} metalness={0.8} />
      </mesh>
      {/* Blade details */}
      {[0.4, 0.2, 0.0, -0.2, -0.4].map((yOffset, idx) => (
        <group key={idx} position={[0, yOffset, 0.36]}>
          <mesh>
            <boxGeometry args={[0.55, 0.08, 0.02]} />
            <meshStandardMaterial color="#1e293b" roughness={0.5} />
          </mesh>
          {/* Glowing indicator lights */}
          <mesh position={[-0.2, 0, 0.01]}>
            <boxGeometry args={[0.08, 0.03, 0.01]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 1.5} />
          </mesh>
          <mesh position={[0.1, 0, 0.01]}>
            <sphereGeometry args={[0.02, 6, 6]} />
            <meshStandardMaterial color="#00ff88" emissive="#00ff88" emissiveIntensity={1.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// 2. Firewall (Brick security wall)
function FirewallModel({ color, emissiveIntensity }) {
  return (
    <group>
      {/* Brick wall */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.0, 0.8, 0.2]} />
        <meshStandardMaterial color="#c2410c" roughness={0.9} metalness={0.1} />
      </mesh>
      {/* Center glowing crest */}
      <mesh position={[0, 0, 0.12]}>
        <boxGeometry args={[0.26, 0.35, 0.05]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 2.0} />
      </mesh>
      {/* Seam details */}
      {[-0.2, 0, 0.2].map((yOffset, i) => (
        <mesh key={i} position={[0, yOffset, 0.11]}>
          <boxGeometry args={[0.9, 0.02, 0.01]} />
          <meshStandardMaterial color="#451a03" />
        </mesh>
      ))}
    </group>
  );
}

// 3. Network Router / Switch
function RouterModel({ color, emissiveIntensity }) {
  return (
    <group>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.0, 0.22, 0.7]} />
        <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.9} />
      </mesh>
      {/* Ears */}
      <mesh position={[-0.52, 0, 0.3]}>
        <boxGeometry args={[0.04, 0.24, 0.1]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      <mesh position={[0.52, 0, 0.3]}>
        <boxGeometry args={[0.04, 0.24, 0.1]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      {/* Ports */}
      {[-0.35, -0.2, -0.05, 0.1, 0.25, 0.4].map((xOffset, idx) => (
        <mesh key={idx} position={[xOffset, 0, 0.36]}>
          <boxGeometry args={[0.06, 0.06, 0.02]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? color : "#00ff88"}
            emissive={idx % 2 === 0 ? color : "#00ff88"}
            emissiveIntensity={emissiveIntensity * 1.5}
          />
        </mesh>
      ))}
    </group>
  );
}

// 4. Data Diode
function DataDiodeModel({ color, emissiveIntensity }) {
  return (
    <group>
      {/* Left Module */}
      <mesh position={[-0.4, 0, 0]} castShadow>
        <boxGeometry args={[0.35, 0.35, 0.35]} />
        <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.8} />
      </mesh>
      {/* Right Module */}
      <mesh position={[0.4, 0, 0]} castShadow>
        <boxGeometry args={[0.35, 0.35, 0.35]} />
        <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.8} />
      </mesh>
      {/* Connecting Bridge */}
      <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.04, 0.04, 0.8, 8]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
      {/* One-way glowing arrow */}
      <mesh position={[0, 0.08, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.12, 0.3, 8]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 2} />
      </mesh>
    </group>
  );
}

// 5. Workstation (operations, maintenance, engineering)
function WorkstationModel({ color, emissiveIntensity }) {
  return (
    <group>
      {/* Desk */}
      <mesh position={[0, -0.35, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.2, 0.04, 0.6]} />
        <meshStandardMaterial color="#78350f" roughness={0.8} />
      </mesh>
      {/* Legs */}
      {[-0.5, 0.5].map((x) =>
        [-0.2, 0.2].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, -0.65, z]}>
            <cylinderGeometry args={[0.03, 0.03, 0.6, 8]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
        ))
      )}
      {/* Monitor Stand */}
      <mesh position={[0, -0.15, -0.1]}>
        <cylinderGeometry args={[0.04, 0.04, 0.4, 8]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <mesh position={[0, -0.32, -0.1]}>
        <boxGeometry args={[0.3, 0.02, 0.2]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {/* Screen Frame */}
      <mesh position={[0, 0.15, -0.1]} castShadow>
        <boxGeometry args={[0.9, 0.55, 0.05]} />
        <meshStandardMaterial color="#020617" roughness={0.5} />
      </mesh>
      {/* Screen Face */}
      <mesh position={[0, 0.15, -0.07]}>
        <boxGeometry args={[0.84, 0.49, 0.01]} />
        <meshStandardMaterial color="#0f172a" emissive={color} emissiveIntensity={emissiveIntensity * 0.9} />
      </mesh>
      {/* Keyboard */}
      <mesh position={[0, -0.32, 0.15]}>
        <boxGeometry args={[0.5, 0.02, 0.16]} />
        <meshStandardMaterial color="#020617" roughness={0.7} />
      </mesh>
    </group>
  );
}

// 6. Cellular/Radio Base Station Tower
function RadioTowerModel({ color, emissiveIntensity }) {
  return (
    <group position={[0, -0.2, 0]}>
      {/* Foundation */}
      <mesh position={[0, -0.8, 0]}>
        <boxGeometry args={[0.8, 0.08, 0.8]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      {/* Pole */}
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.08, 2.0, 8]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.3} metalness={0.9} />
      </mesh>
      {/* Truss crossbars */}
      <mesh position={[0, 0.2, 0]} rotation={[0, 0, 0.1]}>
        <cylinderGeometry args={[0.015, 0.015, 2.02, 4]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      <mesh position={[0, 0.2, 0]} rotation={[0, 0, -0.1]}>
        <cylinderGeometry args={[0.015, 0.015, 2.02, 4]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      {/* Upper Crossbar */}
      <mesh position={[0, 1.0, 0]}>
        <boxGeometry args={[0.8, 0.04, 0.06]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      {/* Sector Antennas */}
      <mesh position={[-0.4, 0.9, 0]} castShadow>
        <boxGeometry args={[0.08, 0.4, 0.05]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.9} />
      </mesh>
      <mesh position={[0.4, 0.9, 0]} castShadow>
        <boxGeometry args={[0.08, 0.4, 0.05]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.9} />
      </mesh>
      {/* Red beacon light */}
      <mesh position={[0, 1.25, 0]}>
        <sphereGeometry args={[0.1, 10, 10]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 2.2} />
      </mesh>
      {/* Microwave Dish */}
      <group position={[0, 0.4, 0.18]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.22, 0.2, 0.08, 12]} />
          <meshStandardMaterial color="#64748b" roughness={0.4} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.045, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.01, 12]} />
          <meshStandardMaterial color="#f1f5f9" />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <cylinderGeometry args={[0.02, 0.01, 0.16, 6]} />
          <meshStandardMaterial color="#020617" />
        </mesh>
      </group>
    </group>
  );
}

// 7. Industrial Cabinets (Interlocking, S-Kavach, Object Controller)
function IndustrialCabinetModel({ color, emissiveIntensity }) {
  return (
    <group>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.8, 1.1, 0.8]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.5} metalness={0.7} />
      </mesh>
      <mesh position={[-0.38, 0, 0]}>
        <boxGeometry args={[0.04, 1.1, 0.82]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      <mesh position={[0.38, 0, 0]}>
        <boxGeometry args={[0.04, 1.1, 0.82]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      {/* Control display face */}
      <group position={[0, 0.2, 0.41]}>
        <mesh>
          <boxGeometry args={[0.5, 0.4, 0.02]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
        {/* LCD */}
        <mesh position={[0, 0.08, 0.01]}>
          <boxGeometry args={[0.4, 0.12, 0.01]} />
          <meshStandardMaterial color="#052e16" emissive="#00e5ff" emissiveIntensity={0.8} />
        </mesh>
        {/* Status Indicators */}
        <mesh position={[-0.15, -0.1, 0.01]}>
          <sphereGeometry args={[0.035, 6, 6]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 1.6} />
        </mesh>
        <mesh position={[0, -0.1, 0.01]}>
          <sphereGeometry args={[0.035, 6, 6]} />
          <meshStandardMaterial color="#00ff88" emissive="#00ff88" emissiveIntensity={1.2} />
        </mesh>
        <mesh position={[0.15, -0.1, 0.01]}>
          <sphereGeometry args={[0.035, 6, 6]} />
          <meshStandardMaterial color="#eab308" emissive="#eab308" emissiveIntensity={1.0} />
        </mesh>
      </group>
      {/* Vents */}
      {[-0.2, -0.3, -0.4].map((yOffset, i) => (
        <mesh key={i} position={[0, yOffset, 0.41]}>
          <boxGeometry args={[0.5, 0.02, 0.01]} />
          <meshStandardMaterial color="#020617" />
        </mesh>
      ))}
    </group>
  );
}

// 8. Railway Signal Controller Post
function SignalModel({ color, emissiveIntensity, isActive }) {
  const isRed = isActive || color === "#ff3355" || color === "#ff7700";
  return (
    <group position={[0, -0.2, 0]}>
      {/* Concrete base */}
      <mesh position={[0, -0.8, 0]}>
        <boxGeometry args={[0.5, 0.1, 0.5]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      {/* Post */}
      <mesh position={[0, 0.1, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 1.8, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.9} />
      </mesh>
      {/* Ladder */}
      <mesh position={[0, 0.1, -0.12]}>
        <boxGeometry args={[0.12, 1.8, 0.01]} />
        <meshStandardMaterial color="#475569" transparent opacity={0.5} />
      </mesh>
      {/* Hood and backing board */}
      <group position={[0, 0.8, 0.08]}>
        <mesh castShadow>
          <boxGeometry args={[0.4, 0.8, 0.04]} />
          <meshStandardMaterial color="#020617" roughness={0.8} />
        </mesh>
        {/* Red light aspect */}
        <mesh position={[0, 0.22, 0.03]}>
          <sphereGeometry args={[0.09, 8, 8]} />
          <meshStandardMaterial
            color={isRed ? "#ef4444" : "#450a0a"}
            emissive={isRed ? "#ef4444" : "#000"}
            emissiveIntensity={isRed ? 2.5 : 0}
          />
        </mesh>
        <mesh position={[0, 0.22, 0.025]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.04, 10]} />
          <meshStandardMaterial color="#000" />
        </mesh>
        {/* Yellow light aspect */}
        <mesh position={[0, 0, 0.03]}>
          <sphereGeometry args={[0.09, 8, 8]} />
          <meshStandardMaterial
            color={!isRed && !isActive ? "#eab308" : "#422006"}
            emissive={!isRed && !isActive ? "#eab308" : "#000"}
            emissiveIntensity={!isRed && !isActive ? 1.5 : 0}
          />
        </mesh>
        <mesh position={[0, 0, 0.025]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.04, 10]} />
          <meshStandardMaterial color="#000" />
        </mesh>
        {/* Green light aspect */}
        <mesh position={[0, -0.22, 0.03]}>
          <sphereGeometry args={[0.09, 8, 8]} />
          <meshStandardMaterial
            color={!isRed && !isActive ? "#22c55e" : "#052e16"}
            emissive={!isRed && !isActive ? "#22c55e" : "#000"}
            emissiveIntensity={!isRed && !isActive ? 1.5 : 0}
          />
        </mesh>
        <mesh position={[0, -0.22, 0.025]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.04, 10]} />
          <meshStandardMaterial color="#000" />
        </mesh>
      </group>
    </group>
  );
}

// 9. Point Machine (Track switch motor)
function PointMachineModel({ color, emissiveIntensity }) {
  return (
    <group position={[0, -0.4, 0]}>
      {/* Box housing */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.35, 0.55]} />
        <meshStandardMaterial color="#166534" roughness={0.7} metalness={0.6} />
      </mesh>
      {/* Cylindrical motor */}
      <mesh position={[0, 0.2, -0.1]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.14, 0.14, 0.5, 12]} />
        <meshStandardMaterial color="#14532d" roughness={0.6} metalness={0.7} />
      </mesh>
      {/* Throw bar link */}
      <mesh position={[0, 0.2, 0.15]} castShadow>
        <boxGeometry args={[0.4, 0.08, 0.15]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      <mesh position={[0.4, 0.08, 0.05]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.9, 8]} />
        <meshStandardMaterial color="#cbd5e0" metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Indicator LED */}
      <mesh position={[-0.2, 0.18, 0.22]}>
        <sphereGeometry args={[0.035, 6, 6]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 1.5} />
      </mesh>
    </group>
  );
}

// 10. Indian Railways Locomotive Model (Onboard/L-Kavach systems)
function LocomotiveModel({ color, emissiveIntensity }) {
  return (
    <group position={[0, -0.1, 0]}>
      {/* Locomotive Engine Body */}
      <mesh position={[0, 0, 0]} castShadow>
        <boxGeometry args={[1.5, 0.65, 0.6]} />
        <meshStandardMaterial color="#2563eb" roughness={0.2} metalness={0.5} />
      </mesh>
      {/* Cabin */}
      <mesh position={[-0.45, 0.5, 0]} castShadow>
        <boxGeometry args={[0.55, 0.45, 0.6]} />
        <meshStandardMaterial color="#1e40af" roughness={0.2} metalness={0.5} />
      </mesh>
      {/* Cabin windows */}
      {[-0.31, 0.31].map((zOffset) => (
        <mesh key={zOffset} position={[-0.45, 0.5, zOffset]}>
          <boxGeometry args={[0.3, 0.2, 0.01]} />
          <meshStandardMaterial color="#e0f2fe" emissive="#00e5ff" emissiveIntensity={0.6} />
        </mesh>
      ))}
      <mesh position={[-0.16, 0.5, 0]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[0.4, 0.2, 0.01]} />
        <meshStandardMaterial color="#e0f2fe" emissive="#00e5ff" emissiveIntensity={0.6} />
      </mesh>
      {/* Yellow trim stripe */}
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[1.52, 0.08, 0.62]} />
        <meshStandardMaterial color="#eab308" />
      </mesh>
      {/* Roof */}
      <mesh position={[-0.45, 0.74, 0]}>
        <boxGeometry args={[0.62, 0.03, 0.66]} />
        <meshStandardMaterial color="#475569" />
      </mesh>
      {/* Headlight */}
      <mesh position={[0.76, 0.15, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.08, 0.06, 12]} rotation={[0, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.9} />
      </mesh>
      <mesh position={[0.79, 0.15, 0]}>
        <sphereGeometry args={[0.065, 8, 8]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 3.0} />
      </mesh>
      {/* Wheels */}
      {[-0.5, -0.1, 0.3, 0.7].map((x, i) => (
        <group key={i} position={[x, -0.4, 0]}>
          <mesh position={[0, 0, 0.28]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 0.08, 12]} />
            <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.1} />
          </mesh>
          <mesh position={[0, 0, -0.28]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 0.08, 12]} />
            <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.1} />
          </mesh>
        </group>
      ))}
      {/* Cowcatcher front guard */}
      <mesh position={[0.8, -0.25, 0]} rotation={[0, 0, -Math.PI / 6]} castShadow>
        <boxGeometry args={[0.05, 0.35, 0.58]} />
        <meshStandardMaterial color="#1e293b" />
      </mesh>
    </group>
  );
}

// 11. Axle Counter Sensor (wheel detector clamped on rails)
function AxleCounterModel({ color, emissiveIntensity }) {
  return (
    <group position={[0, -0.4, 0]}>
      {/* Sleeper base */}
      <mesh position={[0, -0.15, 0]}>
        <boxGeometry args={[1.2, 0.05, 0.6]} />
        <meshStandardMaterial color="#451a03" roughness={0.9} />
      </mesh>
      {/* Rails */}
      {[-0.18, 0.18].map((z) => (
        <mesh key={z} position={[0, -0.05, z]} castShadow>
          <boxGeometry args={[1.2, 0.1, 0.04]} />
          <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      {/* Clamp-on yellow lobes */}
      <group position={[0, 0.05, 0.18]}>
        <mesh castShadow>
          <boxGeometry args={[0.22, 0.15, 0.08]} />
          <meshStandardMaterial color="#eab308" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.09, 0]}>
          <sphereGeometry args={[0.025, 6, 6]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 1.5} />
        </mesh>
      </group>
    </group>
  );
}

// 12. Track Circuit (Sleeper rail segment with feed box)
function TrackCircuitModel({ color, emissiveIntensity }) {
  return (
    <group position={[0, -0.4, 0]}>
      {/* Sleepers */}
      {[-0.4, 0, 0.4].map((x, i) => (
        <mesh key={i} position={[x, -0.15, 0]}>
          <boxGeometry args={[0.15, 0.06, 0.7]} />
          <meshStandardMaterial color="#451a03" roughness={0.9} />
        </mesh>
      ))}
      {/* Parallel rails */}
      {[-0.22, 0.22].map((z) => (
        <mesh key={z} position={[0, -0.06, z]} castShadow>
          <boxGeometry args={[1.4, 0.08, 0.04]} />
          <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      {/* Yellow junction feed box */}
      <group position={[0.2, 0, -0.34]}>
        <mesh castShadow>
          <boxGeometry args={[0.22, 0.22, 0.22]} />
          <meshStandardMaterial color="#eab308" />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <sphereGeometry args={[0.025, 6, 6]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 1.5} />
        </mesh>
      </group>
    </group>
  );
}

// 13. RFID Balise Tag
function RfidTagModel({ color, emissiveIntensity }) {
  return (
    <group position={[0, -0.45, 0]}>
      <mesh position={[0, -0.04, 0]}>
        <boxGeometry args={[0.8, 0.04, 0.35]} />
        <meshStandardMaterial color="#2d2218" roughness={0.9} />
      </mesh>
      {/* Octagonal Balise tag body */}
      <mesh position={[0, 0.02, 0]} rotation={[0, Math.PI / 8, 0]} castShadow>
        <cylinderGeometry args={[0.25, 0.25, 0.05, 8]} />
        <meshStandardMaterial color="#eab308" roughness={0.3} />
      </mesh>
      {/* Target marking */}
      <mesh position={[0, 0.05, 0]}>
        <torusGeometry args={[0.12, 0.015, 6, 24]} rotation={[Math.PI / 2, 0, 0]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {/* Center status indicator */}
      <mesh position={[0, 0.05, 0]}>
        <sphereGeometry args={[0.035, 8, 8]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 1.5} />
      </mesh>
    </group>
  );
}

// 14. Monitoring Sensors (IDS, IPS, vulnerability scanner)
function SensorModel({ color, emissiveIntensity }) {
  return (
    <group>
      {/* Chassis dome */}
      <mesh castShadow>
        <cylinderGeometry args={[0.35, 0.35, 0.15, 12]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.8} />
      </mesh>
      {/* Dome enclosure */}
      <mesh position={[0, 0.08, 0]}>
        <sphereGeometry args={[0.26, 12, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#334155" transparent opacity={0.65} roughness={0.1} />
      </mesh>
      {/* Scan beacon light */}
      <mesh position={[0, 0.08, 0]}>
        <boxGeometry args={[0.1, 0.12, 0.2]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={emissiveIntensity * 2.0} />
      </mesh>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────
// NODE GEOMETRY ROUTER  (Selects detailed model based on type)
// ─────────────────────────────────────────────────────────────
function NodeGeom({ type, color, emissiveIntensity, isActive }) {
  switch (type) {
    case "enterprise_server":
    case "soc_server":
    case "siem":
    case "jump_host":
    case "external_kms_server":
      return <ServerModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "firewall":
      return <FirewallModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "vpn_gateway":
    case "telecom_gateway":
    case "radio_gateway":
    case "mpls_router":
      return <RouterModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "data_diode":
      return <DataDiodeModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "operations_workstation":
    case "engineering_workstation":
    case "driver_machine_interface":
    case "tms":
    case "nms":
      return <WorkstationModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "railway_radio_base_station":
      return <RadioTowerModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "s_kavach":
    case "electronic_interlocking":
    case "object_controller":
    case "axle_counter_evaluator":
      return <IndustrialCabinetModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "signal_controller":
      return <SignalModel color={color} emissiveIntensity={emissiveIntensity} isActive={isActive} />;

    case "axle_counter_head":
      return <AxleCounterModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "track_circuit":
      return <TrackCircuitModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "trackside_rfid_tag":
      return <RfidTagModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "l_kavach":
    case "train_radio":
    case "brake_interface_unit":
    case "speed_sensor":
    case "onboard_rfid_reader":
      return <LocomotiveModel color={color} emissiveIntensity={emissiveIntensity} />;

    case "ids_sensor":
    case "ips_sensor":
    case "vulnerability_scanner":
      return <SensorModel color={color} emissiveIntensity={emissiveIntensity} />;

    default:
      return (
        <mesh castShadow>
          <boxGeometry args={[0.85, 0.55, 0.55]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={emissiveIntensity}
            roughness={0.25}
            metalness={0.55}
          />
        </mesh>
      );
  }
}

// ─────────────────────────────────────────────────────────────
// SPINNING RING for SIL4 / attack nodes
// ─────────────────────────────────────────────────────────────
function SpinRing({ color }) {
  const ref = useRef();
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 1.8; });
  return (
    <mesh ref={ref}>
      <torusGeometry args={[0.85, 0.04, 8, 40]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2} />
    </mesh>
  );
}

// ─────────────────────────────────────────────────────────────
// SINGLE ASSET NODE
// ─────────────────────────────────────────────────────────────
function AssetNode({ node, pos, onSelect, isPath, isActive, isCleared, isSelected }) {
  const [hov, setHov] = useState(false);
  const groupRef = useRef();

  const style  = getStyle(node.type);
  const isSIL4 = String(node.functional_safety_level || "").toUpperCase().includes("SIL4");

  const glowCol = isActive  ? "#ff3355"
                : isCleared ? "#00ff88"
                : isPath    ? "#ff7700"
                : isSelected? "#00e5ff"
                : hov       ? "#88ddff"
                : style.col;

  const emiI = isActive ? 2.5 : isCleared ? 1.4 : isPath ? 1.2 : hov ? 1.0 : style.emi;

  // Gentle float
  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    groupRef.current.position.y = pos[1] + Math.sin(clock.getElapsedTime() * 0.7 + pos[0]) * 0.07;
  });

  const shortLabel = node.label?.length > 16 ? node.label.slice(0, 14) + "…" : node.label;

  return (
    <group
      ref={groupRef}
      position={[pos[0], pos[1], pos[2]]}
      onClick={(e) => { e.stopPropagation(); onSelect(node); }}
      onPointerOver={(e) => { e.stopPropagation(); setHov(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHov(false); document.body.style.cursor = "default"; }}
    >
      {/* Outer glow sphere for highlighted nodes */}
      {(isPath || isSelected || isCleared || hov) && (
        <mesh>
          <sphereGeometry args={[1.0, 10, 10]} />
          <meshStandardMaterial
            color={glowCol} emissive={glowCol} emissiveIntensity={0.3}
            transparent opacity={0.12} side={THREE.BackSide}
          />
        </mesh>
      )}

      {/* Spinning ring for SIL4 or active attack */}
      {(isSIL4 || isActive) && <SpinRing color={isActive ? "#ff3355" : "#ff2244"} />}

      <NodeGeom type={node.type} color={glowCol} emissiveIntensity={emiI} isActive={isActive} />

      {/* Label — always show for path nodes, hover for others */}
      {(hov || isSelected || isPath || isActive) && (
        <Billboard position={[0, 0.95, 0]}>
          <Text
            fontSize={0.28}
            color={glowCol}
            anchorX="center"
            maxWidth={3.5}
            outlineColor="#000"
            outlineWidth={0.04}
          >
            {shortLabel}
          </Text>
          <Text
            position={[0, -0.32, 0]}
            fontSize={0.16}
            color="rgba(180,220,255,0.7)"
            anchorX="center"
            outlineColor="#000"
            outlineWidth={0.02}
          >
            {node.purdue_level}
          </Text>
        </Billboard>
      )}

      {/* SIL label */}
      {node.functional_safety_level && (
        <Billboard position={[0, -0.8, 0]}>
          <Text fontSize={0.2} color="#ff3355" anchorX="center" outlineColor="#000" outlineWidth={0.03}>
            ⚡ {node.functional_safety_level}
          </Text>
        </Billboard>
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────
// PURDUE LAYER SLAB
// ─────────────────────────────────────────────────────────────
function LayerSlab({ y, label, color, width }) {
  return (
    <group position={[0, y - 0.75, -0.5]}>
      <mesh>
        <boxGeometry args={[width, 0.08, 2.5]} />
        <meshStandardMaterial
          color={color} emissive={color} emissiveIntensity={0.4}
          transparent opacity={0.35} roughness={0.9}
        />
      </mesh>
      {/* Edge glow */}
      <lineSegments>
        <edgesGeometry args={[new THREE.BoxGeometry(width, 0.08, 2.5)]} />
        <lineBasicMaterial color="#00e5ff" transparent opacity={0.2} />
      </lineSegments>
      {/* Label at left edge */}
      <Billboard position={[-width / 2 - 0.8, 0.4, 0]}>
        <Text fontSize={0.22} color="#0099aa" anchorX="right" maxWidth={5}>
          {label}
        </Text>
      </Billboard>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────
// EDGES
// ─────────────────────────────────────────────────────────────
function Edges({ connections, positions, attackEdgeSet }) {
  return (
    <>
      {connections.map((c, i) => {
        const a = positions[c.source];
        const b = positions[c.target];
        if (!a || !b) return null;
        const isAtk = attackEdgeSet.has(`${c.source}|${c.target}`)
                   || attackEdgeSet.has(`${c.target}|${c.source}`);
        const col = isAtk          ? "#ff3355"
                  : c.encrypted    ? "#00cc55"
                  : c.safety_related ? "#ff8800"
                  : "#00e5ff";
        const op  = isAtk ? 0.9 : c.encrypted ? 0.4 : 0.18;
        return (
          <Line
            key={i}
            points={[a, b]}
            color={col}
            lineWidth={isAtk ? 2.5 : 1}
            transparent
            opacity={op}
            dashed={isAtk || c.cross_zone}
            dashSize={0.4}
            gapSize={0.2}
          />
        );
      })}
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// ATTACK PARTICLES
// ─────────────────────────────────────────────────────────────
function AttackParticle({ pathPos, offset = 0, speed = 1.0 }) {
  const ref  = useRef();
  const prog = useRef(offset);

  useFrame((_, dt) => {
    prog.current += dt * speed;
    const seg  = pathPos.length - 1;
    const t    = prog.current % seg;
    const idx  = Math.floor(t);
    const frac = t - idx;
    const p0   = pathPos[idx];
    const p1   = pathPos[idx + 1];
    if (ref.current && p0 && p1) {
      ref.current.position.set(
        p0[0] + (p1[0] - p0[0]) * frac,
        p0[1] + (p1[1] - p0[1]) * frac + 0.25,
        p0[2] + (p1[2] - p0[2]) * frac,
      );
    }
  });

  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.15, 8, 8]} />
      <meshStandardMaterial color="#ff3355" emissive="#ff3355" emissiveIntensity={4} />
    </mesh>
  );
}

// ─────────────────────────────────────────────────────────────
// SCENE INNARDS
// ─────────────────────────────────────────────────────────────
function SceneContent({ positions, nodes, connections, attackSet, activeId, clearedSet, selectedId, onSelect, attackEdge, pathPos }) {
  // Max x spread for slab width
  const maxX = useMemo(() => {
    let m = 10;
    Object.values(positions).forEach(([x]) => { if (Math.abs(x) > m) m = Math.abs(x); });
    return m + 3;
  }, [positions]);

  return (
    <>
      {/* Lights */}
      <ambientLight intensity={0.5} color="#b8d4ff" />
      <directionalLight position={[20, 30, 20]} intensity={0.8} color="#ffffff" castShadow />
      <directionalLight position={[-20, 10, -10]} intensity={0.4} color="#4488ff" />
      <pointLight position={[0, 0, 15]} intensity={0.6} color="#00e5ff" distance={80} />

      {/* Purdue slabs */}
      {LAYER_DEFS.map((l) => (
        <LayerSlab key={l.y} y={l.y} label={l.label} color={l.color} width={maxX * 2} />
      ))}

      {/* Edges */}
      <Edges connections={connections} positions={positions} attackEdgeSet={attackEdge} />

      {/* Nodes */}
      {nodes.map((n) => {
        const p = positions[n.id];
        if (!p) return null;
        return (
          <AssetNode
            key={n.id}
            node={n}
            pos={p}
            onSelect={onSelect}
            isPath={attackSet.has(n.id)}
            isActive={n.id === activeId}
            isCleared={clearedSet.has(n.id)}
            isSelected={n.id === selectedId}
          />
        );
      })}

      {/* Attack particles */}
      {pathPos.length >= 2 && (
        <>
          <AttackParticle pathPos={pathPos} offset={0}   speed={1.0} />
          <AttackParticle pathPos={pathPos} offset={0.5} speed={1.4} />
          <AttackParticle pathPos={pathPos} offset={1.2} speed={0.7} />
        </>
      )}

      {/* Floor grid */}
      <gridHelper args={[200, 80, "#001a2a", "#001a2a"]} position={[0, -11, 0]} />
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// ASSET INSPECTOR  (HTML overlay, outside canvas)
// ─────────────────────────────────────────────────────────────
function Inspector({ node, onClose }) {
  if (!node) return null;
  const s = getStyle(node.type);
  const silCol = node.functional_safety_level?.includes("SIL4") ? "#ff3355"
               : node.functional_safety_level?.includes("SIL3") ? "#ff8800"
               : "#00e5ff";

  const rows = [
    ["ID",           node.id],
    ["Type",         node.type],
    ["Zone",         node.zone],
    ["Purdue Level", node.purdue_level],
    ["Cluster",      node.cluster],
    ["Criticality",  node.criticality],
    ["SIL",          node.functional_safety_level || "—"],
    ["Safety",       node.safety_critical  ? "⚠ VITAL" : "Non-vital"],
    ["Trusted Zone", node.is_trusted_zone  ? "✓ Yes"   : "✗ No"],
    ["Radio Exposed",node.radio_exposed    ? "⚠ Yes"   : "No"],
    ["Eng. Access",  node.engineering_access ? "⚠ Yes" : "No"],
    ["Internet Exp.",node.internet_exposed ? "⚠ Yes"   : "No"],
    ["Logic DL",     node.logic_download_capable ? "⚠ Yes" : "No"],
  ];

  return (
    <div style={{
      position: "absolute", top: 12, right: 12, zIndex: 50,
      width: 278,
      background: "rgba(2,5,18,.98)",
      border: `1px solid ${s.col}55`,
      borderRadius: 6,
      boxShadow: `0 0 30px ${s.col}33, 0 8px 40px rgba(0,0,0,.9)`,
      fontFamily: "Share Tech Mono, monospace",
      overflow: "hidden",
    }}>
      {/* Header */}
      <div style={{
        background: `${s.col}15`,
        borderBottom: `1px solid ${s.col}30`,
        padding: "10px 14px",
        display: "flex", justifyContent: "space-between", alignItems: "flex-start",
      }}>
        <div>
          <div style={{ fontSize: 8, color: s.col, letterSpacing: 2, marginBottom: 4,
            fontFamily: "Orbitron, sans-serif" }}>
            ASSET INSPECTOR
          </div>
          <div style={{ fontSize: 13, color: "#fff", fontWeight: 600, fontFamily: "Exo 2, sans-serif",
            maxWidth: 200, lineHeight: 1.3 }}>
            {node.label}
          </div>
        </div>
        <button onClick={onClose} style={{
          background: "rgba(255,51,85,.15)", border: "1px solid rgba(255,51,85,.4)",
          color: "#ff3355", borderRadius: 3, cursor: "pointer",
          padding: "3px 8px", fontSize: 16, lineHeight: 1, flexShrink: 0,
        }}>×</button>
      </div>

      {/* Rows */}
      <div style={{ padding: "8px 14px 12px" }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{
            display: "flex", justifyContent: "space-between",
            padding: "3px 0",
            borderBottom: "1px solid rgba(0,229,255,.07)",
            fontSize: 10,
          }}>
            <span style={{ color: "rgba(200,230,255,.4)" }}>{k}</span>
            <span style={{
              color: k === "SIL" ? silCol : k === "Safety" && node.safety_critical ? "#ff3355" : "#00e5ff",
              maxWidth: 165, textAlign: "right",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{v || "—"}</span>
          </div>
        ))}
        {node.notes && (
          <div style={{ marginTop: 8, fontSize: 10, color: "rgba(200,230,255,.5)", lineHeight: 1.6,
            borderTop: "1px solid rgba(0,229,255,.1)", paddingTop: 8 }}>
            {node.notes}
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// CAMERA HUD
// ─────────────────────────────────────────────────────────────
function CamHUD({ ctrlRef }) {
  const BTN = (label, fn, col = "#00e5ff", keyVal) => (
    <button key={keyVal || label} onClick={fn} style={{
      width: 38, height: 38,
      background: "rgba(0,5,18,.92)",
      border: `1px solid ${col}44`,
      borderRadius: 4, color: col,
      fontSize: typeof label === "string" && label.length <= 2 ? 18 : 11,
      cursor: "pointer", fontFamily: "Share Tech Mono, monospace",
      display: "flex", alignItems: "center", justifyContent: "center",
      transition: "all .15s",
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.background = `${col}22`;
      e.currentTarget.style.borderColor = col;
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.background = "rgba(0,5,18,.92)";
      e.currentTarget.style.borderColor = `${col}44`;
    }}>
      {label}
    </button>
  );

  const zoom = (d) => {
    const c = ctrlRef.current;
    if (!c) return;
    const dir = new THREE.Vector3();
    c.object.getWorldDirection(dir);
    c.object.position.addScaledVector(dir, d * 4);
    c.update();
  };

  const pan = (dx, dy) => {
    const c = ctrlRef.current;
    if (!c) return;
    const right = new THREE.Vector3();
    const up    = new THREE.Vector3(0, 1, 0);
    c.object.getWorldDirection(right);
    right.cross(up).normalize();
    c.object.position.addScaledVector(right, dx * 2.5);
    c.object.position.addScaledVector(up,    dy * 2.5);
    c.target.addScaledVector(right, dx * 2.5);
    c.target.addScaledVector(up,    dy * 2.5);
    c.update();
  };

  const home = () => {
    const c = ctrlRef.current;
    if (!c) return;
    c.object.position.set(0, 2, 55);
    c.target.set(0, 2, 0);
    c.update();
  };

  return (
    <div style={{
      position: "absolute", bottom: 16, right: 16, zIndex: 40,
      display: "flex", flexDirection: "column", gap: 4, userSelect: "none",
    }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {BTN("+", () => zoom(1))}
        {BTN("−", () => zoom(-1))}
      </div>
      <div style={{
        display: "grid", gridTemplateColumns: "38px 38px 38px",
        gap: 3, marginTop: 4,
      }}>
        {BTN("", () => {}, "#00e5ff", "empty-1")}
        {BTN("↑", () => pan(0,  1))}
        {BTN("", () => {}, "#00e5ff", "empty-2")}
        {BTN("←", () => pan(-1, 0))}
        {BTN("⌂", home, "#ffe600")}
        {BTN("→", () => pan( 1, 0))}
        {BTN("", () => {}, "#00e5ff", "empty-3")}
        {BTN("↓", () => pan(0, -1))}
        {BTN("", () => {}, "#00e5ff", "empty-4")}
      </div>
      <div style={{
        fontSize: 8, fontFamily: "Share Tech Mono, monospace",
        color: "rgba(0,229,255,.4)", textAlign: "center", marginTop: 2,
      }}>DRAG · SCROLL · ORBIT</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// LEGEND
// ─────────────────────────────────────────────────────────────
function Legend() {
  const items = [
    { c: "#ff3355", l: "SIL4 / Active Attack" },
    { c: "#ff7700", l: "Attack Path Node" },
    { c: "#00ff88", l: "Cleared / Safe" },
    { c: "#00e5ff", l: "Selected Asset" },
    { c: "#ffcc33", l: "Engineering Access" },
    { c: "#00cc55", l: "Encrypted Conduit" },
    { c: "#ff4444", l: "Unencrypted Conduit" },
    { c: "#ff8800", l: "Safety Conduit" },
  ];
  return (
    <div style={{
      position: "absolute", bottom: 16, left: 16, zIndex: 40,
      background: "rgba(2,5,18,.9)",
      border: "1px solid rgba(0,229,255,.15)",
      borderRadius: 5, padding: "10px 14px",
      fontFamily: "Share Tech Mono, monospace",
    }}>
      <div style={{
        fontSize: 8, color: "rgba(0,229,255,.5)", letterSpacing: 2,
        marginBottom: 8, fontFamily: "Orbitron, sans-serif",
      }}>LEGEND</div>
      {items.map((i) => (
        <div key={i.l} style={{
          display: "flex", alignItems: "center", gap: 8,
          marginBottom: 4, fontSize: 9, color: "rgba(200,230,255,.7)",
        }}>
          <div style={{
            width: 10, height: 10, borderRadius: 2, background: i.c,
            boxShadow: `0 0 6px ${i.c}`, flexShrink: 0,
          }}/>
          {i.l}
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
  const ctrlRef     = useRef();
  const [selected, setSelected] = useState(null);

  const positions = useMemo(() => buildLayout(nodes), [nodes]);

  const attackSet  = useMemo(() => new Set(attackNodeIds),  [attackNodeIds]);
  const clearedSet = useMemo(() => new Set(clearedNodeIds), [clearedNodeIds]);

  const attackEdge = useMemo(() => {
    const s = new Set();
    for (let i = 0; i < attackNodeIds.length - 1; i++) {
      s.add(`${attackNodeIds[i]}|${attackNodeIds[i + 1]}`);
    }
    return s;
  }, [attackNodeIds]);

  const pathPos = useMemo(() =>
    attackNodeIds.map((id) => positions[id]).filter(Boolean),
  [attackNodeIds, positions]);

  return (
    <div style={{ width: "100%", height: "100%", position: "relative", background: "#020812" }}>

      {/* ── CANVAS ───────────────────────────────────── */}
      <Canvas
        shadows
        camera={{ position: [0, 2, 55], fov: 50, near: 0.1, far: 600 }}
        gl={{ antialias: true }}
        style={{ width: "100%", height: "100%" }}
        onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}
      >
        <color attach="background" args={["#020812"]} />

        <OrbitControls
          ref={ctrlRef}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.5}
          zoomSpeed={1.0}
          panSpeed={0.8}
          minDistance={5}
          maxDistance={150}
          target={[0, 2, 0]}
        />

        <Suspense fallback={null}>
          <SceneContent
            positions={positions}
            nodes={nodes}
            connections={connections}
            attackSet={attackSet}
            activeId={activeNodeId}
            clearedSet={clearedSet}
            selectedId={selected?.id}
            onSelect={setSelected}
            attackEdge={attackEdge}
            pathPos={pathPos}
          />
        </Suspense>
      </Canvas>

      {/* ── HTML OVERLAYS ─────────────────────────────── */}
      <Inspector node={selected} onClose={() => setSelected(null)} />
      <CamHUD ctrlRef={ctrlRef} />
      <Legend />

      {/* Top-left badge */}
      <div style={{
        position: "absolute", top: 12, left: 12, zIndex: 40,
        fontFamily: "Share Tech Mono, monospace", fontSize: 10,
        color: "rgba(0,229,255,.65)",
        background: "rgba(2,5,18,.8)",
        border: "1px solid rgba(0,229,255,.18)",
        borderRadius: 3, padding: "5px 12px",
      }}>
        {nodes.length} ASSETS · {connections.length} CONDUITS
        {attackNodeIds.length > 0 && (
          <span style={{ color: "#ff3355", marginLeft: 12 }}>
            ⚡ {attackNodeIds.length} IN PATH
          </span>
        )}
      </div>

      {/* Tip when nothing selected */}
      {!selected && attackNodeIds.length === 0 && (
        <div style={{
          position: "absolute", top: 12, left: "50%",
          transform: "translateX(-50%)", zIndex: 40,
          fontFamily: "Share Tech Mono, monospace", fontSize: 10,
          color: "rgba(0,229,255,.4)",
          background: "rgba(2,5,18,.7)",
          border: "1px solid rgba(0,229,255,.1)",
          borderRadius: 3, padding: "4px 14px",
          pointerEvents: "none",
        }}>
          Click any node to inspect · Drag to orbit · Scroll to zoom
        </div>
      )}
    </div>
  );
}
