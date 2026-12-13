"use client";
// Meme Town as a town. On the block, each big project is a town hall: a shop building with a
// clock tower whose height follows its market cap. Out on the west peninsula: a High Street of
// shops with cars parked along the kerbs, a town square with a clock tower, fountain and market,
// streets of houses with cars on the drives, a car park, a funfair, people strolling and traffic.
// Each smaller Meme Town project is a shop or a house (hover and click like any building).
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { hoverHandlers } from "./AIRow";
import { CHARS, pick } from "./assets";
import { LANDMARK_FOOT, landmarkHeight, type CapRange, type SceneBuilding } from "./City";
import { Driving } from "./DepinYard";
import { cloneMaterials, Instances, useNormalized, useParts, type InstanceItem } from "./gltf";
import { HW, LX, LZ, rng, TOWN } from "./layout";
import { useLogos } from "./logo";
import { ProjectInstances } from "./ProjectInstances";
import type { Spot } from "./sim";

const ASPHALT = "#565c69";
const PAVING = "#e7dcc8";
const COM = (n: string) => `/models/commercial/${n}.glb`;
const SUB = (n: string) => `/models/suburban/${n}.glb`;
const RGS = (n: string) => `/models/rgs/${n}.glb`;
const PASTEL = ["#fbcfe8", "#fde68a", "#bfdbfe", "#bbf7d0", "#ddd6fe", "#fed7aa", "#a5f3fc"];
const CAR_MODELS = ["sedan", "hatchback", "suv", "sports", "muscle", "roadster"].map(RGS);
/** Car body paint; the models' own body colours are dark. */
const CAR_BODY = /^body (?!black|white|beige)/;
const CAR_PAINT = ["#ef4444", "#3b82f6", "#f8fafc", "#facc15", "#10b981", "#f97316", "#a855f7", "#64748b", "#ec4899", "#0ea5e9"];
const CAR_FOOT = 1.15;

// ---------- logos ----------

/** The logo as a flat picture, readable from either side. */
function LogoFaces({ tex, w, gap = 0.022 }: { tex: THREE.Texture; w: number; gap?: number }) {
  return (
    <>
      <mesh position-z={gap}>
        <planeGeometry args={[w, w]} />
        <meshBasicMaterial map={tex} transparent alphaTest={0.05} toneMapped={false} />
      </mesh>
      <mesh position-z={-gap} rotation-y={Math.PI}>
        <planeGeometry args={[w, w]} />
        <meshBasicMaterial map={tex} transparent alphaTest={0.05} toneMapped={false} />
      </mesh>
    </>
  );
}

/** A framed sign board carrying a logo. */
function LogoBoard({ tex, w, frame = "#ffffff" }: { tex: THREE.Texture; w: number; frame?: string }) {
  return (
    <group>
      <mesh castShadow>
        <boxGeometry args={[w * 1.12, w * 1.12, 0.04]} />
        <meshStandardMaterial color={frame} />
      </mesh>
      <LogoFaces tex={tex} w={w} />
    </group>
  );
}

