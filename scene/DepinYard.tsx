"use client";
// DePIN Yards as a working logistics yard. On the block, each big project is a lattice telecom mast
// whose height follows its market cap. Out on the west peninsula: a distribution warehouse with
// trailers at its docks, a truck depot where each smaller DePIN Yards project is a parked truck
// (hover and click like any building), container stacks with a reach stacker, a satellite farm,
// GPU render pods, hotspot poles, a gatehouse with a lifting barrier and trucks running the loop road.
import { useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { hoverHandlers } from "./AIRow";
import { LANDMARK_FOOT, landmarkHeight, type CapRange, type SceneBuilding } from "./City";
import { cloneMaterials, Instances, useNormalized, type InstanceItem } from "./gltf";
import { useLogos } from "./logo";
import { ProjectInstances } from "./ProjectInstances";
import { CURB, DEPOT, HW, LX, LZ, rng, SLOTS } from "./layout";
import type { Spot } from "./sim";

const AMBER = "#f59e0b";
const ASPHALT = "#565c69";
const RGS = (n: string) => `/models/rgs/${n}.glb`;
const IND = (n: string) => `/models/industrial/${n}.glb`;

// ---------- the district's landmarks: telecom masts ----------

/** A tapering lattice mast, one unit tall; scaled in y to the project's height. */
export function Lattice() {
  const base = 0.55, top = 0.16, levels = 6;
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const lean = Math.atan(base - top);
  const half = (y: number) => base + (top - base) * y;
  return (
    <group>
      {legs.map(([sx, sz], i) => (
        <mesh key={i} position={[(sx * (base + top)) / 2, 0.5, (sz * (base + top)) / 2]} rotation={[sz * lean, 0, -sx * lean]} castShadow>
          <boxGeometry args={[0.07, 1.02, 0.07]} />
          <meshStandardMaterial color="#e5e7eb" metalness={0.2} roughness={0.5} />
        </mesh>
      ))}
      {/* Horizontal rings, painted red and white like an aviation-marked mast. */}
      {Array.from({ length: levels + 1 }, (_, k) => {
        const y = k / levels, h = half(y);
        return (
          <group key={k} position-y={y}>
            {[0, 1, 2, 3].map((s) => (
              <mesh key={s} rotation-y={(s * Math.PI) / 2} position={[Math.sin((s * Math.PI) / 2) * h, 0, Math.cos((s * Math.PI) / 2) * h]}>
                <boxGeometry args={[h * 2, 0.035, 0.035]} />
                <meshStandardMaterial color={k % 2 ? "#ef4444" : "#f8fafc"} />
              </mesh>
            ))}
          </group>
        );
      })}
      {/* Diagonal braces on each face. */}
      {Array.from({ length: levels }, (_, k) => {
        const ym = (k + 0.5) / levels, h = half(ym);
        return [0, 1, 2, 3].map((s) => (
          <mesh
            key={`${k}-${s}`}
            position={[Math.sin((s * Math.PI) / 2) * h, ym, Math.cos((s * Math.PI) / 2) * h]}
            rotation={[0, (s * Math.PI) / 2, (k % 2 ? 1 : -1) * Math.atan(1 / levels / (h * 2))]}
          >
            <boxGeometry args={[Math.hypot(h * 2, 1 / levels), 0.025, 0.025]} />
            <meshStandardMaterial color="#cbd5e1" />
          </mesh>
        ));
      })}
    </group>
  );
}

export function DepinMast({ b, spot, capRange, onPick }: { b: SceneBuilding; spot: Spot; capRange: CapRange; onPick: (coinId: string) => void }) {
  const mast = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.MeshStandardMaterial>(null);
  const ring = useRef<THREE.Mesh>(null);
  const live = useRef(b.marketCap);
  live.current = b.marketCap;
  useFrame(({ clock }, dt) => {
    const g = mast.current;
    if (!g) return;
    const want = Math.max(1.2, landmarkHeight(live.current, capRange) - 0.6);
    g.scale.y += (want - g.scale.y) * (1 - Math.exp(-dt * 6));
    if (head.current) head.current.position.y = 0.6 + g.scale.y;
    const t = clock.elapsedTime;
    if (lamp.current) lamp.current.emissiveIntensity = Math.sin(t * 3 + spot.x) > 0.2 ? 3 : 0.2;
    // A signal ring spreads out from the antennas, like a hotspot broadcasting.
    if (ring.current) {
      const f = (t * 0.6 + spot.z * 0.1) % 1;
      ring.current.scale.setScalar(0.4 + f * 2.6);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - f);
    }
  });
  return (
    <group position={[spot.x, spot.y + 0.02, spot.z]} rotation-y={spot.rot} {...hoverHandlers(b, onPick)}>
      {/* Fenced compound with an equipment shelter. */}
      <mesh position-y={0.03} receiveShadow>
        <boxGeometry args={[LANDMARK_FOOT * 0.9, 0.06, LANDMARK_FOOT * 0.9]} />
        <meshStandardMaterial color="#b7b2a6" roughness={1} />
      </mesh>
      <mesh position={[0.75, 0.38, 0.75]} castShadow>
        <boxGeometry args={[0.8, 0.65, 0.55]} />
        <meshStandardMaterial color="#d6d3cb" />
      </mesh>
      <mesh position={[0.75, 0.38, 1.03]}>
        <boxGeometry args={[0.24, 0.42, 0.01]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx, sz])).map(([sx, sz], i) => (
        <mesh key={i} position={[sx * LANDMARK_FOOT * 0.43, 0.3, sz * LANDMARK_FOOT * 0.43]}>
          <cylinderGeometry args={[0.025, 0.025, 0.55, 6]} />
          <meshStandardMaterial color="#9ca3af" />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((s) => (
        <mesh key={s} rotation-y={(s * Math.PI) / 2} position={[Math.sin((s * Math.PI) / 2) * LANDMARK_FOOT * 0.43, 0.3, Math.cos((s * Math.PI) / 2) * LANDMARK_FOOT * 0.43]}>
          <boxGeometry args={[LANDMARK_FOOT * 0.86, 0.5, 0.01]} />
          <meshStandardMaterial color="#9ca3af" transparent opacity={0.45} />
        </mesh>
      ))}
      <group ref={mast} position-y={0.06} scale={[1, 4, 1]}>
        <Lattice />
      </group>
      <group ref={head} position-y={4.6}>
        {/* Panel antennas round the top, a microwave dish, and the warning light. */}
        {[0, 1, 2].map((k) => (
          <mesh key={k} rotation-y={(k * Math.PI * 2) / 3} position={[Math.sin((k * Math.PI * 2) / 3) * 0.24, -0.2, Math.cos((k * Math.PI * 2) / 3) * 0.24]}>
            <boxGeometry args={[0.14, 0.5, 0.05]} />
            <meshStandardMaterial color="#f1f5f9" />
          </mesh>
        ))}
        <mesh position={[0, -0.55, 0.26]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.2, 0.1, 0.1, 14]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
        <mesh position-y={0.2}>
          <cylinderGeometry args={[0.02, 0.02, 0.4, 6]} />
          <meshStandardMaterial color="#94a3b8" />
        </mesh>
        <mesh position-y={0.42}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshStandardMaterial ref={lamp} color="#ef4444" emissive="#ef4444" emissiveIntensity={2} />
        </mesh>
        <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={-0.2}>
          <ringGeometry args={[0.9, 1, 32]} />
          <meshBasicMaterial color={AMBER} transparent opacity={0.4} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

const DP = SLOTS.find((s) => s.theme === "depin")!;

/** Asphalt yard with painted bays over the district block. */
function Apron() {
  const w = DP.X1 - DP.X - 1.9, d = DP.Y1 - DP.Y - 1.9;
  const cx = (DP.X + DP.X1) / 2, cz = (DP.Y + DP.Y1) / 2;
  return (
    <group>
      <mesh position={[cx, CURB + 0.025, cz]} receiveShadow>
        <boxGeometry args={[w, 0.01, d]} />
        <meshStandardMaterial color="#8d929b" roughness={1} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[cx, CURB + 0.033, cz + (s * d) / 6]}>
          <boxGeometry args={[w - 0.6, 0.006, 0.08]} />
          <meshStandardMaterial color="#f3efe4" />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`v${s}`} position={[cx + (s * w) / 6, CURB + 0.033, cz]}>
          <boxGeometry args={[0.08, 0.006, d - 0.6]} />
          <meshStandardMaterial color="#e2b23c" />
        </mesh>
      ))}
    </group>
  );
}

