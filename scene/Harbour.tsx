"use client";

// District billboards and the DeFi Docks harbour: cargo ships moored on the river beside the
// district, a pier with a container crane, and a container ship passing offshore.
import { useTexture } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { DockCranes } from "./Dockyard";
import { drawbridge } from "./drawbridge";
import type { SceneBuilding, SceneDistrict } from "./City";
import { isDrag } from "./gltf";
import { hoverStore } from "./hover";
import { CURB, districtCentre, hillY, ISLAND, LZ, RIVER, SLOTS, SLUM, WATER } from "./layout";

// ---------- billboards ----------

/** Art per district id, in public/billboards. */
const ART: Record<string, string> = {
  "ai-row": "/billboards/ai-row.png",
  "defi-docks": "/billboards/defi-docks.png",
  "depin-yards": "/billboards/depin-yards.png",
  "meme-town": "/billboards/meme-town.png",
  "launchpad-alley": "/billboards/launchpad-alley.png",
  "stake-hill": "/billboards/stake-hill.png",
};
export const BILLBOARD_URLS = Object.values(ART);

/** The overview camera looks from the south-east, so boards face that way. */
const FACE = Math.PI / 4;
const SIZE = 4.8;
/** Tall enough to clear the downtown towers. */
const LIFT = 8.2;

