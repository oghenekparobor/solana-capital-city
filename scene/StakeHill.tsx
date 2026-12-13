"use client";
// Stake Hill's land: the district block raised into a stepped hill (towers on a terrace round a
// paved summit), rolling hills on the block to the north with a validator beacon on the highest
// peak, staked flags and grazing sheep, and grassy mounds along the east coast.
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { pick, RGS_SCALE } from "./assets";
import type { SceneBuilding } from "./City";
import { cloneMaterials, Instances, isDrag, useNormalized, type InstanceItem } from "./gltf";
import { hoverStore } from "./hover";
import { CURB, HILL_FLATS, HILL_PEAKS, HILLS_BLOCK, hillY, HW, ISLAND, LX, LZ, rng, SLOTS, STAKE_TERRACE, STAKE_WALL } from "./layout";

const STAKE = SLOTS.find((s) => s.theme === "stake")!;
const HB = { X: LX[HILLS_BLOCK.i] + HW, X1: LX[HILLS_BLOCK.i + 1] - HW, Y: LZ[HILLS_BLOCK.j] + HW, Y1: LZ[HILLS_BLOCK.j + 1] - HW };
const STRIP = { X: LX[LX.length - 1] + HW, X1: ISLAND.x1, Y: ISLAND.z0 + ISLAND.r + 0.5, Y1: LZ[2] + 1 };
const TINT = "#22a06b";

const LOW = new THREE.Color("#b6de9c");
const HIGH = new THREE.Color("#3f7f3f");
const ROCK = new THREE.Color("#9a9a8c");
const WALK = new THREE.Color("#dfdbd2");
const PAVE = new THREE.Color("#e9e4d9");
const TERRACE = new THREE.Color("#b5dc98");

/** A heightfield over a rectangle, coloured by height (and by part, on the district block). */
function useTerrain(r: { X: number; X1: number; Y: number; Y1: number }, stake: boolean) {
  return useMemo(() => {
    const w = r.X1 - r.X, d = r.Y1 - r.Y;
    const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / 0.25), Math.ceil(d / 0.25));
    g.rotateX(-Math.PI / 2);
    g.translate((r.X + r.X1) / 2, 0, (r.Y + r.Y1) / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const [cx, cz] = [(STAKE.X + STAKE.X1) / 2, (STAKE.Y + STAKE.Y1) / 2];
    const half = (STAKE.X1 - STAKE.X) / 2;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = hillY(x, z) ?? 0;
      pos.setY(i, h + 0.012);
      if (stake) {
        const dd = Math.max(Math.abs(x - cx), Math.abs(z - cz));
        if (dd < 1.25) c.copy(PAVE);
        else if (dd > half - STAKE_WALL - 0.01) c.copy(WALK);
        else if (h > STAKE_TERRACE + 0.05 || h < STAKE_TERRACE - 0.05) c.copy(HIGH);
        else c.copy(TERRACE);
      } else {
        // Greener and darker with height; the tops of the tallest hills turn to bare rock.
        c.copy(LOW).lerp(HIGH, Math.min(1, h / 4));
        if (h > 4.6) c.lerp(ROCK, Math.min(1, (h - 4.6) / 0.6));
      }
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, [r, stake]);
}

function Terrain({ r, stake = false }: { r: { X: number; X1: number; Y: number; Y1: number }; stake?: boolean }) {
  const g = useTerrain(r, stake);
  return (
    <mesh geometry={g} receiveShadow castShadow>
      <meshStandardMaterial vertexColors roughness={0.95} flatShading />
    </mesh>
  );
}