/** Logo stickers on car roofs: one instanced set per logo. */
type Decal = { x: number; y: number; z: number; rot: number; w: number; logo: string };
function Decals({ decals, tex }: { decals: Decal[]; tex: Map<string, THREE.Texture> }) {
  const byLogo = useMemo(() => {
    const m = new Map<string, Decal[]>();
    for (const d of decals) m.set(d.logo, [...(m.get(d.logo) ?? []), d]);
    return [...m.entries()];
  }, [decals]);
  return (
    <>
      {byLogo.map(([url, list]) => {
        const t = tex.get(url);
        return t ? <DecalSet key={url} tex={t} list={list} /> : null;
      })}
    </>
  );
}
function DecalSet({ tex, list }: { tex: THREE.Texture; list: Decal[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    o.rotation.order = "YXZ";
    list.forEach((d, i) => {
      o.position.set(d.x, d.y, d.z);
      o.rotation.set(-Math.PI / 2, d.rot, 0);
      o.scale.setScalar(d.w);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [list]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, list.length]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={tex} transparent alphaTest={0.05} toneMapped={false} />
    </instancedMesh>
  );
}

/** Roof heights of car models, for placing the stickers. */
function useRoof(url: string, foot: number) {
  const { size } = useParts(url);
  return (size.y * foot) / Math.max(size.x, size.z);
}

/** Puts logo stickers on the roofs of one car model's instances. */
function CarStickers({ url, items, logos, tex }: { url: string; items: (InstanceItem & { logo?: number })[]; logos: string[]; tex: Map<string, THREE.Texture> }) {
  const roof = useRoof(url, 1);
  const decals = useMemo(
    () =>
      logos.length
        ? items.map((it) => ({ x: it.x, z: it.z, y: (it.y ?? 0) + roof * it.foot + 0.01, rot: it.rot ?? 0, w: it.foot * 0.4, logo: logos[(it.logo ?? 0) % logos.length] }))
        : [],
    [items, logos, roof],
  );
  return <Decals decals={decals} tex={tex} />;
}

// ---------- the district's landmarks: town halls with clock towers ----------

const HALLS = ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => COM(`building-${k}`));

/** A clock face whose hands keep the real time. */
function Clock({ r = 0.3 }: { r?: number }) {
  const hour = useRef<THREE.Group>(null);
  const minute = useRef<THREE.Group>(null);
  useFrame(() => {
    const d = new Date();
    const m = d.getMinutes() + d.getSeconds() / 60;
    if (minute.current) minute.current.rotation.z = -(m / 60) * Math.PI * 2;
    if (hour.current) hour.current.rotation.z = -(((d.getHours() % 12) + m / 60) / 12) * Math.PI * 2;
  });
  return (
    <group>
      <mesh>
        <circleGeometry args={[r, 24]} />
        <meshStandardMaterial color="#fffbeb" emissive="#fffbeb" emissiveIntensity={0.2} />
      </mesh>
      <mesh position-z={-0.005}>
        <circleGeometry args={[r * 1.15, 24]} />
        <meshStandardMaterial color="#92400e" />
      </mesh>
      <group ref={hour} position-z={0.01}>
        <mesh position-y={r * 0.25}>
          <boxGeometry args={[0.04, r * 0.5, 0.01]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </group>
      <group ref={minute} position-z={0.015}>
        <mesh position-y={r * 0.38}>
          <boxGeometry args={[0.025, r * 0.76, 0.01]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </group>
    </group>
  );
}

/** A square clock tower, one unit tall in its shaft; the belfry and spire ride on top. */
function ClockTower({ w, color, shaft, top }: { w: number; color: string; shaft: React.RefObject<THREE.Group | null>; top: React.RefObject<THREE.Group | null> }) {
  return (
    <group>
      <group ref={shaft}>
        <mesh position-y={0.5} castShadow>
          <boxGeometry args={[w, 1, w]} />
          <meshStandardMaterial color={color} roughness={0.9} />
        </mesh>
      </group>
      <group ref={top}>
        <mesh position-y={0.4} castShadow>
          <boxGeometry args={[w * 1.12, 0.8, w * 1.12]} />
          <meshStandardMaterial color="#fef3c7" />
        </mesh>
        {[0, 1, 2, 3].map((k) => (
          <group key={k} rotation-y={(k * Math.PI) / 2}>
            <group position={[0, 0.42, w * 0.57]}>
              <Clock r={w * 0.34} />
            </group>
          </group>
        ))}
        <mesh position-y={0.86}>
          <boxGeometry args={[w * 1.25, 0.08, w * 1.25]} />
          <meshStandardMaterial color="#92400e" />
        </mesh>
        <mesh position-y={1.4} castShadow>
          <coneGeometry args={[w * 0.82, 1.0, 4]} />
          <meshStandardMaterial color="#dc2626" />
        </mesh>
        <mesh position-y={2.0}>
          <cylinderGeometry args={[0.015, 0.015, 0.3, 6]} />
          <meshStandardMaterial color="#facc15" />
        </mesh>
      </group>
    </group>
  );
}

export function MemeHall({ b, spot, capRange, onPick }: { b: SceneBuilding; spot: Spot; capRange: CapRange; onPick: (coinId: string) => void }) {
  const { obj, size } = useNormalized(pick(HALLS, b.coinId));
  const hall = useMemo(() => {
    const o = obj.clone(true);
    cloneMaterials(o, (m) => {
      m.metalness = 0;
      m.roughness = Math.max(0.6, m.roughness ?? 0.8);
    });
    return o;
  }, [obj]);
  const s = (LANDMARK_FOOT * 0.95) / Math.max(size.x, size.z);
  const baseH = size.y * s;
  const shaft = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const live = useRef(b.marketCap);
  live.current = b.marketCap;
  const color = pick(PASTEL, b.coinId);
  const tex = useLogos([b.image]).get(b.image ?? "");
  useFrame((_, dt) => {
    const g = shaft.current;
    if (!g) return;
    // The belfry and spire add about 2.1; the shaft makes up the rest of the tower height.
    const want = Math.max(0.3, landmarkHeight(live.current, capRange) - baseH - 2.1);
    g.scale.y += (want - g.scale.y) * (1 - Math.exp(-dt * 6));
    if (top.current) top.current.position.y = g.scale.y;
  });
  return (
    <group {...hoverHandlers(b, onPick)}>
      <group position={[spot.x, spot.y + 0.02, spot.z]} rotation-y={spot.rot}>
        <primitive object={hall} scale={s} />
        <group position={[0, baseH, -0.25]}>
          <ClockTower w={0.8} color={color} shaft={shaft} top={top} />
        </group>
      </group>
      {tex && (
        // The project's logo on a board at the roof corner nearest the view (the camera looks from the south-east).
        <group position={[spot.x + 0.55, spot.y + 0.02 + baseH, spot.z + 0.55]} rotation-y={Math.PI / 4}>
          {[-0.5, 0.5].map((x) => (
            <mesh key={x} position={[x, 0.3, -0.05]}>
              <boxGeometry args={[0.06, 0.6, 0.06]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
          ))}
          <group position-y={1.0}>
            <LogoBoard tex={tex} w={1.3} frame={color} />
          </group>
        </group>
      )}
    </group>
  );
}

// ---------- the peninsula ----------

const W = LX[0];
const ZA = LZ[1], ZB = LZ[2];
const RX = TOWN.roadX, HX = TOWN.high;
const LANE = 0.8;
/** Town square between the loop road and High Street. */
const SQ = { x0: RX + HW + 0.2, x1: HX - HW - LANE - 0.1, z0: ZA + HW + 0.2, z1: ZB - HW - LANE - 0.1 };
/** Shops along the east side of High Street, facing it. */
const SHOPS = { x0: HX + HW + LANE + 0.1, x1: HX + HW + LANE + 2.8, z0: ZA + HW + 0.2, z1: ZB - HW - LANE - 0.1 };
const CARPARK = { x0: SHOPS.x1 + 0.6, x1: W - HW - 1.0, z0: ZA + HW + 0.2, z1: ZB - HW - LANE - 0.1 };
const NORTH = { x0: TOWN.x0 + 1.6, x1: W - HW - 1.0, z0: TOWN.z0 + 0.9, z1: ZA - HW - 0.3 };
const FAIR = { x0: NORTH.x0, x1: NORTH.x0 + 8.4, z0: NORTH.z0, z1: NORTH.z1 };
const PROM = { x0: TOWN.x0 + 1.4, x1: W - HW - 1.0, z0: ZB + HW + 0.3, z1: TOWN.z1 - 0.5 };

function Streets() {
  const slabs: [number, number, number, number][] = [
    [RX - HW, ZA - HW, W, ZA + HW],
    [RX - HW, ZB - HW, W, ZB + HW],
    [RX - HW, ZA - HW, RX + HW, ZB + HW],
    [HX - HW, ZA - HW, HX + HW, ZB + HW],
  ];
  // Parking lanes: both kerbs of High Street, and the north kerb of the south road.
  const lanes: [number, number, number, number][] = [
    [HX - HW - LANE, ZA + HW, HX - HW, ZB - HW - LANE],
    [HX + HW, ZA + HW, HX + HW + LANE, ZB - HW - LANE],
    [RX + HW, ZB - HW - LANE, W - 0.4, ZB - HW],
  ];
  const dashes = useMemo(() => {
    const out: [number, number, boolean][] = [];
    for (const z of [ZA, ZB]) for (let x = RX + 1.8; x < W - 2.2; x += 1.15) if (Math.abs(x - HX) > 1.6) out.push([x, z, true]);
    for (const x of [RX, HX]) for (let z = ZA + 1.8; z < ZB - 1.6; z += 1.15) out.push([x, z, false]);
    return out;
  }, []);
  const plots = [SQ, NORTH, PROM, { ...SHOPS, x1: CARPARK.x1 }];
  return (
    <group>
      {plots.map((p, i) => (
        <mesh key={i} position={[(p.x0 + p.x1) / 2, 0.06, (p.z0 + p.z1) / 2]} receiveShadow>
          <boxGeometry args={[p.x1 - p.x0 + (i === 1 ? 0 : 0.4), 0.12, p.z1 - p.z0 + (i === 1 ? 0 : 0.4)]} />
          <meshStandardMaterial color={i === 1 ? "#9cc982" : PAVING} roughness={1} />
        </mesh>
      ))}
      {slabs.map(([x0, z0, x1, z1], i) => (
        <mesh key={i} position={[(x0 + x1) / 2, 0.02, (z0 + z1) / 2]} receiveShadow>
          <boxGeometry args={[x1 - x0, 0.04, z1 - z0]} />
          <meshStandardMaterial color={ASPHALT} roughness={0.95} />
        </mesh>
      ))}
      {lanes.map(([x0, z0, x1, z1], i) => (
        <mesh key={`l${i}`} position={[(x0 + x1) / 2, 0.025, (z0 + z1) / 2]} receiveShadow>
          <boxGeometry args={[x1 - x0, 0.05, z1 - z0]} />
          <meshStandardMaterial color="#4b505b" roughness={0.95} />
        </mesh>
      ))}
      {dashes.map(([x, z, alongX], i) => (
        <mesh key={`d${i}`} position={[x, 0.046, z]}>
          <boxGeometry args={alongX ? [0.6, 0.012, 0.09] : [0.09, 0.012, 0.6]} />
          <meshStandardMaterial color="#f3efe4" />
        </mesh>
      ))}
      {/* Zebra crossing on High Street by the square. */}
      {Array.from({ length: 5 }, (_, k) => (
        <mesh key={`z${k}`} position={[HX - 0.96 + k * 0.48, 0.047, (SQ.z0 + SQ.z1) / 2]}>
          <boxGeometry args={[0.26, 0.012, 1.0]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      ))}
    </group>
  );
}

/** Cars parked along the kerbs and in the car park, painted from a palette. */
function ParkedCars({ logos }: { logos: string[] }) {
  const byModel = useMemo(() => {
    const r = rng(404);
    const m = new Map<string, (InstanceItem & { logo: number })[]>();
    let n = 0;
    const put = (x: number, z: number, rot: number) => {
      const url = CAR_MODELS[Math.floor(r() * CAR_MODELS.length)];
      const list = m.get(url) ?? [];
      const y = x > CARPARK.x0 - 0.1 ? 0.13 : 0.05;
      list.push({ x, z, y, rot, foot: CAR_FOOT, color: CAR_PAINT[Math.floor(r() * CAR_PAINT.length)], logo: n++ });
      m.set(url, list);
    };
    // Parallel parking along High Street (gaps left at random) and the south road.
    for (let z = ZA + HW + 0.8; z < ZB - HW - LANE - 0.6; z += 1.45) {
      if (Math.abs(z - (SQ.z0 + SQ.z1) / 2) < 1.0) continue;
      if (r() < 0.8) put(HX - HW - LANE / 2, z, 0);
      if (r() < 0.8) put(HX + HW + LANE / 2, z, Math.PI);
    }
    for (let x = RX + HW + 0.9; x < W - 1.4; x += 1.45) if (Math.abs(x - HX) > 1.9 && r() < 0.75) put(x, ZB - HW - LANE / 2, Math.PI / 2);
    // Car park: rows nose to nose.
    const rows = [CARPARK.x0 + 0.85, CARPARK.x0 + 2.35, CARPARK.x1 - 2.35, CARPARK.x1 - 0.85];
    rows.forEach((x, k) => {
      for (let z = CARPARK.z0 + 0.6; z < CARPARK.z1 - 0.4; z += 0.85) if (r() < 0.7) put(x, z, k % 2 ? -Math.PI / 2 : Math.PI / 2);
    });
    return [...m.entries()];
  }, []);
  const tex = useLogos(logos);
  const bays = useMemo(() => {
    const out: [number, number][] = [];
    for (const x of [CARPARK.x0 + 1.6, CARPARK.x1 - 1.6]) for (let z = CARPARK.z0 + 0.175; z < CARPARK.z1; z += 0.85) out.push([x, z]);
    return out;
  }, []);
  return (
    <group>
      <mesh position={[(CARPARK.x0 + CARPARK.x1) / 2, 0.125, (CARPARK.z0 + CARPARK.z1) / 2]} receiveShadow>
        <boxGeometry args={[CARPARK.x1 - CARPARK.x0, 0.01, CARPARK.z1 - CARPARK.z0]} />
        <meshStandardMaterial color="#6b7280" roughness={1} />
      </mesh>
      {bays.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.132, z]}>
          <boxGeometry args={[3.0, 0.004, 0.04]} />
          <meshStandardMaterial color="#f3efe4" />
        </mesh>
      ))}
      <Suspense fallback={null}>
        {byModel.map(([url, items]) => (
          <group key={url}>
            <Instances url={url} items={items} paint={CAR_BODY} />
            <CarStickers url={url} items={items} logos={logos} tex={tex} />
          </group>
        ))}
      </Suspense>
    </group>
  );
}

const SHOP_MODELS = ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => COM(`building-${k}`));
const HOUSE_MODELS = ["01", "02", "03", "04", "05", "07", "08", "10", "12", "13", "15", "17", "19", "21"].map((k) => SUB(`house_type${k}`));