// ---------- the peninsula ----------

const RX = DEPOT.roadX;
const WEST_X = LX[0];
const Z_N = LZ[3], Z_S = LZ[4];
const NORTH = { x0: DEPOT.x0 + 1.6, x1: WEST_X - HW - 1.0, z0: DEPOT.z0 + 0.9, z1: Z_N - HW - 0.3 };
const MID = { x0: RX + HW + 0.3, x1: WEST_X - HW - 1.0, z0: Z_N + HW + 0.3, z1: Z_S - HW - 0.3 };
const WEST = { x0: DEPOT.x0 + 0.8, x1: RX - HW - 0.3, z0: Z_N + HW + 0.3, z1: Z_S - HW - 0.3 };
const SOUTH = { x0: DEPOT.x0 + 1.6, x1: WEST_X - HW - 1.0, z0: Z_S + HW + 0.3, z1: DEPOT.z1 - 0.9 };
/** Warehouse along the west of the middle plot, docks on its east face. */
const WH = { x0: MID.x0 + 0.2, x1: MID.x0 + 6.6, z0: MID.z0 + 0.3, z1: MID.z1 - 0.3, h: 2.1 };
/** The truck depot east of the warehouse. */
const DEPOT_LOT = { x0: WH.x1 + 3.2, x1: MID.x1, z0: MID.z0, z1: MID.z1 };

