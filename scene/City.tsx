"use client";
// The static city: ground, streets, the Mall, the river, outskirts, district props and
// signature landmarks, and the buildings (landmarks one by one, the long tail instanced).
import { useGLTF } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { logPosition } from "@/lib/rotation";
import { LANDMARK_TIERS, pick } from "./assets";
import { cloneMaterials, isDrag, useNormalized } from "./gltf";
import { hoverStore } from "./hover";
import type { Theme } from "./layout";
import { sim, type Spot } from "./sim";

export interface SceneDistrict {
  id: string;
  name: string;
  tint: string;
  share: number;
  shift: number;
  slot: number;
  theme: Theme;
  more: number;
}

export interface SceneBuilding {
  coinId: string;
  name: string;
  symbol: string;
  district: string;
  image: string | null;
  marketCap: number;
  /** Market cap that picks the model tier; fixed during the timelapse. */
  tierCap: number;
  volume: number;
  change24h: number | null;
  landmark: boolean;
  rank: number;
}

export interface CapRange {
  min: number;
  max: number;
}

export const LANDMARK_FOOT = 2.7;
export const LONGTAIL_FOOT = 0.85;
export const landmarkHeight = (cap: number, r: CapRange) => 1.6 + 8.4 * logPosition(cap, r.min, r.max);
export const longTailHeight = (cap: number, r: CapRange) => 0.45 + 1.3 * logPosition(cap, r.min, r.max);
export const tierOf = (cap: number, r: CapRange) => Math.min(4, Math.floor(logPosition(cap, r.min, r.max) * 5));

const WARM = new THREE.Color("#ffcf73");

export { Ground, Scenery } from "./Ground";

// ---------- buildings ----------

export function Landmark({
  b,
  spot,
  capRange,
  night,
  onPick,
}: {
  b: SceneBuilding;
  spot: Spot;
  capRange: CapRange;
  night: boolean;
  onPick: (coinId: string) => void;
}) {
  // The design's own models, untinted: shops for small caps, skyscrapers for the largest.
  const url = pick(LANDMARK_TIERS[tierOf(b.tierCap, capRange)], b.coinId);
  const { obj, size } = useNormalized(url);
  const mats = useMemo(
    () =>
      cloneMaterials(obj, (m) => {
        m.metalness = 0;
        m.roughness = Math.max(0.6, m.roughness ?? 0.8);
        m.emissive = WARM.clone();
        if (m.map) m.emissiveMap = m.map;
        m.userData.glowScale = m.map ? 0.45 : 0.15;
        m.emissiveIntensity = 0;
      }),
    [obj],
  );
  const ref = useRef<THREE.Group>(null);
  const live = useRef({ cap: b.marketCap, vol: b.volume, night });
  live.current = { cap: b.marketCap, vol: b.volume, night };
  const xz = LANDMARK_FOOT / Math.max(size.x, size.z);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const { cap, vol, night: dark } = live.current;
    const ty = landmarkHeight(cap, capRange) / size.y;
    const k = 1 - Math.exp(-dt * 6);
    g.scale.set(xz, g.scale.y + (ty - g.scale.y) * k, xz);
    const turnover = cap > 0 ? vol / cap : 0;
    const glow = turnover > 0 ? Math.max(0, Math.min(1, (Math.log10(turnover) + 2.5) / 2.5)) : 0;
    for (const m of mats) {
      const target = glow * (m.userData.glowScale as number) * (dark ? 2.6 : 1);
      m.emissiveIntensity += (target - m.emissiveIntensity) * k;
    }
  });
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "pointer";
    hoverStore.set({ ...b, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY });
  };
  return (
    <group
      ref={ref}
      position={[spot.x, spot.y + 0.02, spot.z]}
      rotation-y={spot.rot}
      scale={[xz, 0.01, xz]}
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
      <primitive object={obj} />
    </group>
  );
}

/** A ring at each landmark's base: steady green or red with 5-minute net buying, flashing on arrivals. */
export function PulseRings({ spots, net5m }: { spots: Spot[]; net5m: Record<string, number> }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const landmarks = useMemo(() => spots.filter((s) => s.landmark), [spots]);
  const max = useMemo(() => Math.max(1, ...landmarks.map((s) => Math.abs(net5m[s.coinId] ?? 0))), [landmarks, net5m]);
  useFrame(() => {
    landmarks.forEach((s, i) => {
      const m = refs.current[i];
      if (!m) return;
      const mat = m.material as THREE.MeshBasicMaterial;
      const flash = sim.pulses.get(s.coinId);
      const net = net5m[s.coinId] ?? 0;
      const steady = Math.min(1, Math.abs(net) / max);
      if (flash) {
        mat.color.set(flash.color);
        mat.opacity = 0.35 + 0.6 * flash.v;
        m.scale.setScalar(1 + (1 - flash.v) * 0.6);
      } else {
        mat.color.set(net >= 0 ? "#22c55e" : "#ef4444");
        mat.opacity = steady > 0.04 ? 0.15 + 0.5 * steady : 0;
        m.scale.setScalar(1);
      }
    });
  });
  return (
    <group>
      {landmarks.map((s, i) => (
        <mesh key={s.coinId} ref={(el) => void (refs.current[i] = el)} rotation-x={-Math.PI / 2} position={[s.x, s.y + 0.06, s.z]}>
          <ringGeometry args={[1.6, 1.8, 40]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Spotlight beams on landmarks that are trending on CoinGecko. */
export function Spotlights({ spots }: { spots: Spot[] }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.children.forEach((c, i) => (c.rotation.z = Math.sin(clock.elapsedTime * 0.8 + i) * 0.12));
  });
  return (
    <group ref={ref}>
      {spots.map((s) => (
        <mesh key={s.coinId} position={[s.x, s.y + s.top + 3.2, s.z]}>
          <cylinderGeometry args={[0.15, 0.7, 6, 20, 1, true]} />
          <meshBasicMaterial color="#fde68a" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

export function preloadCity(urls: string[]) {
  urls.forEach((u) => useGLTF.preload(u));
}