/** The validator beacon on the highest peak: a stone tower with a turning, glowing crystal. */
function Beacon() {
  const [x, z] = HILL_PEAKS[0];
  const y = hillY(x, z)!;
  const gem = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (gem.current) {
      gem.current.rotation.y = t * 0.8;
      gem.current.position.y = 3.25 + Math.sin(t * 1.5) * 0.12;
    }
    if (halo.current) {
      // A slow pulse spreading from the beacon, one per epoch-like beat.
      const f = (t / 3) % 1;
      halo.current.scale.setScalar(0.5 + f * 5);
      (halo.current.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.5;
    }
  });
  return (
    <group position={[x, y - 0.1, z]}>
      <mesh position-y={0.25} castShadow>
        <cylinderGeometry args={[1.0, 1.2, 0.5, 8]} />
        <meshStandardMaterial color="#c9c3b6" roughness={0.9} />
      </mesh>
      <mesh position-y={1.45} castShadow>
        <cylinderGeometry args={[0.42, 0.6, 2.0, 8]} />
        <meshStandardMaterial color="#efece6" roughness={0.8} />
      </mesh>
      <mesh position-y={1.2}>
        <cylinderGeometry args={[0.61, 0.61, 0.16, 8]} />
        <meshStandardMaterial color={TINT} />
      </mesh>
      <mesh position-y={2.55}>
        <cylinderGeometry args={[0.62, 0.45, 0.2, 8]} />
        <meshStandardMaterial color="#3b4252" />
      </mesh>
      <mesh ref={gem} position-y={3.25} castShadow>
        <octahedronGeometry args={[0.45, 0]} />
        <meshStandardMaterial color="#5eead4" emissive="#14b8a6" emissiveIntensity={1.4} roughness={0.2} />
      </mesh>
      <mesh ref={halo} position-y={0.55} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.9, 1.0, 40]} />
        <meshBasicMaterial color="#5eead4" transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Stakes in the ground with green pennants, waving. */
function Flags({ spots }: { spots: [number, number][] }) {
  const refs = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((m, i) => m && (m.rotation.y = Math.sin(clock.elapsedTime * 2.2 + i) * 0.35));
  });
  return (
    <group>
      {spots.map(([x, z], i) => {
        const y = hillY(x, z) ?? CURB;
        return (
          <group key={i} position={[x, y, z]}>
            <mesh position-y={0.55} castShadow>
              <cylinderGeometry args={[0.04, 0.05, 1.1, 6]} />
              <meshStandardMaterial color="#8a6a48" />
            </mesh>
            <mesh ref={(m) => void (m && (refs.current[i] = m))} position-y={0.92}>
              <boxGeometry args={[0.02, 0.26, 0.42]} />
              <meshStandardMaterial color={i % 3 === 0 ? "#f8fafc" : TINT} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Sheep grazing on the hills: each ambles round its own patch, stopping to graze. */
function Sheep({ count }: { count: number }) {
  const flock = useMemo(() => {
    const r = rng(41);
    return Array.from({ length: count }, () => ({
      cx: HB.X + 1.5 + r() * (HB.X1 - HB.X - 3),
      cz: HB.Y + 1.5 + r() * (HB.Y1 - HB.Y - 3),
      rad: 0.6 + r() * 0.8,
      v: 0.05 + r() * 0.05,
      ph: r() * 6.28,
    }));
  }, [count]);
  const refs = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flock.forEach((s, i) => {
      const g = refs.current[i];
      if (!g) return;
      // Walk a little, then stand still to graze.
      const walk = Math.max(0, Math.sin(t * 0.3 + s.ph));
      const a = s.ph + t * s.v * (0.3 + walk);
      const x = s.cx + Math.cos(a) * s.rad, z = s.cz + Math.sin(a) * s.rad;
      g.position.set(x, hillY(x, z) ?? CURB, z);
      g.rotation.y = -a;
      g.children[1].rotation.x = walk > 0.2 ? 0 : 0.5 + Math.sin(t * 3 + i) * 0.1;
    });
  });
  return (
    <group>
      {flock.map((_, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))} scale={0.9}>
          <mesh position-y={0.32} castShadow>
            <boxGeometry args={[0.38, 0.3, 0.55]} />
            <meshStandardMaterial color="#f8f7f2" roughness={1} />
          </mesh>
          <group position={[0, 0.38, 0.3]}>
            <mesh position-z={0.08}>
              <boxGeometry args={[0.18, 0.2, 0.2]} />
              <meshStandardMaterial color="#2b2f36" />
            </mesh>
          </group>
          {[-0.12, 0.12].flatMap((dx) =>
            [-0.18, 0.18].map((dz) => (
              <mesh key={`${dx}${dz}`} position={[dx, 0.09, dz]}>
                <boxGeometry args={[0.06, 0.18, 0.06]} />
                <meshStandardMaterial color="#2b2f36" />
              </mesh>
            )),
          )}
        </group>
      ))}
    </group>
  );
}

// ---------- settlement: cabins (one per project), the pub, the truck park and the signpost ----------

const SIGN: [number, number] = [HB.X1 - 0.75, HB.Y + 0.75];
const PUB: [number, number] = [HILL_FLATS[0][0], HILL_FLATS[0][1]];
const PARK: [number, number] = [HILL_FLATS[1][0], HILL_FLATS[1][1]];
const CABIN_MODELS = [1, 2, 4, 5, 7, 8, 10, 12, 13, 15].map((n) => `/models/suburban/house_type${String(n).padStart(2, "0")}.glb`);
const CABIN_FOOT = 1.35;

