"use client";

// The Slum: an island behind the city for Solana projects that collapsed or went quiet, reached by
// a long causeway with a toll gate. Every building stands for one project (lib/slum.ts) and shows
// its number; condition follows how far it fell. Holders loiter outside, low-trust tokens get a
// patrol car, delisted coins are graves. Traffic on the causeway follows the 24h buys and sells.
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { SlumPayload, SlumResident } from "@/lib/slum";
import { conditionOf, crossingQueue, type Crossing } from "@/lib/slumCondition";
import { CARS, CHARS, pick } from "./assets";
import { Instances, isDrag, useNormalized, cloneMaterials, type InstanceItem } from "./gltf";
import { bridgeBlocked, drawbridge } from "./drawbridge";
import type { Label } from "./Labels";
import { GRAVEYARD, LZ, polyline, sample, SLUM, slumLots, type SlumLot } from "./layout";

const HOUSES = ["01", "03", "05", "08", "11", "14"].map((n) => `/models/suburban/house_type${n}.glb`);
const CONTAINERS = ["a", "b", "c"].map((k) => `/models/industrial/shipping-container-${k}.glb`);
const POLICE = "/models/rgs/police-sedan.glb";
const TRUCK = "/models/cars/truck-flat.glb";
const BARRIER = "/models/roads/construction_barrier.glb";
const PYLON = "/models/roads/construction_pylon.glb";
export const SLUM_MODEL_URLS = [...HOUSES, ...CONTAINERS, POLICE, TRUCK, BARRIER, PYLON];

const COL = {
  top: "#b2a77f",
  bank: "#8a7a5a",
  road: "#6f6a5e",
  deck: "#8f949c",
  rail: "#d9d4c8",
  mark: "#e9e2cf",
  wall: "#8d8478",
  stone: "#a7a39b",
};
const WATER = -0.55;
const GATE_H = 0.035;

const pct = (v: number | null) => (v == null ? "–" : `${v.toFixed(1)}%`);

// ---------- ground: island, roads, causeway, toll plaza ----------

