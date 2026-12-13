"use client";
// Life on the water: the PolyPack boats (fishing boats, speed boats, a scout boat, jet skis, rowing
// boats, a kayak) on their routes with foam wakes, channel buoys, gulls over the docks and the odd fish.
import { useLoader, useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { cloneMaterials, useNormalized } from "./gltf";
import { ANNEX, DEPOT, TOWN, CITY_CENTRE, ISLAND, LAKE, LZ, polyline, POND, sample, WATER, type Polyline } from "./layout";

const B = (n: string) => `/models/boats/${n}.glb`;
const ATLAS = "/models/boats/PolyPackBoats.png";
/** World units per metre of the source models: boats are drawn a little large so they read from the city view. */
const PER_M = 0.42;

type Kind = "fisher" | "speed" | "scout" | "jetski" | "wood" | "kayak";
const MODEL: Record<Kind, { url: string; len: number; flip: boolean; wake: number }> = {
  fisher: { url: B("fisher-boat"), len: 5.8, flip: false, wake: 0 },
  speed: { url: B("speed-boat"), len: 7.3, flip: false, wake: 1 },
  scout: { url: B("scout-boat"), len: 7.3, flip: false, wake: 0.8 },
  jetski: { url: B("jetskiv1"), len: 4.4, flip: false, wake: 1 },
  wood: { url: B("wood-boatv1"), len: 4.0, flip: false, wake: 0 },
  // The pack's kayak file is the paddle alone: the kayak and its paddler are drawn here, holding it.
  kayak: { url: B("kayakpaddle"), len: 2.6, flip: false, wake: 0 },
};

interface Craft {
  kind: Kind;
  /** A route to follow, or a mooring to swing at. */
  pl?: Polyline;
  at?: [number, number];
  off: number;
  v: number;
  /** Ping-pong along an open route instead of looping. */
  pingpong?: boolean;
}

const loop = (pts: [number, number][]) => polyline([...pts, pts[0]]);
const oval = (cx: number, cz: number, rx: number, rz: number, n = 24): [number, number][] =>
  Array.from({ length: n }, (_, k) => [cx + Math.cos((k / n) * Math.PI * 2) * rx, cz + Math.sin((k / n) * Math.PI * 2) * rz]);
const figure8 = (cx: number, cz: number, r: number, n = 32): [number, number][] =>
  Array.from({ length: n }, (_, k) => {
    const t = (k / n) * Math.PI * 2;
    return [cx + Math.sin(t) * r * 1.6, cz + Math.sin(t * 2) * r * 0.7];
  });

function crafts(): Craft[] {
  const { x0, x1, z1 } = ISLAND;
  // The river: both lanes west of the middle (the DeFi Docks ships moor along the east bank),
  // stopping short of the Slum to the north.
  const river = loop([[-2.8, -50], [-2.8, z1 + 26], [-0.6, z1 + 26], [-0.6, -50]]);
  const bay = loop([[x0 - 10, z1 + 8], [CITY_CENTRE[0], z1 + 14], [x1 + 8, z1 + 9], [CITY_CENTRE[0], z1 + 6]]);
  const patrol = polyline([[x1 + 12, -48], [x1 + 12, ANNEX.z0 - 5], [ANNEX.x1 + 6, ANNEX.z0 - 5], [ANNEX.x1 + 6, ANNEX.z1 + 5], [x1 + 12, ANNEX.z1 + 5], [x1 + 12, z1 + 18], [x0 - 12, z1 + 18], [DEPOT.x0 - 6, z1 + 18], [DEPOT.x0 - 6, -1.3], [x0 - 3, -1.3]]);
  const lakeW = loop(oval((LAKE.x0 + 21) / 2 - 0.4, (LAKE.z0 + LAKE.z1) / 2, 3.6, 2.4));
  const lakeE = loop(oval((21 + LAKE.x1) / 2 + 0.4, (LAKE.z0 + LAKE.z1) / 2, 3.6, 2.4));
  const pond = loop(oval(POND.x, POND.z, 1.7, 1.7, 16));
  const jets = loop(figure8(x1 + 12, ANNEX.z1 + 12, 5));
  return [
    { kind: "fisher", pl: river, off: 0, v: 1.0 },
    { kind: "wood", pl: river, off: 0.5, v: 0.8 },
    { kind: "speed", pl: bay, off: 0, v: 3.2 },
    { kind: "speed", pl: bay, off: 0.5, v: 2.8 },
    { kind: "scout", pl: patrol, off: 0.2, v: 1.8, pingpong: true },
    { kind: "jetski", pl: jets, off: 0, v: 3.6 },
    { kind: "jetski", pl: jets, off: 0.5, v: 3.6 },
    { kind: "kayak", pl: lakeW, off: 0, v: 0.6 },
    { kind: "wood", pl: lakeE, off: 0.3, v: 0.5 },
    { kind: "kayak", pl: pond, off: 0, v: 0.4 },
    // Fishing boats at anchor off the west coast.
    { kind: "fisher", at: [TOWN.x0 - 6, -20], off: 0.1, v: 0 },
    { kind: "fisher", at: [x0 - 30, -44], off: 0.6, v: 0 },
    { kind: "fisher", at: [DEPOT.x0 - 5, 34], off: 0.3, v: 0 },
  ];
}

/** Foam wake: a fading trail of discs behind each fast boat. */
const TRAIL = 18;

function Boat({ c, index, wakes }: { c: Craft; index: number; wakes: React.MutableRefObject<Float32Array> }) {
  const m = MODEL[c.kind];
  const { obj, size } = useNormalized(m.url);
  const atlas = useLoader(THREE.TextureLoader, ATLAS);
  const scene = useMemo(() => {
    atlas.colorSpace = THREE.SRGBColorSpace;
    const o = obj.clone(true);
    cloneMaterials(o, (mat) => {
      mat.map = atlas;
      mat.color.set("#ffffff");
      mat.roughness = 0.7;
    });
    return o;
  }, [obj, atlas]);
  const scale = (m.len * PER_M) / Math.max(size.x, size.z);
  const kayak = c.kind === "kayak";
  const draft = kayak ? 0.08 : size.y * scale * 0.22;
  const paddle = useRef<THREE.Group>(null);
  const ref = useRef<THREE.Group>(null);
  const heading = useRef(0);
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    let x: number, z: number, want: number;
    if (c.pl) {
      const L = c.pl.length;
      let s = (c.off * L + t * c.v) % (c.pingpong ? 2 * L : L);
      let back = false;
      if (c.pingpong && s > L) {
        s = 2 * L - s;
        back = true;
      }
      const p = sample(c.pl, s);
      x = p.x;
      z = p.z;
      want = p.angle + (back ? Math.PI : 0);
    } else {
      // At anchor: swing slowly round the mooring.
      const a = Math.sin(t * 0.05 + c.off * 9) * 0.8 + c.off * 6;
      x = c.at![0] + Math.sin(a) * 0.6;
      z = c.at![1] + Math.cos(a) * 0.6;
      want = a + Math.PI;
    }
    // Turn smoothly rather than snapping at corners.
    let d = want - heading.current;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    heading.current += d * Math.min(1, dt * (c.v > 2 ? 3 : 1.5));
    const fast = m.wake > 0;
    g.position.set(x, WATER - draft + Math.sin(t * (fast ? 5 : 1.2) + index) * (fast ? 0.02 : 0.04), z);
    g.rotation.set(fast ? -0.06 : Math.sin(t * 0.9 + index) * 0.02, heading.current + (m.flip ? Math.PI : 0), Math.sin(t * 0.7 + index) * 0.03);
    if (paddle.current) {
      paddle.current.rotation.z = Math.sin(t * 2.4 + index) * 0.45;
      paddle.current.rotation.y = Math.sin(t * 2.4 + index) * 0.25;
    }
    if (fast) {
      // Shift this boat's trail and add the stern position.
      const w = wakes.current, base = index * TRAIL * 3;
      if (Math.floor(t * 12) !== Math.floor((t - dt) * 12)) {
        w.copyWithin(base + 3, base, base + (TRAIL - 1) * 3);
        const back = (m.len * PER_M) / 2;
        w[base] = x - Math.sin(heading.current) * back;
        w[base + 1] = z - Math.cos(heading.current) * back;
        w[base + 2] = m.wake;
      }
    }
  });
  return (
    <group ref={ref}>
      {kayak ? (
        <>
          {/* Slim hull, cockpit and paddler; the paddle (the pack model) turns across the hull and dips side to side. */}
          <mesh scale={[0.22, 0.12, 1]} position-y={0.06} castShadow>
            <sphereGeometry args={[0.75, 14, 8]} />
            <meshStandardMaterial color={index % 2 ? "#f59e0b" : "#ef4444"} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <capsuleGeometry args={[0.08, 0.16, 4, 8]} />
            <meshStandardMaterial color="#2563eb" />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <sphereGeometry args={[0.07, 10, 8]} />
            <meshStandardMaterial color="#f2c9a0" />
          </mesh>
          <group ref={paddle} position={[0, 0.34, 0.08]}>
            <primitive object={scene} scale={scale} rotation-y={Math.PI / 2} />
          </group>
        </>
      ) : (
        <primitive object={scene} scale={scale} />
      )}
    </group>
  );
}