function Billboard({ id, x, z, tint, onPick }: { id: string; x: number; z: number; tint: string; onPick: (id: string) => void }) {
  const tex = useTexture(ART[id]);
  useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }, [tex]);
  const postX = SIZE * 0.32;
  return (
    <group
      position={[x, hillY(x, z) ?? CURB, z]}
      rotation-y={FACE}
      onClick={(e) => {
        if (isDrag(e)) return;
        e.stopPropagation();
        onPick(id);
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      {[-postX, postX].map((px) => (
        <mesh key={px} position={[px, LIFT / 2, -0.12]} castShadow>
          <boxGeometry args={[0.22, LIFT, 0.22]} />
          <meshStandardMaterial color="#3b4252" roughness={0.7} />
        </mesh>
      ))}
      {/* Frame in the district colour, then the art. */}
      <mesh position={[0, LIFT + SIZE / 2, -0.06]} castShadow>
        <boxGeometry args={[SIZE + 0.24, SIZE + 0.24, 0.1]} />
        <meshStandardMaterial color={tint} roughness={0.6} />
      </mesh>
      <mesh position={[0, LIFT + SIZE / 2, 0.005]}>
        <planeGeometry args={[SIZE, SIZE]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
      {/* Lamp bar on top. */}
      <mesh position={[0, LIFT + SIZE + 0.2, 0.05]}>
        <boxGeometry args={[SIZE * 0.7, 0.08, 0.14]} />
        <meshStandardMaterial color="#1f2430" />
      </mesh>
    </group>
  );
}

export function Billboards({ districts, onPick }: { districts: { id: string; slot: number; tint: string }[]; onPick: (id: string) => void }) {
  return (
    <group>
      {districts
        .filter((d) => ART[d.id])
        .map((d) => {
          const [x, z] = districtCentre(SLOTS[d.slot]);
          return <Billboard key={d.id} id={d.id} x={x} z={z} tint={d.tint} onPick={onPick} />;
        })}
    </group>
  );
}

// ---------- ships ----------

const BOX = ["#d8613f", "#4f9fcb", "#e2b23c", "#5c9e6b", "#efece6", "#8b5cf6"];

/** Hull outline seen from above: square stern at -len/2, pointed bow at +len/2 (along +z). */
function hullGeometry(len: number, beam: number, depth: number) {
  const s = new THREE.Shape();
  const h = beam / 2;
  s.moveTo(-h, -len / 2);
  s.lineTo(h, -len / 2);
  s.lineTo(h, len / 2 - beam);
  s.quadraticCurveTo(h, len / 2 - beam * 0.25, 0, len / 2);
  s.quadraticCurveTo(-h, len / 2 - beam * 0.25, -h, len / 2 - beam);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  // Shape is in x,y: lay it flat so y becomes z, and extrude upward.
  g.rotateX(Math.PI / 2);
  g.translate(0, depth, 0);
  return g;
}

/** A cargo ship: dark hull with a red waterline, container stacks, white bridge and funnel at the stern. */
/** A container on a ship carries one project, painted its home district's colour. */
export interface Cargo {
  b: SceneBuilding;
  tint: string;
}

/** Container stacks on a ship's deck, in loading order (bow rows first, bottom tier first). */
export function shipBoxes(len: number, beam: number, seed: number) {
  let r = seed * 9301 + 49297;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const out: { x: number; y: number; z: number; c: string }[] = [];
  const bw = beam / 3.2;
  for (let zi = -len / 2 + 1.6; zi < len / 2 - beam * 0.9; zi += 0.62)
    for (let xi = -1; xi <= 1; xi++) {
      const tiers = 1 + Math.floor(rand() * 3);
      for (let t = 0; t < tiers; t++) out.push({ x: xi * bw * 1.05, y: 0.75 + 0.18 + t * 0.34, z: zi, c: BOX[Math.floor(rand() * BOX.length)] });
    }
  return out;
}

const over = (e: ThreeEvent<PointerEvent>, c: Cargo) => {
  e.stopPropagation();
  document.body.style.cursor = "pointer";
  ((e.object as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35;
  hoverStore.set({ ...c.b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
};
const out = (e: ThreeEvent<PointerEvent>) => {
  document.body.style.cursor = "";
  ((e.object as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
  hoverStore.set(null);
};

/** A cargo ship; `bare` is a hull still being built: red primer, no cargo, no superstructure. */
export function Ship({
  len = 6,
  beam = 1.6,
  seed = 1,
  bare = false,
  cargo,
  onPick,
}: {
  len?: number;
  beam?: number;
  seed?: number;
  bare?: boolean;
  /** Projects carried, one per container in loading order; containers past the list stay plain. */
  cargo?: Cargo[];
  onPick?: (coinId: string) => void;
}) {
  const hull = useMemo(() => hullGeometry(len, beam, 0.75), [len, beam]);
  const boot = useMemo(() => hullGeometry(len * 0.995, beam * 1.01, 0.28), [len, beam]);
  const boxes = useMemo(() => shipBoxes(len, beam, seed), [len, beam, seed]);
  return (
    <group>
      <mesh geometry={hull} castShadow receiveShadow>
        <meshStandardMaterial color={bare ? "#9a4a3c" : "#2f3e5c"} roughness={0.7} />
      </mesh>
      {!bare && (
      <>
      <mesh geometry={boot} position-y={-0.02}>
        <meshStandardMaterial color="#b8483a" roughness={0.7} />
      </mesh>
      {boxes.map((b, i) => {
        const c = cargo?.[i];
        return (
          <mesh
            key={i}
            position={[b.x, b.y, b.z]}
            castShadow
            onPointerOver={c ? (e) => over(e, c) : undefined}
            onPointerMove={c ? (e) => over(e, c) : undefined}
            onPointerOut={c ? (e) => out(e) : undefined}
            onClick={
              c
                ? (e) => {
                    if (isDrag(e)) return;
                    e.stopPropagation();
                    onPick?.(c.b.coinId);
                  }
                : undefined
            }
          >
            <boxGeometry args={[beam / 3.4, 0.32, 0.58]} />
            <meshStandardMaterial color={c ? c.tint : b.c} roughness={0.7} emissive="#ffffff" emissiveIntensity={0} />
          </mesh>
        );
      })}
      {/* Bridge, windows and funnel at the stern. */}
      <mesh position={[0, 1.25, -len / 2 + 0.75]} castShadow>
        <boxGeometry args={[beam * 0.9, 1.0, 0.9]} />
        <meshStandardMaterial color="#f3efe4" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.55, -len / 2 + 1.21]}>
        <boxGeometry args={[beam * 0.8, 0.16, 0.02]} />
        <meshStandardMaterial color="#1f2430" />
      </mesh>
      <mesh position={[0, 2.0, -len / 2 + 0.55]} castShadow>
        <cylinderGeometry args={[0.18, 0.22, 0.6, 12]} />
        <meshStandardMaterial color="#d8613f" />
      </mesh>
      </>
      )}
    </group>
  );
}

/** The channel between the city and the slum, end to end. */
const LANE_X0 = ISLAND.x0 - 22, LANE_X1 = ISLAND.x1 + 22;
/** Half the sailing ship's length (a 7-unit hull at scale 1.5). */
const SHIP_HALF = 5.3;

/** Moored ships bob gently; the container ship sails the channel behind the city. */
export function Harbour({
  buildings = [],
  districts = [],
  onProject,
}: {
  buildings?: SceneBuilding[];
  districts?: SceneDistrict[];
  onProject?: (coinId: string) => void;
}) {
  const moored = useRef<THREE.Group[]>([]);
  const sailing = useRef<THREE.Group>(null);
  // DeFi Docks' quay runs the river bank from the shipyard down to the gate bridge at LZ[2].
  const z0 = LZ[0] + 1.6, z1 = LZ[2] - 2.2;
  const bankX = RIVER.x1;
  // Ships lie alongside the quay, with one pier in the gap between them.
  const shipX = bankX - 0.45 - 0.82;
  const ships = [
    { z: LZ[0] + 4.6, len: 5.2, seed: 5 },
    { z: LZ[1] + 4.5, len: 4.4, seed: 3 },
    { z: z1 - 2.1, len: 4.0, seed: 7 },
  ];
  const piers = [LZ[1] - 0.2, (LZ[1] + 4.5 + 2.2 + z1 - 2.1 - 2.0) / 2];
  const ship = useRef({ x: LANE_X0 + 20, dir: 1, v: 1.4 });
  // Every container is a project: DeFi Docks' own smaller projects load first, then the rest of the
  // city's, biggest first, shared out ship by ship (the moored ships, then the one at sea).
  const cargoKey = buildings.map((b) => b.coinId).join(",");
  const cargo = useMemo(() => {
    const tint = new Map(districts.map((d) => [d.id, d.tint]));
    const docks = districts.find((d) => d.theme === "defi")?.id;
    const list = buildings
      .filter((b) => !b.landmark && tint.has(b.district))
      .sort((a, b) => Number(b.district === docks) - Number(a.district === docks) || b.marketCap - a.marketCap)
      .map((b) => ({ b, tint: tint.get(b.district)! }));
    const counts = [...ships.map((s) => shipBoxes(s.len, 1.6, s.seed).length), shipBoxes(7, 1.8, 11).length];
    let k = 0;
    return counts.map((n) => list.slice(k, (k += n)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargoKey, districts]);
  useFrame(({ clock }, dt) => {
    dt = Math.min(dt, 0.1);
    const t = clock.elapsedTime;
    moored.current.forEach((g, i) => {
      if (!g) return;
      g.position.y = WATER - 0.12 + Math.sin(t * 0.9 + i * 2) * 0.03;
      g.rotation.z = Math.sin(t * 0.7 + i) * 0.012;
    });
    const g = sailing.current;
    if (g) {
      // The container ship sails the channel between the city and the slum, end to end and back,
      // through the causeway's drawbridge. It asks for the bridge early and waits until it is up.
      const sh = ship.current;
      const ahead = (SLUM.x - sh.x) * sh.dir; // distance from the bow side to the bridge line
      const near = ahead > -SHIP_HALF - 1.5 && ahead < SHIP_HALF + 16;
      drawbridge.wanted = near;
      const mustWait = ahead > 0 && ahead < SHIP_HALF + 2.5 && drawbridge.open < 0.98;
      const target = mustWait ? 0 : 1.4;
      sh.v += Math.sign(target - sh.v) * Math.min(Math.abs(target - sh.v), (target < sh.v ? 1.2 : 0.35) * dt);
      sh.x += sh.v * sh.dir * dt;
      if (sh.x > LANE_X1) sh.dir = -1;
      if (sh.x < LANE_X0) sh.dir = 1;
      g.position.set(sh.x, WATER - 0.12, SLUM.bridge);
      // Turn round slowly at each end.
      const want = sh.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      g.rotation.y += (want - g.rotation.y) * Math.min(1, dt * 0.8);
    }
  });
  return (
    <group>
      {/* Quay along the bank and the piers out into the river. */}
      <mesh position={[bankX - 0.2, -0.12, (z0 + z1) / 2]} receiveShadow castShadow>
        <boxGeometry args={[0.5, 0.5, z1 - z0]} />
        <meshStandardMaterial color="#a3a8b1" roughness={0.9} />
      </mesh>
      {piers.map((pz) => (
        <group key={pz}>
          <mesh position={[bankX - 0.9, -0.2, pz]} receiveShadow castShadow>
            <boxGeometry args={[1.5, 0.14, 0.5]} />
            <meshStandardMaterial color="#9b7653" roughness={0.9} />
          </mesh>
          {[-0.5, 0.5].map((o) => (
            <mesh key={o} position={[bankX - 0.9 + o, -0.45, pz]}>
              <cylinderGeometry args={[0.06, 0.06, 0.5, 6]} />
              <meshStandardMaterial color="#5b4636" />
            </mesh>
          ))}
        </group>
      ))}
      <DockCranes shipZ={ships.map((s) => s.z)} />
      {ships.map((s, i) => (
        <group
          key={i}
          ref={(g) => {
            if (g) moored.current[i] = g;
          }}
          position={[shipX, WATER, s.z]}
          rotation-y={i % 2 ? Math.PI : 0}
        >
          <Ship len={s.len} seed={s.seed} cargo={cargo[i]} onPick={onProject} />
        </group>
      ))}
      <group ref={sailing} scale={1.5}>
        <Ship len={7} beam={1.8} seed={11} cargo={cargo[ships.length]} onPick={onProject} />
      </group>
    </group>
  );
}