function SlumGround() {
  const island = useMemo(() => {
    const x0 = SLUM.x0 - 1.5, x1 = SLUM.x1 + 1.5, z0 = SLUM.z0 - 1.5, z1 = SLUM.z1 + 1.2, r = 3;
    const s = new THREE.Shape();
    s.moveTo(x0 + r, z0);
    s.lineTo(x1 - r, z0);
    s.quadraticCurveTo(x1, z0, x1, z0 + r);
    s.lineTo(x1, z1 - r);
    s.quadraticCurveTo(x1, z1, x1 - r, z1);
    s.lineTo(x0 + r, z1);
    s.quadraticCurveTo(x0, z1, x0, z1 - r);
    s.lineTo(x0, z0 + r);
    s.quadraticCurveTo(x0, z0, x0 + r, z0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  const deckLen = SLUM.shore - SLUM.z1 + 1.4;
  const dashes = useMemo(() => {
    const out: number[] = [];
    for (let z = LZ[0] - 2; z > SLUM.z1 - 16; z -= 2.2) if (Math.abs(z - SLUM.toll) > 3 && (z > GAP_N + 0.6 || z < GAP_S - 0.6)) out.push(z);
    return out;
  }, []);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = dashRef.current;
    if (!m) return;
    const o = new THREE.Object3D();
    dashes.forEach((z, i) => {
      o.position.set(SLUM.x, GATE_H + 0.03, z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [dashes]);
  return (
    <group>
      <mesh geometry={island} receiveShadow>
        <meshStandardMaterial attach="material" color={COL.top} roughness={1} />
      </mesh>
      {/* Dirt streets: the causeway road through the slum and the cross street. */}
      <mesh position={[SLUM.x, 0.02, (SLUM.z1 + SLUM.z0) / 2 + 1]} receiveShadow>
        <boxGeometry args={[2.4, 0.04, SLUM.z1 - SLUM.z0 - 2]} />
        <meshStandardMaterial color={COL.road} roughness={1} />
      </mesh>
      <mesh position={[(SLUM.x0 + SLUM.x1) / 2, 0.021, SLUM.cross]} receiveShadow>
        <boxGeometry args={[SLUM.x1 - SLUM.x0 - 1, 0.04, 2.2]} />
        <meshStandardMaterial color={COL.road} roughness={1} />
      </mesh>
      {/* Road from the city grid to the shore, over the main island's grass. */}
      <mesh position={[SLUM.x, GATE_H / 2 + 0.005, (LZ[0] - 1.2 + SLUM.shore) / 2]} receiveShadow>
        <boxGeometry args={[2.4, GATE_H, LZ[0] - 1.2 - SLUM.shore]} />
        <meshStandardMaterial color="#565c69" roughness={0.95} />
      </mesh>
      {/* The causeway: a long straight deck on piers, with a wider toll plaza near the city. */}
      {DECKS.map(([a, b]) => (
        <mesh key={a} position={[SLUM.x, GATE_H - 0.25, (a + b) / 2]} castShadow receiveShadow>
          <boxGeometry args={[2.8, 0.5, a - b]} />
          <meshStandardMaterial color="#565c69" roughness={0.95} />
        </mesh>
      ))}
      <mesh position={[SLUM.x, GATE_H - 0.25, SLUM.toll]} castShadow receiveShadow>
        <boxGeometry args={[6, 0.5, 5]} />
        <meshStandardMaterial color="#565c69" roughness={0.95} />
      </mesh>
      {[-1, 1].flatMap((side) =>
        [
          [SLUM.toll - 2.6, GAP_N + 0.9],
          [GAP_S - 0.9, SLUM.z1 + 0.3],
        ].map(([a, b]) => (
          <mesh key={`${side}${a}`} position={[SLUM.x + side * 1.45, GATE_H + 0.12, (a + b) / 2]} castShadow>
            <boxGeometry args={[0.1, 0.24, a - b]} />
            <meshStandardMaterial color={COL.rail} />
          </mesh>
        )),
      )}
      {Array.from({ length: Math.floor(deckLen / 4) }, (_, i) => SLUM.shore - 2 - i * 4).filter((z) => z > GAP_N + 1.5 || z < GAP_S - 1.5).map((z) => (
        <mesh key={z} position={[SLUM.x, (GATE_H - 0.5 + WATER - 0.4) / 2, z]}>
          <boxGeometry args={[1.6, GATE_H - 0.5 - WATER + 0.4, 0.6]} />
          <meshStandardMaterial color={COL.deck} />
        </mesh>
      ))}
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashes.length]} receiveShadow>
        <boxGeometry args={[0.12, 0.01, 1.0]} />
        <meshStandardMaterial color={COL.mark} />
      </instancedMesh>
    </group>
  );
}

/** The drawbridge opening in the causeway: north (city) and south (slum) ends. */
const GAP_N = SLUM.bridge + SLUM.bridgeHalf;
const GAP_S = SLUM.bridge - SLUM.bridgeHalf;
/** Causeway deck pieces, from the city side: shore to the gap, the gap to the slum shore. */
const DECKS: [number, number][] = [
  [SLUM.shore + 0.3, GAP_N + 0.6],
  [GAP_S - 0.6, SLUM.z1 - 0.7],
];
const LIFT = 1.25;

/**
 * A bascule bridge: two leaves hinged at the ends of the opening, lifted by machinery towers.
 * It opens when the container ship asks (Harbour.tsx) and no car is on the span.
 */
function Drawbridge() {
  const north = useRef<THREE.Group>(null);
  const south = useRef<THREE.Group>(null);
  const lamps = useRef<THREE.MeshStandardMaterial[]>([]);
  useFrame(({ clock }, dt) => {
    dt = Math.min(dt, 0.1);
    const d = drawbridge;
    if (d.wanted && !d.occupied) d.open = Math.min(1, d.open + dt * 0.3);
    else if (!d.wanted) d.open = Math.max(0, d.open - dt * 0.3);
    const ease = d.open * d.open * (3 - 2 * d.open);
    if (north.current) north.current.rotation.x = ease * LIFT;
    if (south.current) south.current.rotation.x = -ease * LIFT;
    // Warning lamps flash while the bridge is lifting, up, or about to lift.
    const on = bridgeBlocked() && Math.floor(clock.elapsedTime * 3) % 2 === 0;
    lamps.current.forEach((m) => m && (m.emissiveIntensity = on ? 3 : 0.05));
  });
  const leaf = (dir: 1 | -1) => (
    <>
      <mesh position={[0, -0.25, (-dir * SLUM.bridgeHalf) / 2]} castShadow receiveShadow>
        <boxGeometry args={[2.8, 0.5, SLUM.bridgeHalf - 0.05]} />
        <meshStandardMaterial color="#4f5562" roughness={0.9} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 1.45, 0.12, (-dir * SLUM.bridgeHalf) / 2]} castShadow>
          <boxGeometry args={[0.1, 0.24, SLUM.bridgeHalf - 0.1]} />
          <meshStandardMaterial color="#d8613f" />
        </mesh>
      ))}
      <mesh position={[0, 0.006, (-dir * SLUM.bridgeHalf) / 2]}>
        <boxGeometry args={[0.12, 0.01, 1.0]} />
        <meshStandardMaterial color={COL.mark} />
      </mesh>
      {/* Yellow-black edge at the meeting point. */}
      <mesh position={[0, 0.006, -dir * (SLUM.bridgeHalf - 0.15)]}>
        <boxGeometry args={[2.6, 0.012, 0.2]} />
        <meshStandardMaterial color="#e2b23c" />
      </mesh>
    </>
  );
  return (
    <group>
      <group ref={north} position={[SLUM.x, GATE_H, GAP_N]}>
        {leaf(1)}
      </group>
      <group ref={south} position={[SLUM.x, GATE_H, GAP_S]}>
        {leaf(-1)}
      </group>
      {/* Machinery towers at the four hinge corners, with a warning lamp on each. */}
      {[GAP_N + 0.55, GAP_S - 0.55].flatMap((z) =>
        [-1, 1].map((side) => (
          <group key={`${z}${side}`} position={[SLUM.x + side * 1.95, GATE_H, z]}>
            <mesh position-y={0.9} castShadow>
              <boxGeometry args={[0.9, 1.8, 1.0]} />
              <meshStandardMaterial color="#efece6" roughness={0.8} />
            </mesh>
            <mesh position-y={1.95}>
              <boxGeometry args={[1.05, 0.3, 1.15]} />
              <meshStandardMaterial color="#2f3e5c" />
            </mesh>
            <mesh position={[0, 1.25, 0]}>
              <boxGeometry args={[0.92, 0.12, 1.02]} />
              <meshStandardMaterial color="#d8613f" />
            </mesh>
            <mesh position-y={2.25}>
              <sphereGeometry args={[0.13, 12, 8]} />
              <meshStandardMaterial ref={(m) => void (m && !lamps.current.includes(m) && lamps.current.push(m))} color="#ef4444" emissive="#ef4444" emissiveIntensity={0.05} />
            </mesh>
          </group>
        )),
      )}
      {/* Fender piers either side of the opening. */}
      {[GAP_N + 0.6, GAP_S - 0.6].map((z) => (
        <mesh key={z} position={[SLUM.x, (WATER - 0.6 + GATE_H - 0.5) / 2, z]}>
          <boxGeometry args={[4.9, GATE_H - 0.5 - WATER + 0.6, 1.3]} />
          <meshStandardMaterial color={COL.deck} />
        </mesh>
      ))}
    </group>
  );
}