function Roads() {
  const slabs: [number, number, number, number][] = [
    [RX - HW, Z_N - HW, WEST_X, Z_N + HW],
    [RX - HW, Z_S - HW, WEST_X, Z_S + HW],
    [RX - HW, Z_N - HW, RX + HW, Z_S + HW],
  ];
  const dashes = useMemo(() => {
    const out: [number, number, boolean][] = [];
    for (const z of [Z_N, Z_S]) for (let x = RX + 1.8; x < WEST_X - 2.2; x += 1.15) out.push([x, z, true]);
    for (let z = Z_N + 1.8; z < Z_S - 1.6; z += 1.15) out.push([RX, z, false]);
    return out;
  }, []);
  const pads = [NORTH, MID, WEST, SOUTH];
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
          <meshStandardMaterial color={i === 1 ? "#8d929b" : "#aeb2b8"} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** A distribution warehouse: corrugated shed, a row of roller doors with trailers backed in. */
function Warehouse() {
  const cz = (WH.z0 + WH.z1) / 2, d = WH.z1 - WH.z0, w = WH.x1 - WH.x0;
  const doors = 5;
  const doorZ = (k: number) => WH.z0 + 0.9 + (k * (d - 1.8)) / (doors - 1);
  const trailers = useMemo<InstanceItem[]>(
    () => [0, 2, 3].map((k) => ({ x: WH.x1 + 1.55, z: doorZ(k), y: 0.1, rot: Math.PI / 2, foot: 3.0 })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <group>
      <mesh position={[(WH.x0 + WH.x1) / 2, 0.1 + WH.h / 2, cz]} castShadow receiveShadow>
        <boxGeometry args={[w, WH.h, d]} />
        <meshStandardMaterial color="#c7ccd3" roughness={0.8} />
      </mesh>
      {/* Ribbed walls. */}
      {Array.from({ length: Math.floor(d / 0.5) }, (_, k) => (
        <mesh key={k} position={[WH.x0 - 0.01, 0.1 + WH.h / 2, WH.z0 + 0.25 + k * 0.5]}>
          <boxGeometry args={[0.03, WH.h, 0.06]} />
          <meshStandardMaterial color="#aeb5bf" />
        </mesh>
      ))}
      {/* Shallow pitched roof with skylights. */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(WH.x0 + WH.x1) / 2 + (s * w) / 4, WH.h + 0.22, cz]} rotation-z={-s * 0.12} castShadow>
          <boxGeometry args={[w / 2 + 0.1, 0.08, d + 0.2]} />
          <meshStandardMaterial color="#8b949e" />
        </mesh>
      ))}
      {Array.from({ length: 4 }, (_, k) => (
        <mesh key={k} position={[(WH.x0 + WH.x1) / 2 - w / 4, WH.h + 0.29, WH.z0 + 1.4 + k * ((d - 2.8) / 3)]} rotation-z={0.12}>
          <boxGeometry args={[1.2, 0.02, 0.7]} />
          <meshStandardMaterial color="#bae6fd" emissive="#bae6fd" emissiveIntensity={0.15} />
        </mesh>
      ))}
      {/* Loading docks on the east face. */}
      <mesh position={[WH.x1 + 0.25, 0.3, cz]}>
        <boxGeometry args={[0.5, 0.4, d - 0.4]} />
        <meshStandardMaterial color="#9ca3af" />
      </mesh>
      {Array.from({ length: doors }, (_, k) => (
        <group key={k} position={[WH.x1 + 0.01, 0, doorZ(k)]}>
          <mesh position-y={0.95}>
            <boxGeometry args={[0.02, 1.1, 0.9]} />
            <meshStandardMaterial color={k % 2 ? "#334155" : "#475569"} />
          </mesh>
          <mesh position={[0.02, 1.55, 0]}>
            <boxGeometry args={[0.03, 0.08, 0.9]} />
            <meshStandardMaterial color={AMBER} emissive={AMBER} emissiveIntensity={0.4} />
          </mesh>
        </group>
      ))}
      {/* Company sign on the roof edge. */}
      <mesh position={[WH.x1 + 0.02, WH.h - 0.25, cz]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[3.2, 0.42]} />
        <meshStandardMaterial color={AMBER} emissive={AMBER} emissiveIntensity={0.35} />
      </mesh>
      <Suspense fallback={null}>
        <Instances url={RGS("truck-with-trailer")} items={trailers} />
      </Suspense>
    </group>
  );
}

