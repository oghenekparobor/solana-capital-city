"use client";
// DeFi Docks as a container terminal: each token is a stack of shipping containers (more tiers
// for a bigger market cap), the yard is painted concrete, and gantry cranes work the quay.
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { LANDMARK_FOOT, landmarkHeight, type CapRange, type SceneBuilding } from "./City";
import { Instances, isDrag, type InstanceItem } from "./gltf";
import { Ship } from "./Harbour";
import { hoverStore } from "./hover";
import { CURB, LX, RIVER, SHIPYARD, SLOTS, WATER } from "./layout";

import type { Spot } from "./sim";

const BOX = ["#c8553d", "#2f6f9f", "#e2b23c", "#3f8f5a", "#e9e4d9", "#7a4fa0", "#d97a2b", "#40566e"];
/** One container: 2.7 long, 1.3 wide, 1.1 high. Two side by side fill a token's lot. */
const LEN = LANDMARK_FOOT, WID = 1.3, TIER = 1.1;
const MAX_TIERS = 6;
/** Tower height per container tier: stacks stay lower than towers so the yard reads as a yard. */
const PER_TIER = 1.6;

const darken = (c: string) => "#" + new THREE.Color(c).multiplyScalar(0.78).getHexString();

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/** A token's stack: tiers follow its market cap the way a tower's height does elsewhere. */
export function ContainerStack({ b, spot, capRange, onPick }: { b: SceneBuilding; spot: Spot; capRange: CapRange; onPick: (coinId: string) => void }) {
  const tiers = useRef<THREE.Group[]>([]);
  const shown = useRef(0);
  const live = useRef(b.marketCap);
  live.current = b.marketCap;
  // The token keeps the same colours: its first box carries its colour, the rest vary around it.
  const colours = useMemo(() => {
    const h = hash(b.coinId);
    return Array.from({ length: MAX_TIERS * 2 }, (_, k) => BOX[(h + k * 3 + (k % 2) * 5) % BOX.length]);
  }, [b.coinId]);
  useFrame((_, dt) => {
    const want = Math.max(1, Math.min(MAX_TIERS, Math.round(landmarkHeight(live.current, capRange) / PER_TIER)));
    // Grow or shrink a little at a time, like containers being craned on and off.
    shown.current += Math.sign(want - shown.current) * Math.min(Math.abs(want - shown.current), dt * 4);
    tiers.current.forEach((g, k) => {
      if (!g) return;
      const t = Math.max(0, Math.min(1, shown.current - k));
      g.visible = t > 0.02;
      g.scale.y = t;
    });
  });
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "pointer";
    hoverStore.set({ ...b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
  };
  return (
    <group
      position={[spot.x, spot.y + 0.02, spot.z]}
      rotation-y={spot.rot}
      onPointerOver={over}
      onPointerMove={over}
      onPointerOut={() => {
        document.body.style.cursor = "";
        hoverStore.set(null);
      }}
      onClick={(e) => {
        if (isDrag(e)) return;
        e.stopPropagation();
        onPick(b.coinId);
      }}
    >
      {Array.from({ length: MAX_TIERS }, (_, k) => (
        <group
          key={k}
          ref={(g) => {
            if (g) tiers.current[k] = g;
          }}
          position-y={k * TIER}
          visible={false}
        >
          {[-1, 1].map((side, n) => (
            // Each tier is turned a little differently, as real stacks never line up perfectly.
            <group key={side} position={[side * (WID / 2 + 0.02), 0, ((k + n) % 3) * 0.04 - 0.04]}>
              <mesh position-y={TIER / 2} castShadow receiveShadow>
                <boxGeometry args={[WID, TIER - 0.04, LEN]} />
                <meshStandardMaterial color={colours[k * 2 + n]} roughness={0.85} />
              </mesh>
              {/* Corrugation: darker ribs down each long side, and door bars on the street end. */}
              {[-0.9, -0.3, 0.3, 0.9].map((u) => (
                <mesh key={u} position={[0, TIER / 2, u]}>
                  <boxGeometry args={[WID + 0.03, TIER - 0.16, 0.06]} />
                  <meshStandardMaterial color={darken(colours[k * 2 + n])} roughness={1} />
                </mesh>
              ))}
              {[-0.3, 0.3].map((u) => (
                <mesh key={u} position={[u, TIER / 2, LEN / 2 + 0.01]}>
                  <boxGeometry args={[0.05, TIER - 0.2, 0.02]} />
                  <meshStandardMaterial color="#2b2f36" />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

const DOCKS = SLOTS.find((s) => s.theme === "defi")!;

/** Painted yard lines and bollards: the concrete apron of the terminal. */
export function DockYard() {
  const lines = useMemo(() => {
    const out: { x: number; z: number; w: number; d: number }[] = [];
    const x0 = DOCKS.X + 1.0, x1 = DOCKS.X1 - 1.0, z0 = DOCKS.Y + 1.0, z1 = DOCKS.Y1 - 1.0;
    // Bay lines between the stacks, both ways.
    const third = (x1 - x0) / 3;
    for (const k of [1, 2]) {
      out.push({ x: x0 + third * k, z: (z0 + z1) / 2, w: 0.08, d: z1 - z0 });
      out.push({ x: (x0 + x1) / 2, z: z0 + third * k, w: x1 - x0, d: 0.08 });
    }
    // A box round the yard.
    out.push({ x: (x0 + x1) / 2, z: z0, w: x1 - x0, d: 0.08 }, { x: (x0 + x1) / 2, z: z1, w: x1 - x0, d: 0.08 });
    out.push({ x: x0, z: (z0 + z1) / 2, w: 0.08, d: z1 - z0 }, { x: x1, z: (z0 + z1) / 2, w: 0.08, d: z1 - z0 });
    return out;
  }, []);
  return (
    <group>
      <mesh position={[(DOCKS.X + DOCKS.X1) / 2, CURB + 0.025, (DOCKS.Y + DOCKS.Y1) / 2]} receiveShadow>
        <boxGeometry args={[DOCKS.X1 - DOCKS.X - 1.9, 0.01, DOCKS.Y1 - DOCKS.Y - 1.9]} />
        <meshStandardMaterial color="#b4b6b4" roughness={1} />
      </mesh>
      {lines.map((l, i) => (
        <mesh key={i} position={[l.x, CURB + 0.033, l.z]}>
          <boxGeometry args={[l.w, 0.006, l.d]} />
          <meshStandardMaterial color="#e2b23c" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

// ---------- ship-to-shore cranes ----------

/** The quay faces the river between the bridges: legs straddle the quay road, booms reach over the ships. */
const LEG_W = RIVER.x1 - 0.05, LEG_E = LX[3] + 1.55;
const BOOM_Y = 6.4;
const OUT = RIVER.x1 - 4.6, BACK = LEG_E + 1.4;
const SHIP_X = RIVER.x1 - 0.45 - 0.82;

function Crane({ z, phase }: { z: number; phase: number }) {
  const trolley = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Mesh>(null);
  const load = useRef<THREE.Group>(null);
  const colour = useMemo(() => BOX[Math.floor(phase * 7) % BOX.length], [phase]);
  useFrame(({ clock }) => {
    // A 16-second cycle: over the ship, lower, lift with a box, run to the quay, lower, lift empty, back.
    const t = ((clock.elapsedTime / 16 + phase) % 1) * 8;
    const shipSide = SHIP_X, quaySide = LX[3] + 0.6;
    const stage = Math.floor(t), f = t - stage;
    const ease = f * f * (3 - 2 * f);
    let x = shipSide, drop = 0, carrying = false;
    switch (stage) {
      case 0: x = shipSide; drop = ease; break;
      case 1: x = shipSide; drop = 1 - ease; carrying = true; break;
      case 2: case 3: x = shipSide + (quaySide - shipSide) * ((stage - 2 + ease) / 2); carrying = true; break;
      case 4: x = quaySide; drop = ease; carrying = true; break;
      case 5: x = quaySide; drop = 1 - ease; break;
      default: x = quaySide + (shipSide - quaySide) * ((stage - 6 + ease) / 2);
    }
    const low = x === shipSide ? WATER + 0.9 : CURB + 1.2;
    const hookY = BOOM_Y - 1.0 - drop * (BOOM_Y - 1.0 - low);
    if (trolley.current) trolley.current.position.x = x;
    if (cable.current) {
      const len = BOOM_Y - 0.2 - hookY;
      cable.current.scale.y = Math.max(0.01, len);
      cable.current.position.y = BOOM_Y - 0.2 - len / 2;
    }
    if (load.current) {
      load.current.position.y = hookY;
      load.current.visible = carrying;
    }
  });
  const legH = BOOM_Y - 0.3;
  return (
    <group position-z={z}>
      {/* Four legs and the portal beams, crane blue with a red band. */}
      {[LEG_W, LEG_E].flatMap((x) =>
        [-0.9, 0.9].map((dz) => (
          <mesh key={`${x}${dz}`} position={[x, legH / 2, dz]} castShadow>
            <boxGeometry args={[0.22, legH, 0.22]} />
            <meshStandardMaterial color="#2f6f9f" />
          </mesh>
        )),
      )}
      {[-0.9, 0.9].map((dz) => (
        <mesh key={dz} position={[(LEG_W + LEG_E) / 2, 1.9, dz]}>
          <boxGeometry args={[LEG_E - LEG_W, 0.16, 0.16]} />
          <meshStandardMaterial color="#2f6f9f" />
        </mesh>
      ))}
      {/* The boom, from behind the quay out over the river, with its machinery house. */}
      <mesh position={[(OUT + BACK) / 2, BOOM_Y, 0]} castShadow>
        <boxGeometry args={[BACK - OUT, 0.35, 1.0]} />
        <meshStandardMaterial color="#2f6f9f" />
      </mesh>
      <mesh position={[(OUT + BACK) / 2, BOOM_Y + 0.2, 0]}>
        <boxGeometry args={[BACK - OUT, 0.06, 1.02]} />
        <meshStandardMaterial color="#d8613f" />
      </mesh>
      <mesh position={[BACK - 1.0, BOOM_Y + 0.65, 0]} castShadow>
        <boxGeometry args={[1.6, 0.9, 1.1]} />
        <meshStandardMaterial color="#efece6" />
      </mesh>
      {/* A-frame and stays. */}
      {[-0.45, 0.45].map((dz) => (
        <mesh key={dz} position={[(LEG_W + LEG_E) / 2, BOOM_Y + 1.3, dz]}>
          <boxGeometry args={[0.16, 2.4, 0.16]} />
          <meshStandardMaterial color="#2f6f9f" />
        </mesh>
      ))}
      <Stay from={[(LEG_W + LEG_E) / 2, BOOM_Y + 2.5, 0]} to={[OUT + 0.3, BOOM_Y + 0.15, 0]} />
      <Stay from={[(LEG_W + LEG_E) / 2, BOOM_Y + 2.5, 0]} to={[BACK - 0.2, BOOM_Y + 0.15, 0]} />
      {/* Trolley, cable and spreader with its box. */}
      <group ref={trolley} position={[SHIP_X, 0, 0]}>
        <mesh position-y={BOOM_Y - 0.25}>
          <boxGeometry args={[0.6, 0.25, 0.8]} />
          <meshStandardMaterial color="#3b4252" />
        </mesh>
        <mesh ref={cable}>
          <boxGeometry args={[0.04, 1, 0.04]} />
          <meshStandardMaterial color="#2b2f36" />
        </mesh>
        <group ref={load}>
          <mesh position-y={-0.5}>
            <boxGeometry args={[0.75, 0.5, 1.6]} />
            <meshStandardMaterial color={colour} roughness={0.85} />
          </mesh>
        </group>
      </group>
      {/* Warning lamp on top. */}
      <mesh position={[(LEG_W + LEG_E) / 2, BOOM_Y + 2.6, 0]}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.5} />
      </mesh>
    </group>
  );
}

function Stay({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return (
    <mesh position={mid} quaternion={q}>
      <cylinderGeometry args={[0.035, 0.035, len, 6]} />
      <meshStandardMaterial color="#2b2f36" />
    </mesh>
  );
}

/** Two ship-to-shore cranes over the moored ships, and container rows waiting on the quay apron. */
export function DockCranes({ shipZ }: { shipZ: number[] }) {
  return (
    <group>
      {shipZ.map((z, i) => (
        <Crane key={z} z={z} phase={i * 0.45} />
      ))}
    </group>
  );
}


// ---------- the shipyard ----------

const IND = (n: string) => `/models/industrial/${n}.glb`;
const BASIN = SHIPYARD.basin;
const FLOOR = WATER + 0.06;
/** Slope of the slipway, from the yard road down into the sea. */
const SLIP_DROP = CURB - (WATER - 0.5);
const SLIP_LEN = SHIPYARD.slip.z0 - SHIPYARD.slip.z1;
const SLIP_A = Math.atan2(SLIP_DROP, SLIP_LEN);
const slipY = (z: number) => CURB - ((SHIPYARD.slip.z0 - z) / SLIP_LEN) * SLIP_DROP;

/** A goliath crane straddling the dry dock, running up and down its rails with a hull section. */
function Goliath() {
  const frame = useRef<THREE.Group>(null);
  const hook = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Mesh>(null);
  const xa = BASIN.x0 - 0.5, xb = BASIN.x1 + 0.5, H = 7.2;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (frame.current) frame.current.position.z = (BASIN.z0 + BASIN.z1) / 2 + Math.sin(t * 0.12) * 3.2;
    const drop = 2.2 + Math.sin(t * 0.3) * 1.6;
    if (hook.current) hook.current.position.y = H - drop;
    if (cable.current) {
      cable.current.scale.y = drop;
      cable.current.position.y = H - drop / 2;
    }
  });
  return (
    <group>
      {/* Rails either side of the dock. */}
      {[xa, xb].map((x) => (
        <mesh key={x} position={[x, CURB + 0.03, (BASIN.z0 + BASIN.z1) / 2]}>
          <boxGeometry args={[0.18, 0.05, BASIN.z1 - BASIN.z0 + 1.2]} />
          <meshStandardMaterial color="#4b5563" />
        </mesh>
      ))}
      <group ref={frame} position-y={CURB}>
        {[xa, xb].flatMap((x) =>
          [-0.7, 0.7].map((dz) => (
            <mesh key={`${x}${dz}`} position={[x, H / 2, dz]} castShadow>
              <boxGeometry args={[0.24, H, 0.24]} />
              <meshStandardMaterial color="#e2b23c" />
            </mesh>
          )),
        )}
        <mesh position={[(xa + xb) / 2, H + 0.3, 0]} castShadow>
          <boxGeometry args={[xb - xa + 0.6, 0.6, 1.0]} />
          <meshStandardMaterial color="#e2b23c" />
        </mesh>
        <mesh position={[(xa + xb) / 2, H + 0.62, 0]}>
          <boxGeometry args={[xb - xa + 0.62, 0.06, 1.02]} />
          <meshStandardMaterial color="#d8613f" />
        </mesh>
        <mesh position={[xa + 0.9, H + 0.95, 0]} castShadow>
          <boxGeometry args={[1.2, 0.6, 0.9]} />
          <meshStandardMaterial color="#efece6" />
        </mesh>
        <mesh ref={cable} position-x={(xa + xb) / 2}>
          <boxGeometry args={[0.05, 1, 0.05]} />
          <meshStandardMaterial color="#2b2f36" />
        </mesh>
        {/* The hull section it carries. */}
        <group ref={hook} position-x={(xa + xb) / 2}>
          <mesh position-y={-0.45}>
            <boxGeometry args={[1.8, 0.7, 1.3]} />
            <meshStandardMaterial color="#9a4a3c" roughness={0.8} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** Welding sparks flickering on a hull. */
function Sparks({ points }: { points: [number, number, number][] }) {
  const mats = useRef<THREE.MeshStandardMaterial[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    mats.current.forEach((m, i) => {
      if (!m) return;
      const on = Math.sin(t * 23 + i * 7) + Math.sin(t * 3.1 + i) > 0.6;
      m.emissiveIntensity = on ? 4 : 0;
      m.opacity = on ? 1 : 0;
    });
  });
  return (
    <>
      {points.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.09, 8, 6]} />
          <meshStandardMaterial ref={(m) => void (m && (mats.current[i] = m))} color="#ffd27a" emissive="#ffb347" transparent />
        </mesh>
      ))}
    </>
  );
}

/** A tower crane by the slipway, its jib slowly swinging. */
function TowerCrane({ x, z }: { x: number; z: number }) {
  const jib = useRef<THREE.Group>(null);
  const H = 9;
  useFrame(({ clock }) => {
    if (jib.current) jib.current.rotation.y = Math.sin(clock.elapsedTime * 0.08) * 1.2 + 0.6;
  });
  return (
    <group position={[x, CURB, z]}>
      <mesh position-y={0.2}>
        <boxGeometry args={[1.2, 0.4, 1.2]} />
        <meshStandardMaterial color="#9ca3af" />
      </mesh>
      <mesh position-y={H / 2} castShadow>
        <boxGeometry args={[0.4, H, 0.4]} />
        <meshStandardMaterial color="#e2b23c" />
      </mesh>
      <group ref={jib} position-y={H}>
        <mesh position-x={2.2} castShadow>
          <boxGeometry args={[7, 0.3, 0.35]} />
          <meshStandardMaterial color="#e2b23c" />
        </mesh>
        <mesh position={[-1.6, -0.3, 0]}>
          <boxGeometry args={[0.9, 0.7, 0.7]} />
          <meshStandardMaterial color="#6b7280" />
        </mesh>
        <mesh position={[0, 0.25, 0.3]}>
          <boxGeometry args={[0.6, 0.45, 0.4]} />
          <meshStandardMaterial color="#efece6" />
        </mesh>
        <mesh position={[4.8, -1.6, 0]}>
          <boxGeometry args={[0.04, 3.2, 0.04]} />
          <meshStandardMaterial color="#2b2f36" />
        </mesh>
        <mesh position={[4.8, -3.3, 0]}>
          <boxGeometry args={[0.5, 0.25, 0.5]} />
          <meshStandardMaterial color="#d8613f" />
        </mesh>
      </group>
    </group>
  );
}

/**
 * DeFi Docks' shipyard on the block north of the terminal: a dry dock with a hull being built under
 * a goliath crane, fabrication halls, and a slipway on the coast with the next hull ready to launch.
 */
export function Shipyard() {
  const cx = (BASIN.x0 + BASIN.x1) / 2, cz = (BASIN.z0 + BASIN.z1) / 2;
  const depth = CURB - FLOOR;
  const halls = useMemo<InstanceItem[]>(
    () => [
      { x: 17.6, z: -31.2, rot: Math.PI / 2, foot: 4.0, h: 2.6 },
      { x: 17.6, z: -26.4, rot: Math.PI / 2, foot: 4.0, h: 2.2 },
    ],
    [],
  );
  const tanks = useMemo<InstanceItem[]>(() => [{ x: 18.4, z: -23.4, foot: 1.6 }], []);
  const scaffold = useMemo(() => {
    const out: [number, number][] = [];
    for (let z = BASIN.z0 + 1.6; z <= BASIN.z1 - 1.6; z += 1.1) for (const x of [cx - 1.55, cx + 1.55]) out.push([x, z]);
    return out;
  }, [cx]);
  const slip = SHIPYARD.slip;
  const hullZ = slip.z0 - 4.2;
  return (
    <group>
      {/* The dry dock: floor, stepped walls, keel blocks and its gate. */}
      <mesh position={[cx, FLOOR - 0.03, cz]} receiveShadow>
        <boxGeometry args={[BASIN.x1 - BASIN.x0, 0.06, BASIN.z1 - BASIN.z0]} />
        <meshStandardMaterial color="#8c8f93" roughness={1} />
      </mesh>
      {[
        [BASIN.x0 + 0.1, cz, 0.2, BASIN.z1 - BASIN.z0],
        [BASIN.x1 - 0.1, cz, 0.2, BASIN.z1 - BASIN.z0],
        [cx, BASIN.z1 - 0.1, BASIN.x1 - BASIN.x0, 0.2],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, FLOOR + depth / 2, z]} receiveShadow>
          <boxGeometry args={[w, depth, d]} />
          <meshStandardMaterial color="#9b9ea2" roughness={1} />
        </mesh>
      ))}
      {/* The caisson gate at the sea end, striped. */}
      <mesh position={[cx, FLOOR + depth / 2, BASIN.z0 + 0.2]}>
        <boxGeometry args={[BASIN.x1 - BASIN.x0, depth, 0.4]} />
        <meshStandardMaterial color="#e2b23c" />
      </mesh>
      {Array.from({ length: 6 }, (_, k) => (
        <mesh key={k} position={[BASIN.x0 + 0.45 + k * 0.85, CURB + 0.005, BASIN.z0 + 0.2]}>
          <boxGeometry args={[0.4, 0.01, 0.41]} />
          <meshStandardMaterial color="#2b2f36" />
        </mesh>
      ))}
      {Array.from({ length: 7 }, (_, k) => (
        <mesh key={k} position={[cx, FLOOR + 0.12, BASIN.z0 + 1.6 + k * 1.2]}>
          <boxGeometry args={[0.7, 0.24, 0.4]} />
          <meshStandardMaterial color="#6b5a48" />
        </mesh>
      ))}
      {/* The hull being built: primer red, taller than a finished ship's waterline view. */}
      <group position={[cx, FLOOR + 0.24, cz + 0.3]} scale={[1, 1.7, 1]}>
        <Ship len={8.2} beam={2.3} seed={13} bare />
      </group>
      {scaffold.map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, FLOOR + 0.9, z]}>
          <boxGeometry args={[0.05, 1.8, 0.05]} />
          <meshStandardMaterial color="#c9a227" />
        </mesh>
      ))}
      {[cx - 1.55, cx + 1.55].map((x) =>
        [0.7, 1.5].map((h) => (
          <mesh key={`${x}${h}`} position={[x, FLOOR + h, cz]}>
            <boxGeometry args={[0.05, 0.05, BASIN.z1 - BASIN.z0 - 3.2]} />
            <meshStandardMaterial color="#c9a227" />
          </mesh>
        )),
      )}
      <Sparks points={[[cx - 1.25, FLOOR + 1.2, cz - 1.5], [cx + 1.25, FLOOR + 0.9, cz + 2.0], [cx, FLOOR + 1.75, cz - 3.0]]} />
      <Goliath />
      {/* Fabrication halls, a gas tank and stacks of steel plate. */}
      <Suspense fallback={null}>
        <Instances url={IND("building-q")} items={halls} />
        <Instances url={IND("detail-tank-large")} items={tanks} />
      </Suspense>
      {[-24.6, -28.8].map((z) =>
        [0, 1, 2, 3].map((k) => (
          <mesh key={`${z}${k}`} position={[16.2, CURB + 0.06 + k * 0.12, z]} castShadow>
            <boxGeometry args={[0.9 - k * 0.05, 0.1, 1.6 - k * 0.08]} />
            <meshStandardMaterial color={k % 2 ? "#7b8794" : "#6b7785"} />
          </mesh>
        )),
      )}
      {/* The slipway: a concrete ramp into the sea, the next hull on its cradle facing the water. */}
      <mesh position={[slip.x, (CURB + slipY(slip.z1)) / 2 - 0.12, (slip.z0 + slip.z1) / 2]} rotation-x={-SLIP_A}>
        <boxGeometry args={[3.4, 0.24, Math.hypot(SLIP_LEN, SLIP_DROP)]} />
        <meshStandardMaterial color="#9b9ea2" roughness={1} />
      </mesh>
      {[-0.7, 0.7].map((dx) => (
        <mesh key={dx} position={[slip.x + dx, (CURB + slipY(slip.z1)) / 2 + 0.02, (slip.z0 + slip.z1) / 2]} rotation-x={-SLIP_A}>
          <boxGeometry args={[0.14, 0.06, Math.hypot(SLIP_LEN, SLIP_DROP)]} />
          <meshStandardMaterial color="#4b5563" />
        </mesh>
      ))}
      <group position={[slip.x, slipY(hullZ) + 0.32, hullZ]} rotation-x={-SLIP_A}>
        {[-1.5, 0, 1.5].map((dz) => (
          <mesh key={dz} position={[0, -0.16, dz]}>
            <boxGeometry args={[1.5, 0.3, 0.35]} />
            <meshStandardMaterial color="#6b5a48" />
          </mesh>
        ))}
        <group rotation-y={Math.PI} scale={[1, 1.5, 1]}>
          <Ship len={5.4} beam={1.6} seed={17} bare />
        </group>
      </group>
      <TowerCrane x={slip.x + 3.4} z={slip.z0 - 1.8} />
    </group>
  );
}