/** The toll plaza: a canopy over both lanes, a booth, and one barrier arm per lane. */
function TollGate({ arms }: { arms: React.RefObject<number[]> }) {
  const inRef = useRef<THREE.Group>(null);
  const outRef = useRef<THREE.Group>(null);
  useFrame(() => {
    if (inRef.current) inRef.current.rotation.z = arms.current[0];
    if (outRef.current) outRef.current.rotation.z = -arms.current[1];
  });
  const z = SLUM.toll;
  const stripes = (len: number) =>
    Array.from({ length: 6 }, (_, i) => (
      <mesh key={i} position={[(i + 0.5) * (len / 6), 0, 0]}>
        <boxGeometry args={[len / 6, 0.1, 0.1]} />
        <meshStandardMaterial color={i % 2 ? "#f3efe4" : "#d8613f"} />
      </mesh>
    ));
  return (
    <group>
      {[-2.6, 2.6].flatMap((x) => [-1.6, 1.6].map((dz) => (
        <mesh key={`${x}${dz}`} position={[SLUM.x + x, GATE_H + 1.3, z + dz]} castShadow>
          <boxGeometry args={[0.18, 2.6, 0.18]} />
          <meshStandardMaterial color="#3b4252" />
        </mesh>
      )))}
      <mesh position={[SLUM.x, GATE_H + 2.7, z]} castShadow>
        <boxGeometry args={[5.8, 0.22, 3.8]} />
        <meshStandardMaterial color="#d8613f" />
      </mesh>
      <mesh position={[SLUM.x, GATE_H + 0.6, z]} castShadow>
        <boxGeometry args={[0.7, 1.2, 1.1]} />
        <meshStandardMaterial color="#efece6" />
      </mesh>
      <mesh position={[SLUM.x, GATE_H + 0.9, z + 0.56]}>
        <boxGeometry args={[0.5, 0.3, 0.02]} />
        <meshStandardMaterial color="#1f2430" />
      </mesh>
      {/* Inbound lane (east, heading north) and outbound lane (west, heading south). */}
      <group ref={inRef} position={[SLUM.x + 0.4, GATE_H + 0.8, z + 0.7]}>
        {stripes(1.5)}
      </group>
      <group ref={outRef} position={[SLUM.x - 0.4, GATE_H + 0.8, z - 0.7]} rotation-y={Math.PI}>
        {stripes(1.5)}
      </group>
    </group>
  );
}

// ---------- buildings ----------

const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