function Wakes({ count, wakes }: { count: number; wakes: React.MutableRefObject<Float32Array> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const w = wakes.current;
    let n = 0;
    for (let b = 0; b < count; b++)
      for (let k = 0; k < TRAIL; k++) {
        const i = (b * TRAIL + k) * 3;
        if (!w[i + 2]) continue;
        // Older foam spreads and thins out.
        const age = k / TRAIL;
        tmp.position.set(w[i], WATER + 0.01, w[i + 1]);
        tmp.scale.set(0.25 + age * 0.9, 1, 0.25 + age * 0.9);
        tmp.scale.multiplyScalar((1 - age) * w[i + 2] + 0.001);
        tmp.updateMatrix();
        mesh.setMatrixAt(n++, tmp.matrix);
      }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count * TRAIL]} frustumCulled={false}>
      <cylinderGeometry args={[0.5, 0.5, 0.01, 12]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}

/** Channel buoys: red to port, green to starboard, bobbing. */
function Buoys() {
  const list = useMemo(() => {
    const out: { x: number; z: number; c: string }[] = [];
    // River mouths.
    for (const z of [ISLAND.z0 - 3, ISLAND.z1 + 3]) out.push({ x: -4.2, z, c: "#dc2626" }, { x: 4.2, z, c: "#16a34a" });
    // The shipping channel behind the city.
    for (let x = ISLAND.x0 + 8; x <= ISLAND.x1 + 10; x += 18) out.push({ x, z: -53.5, c: "#dc2626" }, { x: x + 9, z: -60.5, c: "#16a34a" });
    return out;
  }, []);
  const refs = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((g, i) => {
      if (!g) return;
      const t = clock.elapsedTime + i * 1.7;
      g.position.y = WATER + Math.sin(t * 1.4) * 0.05;
      g.rotation.z = Math.sin(t * 1.1) * 0.12;
    });
  });
  return (
    <group>
      {list.map((b, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))} position={[b.x, WATER, b.z]}>
          <mesh position-y={0.1}>
            <cylinderGeometry args={[0.22, 0.28, 0.3, 10]} />
            <meshStandardMaterial color={b.c} />
          </mesh>
          <mesh position-y={0.42}>
            <coneGeometry args={[0.14, 0.4, 8]} />
            <meshStandardMaterial color={b.c} />
          </mesh>
          <mesh position-y={0.25}>
            <cylinderGeometry args={[0.235, 0.235, 0.06, 10]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Gulls wheeling over the docks and the bay. */
function Gulls() {
  const gulls = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => ({
        cx: i < 5 ? 10 : CITY_CENTRE[0] + (i - 7) * 14,
        cz: i < 5 ? LZ[1] - 4 : ISLAND.z1 + 8,
        r: 4 + (i % 3) * 2.2,
        h: 8.5 + (i % 4) * 0.8,
        v: (0.25 + (i % 3) * 0.08) * (i % 2 ? 1 : -1),
        ph: i * 1.3,
      })),
    [],
  );
  const refs = useRef<THREE.Group[]>([]);
  const wings = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    gulls.forEach((g, i) => {
      const o = refs.current[i];
      if (!o) return;
      const a = t * g.v + g.ph;
      o.position.set(g.cx + Math.cos(a) * g.r, g.h + Math.sin(t * 0.7 + i) * 0.3, g.cz + Math.sin(a) * g.r);
      o.rotation.set(0, -a + (g.v > 0 ? 0 : Math.PI), (g.v > 0 ? 1 : -1) * 0.25);
      const flap = Math.sin(t * 7 + i) * 0.45;
      const [l, r] = [wings.current[i * 2], wings.current[i * 2 + 1]];
      if (l) l.rotation.z = 0.35 + flap;
      if (r) r.rotation.z = -0.35 - flap;
    });
  });
  return (
    <group>
      {gulls.map((_, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))}>
          <mesh>
            <boxGeometry args={[0.12, 0.1, 0.4]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
          {[-1, 1].map((s, k) => (
            <mesh key={s} ref={(m) => void (m && (wings.current[i * 2 + k] = m))} position={[s * 0.05, 0.02, 0]}>
              <boxGeometry args={[0.6, 0.02, 0.16]} />
              <meshStandardMaterial color={s < 0 ? "#e5e7eb" : "#f1f5f9"} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Fish breaking the surface: rings that spread and fade at quiet spots. */
function Ripples() {
  const spots = useMemo<[number, number][]>(
    () => [
      [TOWN.x0 - 6, -8],
      [ISLAND.x1 + 6, 24],
      [-1.8, -28],
      [16, 14],
      [CITY_CENTRE[0] - 18, ISLAND.z1 + 4],
      [ISLAND.x1 + 18, -30],
    ],
    [],
  );
  const refs = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      const f = ((clock.elapsedTime + i * 2.3) / 4.5) % 1;
      m.scale.setScalar(0.2 + f * 1.6);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.7;
    });
  });
  return (
    <group>
      {spots.map(([x, z], i) => (
        <mesh key={i} ref={(m) => void (m && (refs.current[i] = m))} position={[x, WATER + 0.015, z]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.42, 0.5, 28]} />
          <meshBasicMaterial color="#ffffff" transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

export function Water() {
  const list = useMemo(() => crafts(), []);
  const wakes = useRef(new Float32Array(list.length * TRAIL * 3));
  return (
    <group>
      {list.map((c, i) => (
        <Suspense key={i} fallback={null}>
          <Boat c={c} index={i} wakes={wakes} />
        </Suspense>
      ))}
      <Wakes count={list.length} wakes={wakes} />
      <Buoys />
      <Gulls />
      <Ripples />
    </group>
  );
}
