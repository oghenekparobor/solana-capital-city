"use client";
// AI Row as an industrial district. On the block, each big project is a factory hall with a
// compute stack whose height follows its market cap. Out on the new peninsula: data-centre halls,
// a robot factory with arms working a conveyor, a yard of robots (one per smaller AI Row project,
// hover and click like any building), delivery drones, a substation, solar and wind.
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { pick } from "./assets";
import { LANDMARK_FOOT, landmarkHeight, type CapRange, type SceneBuilding } from "./City";
import { cloneMaterials, Instances, isDrag, useNormalized, type InstanceItem } from "./gltf";
import { hoverStore } from "./hover";
import { ANNEX, CURB, HW, LX, LZ, rng, SLOTS } from "./layout";
import type { Spot } from "./sim";

const CYAN = "#22d3ee";
const ASPHALT = "#565c69";
const PAD = "#aeb2b8";
const IND = (n: string) => `/models/industrial/${n}.glb`;
const FACTORIES = ["a", "b", "c", "g", "l", "m", "r", "t"].map((k) => IND(`building-${k}`));
const HALL_H = 1.5;

export const hoverHandlers = (b: SceneBuilding, onPick?: (id: string) => void) => ({
  onPointerOver: (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "pointer";
    hoverStore.set({ ...b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
  },
  onPointerMove: (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    hoverStore.set({ ...b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
  },
  onPointerOut: () => {
    document.body.style.cursor = "";
    hoverStore.set(null);
  },
  onClick: (e: ThreeEvent<MouseEvent>) => {
    if (isDrag(e)) return;
    e.stopPropagation();
    onPick?.(b.coinId);
  },
});

// ---------- the district's landmarks: factory halls with compute stacks ----------

export function AIFactory({ b, spot, capRange, onPick }: { b: SceneBuilding; spot: Spot; capRange: CapRange; onPick: (coinId: string) => void }) {
  const { obj, size } = useNormalized(pick(FACTORIES, b.coinId));
  const hall = useMemo(() => {
    const o = obj.clone(true);
    cloneMaterials(o, (m) => {
      m.metalness = 0;
      m.roughness = Math.max(0.6, m.roughness ?? 0.8);
    });
    return o;
  }, [obj]);
  const xz = (LANDMARK_FOOT * 0.92) / Math.max(size.x, size.z);
  const stack = useRef<THREE.Group>(null);
  const beacon = useRef<THREE.MeshStandardMaterial>(null);
  const rings = useRef<THREE.MeshStandardMaterial[]>([]);
  const live = useRef(b.marketCap);
  live.current = b.marketCap;
  useFrame(({ clock }, dt) => {
    const g = stack.current;
    if (!g) return;
    // The stack makes up the rest of the height a tower would have.
    const want = Math.max(0.6, landmarkHeight(live.current, capRange) - HALL_H);
    g.scale.y += (want - g.scale.y) * (1 - Math.exp(-dt * 6));
    const t = clock.elapsedTime;
    if (beacon.current) beacon.current.emissiveIntensity = Math.sin(t * 3 + spot.x) > 0.3 ? 3 : 0.2;
    // Light rings run up the stack, like data being pushed through.
    rings.current.forEach((m, i) => m && (m.emissiveIntensity = 0.4 + Math.max(0, Math.sin(t * 2.5 - i * 0.9)) * 2.2));
  });
  return (
    <group position={[spot.x, spot.y + 0.02, spot.z]} rotation-y={spot.rot} {...hoverHandlers(b, onPick)}>
      <primitive object={hall} scale={[xz, HALL_H / size.y, xz]} />
      <group position={[0.75, HALL_H, -0.75]}>
        <group ref={stack} scale={[1, 1, 1]}>
          <mesh position-y={0.5} castShadow>
            <cylinderGeometry args={[0.3, 0.38, 1, 14]} />
            <meshStandardMaterial color="#d6dade" roughness={0.6} />
          </mesh>
          {[0.25, 0.5, 0.75].map((f, i) => (
            <mesh key={f} position-y={f}>
              <cylinderGeometry args={[0.36 - f * 0.06, 0.36 - f * 0.06, 0.04, 14]} />
              <meshStandardMaterial ref={(m) => void (m && (rings.current[i] = m))} color={CYAN} emissive={CYAN} emissiveIntensity={1} />
            </mesh>
          ))}
          <mesh position-y={1.0}>
            <cylinderGeometry args={[0.34, 0.31, 0.03, 14]} />
            <meshStandardMaterial color="#3b4252" />
          </mesh>
        </group>
      </group>
      <Beacon stack={stack} material={beacon} />
    </group>
  );
}

/** The aircraft warning light sits on the top of the stack as it grows. */
function Beacon({ stack, material }: { stack: React.RefObject<THREE.Group | null>; material: React.RefObject<THREE.MeshStandardMaterial | null> }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (ref.current && stack.current) ref.current.position.y = HALL_H + stack.current.scale.y + 0.08;
  });
  return (
    <mesh ref={ref} position={[0.75, HALL_H + 1, -0.75]}>
      <sphereGeometry args={[0.08, 10, 8]} />
      <meshStandardMaterial ref={material} color="#ef4444" emissive="#ef4444" emissiveIntensity={2} />
    </mesh>
  );
}

const AI = SLOTS.find((s) => s.theme === "ai")!;

/** Concrete apron with hazard lines over the district block. */
function Apron() {
  const x0 = AI.X + 1.0, x1 = AI.X1 - 1.0, z0 = AI.Y + 1.0, z1 = AI.Y1 - 1.0;
  const third = (x1 - x0) / 3;
  const lines = [
    ...[1, 2].map((k) => ({ x: x0 + third * k, z: (z0 + z1) / 2, w: 0.08, d: z1 - z0 })),
    ...[1, 2].map((k) => ({ x: (x0 + x1) / 2, z: z0 + third * k, w: x1 - x0, d: 0.08 })),
  ];
  return (
    <group>
      <mesh position={[(AI.X + AI.X1) / 2, CURB + 0.025, (AI.Y + AI.Y1) / 2]} receiveShadow>
        <boxGeometry args={[AI.X1 - AI.X - 1.9, 0.01, AI.Y1 - AI.Y - 1.9]} />
        <meshStandardMaterial color="#a9adb3" roughness={1} />
      </mesh>
      {lines.map((l, i) => (
        <mesh key={i} position={[l.x, CURB + 0.033, l.z]}>
          <boxGeometry args={[l.w, 0.006, l.d]} />
          <meshStandardMaterial color="#e2b23c" />
        </mesh>
      ))}
    </group>
  );
}

// ---------- the peninsula ----------

const RX = ANNEX.roadX;
const EAST_X = LX[LX.length - 1];
/** Plots between the peninsula's roads. */
const NORTH = { x0: EAST_X + HW + 1.0, x1: ANNEX.x1 - 1.6, z0: ANNEX.z0 + 1.0, z1: LZ[2] - HW - 0.3 };
const MID = { x0: EAST_X + HW + 1.0, x1: RX - HW - 0.3, z0: LZ[2] + HW + 0.3, z1: LZ[3] - HW - 0.3 };
const SOUTH = { x0: EAST_X + HW + 1.0, x1: ANNEX.x1 - 1.6, z0: LZ[3] + HW + 0.3, z1: ANNEX.z1 - 1.0 };
const EAST = { x0: RX + HW + 0.3, x1: ANNEX.x1 - 0.8, z0: LZ[2] + HW + 0.3, z1: LZ[3] - HW - 0.3 };

function Roads() {
  const slabs: [number, number, number, number][] = [
    // [x0, z0, x1, z1]
    [EAST_X, LZ[2] - HW, RX + HW, LZ[2] + HW],
    [EAST_X, LZ[3] - HW, RX + HW, LZ[3] + HW],
    [RX - HW, LZ[2] - HW, RX + HW, LZ[3] + HW],
  ];
  const dashes = useMemo(() => {
    const out: [number, number, boolean][] = [];
    for (const z of [LZ[2], LZ[3]]) for (let x = EAST_X + 2.4; x < RX - 1.6; x += 1.15) out.push([x, z, true]);
    for (let z = LZ[2] + 1.8; z < LZ[3] - 1.6; z += 1.15) out.push([RX, z, false]);
    return out;
  }, []);
  const pads = [NORTH, MID, SOUTH, EAST];
  return (
    <group>
      {slabs.map(([x0, z0, x1, z1], i) => (
        <mesh key={i} position={[(x0 + x1) / 2, 0.02, (z0 + z1) / 2]} receiveShadow>
          <boxGeometry args={[x1 - x0, 0.04, z1 - z0]} />
          <meshStandardMaterial color={ASPHALT} roughness={0.95} />
        </mesh>
      ))}
      {dashes.map(([x, z, alongX], i) => (
        <mesh key={i} position={[x, 0.046, z]}>
          <boxGeometry args={alongX ? [0.6, 0.012, 0.09] : [0.09, 0.012, 0.6]} />
          <meshStandardMaterial color="#f3efe4" />
        </mesh>
      ))}
      {pads.map((p, i) => (
        <mesh key={i} position={[(p.x0 + p.x1) / 2, 0.05, (p.z0 + p.z1) / 2]} receiveShadow>
          <boxGeometry args={[p.x1 - p.x0, 0.1, p.z1 - p.z0]} />
          <meshStandardMaterial color={PAD} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** Data-centre halls with blinking server lights along their fronts and fans on the roofs. */
function DataCentres() {
  const halls = useMemo(() => {
    const n = 3, gap = 1.0, w = (NORTH.x1 - NORTH.x0 - gap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => ({ x: NORTH.x0 + w / 2 + i * (w + gap), w }));
  }, []);
  const d = NORTH.z1 - NORTH.z0 - 0.8, cz = (NORTH.z0 + NORTH.z1) / 2, H = 1.7;
  const leds = useMemo(() => {
    const out: [number, number, number][] = [];
    for (const h of halls)
      for (let x = h.x - h.w / 2 + 0.3; x < h.x + h.w / 2 - 0.2; x += 0.22) for (const y of [0.45, 0.75, 1.05, 1.35]) out.push([x, y, cz + d / 2 + 0.01]);
    return out;
  }, [halls, cz, d]);
  const ledRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ledRef.current;
    if (!m) return;
    const o = new THREE.Object3D();
    leds.forEach(([x, y, z], i) => {
      o.position.set(x, y, z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, new THREE.Color(CYAN));
    });
    m.instanceMatrix.needsUpdate = true;
  }, [leds]);
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const m = ledRef.current;
    if (!m || !m.instanceColor) return;
    // Server lights flicker in a pattern that moves along the racks.
    const t = Math.floor(clock.elapsedTime * 6);
    for (let i = 0; i < leds.length; i++) {
      const on = ((i * 7919 + t * 31) % 13) > 3;
      m.setColorAt(i, on ? c.set(i % 9 === 0 ? "#a3e635" : CYAN) : c.set("#1e293b"));
    }
    m.instanceColor.needsUpdate = true;
  });
  const fans = useRef<THREE.Group[]>([]);
  useFrame((_, dt) => fans.current.forEach((f) => f && (f.rotation.y += dt * 6)));
  return (
    <group>
      {halls.map((h, i) => (
        <group key={i}>
          <mesh position={[h.x, H / 2 + 0.1, cz]} castShadow receiveShadow>
            <boxGeometry args={[h.w, H, d]} />
            <meshStandardMaterial color="#3b4252" roughness={0.7} />
          </mesh>
          <mesh position={[h.x, H + 0.13, cz]}>
            <boxGeometry args={[h.w + 0.1, 0.06, d + 0.1]} />
            <meshStandardMaterial color="#cbd5e1" />
          </mesh>
          {/* Cooling fans in housings along the roof. */}
          {[-1, 0, 1].map((k) => (
            <group key={k} position={[h.x + k * (h.w / 3.2), H + 0.3, cz - 0.2]}>
              <mesh>
                <cylinderGeometry args={[0.42, 0.42, 0.3, 16]} />
                <meshStandardMaterial color="#94a3b8" />
              </mesh>
              <group ref={(g) => void (g && (fans.current[i * 3 + k + 1] = g))} position-y={0.16}>
                {[0, 1, 2].map((b) => (
                  <mesh key={b} rotation-y={(b * Math.PI * 2) / 3}>
                    <boxGeometry args={[0.7, 0.02, 0.12]} />
                    <meshStandardMaterial color="#1f2937" />
                  </mesh>
                ))}
              </group>
            </group>
          ))}
          {/* An "AI" mark on the end wall. */}
          <mesh position={[h.x - h.w / 2 + 0.6, 1.25, cz + d / 2 + 0.02]}>
            <planeGeometry args={[0.7, 0.35]} />
            <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={0.8} />
          </mesh>
        </group>
      ))}
      <instancedMesh ref={ledRef} args={[undefined, undefined, leds.length]} frustumCulled={false}>
        <boxGeometry args={[0.1, 0.06, 0.02]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** One robot arm on the line: a turning base, two jointed segments and a gripper. */
function RobotArm({ x, z, side, phase }: { x: number; z: number; side: number; phase: number }) {
  const base = useRef<THREE.Group>(null);
  const upper = useRef<THREE.Group>(null);
  const fore = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 1.4 + phase;
    // Swing over the belt, dip, lift and swing back to the bench.
    if (base.current) base.current.rotation.y = (side > 0 ? Math.PI : 0) + Math.sin(t) * 1.1;
    if (upper.current) upper.current.rotation.z = -0.5 + Math.sin(t * 2) * 0.25;
    if (fore.current) fore.current.rotation.z = 1.2 + Math.sin(t * 2 + 1) * 0.35;
  });
  return (
    <group position={[x, 0.1, z]}>
      <mesh position-y={0.12}>
        <cylinderGeometry args={[0.28, 0.32, 0.24, 14]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <group ref={base} position-y={0.24}>
        <mesh position-y={0.1}>
          <cylinderGeometry args={[0.2, 0.22, 0.2, 12]} />
          <meshStandardMaterial color="#f59e0b" />
        </mesh>
        <group ref={upper} position-y={0.2}>
          <mesh position-x={0.4} castShadow>
            <boxGeometry args={[0.8, 0.14, 0.14]} />
            <meshStandardMaterial color="#f59e0b" />
          </mesh>
          <group ref={fore} position-x={0.8}>
            <mesh>
              <sphereGeometry args={[0.1, 10, 8]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position-x={0.32} castShadow>
              <boxGeometry args={[0.64, 0.11, 0.11]} />
              <meshStandardMaterial color="#f59e0b" />
            </mesh>
            <mesh position-x={0.68}>
              <boxGeometry args={[0.1, 0.12, 0.22]} />
              <meshStandardMaterial color="#1f2937" />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

/** The robot factory: an open shed with a conveyor line, robot arms either side and crates moving through. */
function RobotFactory() {
  const x0 = MID.x0 + 0.4, x1 = MID.x0 + (MID.x1 - MID.x0) * 0.58, cz = (MID.z0 + MID.z1) / 2;
  const len = x1 - x0;
  const crates = useRef<THREE.Group[]>([]);
  const N = 9;
  useFrame(({ clock }) => {
    crates.current.forEach((g, i) => {
      if (!g) return;
      const f = ((clock.elapsedTime * 0.5) / len + i / N) % 1;
      g.position.x = x0 + 0.4 + f * (len - 0.8);
      // Crates start as bare frames and leave as finished, lit units.
      g.scale.setScalar(0.6 + f * 0.4);
    });
  });
  const arms = useMemo(() => {
    const n = 4;
    return Array.from({ length: n }, (_, i) => ({ x: x0 + 1.2 + (i * (len - 2.4)) / (n - 1), side: i % 2 ? 1 : -1 }));
  }, [x0, len]);
  const cols: [number, number][] = [];
  for (let k = 0; k <= 4; k++) for (const z of [MID.z0 + 0.5, MID.z1 - 0.5]) cols.push([x0 + (k * len) / 4, z]);
  return (
    <group>
      {/* The belt. */}
      <mesh position={[(x0 + x1) / 2, 0.38, cz]} castShadow>
        <boxGeometry args={[len, 0.12, 0.7]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      {[-0.38, 0.38].map((dz) => (
        <mesh key={dz} position={[(x0 + x1) / 2, 0.42, cz + dz]}>
          <boxGeometry args={[len, 0.08, 0.06]} />
          <meshStandardMaterial color="#facc15" />
        </mesh>
      ))}
      {Array.from({ length: Math.floor(len / 1.2) }, (_, k) => (
        <mesh key={k} position={[x0 + 0.6 + k * 1.2, 0.2, cz]}>
          <boxGeometry args={[0.1, 0.3, 0.5]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
      ))}
      {Array.from({ length: N }, (_, i) => (
        <group key={i} ref={(g) => void (g && (crates.current[i] = g))} position={[x0, 0.6, cz]}>
          <mesh castShadow>
            <boxGeometry args={[0.34, 0.3, 0.34]} />
            <meshStandardMaterial color={i % 3 === 0 ? "#e2e8f0" : "#cbd5e1"} />
          </mesh>
          <mesh position-y={0.16}>
            <boxGeometry args={[0.2, 0.02, 0.2]} />
            <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={1} />
          </mesh>
        </group>
      ))}
      {arms.map((a, i) => (
        <RobotArm key={i} x={a.x} z={cz + a.side * 1.05} side={a.side} phase={i * 1.3} />
      ))}
      {/* Shed frame: columns and a sawtooth roof over the back half, open at the front so the line shows. */}
      {cols.map(([x, z], i) => (
        <mesh key={i} position={[x, 1.35, z]}>
          <boxGeometry args={[0.14, 2.5, 0.14]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>
      ))}
      {[MID.z0 + 0.5, MID.z1 - 0.5].map((z) => (
        <mesh key={z} position={[(x0 + x1) / 2, 2.6, z]}>
          <boxGeometry args={[len + 0.2, 0.16, 0.16]} />
          <meshStandardMaterial color="#64748b" />
        </mesh>
      ))}
      {Array.from({ length: 4 }, (_, k) => (
        <mesh key={k} position={[x0 + (k + 0.5) * (len / 4), 2.85, MID.z0 + 1.6]} rotation-x={-0.5} castShadow>
          <boxGeometry args={[len / 4 - 0.05, 0.08, 2.4]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
      ))}
    </group>
  );
}

/** A small robot: box body, a head with a glowing visor, antenna, swinging arms. */
function Robot({ b, c, i, onPick }: { b: SceneBuilding; c: { cx: number; cz: number; rx: number; rz: number; v: number; ph: number }; i: number; onPick?: (id: string) => void }) {
  const ref = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Mesh>(null);
  const armR = useRef<THREE.Mesh>(null);
  const tint = useMemo(() => ["#e2e8f0", "#cbd5e1", "#fde68a", "#bae6fd", "#f5d0fe"][i % 5], [i]);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    // Patrol an oval, pausing now and then as if scanning.
    const pause = Math.max(0, Math.sin(t * 0.4 + c.ph)) > 0.85;
    const a = c.ph + t * c.v;
    g.position.set(c.cx + Math.cos(a) * c.rx, 0.1 + (pause ? 0 : Math.abs(Math.sin(t * 8 + i)) * 0.03), c.cz + Math.sin(a) * c.rz);
    g.rotation.y = Math.atan2(-Math.sin(a) * c.rx, Math.cos(a) * c.rz) * (c.v > 0 ? 1 : -1);
    const swing = pause ? 0 : Math.sin(t * 8 + i) * 0.6;
    if (armL.current) armL.current.rotation.x = swing;
    if (armR.current) armR.current.rotation.x = -swing;
  });
  return (
    <group ref={ref} {...hoverHandlers(b, onPick)}>
      <mesh position-y={0.32} castShadow>
        <boxGeometry args={[0.32, 0.36, 0.22]} />
        <meshStandardMaterial color={tint} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position-y={0.62} castShadow>
        <boxGeometry args={[0.24, 0.2, 0.2]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      <mesh position={[0, 0.63, 0.105]}>
        <boxGeometry args={[0.18, 0.06, 0.01]} />
        <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={2} />
      </mesh>
      <mesh position-y={0.8}>
        <cylinderGeometry args={[0.012, 0.012, 0.16, 6]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <mesh position-y={0.89}>
        <sphereGeometry args={[0.03, 8, 6]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.5} />
      </mesh>
      <mesh ref={armL} position={[-0.2, 0.4, 0]}>
        <boxGeometry args={[0.07, 0.26, 0.07]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      <mesh ref={armR} position={[0.2, 0.4, 0]}>
        <boxGeometry args={[0.07, 0.26, 0.07]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      {[-0.08, 0.08].map((x) => (
        <mesh key={x} position={[x, 0.08, 0]}>
          <boxGeometry args={[0.09, 0.16, 0.1]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
      ))}
      {/* A generous invisible hit box so a small robot is easy to pick. */}
      <mesh position-y={0.45}>
        <boxGeometry args={[0.6, 0.9, 0.6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}

/** The robot yard beside the factory: one robot per smaller AI Row project. */
function RobotYard({ projects, onPick }: { projects: SceneBuilding[]; onPick?: (id: string) => void }) {
  const x0 = MID.x0 + (MID.x1 - MID.x0) * 0.62, x1 = MID.x1 - 0.3;
  const paths = useMemo(() => {
    const r = rng(91);
    return projects.map(() => ({
      cx: x0 + 0.9 + r() * (x1 - x0 - 1.8),
      cz: MID.z0 + 0.9 + r() * (MID.z1 - MID.z0 - 1.8),
      rx: 0.3 + r() * 0.7,
      rz: 0.3 + r() * 0.7,
      v: (0.25 + r() * 0.3) * (r() < 0.5 ? 1 : -1),
      ph: r() * 6.28,
    }));
  }, [projects, x0, x1]);
  return (
    <group>
      {/* Painted test track. */}
      <mesh position={[(x0 + x1) / 2, 0.106, (MID.z0 + MID.z1) / 2]}>
        <boxGeometry args={[x1 - x0, 0.004, MID.z1 - MID.z0 - 0.4]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>
      {projects.map((b, i) => (
        <Robot key={b.coinId} b={b} c={paths[i]} i={i} onPick={onPick} />
      ))}
    </group>
  );
}

/** Delivery drones lifting off the pad, flying a run over AI Row and back. */
function Drones() {
  const pad: [number, number] = [(EAST.x0 + EAST.x1) / 2, (EAST.z0 + EAST.z1) / 2 + 2.5];
  const target: [number, number] = [(AI.X + AI.X1) / 2, (AI.Y + AI.Y1) / 2];
  const refs = useRef<THREE.Group[]>([]);
  const N = 4;
  useFrame(({ clock }) => {
    refs.current.forEach((g, i) => {
      if (!g) return;
      const f = ((clock.elapsedTime / 22 + i / N) % 1) * 2;
      const out = f < 1;
      const u = out ? f : 2 - f;
      const ease = u * u * (3 - 2 * u);
      const side = (i - (N - 1) / 2) * 1.2;
      const x = pad[0] + (target[0] - pad[0]) * ease;
      const z = pad[1] + side * ease + (target[1] - pad[1]) * ease;
      g.position.set(x, 0.5 + Math.sin(Math.PI * u) * 7 + Math.min(u * 20, 1) * 0.5, z);
      g.rotation.y = out ? Math.atan2(target[0] - pad[0], target[1] - pad[1]) : Math.atan2(pad[0] - target[0], pad[1] - target[1]);
      g.children.slice(1, 5).forEach((r) => (r.rotation.y += 0.9));
    });
  });
  return (
    <group>
      <mesh position={[pad[0], 0.12, pad[1]]}>
        <cylinderGeometry args={[1.3, 1.3, 0.04, 28]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <mesh position={[pad[0], 0.145, pad[1]]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.9, 1.05, 28]} />
        <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={0.8} />
      </mesh>
      {Array.from({ length: N }, (_, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))}>
          <mesh>
            <boxGeometry args={[0.3, 0.1, 0.3]} />
            <meshStandardMaterial color="#1f2937" />
          </mesh>
          {[[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]].map(([dx, dz], k) => (
            <mesh key={k} position={[dx, 0.07, dz]}>
              <boxGeometry args={[0.32, 0.01, 0.04]} />
              <meshStandardMaterial color="#94a3b8" />
            </mesh>
          ))}
          <mesh position-y={-0.14}>
            <boxGeometry args={[0.18, 0.14, 0.18]} />
            <meshStandardMaterial color="#d97706" />
          </mesh>
          <mesh position={[0, 0, 0.16]}>
            <sphereGeometry args={[0.035, 8, 6]} />
            <meshStandardMaterial color={CYAN} emissive={CYAN} emissiveIntensity={2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** A substation feeding the data centres: transformers inside a fence, and a pylon. */
function Substation() {
  const cx = (EAST.x0 + EAST.x1) / 2, cz = EAST.z0 + 2.2;
  return (
    <group position={[cx, 0.1, cz]}>
      {[-0.7, 0.7].map((dx) => (
        <group key={dx} position-x={dx}>
          <mesh position-y={0.4} castShadow>
            <boxGeometry args={[0.9, 0.8, 0.9]} />
            <meshStandardMaterial color="#6b7280" />
          </mesh>
          {[-0.25, 0, 0.25].map((k) => (
            <mesh key={k} position={[k, 1.0, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
              <meshStandardMaterial color="#e5e7eb" />
            </mesh>
          ))}
        </group>
      ))}
      {[-1.5, 1.5].map((d) => (
        <mesh key={`a${d}`} position={[0, 0.3, d]}>
          <boxGeometry args={[3.2, 0.6, 0.03]} />
          <meshStandardMaterial color="#9ca3af" transparent opacity={0.6} />
        </mesh>
      ))}
      {[-1.6, 1.6].map((d) => (
        <mesh key={`b${d}`} position={[d, 0.3, 0]}>
          <boxGeometry args={[0.03, 0.6, 3.0]} />
          <meshStandardMaterial color="#9ca3af" transparent opacity={0.6} />
        </mesh>
      ))}
    </group>
  );
}

/** A wind turbine with turning blades. */
function Turbine({ x, z, phase }: { x: number; z: number; phase: number }) {
  const rotor = useRef<THREE.Group>(null);
  useFrame((_, dt) => rotor.current && (rotor.current.rotation.z += dt * 1.2));
  return (
    <group position={[x, 0.1, z]} rotation-y={-Math.PI / 4 + phase}>
      <mesh position-y={2.6} castShadow>
        <cylinderGeometry args={[0.08, 0.16, 5.2, 10]} />
        <meshStandardMaterial color="#f1f5f9" />
      </mesh>
      <mesh position={[0, 5.25, -0.1]}>
        <boxGeometry args={[0.24, 0.24, 0.6]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
      <group ref={rotor} position={[0, 5.25, 0.25]} rotation-z={phase * 3}>
        {[0, 1, 2].map((k) => (
          <mesh key={k} rotation-z={(k * Math.PI * 2) / 3} position={[0, 0, 0]}>
            <boxGeometry args={[0.1, 2.4, 0.03]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Energy() {
  const panels = useMemo<InstanceItem[]>(() => {
    const out: InstanceItem[] = [];
    const x1 = SOUTH.x1 - 7;
    for (let x = SOUTH.x0 + 1.0; x < x1; x += 1.7) for (let z = SOUTH.z0 + 0.9; z < SOUTH.z1 - 0.5; z += 1.15) out.push({ x, z, y: 0.1, foot: 1.5, rot: 0 });
    return out;
  }, []);
  return (
    <group>
      <Suspense fallback={null}>
        <Instances url={IND("solar-panel-landscape-group")} items={panels} />
      </Suspense>
      <Turbine x={SOUTH.x1 - 5.2} z={(SOUTH.z0 + SOUTH.z1) / 2} phase={0} />
      <Turbine x={SOUTH.x1 - 1.8} z={(SOUTH.z0 + SOUTH.z1) / 2 - 0.6} phase={0.7} />
    </group>
  );
}

export function AIRow({ buildings = [], onProject }: { buildings?: SceneBuilding[]; onProject?: (coinId: string) => void }) {
  const robots = useMemo(
    () => buildings.filter((b) => b.district === "ai-row" && !b.landmark).sort((a, b) => b.marketCap - a.marketCap),
    [buildings],
  );
  return (
    <group>
      <Apron />
      <Roads />
      <DataCentres />
      <RobotFactory />
      <RobotYard projects={robots} onPick={onProject} />
      <Substation />
      <Drones />
      <Energy />
    </group>
  );
}