function Ruin({ lot, seed }: { lot: SlumLot; seed: number }) {
  const walls = useMemo(() => {
    let r = seed;
    const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    return [
      { x: -0.9, z: 0, w: 0.2, d: 2.2, h: 0.6 + rand() * 1.1 },
      { x: 0.1, z: -1.0, w: 2.0, d: 0.2, h: 0.4 + rand() * 0.9 },
      { x: 0.9, z: 0.4, w: 0.2, d: 1.2, h: 0.3 + rand() * 0.5 },
      ...Array.from({ length: 5 }, () => ({ x: (rand() - 0.5) * 2, z: (rand() - 0.5) * 2, w: 0.25 + rand() * 0.3, d: 0.25 + rand() * 0.3, h: 0.12 + rand() * 0.15 })),
    ];
  }, [seed]);
  return (
    <group position={[lot.x, 0.04, lot.z]} rotation-y={lot.rot}>
      {walls.map((w, i) => (
        <mesh key={i} position={[w.x, w.h / 2, w.z]} rotation-y={i > 2 ? w.x : 0} castShadow receiveShadow>
          <boxGeometry args={[w.w, w.h, w.d]} />
          <meshStandardMaterial color={i > 2 ? COL.stone : COL.wall} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** A lean-to of corrugated tin against a container. */
function LeanTo({ lot }: { lot: SlumLot }) {
  return (
    <group position={[lot.x, 0, lot.z]} rotation-y={lot.rot}>
      <mesh position={[0.95, 0.75, 0.2]} rotation-z={0.35} castShadow>
        <boxGeometry args={[1.0, 0.05, 1.4]} />
        <meshStandardMaterial color="#9aa0aa" metalness={0.2} roughness={0.7} />
      </mesh>
      {[-0.4, 0.8].map((z) => (
        <mesh key={z} position={[1.35, 0.32, z]} castShadow>
          <boxGeometry args={[0.06, 0.64, 0.06]} />
          <meshStandardMaterial color="#5b4636" />
        </mesh>
      ))}
    </group>
  );
}

function Buildings({ residents, lots, onPick }: { residents: SlumResident[]; lots: SlumLot[]; onPick: (id: string) => void }) {
  const groups = useMemo(() => {
    const by = new Map<string, { items: InstanceItem[]; ids: string[] }>();
    const add = (url: string, it: InstanceItem, id: string) => {
      const g = by.get(url) ?? { items: [], ids: [] };
      g.items.push(it);
      g.ids.push(id);
      by.set(url, g);
    };
    residents.forEach((r, i) => {
      const lot = lots[i];
      if (!lot) return;
      const c = conditionOf(r);
      if (c === "cracked") add(pick(HOUSES, r.coinId), { x: lot.x, z: lot.z, y: 0.04, rot: lot.rot, foot: 2.7, color: "#77716a" }, r.coinId);
      else if (c === "ghost") add(pick(HOUSES, r.coinId), { x: lot.x, z: lot.z, y: 0.04, rot: lot.rot, foot: 2.7, color: "#d3dde6" }, r.coinId);
      else if (c === "derelict") add(pick(CONTAINERS, r.coinId), { x: lot.x, z: lot.z, y: 0.04, rot: lot.rot + Math.PI / 2, foot: 2.4, color: "#b0846a" }, r.coinId);
    });
    return [...by.entries()];
  }, [residents, lots]);
  return (
    <group>
      {groups.map(([url, g]) => (
        <Suspense key={url} fallback={null}>
          <Instances
            url={url}
            items={g.items}
            onPointer={(kind, i, e) => {
              if (kind === "click" && !isDrag(e)) {
                e.stopPropagation();
                onPick(g.ids[i]);
              } else document.body.style.cursor = kind === "over" ? "pointer" : "";
            }}
          />
        </Suspense>
      ))}
      {residents.map((r, i) => {
        const lot = lots[i];
        if (!lot) return null;
        const c = conditionOf(r);
        if (c === "ruin") return <Ruin key={r.coinId} lot={lot} seed={hash(r.coinId) % 233280} />;
        if (c === "derelict") return <LeanTo key={r.coinId} lot={lot} />;
        return null;
      })}
    </group>
  );
}

/** One holder loitering by the door: an idle, greyed-out townsperson. */
function Holder({ url, x, z, rot, phase }: { url: string; x: number; z: number; rot: number; phase: number }) {
  const { inner, obj, animations, size } = useNormalized(url, true);
  useMemo(() => cloneMaterials(inner, (m) => m.color.lerp(new THREE.Color("#8f887c"), 0.45), false), [inner]);
  const mixer = useMemo(() => new THREE.AnimationMixer(inner), [inner]);
  useLayoutEffect(() => {
    const clip = animations.find((a) => a.name === "idle") ?? animations[0];
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.time = phase;
    action.play();
    return () => void action.stop();
  }, [mixer, animations, phase]);
  useFrame((_, dt) => mixer.update(dt * 0.6));
  return (
    <group position={[x, 0.04, z]} rotation-y={rot} scale={0.62 / Math.max(size.y, 0.001)}>
      <primitive object={obj} />
    </group>
  );
}

/** Holders still in: two of each project's top wallets, loitering by the door. */
function Holders({ residents, lots }: { residents: SlumResident[]; lots: SlumLot[] }) {
  const people = useMemo(() => {
    const out: { key: string; url: string; x: number; z: number; rot: number; phase: number }[] = [];
    residents.forEach((r, i) => {
      const lot = lots[i];
      if (!lot) return;
      const fx = Math.sin(lot.rot), fz = Math.cos(lot.rot);
      r.topHolders.slice(0, 2).forEach((h, k) => {
        const side = k ? 0.45 : -0.45;
        out.push({ key: `${r.coinId}-${h.address}`, url: pick(CHARS, h.address), x: lot.x + fx * 1.8 + fz * side, z: lot.z + fz * 1.8 - fx * side, rot: lot.rot + (k ? 0.6 : -0.6), phase: (hash(h.address) % 100) / 30 });
      });
    });
    return out;
  }, [residents, lots]);
  return (
    <group>
      {people.map((p) => (
        <Suspense key={p.key} fallback={null}>
          <Holder url={p.url} x={p.x} z={p.z} rot={p.rot} phase={p.phase} />
        </Suspense>
      ))}
    </group>
  );
}

function PoliceCar({ x, z, rot, patrol = false }: { x: number; z: number; rot: number; patrol?: boolean }) {
  const { obj, size } = useNormalized(POLICE);
  const scene = useMemo(() => {
    const o = obj.clone(true);
    cloneMaterials(o, () => {});
    const s = 1.3 / Math.max(size.x, size.z);
    o.scale.setScalar(s);
    return o;
  }, [obj, size]);
  const red = useRef<THREE.MeshStandardMaterial>(null);
  const blue = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    const on = Math.floor(clock.elapsedTime * 4) % 2 === 0;
    if (red.current) red.current.emissiveIntensity = on ? 3 : 0.1;
    if (blue.current) blue.current.emissiveIntensity = on ? 0.1 : 3;
  });
  return (
    <group position={[x, 0.04, z]} rotation-y={rot} name={patrol ? "patrol" : undefined}>
      <primitive object={scene} />
      <mesh position={[-0.12, 0.62, 0]}>
        <boxGeometry args={[0.2, 0.08, 0.12]} />
        <meshStandardMaterial ref={red} color="#ef4444" emissive="#ef4444" />
      </mesh>
      <mesh position={[0.12, 0.62, 0]}>
        <boxGeometry args={[0.2, 0.08, 0.12]} />
        <meshStandardMaterial ref={blue} color="#3b82f6" emissive="#3b82f6" />
      </mesh>
    </group>
  );
}

/** One patrol car drives the slum's streets while any resident has a low trust score. */
function Patrol() {
  const ref = useRef<THREE.Group>(null);
  const pl = useMemo(() => {
    const x = SLUM.x, c = SLUM.cross;
    return polyline([
      [x + 0.6, SLUM.z1 - 1],
      [x + 0.6, c],
      [SLUM.x1 - 1.5, c + 0.5],
      [x + 0.6, c + 0.5],
      [x + 0.6, SLUM.z0 + 2],
      [x - 0.6, SLUM.z0 + 2],
      [x - 0.6, c - 0.5],
      [SLUM.x0 + 1.5, c - 0.5],
      [x - 0.6, c],
      [x - 0.6, SLUM.z1 - 1],
      [x + 0.6, SLUM.z1 - 1],
    ]);
  }, []);
  useFrame(({ clock }) => {
    const g = ref.current?.children[0];
    if (!g) return;
    const p = sample(pl, (clock.elapsedTime * 2.2) % pl.length);
    g.position.set(p.x, 0.04, p.z);
    g.rotation.y = p.angle;
  });
  return (
    <group ref={ref}>
      <PoliceCar x={0} z={0} rot={0} patrol />
    </group>
  );
}

/** The ticker and "RIP", carved on the face of a headstone. */
function Epitaph({ text }: { text: string }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#a8a49b";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#3f3b35";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "700 30px Georgia, serif";
    g.fillText("RIP", 64, 38);
    const t = [...text].slice(0, 8).join("");
    g.font = `700 ${t.length > 5 ? 20 : 26}px ui-monospace, monospace`;
    g.fillText(t, 64, 84);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }, [text]);
  return (
    <mesh position={[0, 0.36, 0.082]}>
      <planeGeometry args={[0.66, 0.66]} />
      <meshStandardMaterial map={tex} roughness={1} />
    </mesh>
  );
}

function Graves({ graves }: { graves: { symbol: string }[] }) {
  const count = graves.length;
  const g = GRAVEYARD;
  const sx0 = g.x0 + 3.6;
  const cols = 6, rows = 4;
  const stones = useMemo(() => {
    const out: { x: number; z: number; tilt: number }[] = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (i >= count) break;
        out.push({ x: sx0 + ((c + 0.5) * (g.x1 - sx0)) / cols, z: g.z0 + ((r + 0.5) * (g.z1 - g.z0)) / rows, tilt: ((i * 37) % 7) / 60 - 0.05 });
      }
    return out;
  }, [count, g, sx0]);
  return (
    <group>
      <mesh position={[(g.x0 + g.x1) / 2, 0.03, (g.z0 + g.z1) / 2]} receiveShadow>
        <boxGeometry args={[g.x1 - g.x0 + 1, 0.04, g.z1 - g.z0 + 1]} />
        <meshStandardMaterial color="#8f9a6c" roughness={1} />
      </mesh>
      {stones.map((s, i) => (
        <group key={i} position={[s.x, 0.04, s.z]} rotation={[s.tilt, 0, s.tilt / 2]}>
          <mesh position-y={0.35} castShadow>
            <boxGeometry args={[0.7, 0.7, 0.16]} />
            <meshStandardMaterial color="#a8a49b" roughness={1} />
          </mesh>
          {graves[i] && <Epitaph text={graves[i].symbol} />}
          <mesh position-y={0.7} rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.08, 0.08, 0.7, 12, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color="#a8a49b" roughness={1} />
          </mesh>
          <mesh position={[0, 0.03, 0.55]}>
            <boxGeometry args={[0.6, 0.06, 0.9]} />
            <meshStandardMaterial color="#7b6f55" roughness={1} />
          </mesh>
        </group>
      ))}
      {/* Iron fence on two sides. */}
      <mesh position={[(g.x0 + g.x1) / 2, 0.3, g.z1 + 0.5]}>
        <boxGeometry args={[g.x1 - g.x0 + 1, 0.6, 0.05]} />
        <meshStandardMaterial color="#2f343d" transparent opacity={0.65} />
      </mesh>
      <mesh position={[g.x1 + 0.5, 0.3, (g.z0 + g.z1) / 2]}>
        <boxGeometry args={[0.05, 0.6, g.z1 - g.z0 + 1]} />
        <meshStandardMaterial color="#2f343d" transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

// ---------- causeway traffic ----------

interface Car {
  slot: number;
  dir: 0 | 1;
  s: number;
  v: number;
  event?: Crossing;
}

// Lanes: inbound (to the slum, heading north) on the east side, outbound on the west.
const LANE_IN = polyline([[SLUM.x + 0.6, LZ[0] - 1.4], [SLUM.x + 0.6, SLUM.cross + 2]]);
const LANE_OUT = polyline([[SLUM.x - 0.6, SLUM.cross + 2], [SLUM.x - 0.6, LZ[0] - 1.4]]);
// Stop lines for the drawbridge, as distances along each lane (inbound starts at the city end).
const LANE_IN_Z0 = LZ[0] - 1.4, LANE_OUT_Z0 = SLUM.cross + 2;
const BRIDGE_S = [LANE_IN_Z0 - GAP_N - 1.4, GAP_S - LANE_OUT_Z0 - 1.4];
const zOf = (c: { dir: 0 | 1; s: number }) => (c.dir === 0 ? LANE_IN_Z0 - c.s : LANE_OUT_Z0 + c.s);
const GATE_S = [Math.abs(SLUM.toll - (LZ[0] - 1.4)) - 0.7, Math.abs(SLUM.cross + 2 - SLUM.toll) - 0.7];

/** A fixed pool of vehicles: ordinary cars, then one truck and one car kept for crossings. */
const POOL = Array.from({ length: 12 }, (_, i) => CARS[i % (CARS.length - 1)]);
const TRUCK_SLOT = POOL.length;
const EVENT_SLOT = POOL.length + 1;

function Traffic({ residents, arms }: { residents: SlumResident[]; arms: React.RefObject<number[]> }) {
  const cars = useRef<Car[]>([]);
  const timers = useRef([0, 0]);
  const slots = useRef<(THREE.Group | null)[]>([]);
  const [tags, setTags] = useState<Record<number, Crossing | null>>({});
  const rate = useMemo(() => {
    const buys = residents.reduce((a, r) => a + (r.buys24h ?? 0), 0);
    const sells = residents.reduce((a, r) => a + (r.sells24h ?? 0), 0);
    // Cars a minute, scaled from the residents' 24h transaction count and split by direction:
    // wallets buying in drive to the slum, wallets selling out drive back to the city.
    const total = Math.min(12, Math.max(2, (buys + sells) / 1440 / 3));
    const all = Math.max(1, buys + sells);
    return [(total * buys) / all, (total * sells) / all];
  }, [residents]);

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.1);
    const list = cars.current;
    const busy = new Set(list.map((c) => c.slot));
    const clear = (dir: number, d: number) => !list.some((c) => c.dir === dir && c.s < d);
    for (const dir of [0, 1] as const) {
      timers.current[dir] -= dt;
      if (timers.current[dir] > 0 || rate[dir] <= 0) continue;
      timers.current[dir] = (60 / rate[dir]) * (0.6 + Math.random() * 0.8);
      const free = POOL.findIndex((_, i) => !busy.has(i));
      if (free >= 0 && clear(dir, 3)) {
        list.push({ slot: free, dir, s: 0, v: 4 });
        busy.add(free);
      }
    }
    if (crossingQueue.length) {
      const e = crossingQueue[0];
      const dir = e.direction === "in" ? 0 : 1;
      const slot = e.direction === "in" && e.cityDistrict ? TRUCK_SLOT : EVENT_SLOT;
      if (!busy.has(slot) && clear(dir, 4)) {
        crossingQueue.shift();
        list.push({ slot, dir, s: 0, v: 3, event: e });
        setTags((t) => ({ ...t, [slot]: e }));
      }
    }
    // Drive: keep a gap to the car in front, wait at the gate until the arm is up.
    const open = [false, false];
    for (const c of list) {
      const toGate = GATE_S[c.dir] - c.s;
      if (toGate > -1.5 && toGate < 4.5) open[c.dir] = true;
      let limit = c.event ? 3 : 4.5;
      if (toGate > 0 && toGate < 2.2 && arms.current[c.dir] < 1.2) limit = 0;
      // Wait at the line while the drawbridge is lifting, up, or about to lift.
      const toBridge = BRIDGE_S[c.dir] - c.s;
      if (toBridge > 0 && toBridge < 3 && bridgeBlocked()) limit = 0;
      const ahead = list.filter((o) => o.dir === c.dir && o.s > c.s).sort((a, b) => a.s - b.s)[0];
      if (ahead && ahead.s - c.s < 2.2) limit = Math.min(limit, ahead.v * 0.8);
      c.v += Math.sign(limit - c.v) * Math.min(Math.abs(limit - c.v), (limit < c.v ? 9 : 2.4) * dt);
      c.s += c.v * dt;
    }
    drawbridge.occupied = list.some((c) => {
      const z = zOf(c);
      return z < GAP_N + 0.8 && z > GAP_S - 0.8;
    });
    for (const dir of [0, 1]) arms.current[dir] += ((open[dir] ? 1.45 : 0) - arms.current[dir]) * Math.min(1, dt * 4);
    const done = list.filter((c) => c.s >= (c.dir === 0 ? LANE_IN.length : LANE_OUT.length));
    if (done.length) {
      cars.current = list.filter((c) => !done.includes(c));
      if (done.some((c) => c.event)) setTags((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !done.some((c) => c.slot === Number(k)))));
    }
    slots.current.forEach((g, i) => {
      if (!g) return;
      const c = cars.current.find((x) => x.slot === i);
      g.visible = !!c;
      if (!c) return;
      const p = sample(c.dir === 0 ? LANE_IN : LANE_OUT, c.s);
      g.position.set(p.x, 0.06, p.z);
      g.rotation.y = p.angle;
    });
  });
  return (
    <group>
      {[...POOL, TRUCK, CARS[0]].map((url, i) => (
        <group key={i} visible={false} ref={(g) => void (slots.current[i] = g)}>
          <Suspense fallback={null}>
            <Vehicle url={url} truck={i === TRUCK_SLOT} />
          </Suspense>
          {tags[i] && <CrossingTag e={tags[i]!} />}
        </group>
      ))}
    </group>
  );
}