/** Lots for projects: shops on High Street first (the biggest projects), then houses. */
const SHOP_LOTS = (() => {
  const n = 4, d = (SHOPS.z1 - SHOPS.z0) / n;
  return Array.from({ length: n }, (_, k) => ({ x: (SHOPS.x0 + SHOPS.x1) / 2, z: SHOPS.z0 + d * (k + 0.5), rot: -Math.PI / 2, foot: Math.min(d, 2.7) - 0.15 }));
})();
const HOUSE_LOTS = (() => {
  const out: { x: number; z: number; rot: number; foot: number }[] = [];
  const x0 = FAIR.x1 + 1.4;
  for (let x = x0; x < NORTH.x1 - 0.8; x += 2.35) {
    out.push({ x, z: NORTH.z1 - 1.3, rot: 0, foot: 1.6 });
    out.push({ x, z: NORTH.z0 + 1.3, rot: Math.PI, foot: 1.6 });
  }
  return out;
})();

/** Each project's logo: a sign on the shop roof, or a flag in the house's front garden. */
function LotSigns({ url, items, who, tex }: { url: string; items: (InstanceItem & { shop: boolean })[]; who: SceneBuilding[]; tex: Map<string, THREE.Texture> }) {
  const roof = useRoof(url, 1);
  return (
    <>
      {items.map((it, i) => {
        const t = who[i]?.image ? tex.get(who[i].image!) : undefined;
        if (!t) return null;
        if (it.shop) {
          const h = (it.y ?? 0) + roof * it.foot;
          return (
            <group key={i} position={[it.x, h, it.z]} rotation-y={Math.PI / 4}>
              <mesh position-y={0.2}>
                <boxGeometry args={[0.06, 0.4, 0.06]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
              <group position-y={0.85}>
                <LogoBoard tex={t} w={1.0} frame={PASTEL[i % PASTEL.length]} />
              </group>
            </group>
          );
        }
        // Flag on a pole at the corner of the front garden.
        // The garden side is the street side: +z for houses facing south, -z for those facing north.
        const fz = it.rot === 0 ? 0.25 : -0.25;
        return (
          <group key={i} position={[it.x - 0.95, it.y ?? 0, it.z + fz]} rotation-y={Math.PI / 4}>
            <mesh position-y={0.75}>
              <cylinderGeometry args={[0.025, 0.03, 1.5, 6]} />
              <meshStandardMaterial color="#e5e7eb" />
            </mesh>
            <group position={[0.34, 1.2, 0]}>
              <LogoBoard tex={t} w={0.6} />
            </group>
          </group>
        );
      })}
    </>
  );
}

function Buildings({ projects, onPick, logos }: { projects: SceneBuilding[]; onPick?: (id: string) => void; logos: string[] }) {
  const groups = useMemo(() => {
    const m = new Map<string, { items: (InstanceItem & { shop: boolean })[]; who: SceneBuilding[] }>();
    const lots = [...SHOP_LOTS.map((l) => ({ ...l, shop: true })), ...HOUSE_LOTS.map((l) => ({ ...l, shop: false }))];
    lots.forEach((l, i) => {
      const b = projects[i];
      // Lots without a project still get a building, so the streets stay full.
      const key = b?.coinId ?? `lot-${i}`;
      const url = pick(l.shop ? SHOP_MODELS : HOUSE_MODELS, key);
      const e = m.get(url) ?? { items: [], who: [] };
      e.items.push({ x: l.x, z: l.z, y: 0.12, rot: l.rot, foot: l.foot, shop: l.shop });
      e.who.push(b as SceneBuilding);
      m.set(url, e);
    });
    return [...m.entries()];
  }, [projects]);
  // Cars on the drives, next to every other house.
  const drives = useMemo(() => {
    const r = rng(77);
    const m = new Map<string, (InstanceItem & { logo: number })[]>();
    HOUSE_LOTS.forEach((l, i) => {
      if (i % 3 === 2) return;
      const url = CAR_MODELS[Math.floor(r() * CAR_MODELS.length)];
      const list = m.get(url) ?? [];
      list.push({ x: l.x + 1.12, z: l.z + (l.rot === 0 ? 0.25 : -0.25), y: 0.12, rot: l.rot, foot: 0.95, color: CAR_PAINT[(i * 3) % CAR_PAINT.length], logo: i + 7 });
      m.set(url, list);
    });
    return [...m.entries()];
  }, []);
  const tex = useLogos([...projects.map((p) => p.image), ...logos]);
  const awnings = useMemo<InstanceItem[]>(() => SHOP_LOTS.map((l) => ({ x: l.x - 1.42, z: l.z, y: 0.75, rot: -Math.PI / 2, foot: 1.2 })), []);
  return (
    <Suspense fallback={null}>
      {groups.map(([url, { items, who }]) => (
        <group key={url}>
          <ProjectInstances url={url} items={items} who={who} onPick={onPick} />
          <LotSigns url={url} items={items} who={who} tex={tex} />
        </group>
      ))}
      {drives.map(([url, items]) => (
        <group key={`d${url}`}>
          <Instances url={url} items={items} paint={CAR_BODY} />
          <CarStickers url={url} items={items} logos={logos} tex={tex} />
        </group>
      ))}
      <Instances url={COM("detail-awning-wide")} items={awnings} />
    </Suspense>
  );
}

/** The town square: clock tower, fountain, market stalls, benches and trees. */
function Square() {
  const cx = (SQ.x0 + SQ.x1) / 2, cz = (SQ.z0 + SQ.z1) / 2;
  const shaft = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const jet = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (shaft.current) shaft.current.scale.y = 3.2;
    if (top.current) top.current.position.y = 3.2;
    if (jet.current) jet.current.scale.y = 0.85 + Math.sin(clock.elapsedTime * 4) * 0.15;
  });
  const stalls = useMemo<InstanceItem[]>(() => {
    const out: InstanceItem[] = [];
    for (let k = 0; k < 4; k++) out.push({ x: SQ.x0 + 1.0 + k * 1.6, z: SQ.z1 - 1.0, y: 0.12, foot: 1.2 });
    return out;
  }, []);
  const trees = useMemo<InstanceItem[]>(
    () => [
      { x: SQ.x0 + 0.6, z: SQ.z0 + 0.6, y: 0.12, foot: 1.1 },
      { x: SQ.x1 - 0.6, z: SQ.z0 + 0.6, y: 0.12, foot: 1.1 },
      { x: SQ.x0 + 0.6, z: cz, y: 0.12, foot: 1.0 },
      { x: SQ.x1 - 0.6, z: cz + 0.4, y: 0.12, foot: 1.0 },
    ],
    [cz],
  );
  return (
    <group>
      {/* Clock tower at the north end of the square. */}
      <group position={[cx, 0.12, SQ.z0 + 1.6]}>
        <mesh position-y={0.15}>
          <boxGeometry args={[1.5, 0.3, 1.5]} />
          <meshStandardMaterial color="#d6c7a8" />
        </mesh>
        <group position-y={0.3}>
          <ClockTower w={1.0} color="#fde68a" shaft={shaft} top={top} />
        </group>
      </group>
      {/* Fountain in the middle. */}
      <group position={[cx, 0.12, cz + 0.3]}>
        <mesh position-y={0.15}>
          <cylinderGeometry args={[1.05, 1.15, 0.3, 24]} />
          <meshStandardMaterial color="#cbd5e1" />
        </mesh>
        <mesh position-y={0.29}>
          <cylinderGeometry args={[0.92, 0.92, 0.03, 24]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.2} />
        </mesh>
        <mesh position-y={0.55}>
          <cylinderGeometry args={[0.12, 0.18, 0.55, 10]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
        <mesh ref={jet} position-y={1.0}>
          <coneGeometry args={[0.22, 0.6, 10]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.75} />
        </mesh>
      </group>
      {/* Benches round the fountain. */}
      {[0, 1, 2, 3].map((k) => {
        const a = (k * Math.PI) / 2 + Math.PI / 4;
        return (
          <group key={k} position={[cx + Math.cos(a) * 1.9, 0.12, cz + 0.3 + Math.sin(a) * 1.9]} rotation-y={-a + Math.PI / 2}>
            <mesh position-y={0.18}>
              <boxGeometry args={[0.8, 0.06, 0.26]} />
              <meshStandardMaterial color="#92400e" />
            </mesh>
            <mesh position={[0, 0.3, -0.12]}>
              <boxGeometry args={[0.8, 0.2, 0.04]} />
              <meshStandardMaterial color="#92400e" />
            </mesh>
          </group>
        );
      })}
      <Suspense fallback={null}>
        <Instances url={COM("detail-parasol-a")} items={stalls.filter((_, i) => i % 2 === 0)} />
        <Instances url={COM("detail-parasol-b")} items={stalls.filter((_, i) => i % 2 === 1)} />
        <Instances url={SUB("tree_large")} items={trees} />
      </Suspense>
      {/* Market tables under the parasols, piled with goods. */}
      {stalls.map((s, i) => (
        <group key={i} position={[s.x, 0.12, s.z]}>
          <mesh position-y={0.3}>
            <boxGeometry args={[0.9, 0.06, 0.5]} />
            <meshStandardMaterial color="#f5f5f4" />
          </mesh>
          {[-0.28, 0, 0.28].map((dx, k) => (
            <mesh key={k} position={[dx, 0.38, 0]}>
              <boxGeometry args={[0.22, 0.1, 0.32]} />
              <meshStandardMaterial color={["#ef4444", "#f59e0b", "#22c55e", "#a855f7"][(i + k) % 4]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Funfair at the west end: a big wheel and a carousel. */
function Funfair({ logos }: { logos: string[] }) {
  const wheel = useRef<THREE.Group>(null);
  const cars = useRef<THREE.Group[]>([]);
  const carousel = useRef<THREE.Group>(null);
  const horses = useRef<THREE.Mesh[]>([]);
  const R = 2.5, N = 12;
  const tex = useLogos(logos);
  useFrame(({ clock }, dt) => {
    if (wheel.current) {
      wheel.current.rotation.z += dt * 0.25;
      // Gondolas hang level as the wheel turns.
      cars.current.forEach((c) => c && (c.rotation.z = -wheel.current!.rotation.z));
    }
    if (carousel.current) carousel.current.rotation.y += dt * 0.8;
    horses.current.forEach((h, i) => h && (h.position.y = 0.45 + Math.sin(clock.elapsedTime * 3 + i) * 0.08));
  });
  const wx = FAIR.x0 + 2.8, wz = (FAIR.z0 + FAIR.z1) / 2;
  return (
    <group>
      <mesh position={[(FAIR.x0 + FAIR.x1) / 2, 0.125, wz]}>
        <boxGeometry args={[FAIR.x1 - FAIR.x0, 0.01, FAIR.z1 - FAIR.z0 - 0.4]} />
        <meshStandardMaterial color="#e9d5b0" roughness={1} />
      </mesh>
      <group position={[wx, 0.12, wz]} rotation-y={Math.PI / 4}>
        {[-0.45, 0.45].map((dz) => (
          <group key={dz} position-z={dz}>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * 0.75, R * 0.55, 0]} rotation-z={s * 0.28}>
                <boxGeometry args={[0.12, R * 1.2, 0.12]} />
                <meshStandardMaterial color="#e2e8f0" />
              </mesh>
            ))}
          </group>
        ))}
        <group ref={wheel} position-y={R + 0.5}>
          {[-0.3, 0.3].map((dz) => (
            <mesh key={dz} position-z={dz}>
              <torusGeometry args={[R, 0.05, 6, 40]} />
              <meshStandardMaterial color="#f472b6" emissive="#f472b6" emissiveIntensity={0.3} />
            </mesh>
          ))}
          {Array.from({ length: N / 2 }, (_, k) => (
            <mesh key={k} rotation-z={(k * Math.PI) / (N / 2)}>
              <boxGeometry args={[R * 2, 0.04, 0.04]} />
              <meshStandardMaterial color="#e2e8f0" />
            </mesh>
          ))}
          {Array.from({ length: N }, (_, k) => {
            const a = (k / N) * Math.PI * 2;
            return (
              <group key={k} position={[Math.cos(a) * R, Math.sin(a) * R, 0]}>
                <group ref={(g) => void (g && (cars.current[k] = g))}>
                  <mesh position-y={-0.22}>
                    <boxGeometry args={[0.34, 0.3, 0.42]} />
                    <meshStandardMaterial color={PASTEL[k % PASTEL.length]} />
                  </mesh>
                  {logos.length > 0 && tex.get(logos[k % logos.length]) && (
                    <group position-y={-0.22}>
                      <LogoFaces tex={tex.get(logos[k % logos.length])!} w={0.27} gap={0.215} />
                    </group>
                  )}
                </group>
              </group>
            );
          })}
        </group>
      </group>
      {/* Carousel. */}
      <group position={[FAIR.x1 - 2.2, 0.12, wz + 1.2]}>
        <mesh position-y={0.08}>
          <cylinderGeometry args={[1.25, 1.25, 0.16, 20]} />
          <meshStandardMaterial color="#fef3c7" />
        </mesh>
        <group ref={carousel}>
          {Array.from({ length: 8 }, (_, k) => {
            const a = (k / 8) * Math.PI * 2;
            return (
              <group key={k} position={[Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95]}>
                <mesh position-y={0.75}>
                  <cylinderGeometry args={[0.02, 0.02, 1.3, 6]} />
                  <meshStandardMaterial color="#facc15" />
                </mesh>
                <mesh ref={(m) => void (m && (horses.current[k] = m))} position-y={0.45} rotation-y={-a}>
                  <boxGeometry args={[0.12, 0.16, 0.34]} />
                  <meshStandardMaterial color={k % 2 ? "#f8fafc" : "#fda4af"} />
                </mesh>
              </group>
            );
          })}
          <mesh position-y={1.5}>
            <coneGeometry args={[1.45, 0.6, 16]} />
            <meshStandardMaterial color="#ef4444" />
          </mesh>
          <mesh position-y={1.2}>
            <cylinderGeometry args={[1.45, 1.45, 0.12, 16, 1, true]} />
            <meshStandardMaterial color="#fde68a" side={THREE.DoubleSide} />
          </mesh>
        </group>
        <mesh position-y={0.9}>
          <cylinderGeometry args={[0.1, 0.1, 1.6, 10]} />
          <meshStandardMaterial color="#f59e0b" />
        </mesh>
      </group>
    </group>
  );
}

/** Seafront promenade: benches, lamps and a low sea wall. */
function Promenade() {
  const lamps = useMemo(() => {
    const out: number[] = [];
    for (let x = PROM.x0 + 1.5; x < PROM.x1 - 0.5; x += 3.2) out.push(x);
    return out;
  }, []);
  return (
    <group>
      <mesh position={[(PROM.x0 + PROM.x1) / 2, 0.2, PROM.z1 - 0.06]}>
        <boxGeometry args={[PROM.x1 - PROM.x0 + 0.4, 0.16, 0.12]} />
        <meshStandardMaterial color="#cbd5e1" />
      </mesh>
      {lamps.map((x, i) => (
        <group key={i} position={[x, 0.12, PROM.z1 - 0.45]}>
          <mesh position-y={0.55}>
            <cylinderGeometry args={[0.025, 0.03, 1.1, 6]} />
            <meshStandardMaterial color="#334155" />
          </mesh>
          <mesh position-y={1.12}>
            <sphereGeometry args={[0.08, 10, 8]} />
            <meshStandardMaterial color="#fef3c7" emissive="#fde68a" emissiveIntensity={0.8} />
          </mesh>
          {i % 2 === 0 && (
            <group position-x={1.6}>
              <mesh position-y={0.18}>
                <boxGeometry args={[0.8, 0.06, 0.26]} />
                <meshStandardMaterial color="#92400e" />
              </mesh>
              <mesh position={[0, 0.3, 0.12]}>
                <boxGeometry args={[0.8, 0.2, 0.04]} />
                <meshStandardMaterial color="#92400e" />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  );
}

/** Townspeople strolling round the square, along High Street and the seafront. */
function Strollers() {
  const walks = useMemo(() => {
    const r = rng(512);
    const cx = (SQ.x0 + SQ.x1) / 2, cz = (SQ.z0 + SQ.z1) / 2 + 0.3;
    const out: { url: string; path: (t: number) => [number, number, number] }[] = [];
    for (let k = 0; k < 6; k++) {
      const rad = 2.5 + r() * 0.6, ph = r() * 6.28, v = (0.15 + r() * 0.1) * (k % 2 ? 1 : -1);
      out.push({ url: CHARS[k % CHARS.length], path: (t) => [cx + Math.cos(ph + t * v) * rad, cz + Math.sin(ph + t * v) * rad, ph + t * v + (v > 0 ? 0 : Math.PI)] });
    }
    // Pavements either side of the parking lanes on High Street.
    for (let k = 0; k < 4; k++) {
      const x = k % 2 ? SHOPS.x0 - 0.05 : SQ.x1 - 0.05 + 0.1, ph = r(), v = 0.04 + r() * 0.03;
      out.push({
        url: CHARS[(k + 3) % CHARS.length],
        path: (t) => {
          const f = (ph + t * v) % 2, u = f < 1 ? f : 2 - f;
          return [x, SQ.z0 + 0.4 + u * (SQ.z1 - SQ.z0 - 0.8), f < 1 ? 0 : Math.PI];
        },
      });
    }
    for (let k = 0; k < 4; k++) {
      const ph = r(), v = 0.02 + r() * 0.015;
      out.push({
        url: CHARS[(k + 5) % CHARS.length],
        path: (t) => {
          const f = (ph + t * v) % 2, u = f < 1 ? f : 2 - f;
          return [PROM.x0 + 0.5 + u * (PROM.x1 - PROM.x0 - 1), (PROM.z0 + PROM.z1) / 2 - 0.2, f < 1 ? Math.PI / 2 : -Math.PI / 2];
        },
      });
    }
    return out;
  }, []);
  return (
    <Suspense fallback={null}>
      {walks.map((w, i) => (
        <Stroller key={i} url={w.url} path={w.path} seed={i} />
      ))}
    </Suspense>
  );
}

function Stroller({ url, path, seed }: { url: string; path: (t: number) => [number, number, number]; seed: number }) {
  const { obj, size } = useNormalized(url);
  const o = useMemo(() => obj.clone(true), [obj]);
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const [x, z, a] = path(t);
    g.position.set(x, 0.12 + Math.abs(Math.sin(t * 7 + seed)) * 0.03, z);
    g.rotation.y = a;
  });
  return (
    <group ref={ref}>
      <primitive object={o} scale={0.55 / size.y} />
    </group>
  );
}

const TOWN_LOOP: [number, number][] = [
  [W + 0.4, ZB + 0.5],
  [RX - 0.5, ZB + 0.5],
  [RX - 0.5, ZA - 0.5],
  [W + 0.4, ZA - 0.5],
];
const HIGH_ST: [number, number][] = [
  [W + 0.4, ZA + 0.5],
  [HX + 0.5, ZA + 0.5],
  [HX + 0.5, ZB - 0.5],
  [W + 0.4, ZB - 0.5],
];

export function MemeTown({ buildings = [], onProject }: { buildings?: SceneBuilding[]; onProject?: (coinId: string) => void }) {
  const projects = useMemo(
    () => buildings.filter((b) => b.district === "meme-town" && !b.landmark).sort((a, b) => b.marketCap - a.marketCap),
    [buildings],
  );
  // Every Meme Town logo, biggest first, to brand the cars, the bus and the big wheel.
  const logos = useMemo(
    () => [...new Set(buildings.filter((b) => b.district === "meme-town" && b.image).sort((a, b) => b.marketCap - a.marketCap).map((b) => b.image!))],
    [buildings],
  );
  return (
    <group>
      <Streets />
      <ParkedCars logos={logos} />
      <Buildings projects={projects} onPick={onProject} logos={logos} />
      <Square />
      <Funfair logos={logos} />
      <Promenade />
      <Strollers />
      <Suspense fallback={null}>
        <Driving url={RGS("sedan")} path={TOWN_LOOP} offset={0} foot={CAR_FOOT} livery="#ef4444" paint={CAR_BODY} speed={2.4} roofLogo={logos[0]} />
        <Driving url={RGS("hatchback")} path={TOWN_LOOP} offset={0.5} foot={CAR_FOOT} livery="#38bdf8" paint={CAR_BODY} speed={2.4} roofLogo={logos[1]} />
        <Driving url={RGS("taxi")} path={HIGH_ST} offset={0.2} foot={CAR_FOOT} speed={2} roofLogo={logos[2]} />
        <Driving url={RGS("bus")} path={TOWN_LOOP} offset={0.75} foot={2.4} speed={1.8} roofLogo={logos[3]} />
      </Suspense>
    </group>
  );
}