const DEPOT_MODELS = [RGS("truck"), RGS("van"), RGS("truck"), RGS("pickup"), RGS("truck")];
/** Fleet liveries; the trucks' own body paint is near black. */
const LIVERY = ["#f59e0b", "#e2e8f0", "#ef4444", "#3b82f6", "#10b981", "#f97316", "#a855f7", "#facc15"];
const BODY = /dark (green|blue)/;
const DEPOT_FOOT: Record<string, number> = { [RGS("truck")]: 1.9, [RGS("van")]: 1.35, [RGS("pickup")]: 1.3 };

/** Bays in the truck depot: two rows facing each other across a central aisle. */
const BAYS: { x: number; z: number; rot: number }[] = (() => {
  const out: { x: number; z: number; rot: number }[] = [];
  const w = 1.15;
  for (const [x, rot] of [[DEPOT_LOT.x0 + 1.15, Math.PI / 2], [DEPOT_LOT.x1 - 1.15, -Math.PI / 2]] as const)
    for (let z = DEPOT_LOT.z0 + 0.75 + w; z < DEPOT_LOT.z1 - 0.5; z += w) out.push({ x, z, rot });
  return out;
})();

/** The depot: one parked truck for each smaller DePIN Yards project. */
function TruckDepot({ projects, onPick }: { projects: SceneBuilding[]; onPick?: (id: string) => void }) {
  const byModel = useMemo(() => {
    const m = new Map<string, { items: InstanceItem[]; who: SceneBuilding[] }>();
    projects.slice(0, BAYS.length).forEach((b, i) => {
      const url = DEPOT_MODELS[i % DEPOT_MODELS.length];
      const bay = BAYS[i];
      const e = m.get(url) ?? { items: [], who: [] };
      e.items.push({ x: bay.x, z: bay.z, y: 0.1, rot: bay.rot, foot: DEPOT_FOOT[url], color: LIVERY[i % LIVERY.length] });
      e.who.push(b);
      m.set(url, e);
    });
    return [...m.entries()];
  }, [projects]);
  const lines = useMemo(() => {
    const out: [number, number][] = [];
    for (const x of [DEPOT_LOT.x0 + 1.15, DEPOT_LOT.x1 - 1.15]) for (let z = DEPOT_LOT.z0 + 0.175 + 1.15; z < DEPOT_LOT.z1; z += 1.15) out.push([x, z]);
    return out;
  }, []);
  return (
    <group>
      {lines.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.106, z]}>
          <boxGeometry args={[2.1, 0.004, 0.05]} />
          <meshStandardMaterial color="#f3efe4" />
        </mesh>
      ))}
      <Suspense fallback={null}>
        {byModel.map(([url, { items, who }]) => (
          <ProjectInstances key={url} url={url} items={items} who={who} onPick={onPick} paint={BODY} />
        ))}
      </Suspense>
    </group>
  );
}