function Vehicle({ url, truck }: { url: string; truck: boolean }) {
  const { obj, size } = useNormalized(url);
  const scene = useMemo(() => {
    const o = obj.clone(true);
    o.scale.setScalar((truck ? 1.7 : 1.1) / Math.max(size.x, size.z));
    return o;
  }, [obj, size, truck]);
  return (
    <group>
      <primitive object={scene} />
      {/* An evicted project: its tower rides on the flatbed. */}
      {truck && (
        <mesh position={[0, 0.85, -0.25]} castShadow>
          <boxGeometry args={[0.5, 0.9, 0.7]} />
          <meshStandardMaterial color="#5b6170" />
        </mesh>
      )}
    </group>
  );
}

function CrossingTag({ e }: { e: Crossing }) {
  const tone = e.direction === "in" ? "bg-rose-600" : "bg-emerald-600";
  const text = e.direction === "in" ? (e.cityDistrict ? `Evicted · $${e.symbol}` : `$${e.symbol} → slum`) : `$${e.symbol} → city`;
  return (
    <Html position={[0, 1.6, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
      <div className={`whitespace-nowrap rounded-md ${tone} px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow`}>{text}</div>
    </Html>
  );
}

// ---------- the slum ----------

export function Slum({ slum, onPick }: { slum: SlumPayload | null; onPick: (coinId: string) => void }) {
  const lots = useMemo(() => slumLots(), []);
  const arms = useRef<number[]>([0, 0]);
  const residents = useMemo(() => slum?.residents ?? [], [slum]);
  const lowTrust = residents.map((r, i) => ({ r, lot: lots[i] })).filter(({ r, lot }) => lot && r.gtScore != null && r.gtScore < (slum?.rules.lowTrust ?? 30));
  return (
    <group>
      <SlumGround />
      <TollGate arms={arms} />
      <Drawbridge />
      <Suspense fallback={null}>
        <Buildings residents={residents} lots={lots} onPick={onPick} />
        <Holders residents={residents} lots={lots} />
        {lowTrust.map(({ r, lot }) => {
          // Parked across the lot's front corner.
          const fx = Math.sin(lot.rot), fz = Math.cos(lot.rot);
          return <PoliceCar key={r.coinId} x={lot.x + fx * 1.6 + fz * 1.5} z={lot.z + fz * 1.6 - fx * 1.5} rot={lot.rot + Math.PI / 2} />;
        })}
        {lowTrust.length > 0 && <Patrol />}
        <Traffic residents={residents} arms={arms} />
      </Suspense>
      <Graves graves={slum?.graves ?? []} />
    </group>
  );
}

// ---------- labels ----------

const chip = (children: ReactNode, cls = "bg-white text-slate-800 ring-[#e6e1d5]") => (
  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold shadow-[0_1px_4px_rgba(60,50,30,0.25)] ring-1 ${cls}`}>{children}</span>
);

export function slumLabels(slum: SlumPayload | null, onPick: (coinId: string) => void, onSlum: () => void): Label[] {
  if (!slum) return [];
  const lots = slumLots();
  const out: Label[] = [
    {
      key: "slum-sign",
      pos: [SLUM.x, 1.4, SLUM.z1 + 0.5],
      min: 0,
      node: chip(
        <>
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-rose-600 align-middle" />
          The Slum · {slum.counts.fallers + slum.counts.ghosts} fallen projects
        </>,
        "bg-[#1f2430] text-white ring-[#1f2430]",
      ),
      onClick: onSlum,
    },
    { key: "slum-toll", pos: [SLUM.x + 3.4, 2.6, SLUM.toll], min: 0, node: chip(<>Toll gate</>), onClick: onSlum },
    {
      key: "slum-graves",
      pos: [(GRAVEYARD.x0 + GRAVEYARD.x1) / 2, 1.2, GRAVEYARD.z1 + 0.6],
      min: 1,
      node: chip(<>Graveyard · {slum.counts.dead.toLocaleString("en-US")} delisted Solana coins</>),
    },
  ];
  slum.residents.forEach((r, i) => {
    const lot = lots[i];
    if (!lot) return;
    const c = conditionOf(r);
    out.push({
      key: `slum-${r.coinId}`,
      pos: [lot.x, c === "ruin" ? 1.6 : 2.9, lot.z],
      min: 1,
      node: chip(
        <>
          ${r.symbol.replace(/^\$/, "")}
          <span className="ml-1 text-rose-600">{c === "ghost" ? "ghost" : pct(r.athChange)}</span>
        </>,
      ),
      onClick: () => onPick(r.coinId),
    });
  });
  const cols = 6;
  slum.graves.forEach((g, i) => {
    const G = GRAVEYARD;
    out.push({
      key: `grave-${g.coinId}`,
      pos: [G.x0 + ((( i % cols) + 0.5) * (G.x1 - G.x0)) / cols, 1.1, G.z0 + ((Math.floor(i / cols) + 0.5) * (G.z1 - G.z0)) / 4],
      min: 2,
      node: <span className="whitespace-nowrap rounded bg-[#3b4252] px-1.5 py-0.5 font-mono text-[9px] text-slate-100">RIP ${g.symbol.replace(/^\$/, "")}</span>,
    });
  });
  return out;
}

/** Where to aim the camera for a resident. */
export function slumSpot(slum: SlumPayload | null, coinId: string): [number, number] | null {
  const i = slum?.residents.findIndex((r) => r.coinId === coinId) ?? -1;
  const lot = i >= 0 ? slumLots()[i] : null;
  return lot ? [lot.x, lot.z] : null;
}