/** Footprint height: the lowest ground under a square, so nothing floats on a slope. */
const footY = (x: number, z: number, r: number) =>
  Math.min(...[[-r, -r], [r, -r], [-r, r], [r, r], [0, 0]].map(([dx, dz]) => hillY(x + dx, z + dz) ?? CURB));

/** Building sites on the hills: gentle ground, clear of the beacon, the pub, the park and the sign. */
const SITES: { x: number; z: number; y: number; base: number; rot: number }[] = (() => {
  const out: { x: number; z: number; y: number; base: number; rot: number }[] = [];
  const [bx, bz] = HILL_PEAKS[0];
  const busy: [number, number, number][] = [[bx, bz, 2.4], [...SIGN, 2.0], [...PUB, 2.2], [...PARK, 2.2]];
  for (let z = HB.Y + 1.0; z <= HB.Y1 - 1.0; z += 0.55)
    for (let x = HB.X + 1.0; x <= HB.X1 - 1.0; x += 0.55) {
      const y = hillY(x, z)!;
      const gx = (hillY(x + 0.3, z)! - hillY(x - 0.3, z)!) / 0.6, gz = (hillY(x, z + 0.3)! - hillY(x, z - 0.3)!) / 0.6;
      if (Math.hypot(gx, gz) > 1.25 || y > 4.4) continue;
      if (busy.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 1.6)) continue;
      // Front door downhill, looking out over the valley.
      const rot = Math.hypot(gx, gz) < 0.05 ? Math.PI / 4 : Math.atan2(-gx, -gz);
      // Set halfway into the slope, on a stone foundation down to the downhill side.
      const r = CABIN_FOOT / 2;
      const ys = [[-r, -r], [r, -r], [-r, r], [r, r]].map(([dx, dz]) => hillY(x + dx, z + dz) ?? CURB);
      out.push({ x, z, y: (Math.max(...ys) + Math.min(...ys)) / 2 + 0.08, base: Math.min(...ys) - 0.05, rot });
    }
  return out;
})();