/** Gatehouse at the depot entrance, with a barrier that lifts every so often. */
function Gatehouse() {
  const x = DEPOT_LOT.x1 - 3.4, z = MID.z0 + 0.1;
  const arm = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const f = (clock.elapsedTime % 9) / 9;
    const open = f > 0.55 && f < 0.85 ? 1 : 0;
    if (arm.current) arm.current.rotation.z += (open * 1.3 - arm.current.rotation.z) * 0.08;
  });
  return (
    <group position={[x, 0.1, z]}>
      <mesh position={[1.7, 0.45, 0.4]} castShadow>
        <boxGeometry args={[0.8, 0.9, 0.7]} />
        <meshStandardMaterial color="#f1f5f9" />
      </mesh>
      <mesh position={[1.7, 0.95, 0.4]}>
        <boxGeometry args={[1.0, 0.08, 0.9]} />
        <meshStandardMaterial color={AMBER} />
      </mesh>
      <mesh position={[1.29, 0.55, 0.4]}>
        <boxGeometry args={[0.01, 0.3, 0.5]} />
        <meshStandardMaterial color="#bae6fd" />
      </mesh>
      <mesh position={[1.15, 0.3, 0]}>
        <boxGeometry args={[0.16, 0.6, 0.16]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <group ref={arm} position={[1.15, 0.55, 0]}>
        {Array.from({ length: 6 }, (_, k) => (
          <mesh key={k} position-x={-0.15 - k * 0.3}>
            <boxGeometry args={[0.3, 0.06, 0.06]} />
            <meshStandardMaterial color={k % 2 ? "#ef4444" : "#f8fafc"} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Container stacks in the north strip, and a reach stacker working along them. */
function ContainerYard() {
  const items = useMemo(() => {
    const r = rng(211);
    const by: Record<string, InstanceItem[]> = { a: [], b: [], c: [] };
    const keys = ["a", "b", "c"];
    const x1 = NORTH.x1 - 9;
    for (let x = NORTH.x0 + 1.2; x < x1; x += 2.3)
      for (const z of [NORTH.z0 + 0.9, NORTH.z0 + 2.0]) {
        const tiers = 1 + Math.floor(r() * 3);
        for (let t = 0; t < tiers; t++) by[keys[Math.floor(r() * 3)]].push({ x, z, y: 0.1 + t * 0.85, rot: Math.PI / 2, foot: 2.1 });
      }
    return by;
  }, []);
  const stacker = useRef<THREE.Group>(null);
  const boom = useRef<THREE.Group>(null);
  const span = [NORTH.x0 + 1.5, NORTH.x1 - 10];
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.12;
    const f = (Math.sin(t) + 1) / 2;
    if (stacker.current) stacker.current.position.x = span[0] + f * (span[1] - span[0]);
    if (boom.current) boom.current.rotation.z = 0.35 + Math.sin(t * 5) * 0.2;
  });
  const tanks = useMemo<InstanceItem[]>(() => [0, 1, 2].map((k) => ({ x: NORTH.x1 - 6.8 + k * 2.2, z: (NORTH.z0 + NORTH.z1) / 2, y: 0.1, foot: 1.9 })), []);
  return (
    <group>
      <Suspense fallback={null}>
        {Object.entries(items).map(([k, it]) => (
          <Instances key={k} url={IND(`shipping-container-${k}`)} items={it} />
        ))}
        <Instances url={IND("detail-tank-large")} items={tanks} />
      </Suspense>
      <group ref={stacker} position={[span[0], 0.1, NORTH.z1 - 0.9]}>
        <mesh position-y={0.4} castShadow>
          <boxGeometry args={[1.4, 0.5, 0.8]} />
          <meshStandardMaterial color="#eab308" />
        </mesh>
        <mesh position={[0.3, 0.85, 0]}>
          <boxGeometry args={[0.5, 0.45, 0.55]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        {[-0.5, 0.5].flatMap((x) => [-0.42, 0.42].map((z) => [x, z])).map(([x, z], i) => (
          <mesh key={i} position={[x, 0.18, z]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.18, 0.18, 0.1, 12]} />
            <meshStandardMaterial color="#111827" />
          </mesh>
        ))}
        <group ref={boom} position={[0.5, 0.75, 0]}>
          <mesh position-x={-1.0}>
            <boxGeometry args={[2.2, 0.16, 0.18]} />
            <meshStandardMaterial color="#eab308" />
          </mesh>
          <mesh position={[-2.1, -0.15, -0.55]}>
            <boxGeometry args={[0.12, 0.1, 1.3]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** Satellite dishes and a tall relay mast on the west plot. */
function Telecom() {
  const dishes = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => dishes.current.forEach((g, i) => g && (g.rotation.y = Math.sin(clock.elapsedTime * 0.15 + i) * 0.8 + i)));
  const cx = (WEST.x0 + WEST.x1) / 2;
  return (
    <group>
      {[0, 1, 2].map((k) => (
        <group key={k} position={[cx, 0.1, WEST.z0 + 1.5 + k * 2.6]}>
          <mesh position-y={0.25}>
            <cylinderGeometry args={[0.12, 0.2, 0.5, 10]} />
            <meshStandardMaterial color="#94a3b8" />
          </mesh>
          <group ref={(g) => void (g && (dishes.current[k] = g))} position-y={0.6}>
            <mesh rotation-x={-0.9} castShadow>
              <sphereGeometry args={[0.85, 20, 10, 0, Math.PI * 2, 0, 0.7]} />
              <meshStandardMaterial color="#f1f5f9" side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 0.45, 0.35]}>
              <sphereGeometry args={[0.06, 8, 6]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
          </group>
        </group>
      ))}
      <group position={[cx, 0.1, WEST.z1 - 1.6]} scale={[0.9, 9, 0.9]}>
        <Lattice />
      </group>
      <mesh position={[cx, 8.35, WEST.z1 - 1.6]}>
        <sphereGeometry args={[0.08, 10, 8]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.5} />
      </mesh>
    </group>
  );
}

/** GPU render pods with glowing vents, and hotspot poles pulsing along the south plot. */
function ComputeAndHotspots() {
  const pods = useMemo(() => Array.from({ length: 6 }, (_, k) => ({ x: SOUTH.x0 + 1.4 + k * 2.4, z: (SOUTH.z0 + SOUTH.z1) / 2 })), []);
  const vents = useRef<THREE.MeshStandardMaterial[]>([]);
  const rings = useRef<THREE.Mesh[]>([]);
  const poles = useMemo(() => {
    const out: [number, number][] = [];
    for (let x = SOUTH.x0 + 16.5; x < SOUTH.x1 - 0.5; x += 2.2) out.push([x, (SOUTH.z0 + SOUTH.z1) / 2 + (out.length % 2 ? 0.9 : -0.9)]);
    return out;
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    vents.current.forEach((m, i) => m && (m.emissiveIntensity = 0.6 + Math.max(0, Math.sin(t * 4 + i * 1.7)) * 1.6));
    rings.current.forEach((r, i) => {
      if (!r) return;
      const f = (t * 0.5 + i * 0.37) % 1;
      r.scale.setScalar(0.3 + f * 2.2);
      (r.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - f);
    });
  });
  return (
    <group>
      {pods.map((p, i) => (
        <group key={i} position={[p.x, 0.1, p.z]}>
          <mesh position-y={0.5} castShadow>
            <boxGeometry args={[1.9, 0.95, 1.2]} />
            <meshStandardMaterial color="#1f2937" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.5, 0.61]}>
            <boxGeometry args={[1.5, 0.5, 0.01]} />
            <meshStandardMaterial ref={(m) => void (m && (vents.current[i] = m))} color="#a3e635" emissive="#a3e635" emissiveIntensity={1} />
          </mesh>
          <mesh position-y={1.05}>
            <boxGeometry args={[0.6, 0.15, 0.6]} />
            <meshStandardMaterial color="#64748b" />
          </mesh>
        </group>
      ))}
      {poles.map(([x, z], i) => (
        <group key={i} position={[x, 0.1, z]}>
          <mesh position-y={0.7}>
            <cylinderGeometry args={[0.04, 0.05, 1.4, 6]} />
            <meshStandardMaterial color="#9ca3af" />
          </mesh>
          <mesh position-y={1.45}>
            <boxGeometry args={[0.2, 0.14, 0.2]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
          <mesh ref={(r) => void (r && (rings.current[i] = r))} position-y={1.45} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.5, 0.58, 24]} />
            <meshBasicMaterial color={AMBER} transparent opacity={0.4} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Lorries running the peninsula loop: out along one road, round and back along the other. */
const LOOP: [number, number][] = [
  [WEST_X - 0.4, Z_N - 0.5],
  [RX - 0.5, Z_N - 0.5],
  [RX - 0.5, Z_S + 0.5],
  [WEST_X - 0.4, Z_S + 0.5],
];
export function Driving({
  url,
  offset,
  foot,
  livery,
  path = LOOP,
  speed = 2.2,
  paint = BODY,
  roofLogo,
}: {
  url: string;
  offset: number;
  foot: number;
  livery?: string;
  /** Open path; the vehicle drives it start to end, waits off-screen and starts again. */
  path?: [number, number][];
  speed?: number;
  paint?: RegExp;
  /** A logo sticker on the roof. */
  roofLogo?: string;
}) {
  const { obj, size } = useNormalized(url);
  const logo = useLogos([roofLogo]).get(roofLogo ?? "");
  const o = useMemo(() => {
    const c = obj.clone(true);
    cloneMaterials(c, (m) => {
      if (livery && paint.test(m.name)) m.color.set(livery);
    });
    return c;
  }, [obj, livery, paint]);
  const s = foot / Math.max(size.x, size.z);
  const ref = useRef<THREE.Group>(null);
  // The last leg (back from the south road to the north one) is hidden on the city's own road.
  const legs = useMemo(() => {
    const out: { a: [number, number]; b: [number, number]; len: number }[] = [];
    for (let i = 0; i < path.length - 1; i++) out.push({ a: path[i], b: path[i + 1], len: Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]) });
    return out;
  }, [path]);
  const total = legs.reduce((a, l) => a + l.len, 0);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    let d = ((clock.elapsedTime * speed + offset * total) % (total + 12)) - 6;
    // Waits briefly off-screen at each end, then fades in on the road.
    g.visible = d > 0 && d < total;
    d = Math.min(Math.max(d, 0), total);
    for (const l of legs) {
      if (d <= l.len) {
        const f = d / l.len;
        g.position.set(l.a[0] + (l.b[0] - l.a[0]) * f, 0.06, l.a[1] + (l.b[1] - l.a[1]) * f);
        g.rotation.y = Math.atan2(l.b[0] - l.a[0], l.b[1] - l.a[1]);
        return;
      }
      d -= l.len;
    }
  });
  return (
    <group ref={ref}>
      <primitive object={o} scale={s} />
      {logo && (
        <mesh position-y={size.y * s + 0.012} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[foot * 0.34, foot * 0.34]} />
          <meshBasicMaterial map={logo} transparent alphaTest={0.05} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function DepinYard({ buildings = [], onProject }: { buildings?: SceneBuilding[]; onProject?: (coinId: string) => void }) {
  const trucks = useMemo(
    () => buildings.filter((b) => b.district === "depin-yards" && !b.landmark).sort((a, b) => b.marketCap - a.marketCap),
    [buildings],
  );
  return (
    <group>
      <Apron />
      <Roads />
      <Warehouse />
      <TruckDepot projects={trucks} onPick={onProject} />
      <Gatehouse />
      <ContainerYard />
      <Telecom />
      <ComputeAndHotspots />
      <Suspense fallback={null}>
        <Driving url={RGS("truck-with-trailer")} offset={0} foot={3.0} />
        <Driving url={RGS("truck")} offset={0.33} foot={1.9} livery="#f59e0b" />
        <Driving url={RGS("van")} offset={0.66} foot={1.35} livery="#e2e8f0" />
      </Suspense>
    </group>
  );
}