/** A cabin for each of Stake Hill's smaller projects; hover for its numbers, click to open it. */
function Cabins({ projects, onPick }: { projects: SceneBuilding[]; onPick?: (coinId: string) => void }) {
  const byModel = useMemo(() => {
    const m = new Map<string, { items: InstanceItem[]; who: SceneBuilding[] }>();
    projects.slice(0, SITES.length).forEach((b, i) => {
      const url = pick(CABIN_MODELS, b.coinId);
      const site = SITES[i];
      const e = m.get(url) ?? { items: [], who: [] };
      e.items.push({ x: site.x, z: site.z, y: site.y, rot: site.rot, foot: CABIN_FOOT });
      e.who.push(b);
      m.set(url, e);
    });
    return [...m.entries()];
  }, [projects]);
  const n = Math.min(projects.length, SITES.length);
  return (
    <Suspense fallback={null}>
      {SITES.slice(0, n).map((st, i) => (
        <mesh key={i} position={[st.x, (st.y + st.base) / 2, st.z]} rotation-y={st.rot} castShadow receiveShadow>
          <boxGeometry args={[CABIN_FOOT * 0.98, st.y - st.base, CABIN_FOOT * 0.98]} />
          <meshStandardMaterial color="#8f8676" roughness={1} />
        </mesh>
      ))}
      {byModel.map(([url, { items, who }]) => (
        <Instances
          key={url}
          url={url}
          items={items}
          onPointer={(kind, i, e) => {
            const b = who[i];
            if (!b) return;
            if (kind === "out") {
              document.body.style.cursor = "";
              hoverStore.set(null);
              return;
            }
            e.stopPropagation();
            if (kind === "click") {
              if (!isDrag(e as ThreeEvent<MouseEvent>)) onPick?.(b.coinId);
              return;
            }
            document.body.style.cursor = "pointer";
            hoverStore.set({ ...b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
          }}
        />
      ))}
    </Suspense>
  );
}

/** A painted board on a canvas, for the signpost and the pub sign. */
function useBoard(lines: { text: string; size: number; color: string }[], bg: string, w = 512, h = 192) {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
    const total = lines.reduce((a, l) => a + l.size * 1.15, 0);
    let y = (h - total) / 2;
    g.textAlign = "center";
    g.textBaseline = "top";
    for (const l of lines) {
      g.font = `800 ${l.size}px ui-sans-serif, system-ui, sans-serif`;
      g.fillStyle = l.color;
      g.fillText(l.text, w / 2, y);
      y += l.size * 1.15;
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [lines, bg, w, h]);
}

const SIGN_LINES = [
  { text: "STAKE HILL", size: 76, color: "#ffffff" },
  { text: "liquid staking · validators", size: 30, color: "#d1fae5" },
];
const PUB_LINES = [
  { text: "THE VALIDATOR", size: 54, color: "#fde68a" },
  { text: "ale · epochs · rewards", size: 28, color: "#fef3c7" },
];

/** The district's wooden signpost at the hills' corner, facing the city view. */
function Signpost() {
  const tex = useBoard(SIGN_LINES, "#1f7a50");
  const [x, z] = SIGN;
  return (
    <group position={[x, footY(x, z, 0.8), z]} rotation-y={Math.PI / 4}>
      {[-1.35, 1.35].map((px) => (
        <mesh key={px} position={[px, 1.4, 0]} castShadow>
          <boxGeometry args={[0.16, 2.8, 0.16]} />
          <meshStandardMaterial color="#7a5a3a" roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 2.25, -0.02]} castShadow>
        <boxGeometry args={[3.1, 1.2, 0.08]} />
        <meshStandardMaterial color="#6b4f33" />
      </mesh>
      <mesh position={[0, 2.25, 0.025]}>
        <planeGeometry args={[2.95, 1.08]} />
        <meshStandardMaterial map={tex} roughness={0.8} />
      </mesh>
      {/* A little pointed roof over the board. */}
      <mesh position={[0, 2.92, 0]}>
        <boxGeometry args={[3.3, 0.1, 0.32]} />
        <meshStandardMaterial color="#5a4128" />
      </mesh>
      {/* Flowers at its feet. */}
      {[-0.9, -0.3, 0.4, 1.0].map((fx, i) => (
        <mesh key={fx} position={[fx, 0.12, 0.35]}>
          <sphereGeometry args={[0.13, 8, 6]} />
          <meshStandardMaterial color={["#f472b6", "#facc15", "#f8fafc", "#a78bfa"][i]} />
        </mesh>
      ))}
    </group>
  );
}

/** The pub at the foot of the hills, warm windows and a hanging sign. */
function Pub() {
  const tex = useBoard(PUB_LINES, "#7c2d12", 512, 160);
  const [x, z] = PUB;
  const glow = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => glow.current && (glow.current.emissiveIntensity = 0.8 + Math.sin(clock.elapsedTime * 2) * 0.1));
  return (
    <group position={[x, footY(x, z, 1.2), z]} rotation-y={Math.PI / 4}>
      <mesh position-y={0.1}>
        <boxGeometry args={[2.6, 0.2, 2.2]} />
        <meshStandardMaterial color="#b9ad98" />
      </mesh>
      <mesh position-y={0.75} castShadow>
        <boxGeometry args={[2.2, 1.1, 1.6]} />
        <meshStandardMaterial color="#e7d3b0" roughness={0.9} />
      </mesh>
      {/* Timber frame and a steep roof. */}
      {[-1.1, 1.1].map((px) => (
        <mesh key={px} position={[px, 0.75, 0.81]}>
          <boxGeometry args={[0.08, 1.1, 0.02]} />
          <meshStandardMaterial color="#4a3423" />
        </mesh>
      ))}
      <mesh position={[0, 1.65, 0]} rotation-x={Math.PI / 4} scale={[1, 1, 1]} castShadow>
        <boxGeometry args={[2.4, 1.2, 1.2]} />
        <meshStandardMaterial color="#7c2d12" roughness={0.8} />
      </mesh>
      <mesh position={[0.7, 2.1, -0.2]} castShadow>
        <boxGeometry args={[0.25, 0.7, 0.25]} />
        <meshStandardMaterial color="#8a7f73" />
      </mesh>
      {[-0.6, 0.6].map((px) => (
        <mesh key={px} position={[px, 0.8, 0.805]}>
          <planeGeometry args={[0.45, 0.4]} />
          <meshStandardMaterial ref={px < 0 ? glow : undefined} color="#ffd98a" emissive="#ffb347" emissiveIntensity={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 0.55, 0.805]}>
        <planeGeometry args={[0.4, 0.7]} />
        <meshStandardMaterial color="#4a3423" />
      </mesh>
      {/* Hanging sign on a bracket by the door. */}
      <mesh position={[1.25, 1.35, 0.95]}>
        <boxGeometry args={[0.06, 0.06, 0.5]} />
        <meshStandardMaterial color="#2b2f36" />
      </mesh>
      <mesh position={[1.25, 1.0, 1.15]} rotation-y={0}>
        <planeGeometry args={[1.1, 0.34]} />
        <meshStandardMaterial map={tex} side={THREE.DoubleSide} />
      </mesh>
      {/* Beer barrels and a bench out front. */}
      {[-0.9, -0.55].map((px) => (
        <mesh key={px} position={[px, 0.38, 1.0]} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 0.36, 10]} />
          <meshStandardMaterial color="#8a5a2b" />
        </mesh>
      ))}
      <mesh position={[0.25, 0.3, 1.05]}>
        <boxGeometry args={[0.8, 0.08, 0.25]} />
        <meshStandardMaterial color="#7a5a3a" />
      </mesh>
    </group>
  );
}

function ParkedTruck({ url, x, z, y, rot }: { url: string; x: number; z: number; y: number; rot: number }) {
  const { obj } = useNormalized(url);
  const o = useMemo(() => {
    const c = obj.clone(true);
    cloneMaterials(c, () => {});
    return c;
  }, [obj]);
  return <primitive object={o} position={[x, y, z]} rotation-y={rot} scale={RGS_SCALE * 1.1} />;
}

/** A gravel truck park: a few rigs and pickups resting between runs. */
function TruckPark() {
  const [x, z] = PARK;
  const y = footY(x, z, 1.4) + 0.02;
  // The ground is levelled here (HILL_FLATS), so the pad is a thin gravel slab.
  const pad = (hillY(x, z) ?? CURB) + 0.04;
  const rigs = [
    { url: "/models/rgs/truck.glb", dx: -0.8 },
    { url: "/models/rgs/pickup.glb", dx: 0.05 },
    { url: "/models/rgs/van.glb", dx: 0.85 },
  ];
  return (
    <group>
      <mesh position={[x, (y + pad) / 2 - 0.05, z]} rotation-y={Math.PI / 4} receiveShadow>
        <boxGeometry args={[3.0, pad - y + 0.1, 2.6]} />
        <meshStandardMaterial color="#a8a196" roughness={1} />
      </mesh>
      <Suspense fallback={null}>
        {rigs.map((r, i) => {
          // Lined up side by side along the pad, noses out.
          const ox = Math.cos(Math.PI / 4) * r.dx, oz = -Math.sin(Math.PI / 4) * r.dx;
          return <ParkedTruck key={i} url={r.url} x={x + ox} z={z + oz} y={pad} rot={Math.PI / 4} />;
        })}
      </Suspense>
    </group>
  );
}

/** Trees scattered up the slopes, standing on the ground wherever it is. */
function useTrees() {
  return useMemo(() => {
    const r = rng(23);
    const big: InstanceItem[] = [], small: InstanceItem[] = [];
    const put = (x: number, z: number) => {
      const y = hillY(x, z);
      if (y === null) return;
      const isBig = r() < 0.55;
      (isBig ? big : small).push({ x, z, y, foot: isBig ? 1.2 : 0.9, h: (isBig ? 2.3 : 1.5) * (0.8 + r() * 0.4), rot: r() * 6.28 });
    };
    const [bx, bz] = HILL_PEAKS[0];
    for (let k = 0; k < 80 && big.length + small.length < 16; k++) {
      const x = HB.X + 0.8 + r() * (HB.X1 - HB.X - 1.6), z = HB.Y + 0.8 + r() * (HB.Y1 - HB.Y - 1.6);
      const clear = [...SITES.map((st) => [st.x, st.z, 1.1] as const), [...SIGN, 2.0] as const, [...PUB, 2.0] as const, [...PARK, 2.0] as const];
      if (Math.hypot(x - bx, z - bz) > 1.8 && clear.every(([cx, cz, rr]) => Math.hypot(x - cx, z - cz) > rr)) put(x, z);
    }
    for (let k = 0; k < 16; k++) put(STRIP.X + 1 + r() * (STRIP.X1 - STRIP.X - 2), STRIP.Y + r() * (STRIP.Y1 - STRIP.Y));
    return { big, small };
  }, []);
}

/** Stake Hill's retaining wall in stone, with steps up from the pavement in the middle of each side. */
function Plateau() {
  const [cx, cz] = [(STAKE.X + STAKE.X1) / 2, (STAKE.Y + STAKE.Y1) / 2];
  const e = (STAKE.X1 - STAKE.X) / 2 - STAKE_WALL;
  const H = STAKE_TERRACE - CURB;
  const sides: { x: number; z: number; rot: number }[] = [
    { x: cx, z: cz - e, rot: 0 },
    { x: cx, z: cz + e, rot: Math.PI },
    { x: cx - e, z: cz, rot: Math.PI / 2 },
    { x: cx + e, z: cz, rot: -Math.PI / 2 },
  ];
  return (
    <group>
      {sides.map((s, i) => (
        // Each side faces outwards along -z in its own frame.
        <group key={i} position={[s.x, CURB, s.z]} rotation-y={s.rot}>
          <mesh position={[0, H / 2, 0.11]} castShadow receiveShadow>
            <boxGeometry args={[2 * e + 0.22, H, 0.22]} />
            <meshStandardMaterial color="#b9ad98" roughness={1} />
          </mesh>
          {/* Coping stones along the top, and courses in the face. */}
          <mesh position={[0, H + 0.04, 0.11]}>
            <boxGeometry args={[2 * e + 0.3, 0.08, 0.3]} />
            <meshStandardMaterial color="#d9d0bd" />
          </mesh>
          {[0.45, 0.9].map((y) => (
            <mesh key={y} position={[0, y, -0.005]}>
              <boxGeometry args={[2 * e + 0.2, 0.03, 0.01]} />
              <meshStandardMaterial color="#9c8f79" />
            </mesh>
          ))}
          {/* Steps up the middle. */}
          {Array.from({ length: 5 }, (_, k) => (
            <mesh key={k} position={[0, ((k + 1) * H) / 10, -0.85 + k * 0.17]} receiveShadow>
              <boxGeometry args={[1.0, ((k + 1) * H) / 5, 0.17]} />
              <meshStandardMaterial color="#d9d0bd" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Boulders on the slopes. */
function Rocks() {
  const rocks = useMemo(() => {
    const r = rng(77);
    const out: { x: number; z: number; y: number; s: number; rot: number }[] = [];
    for (let k = 0; k < 40 && out.length < 14; k++) {
      const x = HB.X + 0.8 + r() * (HB.X1 - HB.X - 1.6), z = HB.Y + 0.8 + r() * (HB.Y1 - HB.Y - 1.6);
      const y = hillY(x, z)!;
      if (SITES.some((st) => Math.hypot(st.x - x, st.z - z) < 1.2)) continue;
      if (y > 1.2 && y < 4.6) out.push({ x, z, y, s: 0.18 + r() * 0.22, rot: r() * 6 });
    }
    return out;
  }, []);
  return (
    <group>
      {rocks.map((k, i) => (
        <mesh key={i} position={[k.x, k.y + k.s * 0.3, k.z]} rotation={[k.rot, k.rot * 2, 0]} scale={[k.s * 1.3, k.s, k.s]} castShadow>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#a19f94" roughness={1} flatShading />
        </mesh>
      ))}
    </group>
  );
}

export function StakeHill({ buildings = [], onProject }: { buildings?: SceneBuilding[]; onProject?: (coinId: string) => void }) {
  // Stake Hill's smaller projects live in the cabins, biggest first.
  const projects = useMemo(
    () => buildings.filter((b) => b.district === "stake-hill" && !b.landmark).sort((a, b) => b.marketCap - a.marketCap),
    [buildings],
  );
  const trees = useTrees();
  const flags = useMemo<[number, number][]>(
    () => [
      [27.4, -28.6],
      [29.2, -30.4],
      [23.6, -28.0],
      [32.4, -24.2],
      [28.8, -33.0],
      [33.0, -29.4],
      [38.8, -22.4],
      [39.4, -33.2],
    ],
    [],
  );
  return (
    <group>
      <Terrain r={STAKE} stake />
      <Plateau />
      <Terrain r={HB} />
      <Terrain r={STRIP} />
      <Beacon />
      <Flags spots={flags} />
      <Sheep count={6} />
      <Rocks />
      <Signpost />
      <Pub />
      <TruckPark />
      <Cabins projects={projects} onPick={onProject} />
      <Suspense fallback={null}>
        <Instances url="/models/suburban/tree_large.glb" items={trees.big} />
        <Instances url="/models/suburban/tree_small.glb" items={trees.small} />
      </Suspense>
    </group>
  );
}
