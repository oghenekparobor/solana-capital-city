"use client";
// Scene root: wires the layout, buildings, live movers, flow layer, camera and labels together.
import { useGLTF, useProgress } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { memo, Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Route } from "@/lib/rotation";
import { ALL_MODEL_URLS } from "./assets";
import { CameraRig, fitZoom, Lights } from "./Camera";
import {
  Ground,
  Landmark,
  landmarkHeight,
  longTailHeight,
  PulseRings,
  Scenery,
  Spotlights,
  type CapRange,
  type SceneBuilding,
  type SceneDistrict,
} from "./City";
import { Flows, type FlowLayer } from "./Flows";
import { ContainerStack, DockYard, Shipyard } from "./Dockyard";
import { Billboards, Harbour } from "./Harbour";
import { StakeHill } from "./StakeHill";
import { AIFactory, AIRow } from "./AIRow";
import { DepinMast, DepinYard } from "./DepinYard";
import { MemeHall, MemeTown } from "./MemeTown";
import { Launchpad, LaunchRocket } from "./Launchpad";
import { Slum, slumLabels } from "./Slum";
import { SlumLife } from "./SlumLife";
import type { SlumPayload } from "@/lib/slum";
import { hoverStore } from "./hover";
import { hitLabel, LabelLayer, Projector, type Label } from "./Labels";
import { CityCentre } from "./CityCentre";
import { CityGates, type GateReading } from "./CityGates";
import { CURB, districtCentre, GATE_Z, RIVER, hubRoute, lanePath, placeToken, pois, polyline, sample, SLOTS, SQUARE, type Theme } from "./layout";
import { Movers } from "./Movers";
import { sim, type Spot } from "./sim";

export type { SceneBuilding, SceneDistrict } from "./City";

export interface SceneProps {
  districts: SceneDistrict[];
  buildings: SceneBuilding[];
  capRange: CapRange;
  ltRange: CapRange;
  routes: Route[];
  replay: boolean;
  /** Replayed hour with no recorded trades: show the crowd walking the day's share shifts instead. */
  replayCrowd?: boolean;
  /** The Slum behind the city: fallen and quiet projects (lib/slum.ts). */
  slum?: SlumPayload | null;
  onSlumPick?: (coinId: string) => void;
  onSlum?: () => void;
  night: boolean;
  selected: string | null;
  flow: FlowLayer | null;
  layers: { trades: boolean; rotation: boolean; gates: boolean };
  /** Live USDC/USDT supply for the city gate signs. */
  gates?: GateReading | null;
  onGates?: () => void;
  net5m: Record<string, number>;
  trending: string[];
  avatarDistrict: string | null;
  /** The latest launchpad graduation from the live feed: launches the spaceport rocket. */
  graduation?: { at: number; name: string } | null;
  /** Hide every DOM label (the map tool rail's eye button). */
  hideLabels?: boolean;
  onDistrict: (id: string) => void;
  onProject: (coinId: string) => void;
  onCanvas?: (c: HTMLCanvasElement) => void;
  /** Model loading progress, 0–100, and whether every model has arrived (for the loading screen). */
  onModels?: (progress: number, done: boolean) => void;
}

function useSpots(districts: SceneDistrict[], buildings: SceneBuilding[], capRange: CapRange, ltRange: CapRange) {
  // Recompute when the drawn set changes, not on every price tick.
  const key = buildings.map((b) => b.coinId).join(",");
  return useMemo(() => {
    const byId = new Map(districts.map((d) => [d.id, d]));
    const spots: Spot[] = [];
    for (const b of buildings) {
      const d = byId.get(b.district);
      if (!d) continue;
      const p = placeToken(SLOTS[d.slot], b.rank);
      if (!p) continue;
      spots.push({
        ...p,
        coinId: b.coinId,
        symbol: b.symbol,
        district: b.district,
        theme: d.theme,
        top: p.landmark ? landmarkHeight(b.marketCap, capRange) : longTailHeight(b.marketCap, ltRange),
      });
    }
    return spots;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districts, key, capRange, ltRange]);
}

/** Timelapse crowd: residents walking between districts in proportion to the share they carried. */
function ReplayCrowd({ routes, districts }: { routes: Route[]; districts: SceneDistrict[] }) {
  const walkers = useMemo(() => {
    const by = new Map(districts.map((d) => [d.id, d]));
    const out: { pl: ReturnType<typeof polyline>; phase: number; side: number; speed: number; tint: string }[] = [];
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const r of routes) {
      const a = by.get(r.from), b = by.get(r.to);
      if (!a || !b) continue;
      // Both pavements of the route.
      const centre = hubRoute(SLOTS[a.slot], SLOTS[b.slot]);
      const sides = [polyline(lanePath(centre, 1.25, 0.6)), polyline(lanePath(centre, -1.25, 0.6))];
      for (let k = 0; k < r.walkers; k++)
        out.push({ pl: sides[k % 2], phase: (k + rand() * 0.6) / r.walkers, side: (rand() - 0.5) * 0.2, speed: 1.4 + rand() * 0.4, tint: a.tint });
    }
    return out.slice(0, 200);
  }, [routes, districts]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new THREE.Color();
    walkers.forEach((w, i) => m.setColorAt(i, c.set(w.tint)));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [walkers]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    walkers.forEach((w, i) => {
      const s = (((t * w.speed) / w.pl.length + w.phase) % 1) * w.pl.length;
      const p = sample(w.pl, s, w.side);
      tmp.position.set(p.x, CURB + 0.22 + Math.abs(Math.sin(t * 9 + i)) * 0.03, p.z);
      tmp.rotation.set(0, p.angle, 0);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  if (!walkers.length) return null;
  return (
    <instancedMesh key={walkers.length} ref={ref} args={[undefined, undefined, walkers.length]} castShadow frustumCulled={false}>
      <capsuleGeometry args={[0.1, 0.26, 4, 8]} />
      <meshStandardMaterial />
    </instancedMesh>
  );
}

function Home({ x, z, tint }: { x: number; z: number; tint: string }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => ring.current?.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.12));
  return (
    <group position={[x, 0.08, z]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.55, 0.75, 40]} />
        <meshBasicMaterial color={tint} transparent opacity={0.9} />
      </mesh>
      <mesh position-y={2.2}>
        <cylinderGeometry args={[0.05, 0.05, 4.4, 8]} />
        <meshBasicMaterial color={tint} transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

function DistrictSign({ d, selected }: { d: SceneDistrict; selected: boolean }) {
  const up = d.shift >= 0;
  return (
    <div
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide shadow-[0_1px_4px_rgba(60,50,30,0.25)] ring-1 transition ${
        selected ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-800 ring-[#e6e1d5]"
      }`}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: d.tint }} />
      {d.name}
      <span className="opacity-60">· {d.share.toFixed(1)}%</span>
      <span className={up ? "text-emerald-600" : "text-rose-600"}>
        {up ? "▲" : "▼"}
        {Math.abs(d.shift).toFixed(2)}
      </span>
    </div>
  );
}

function SceneContents(props: SceneProps & { spots: Spot[]; spotMap: Map<string, Spot> }) {
  const { districts, buildings, capRange, night, flow, layers, spots, spotMap, onDistrict, onProject } = props;
  const slotOf = useMemo(() => Object.fromEntries(districts.map((d) => [d.id, d.slot])), [districts]);
  const districtAt = useMemo(
    () => (x: number, z: number) => districts.find((d) => {
      const s = SLOTS[d.slot];
      return x >= s.X && x <= s.X1 && z >= s.Y && z <= s.Y1;
    })?.id ?? null,
    [districts],
  );
  const landmarks = buildings.filter((b) => b.landmark);
  const trendingSpots = spots.filter((s) => s.landmark && props.trending.includes(s.coinId));
  const avatar = props.avatarDistrict ? districts.find((d) => d.id === props.avatarDistrict) : null;
  return (
    <>
      <color attach="background" args={[night ? "#0d1226" : "#cfe3ea"]} />
      <fog attach="fog" args={[night ? "#0d1226" : "#cfe3ea", 170, 380]} />
      <Lights night={night} />
      <CameraRig />
      <Ground onDistrict={onDistrict} districtAt={districtAt} />
      <Scenery />
      <Harbour buildings={buildings} districts={districts} onProject={onProject} />
      <DockYard />
      <Shipyard />
      <StakeHill buildings={buildings} onProject={onProject} />
      <AIRow buildings={buildings} onProject={onProject} />
      <DepinYard buildings={buildings} onProject={onProject} />
      <MemeTown buildings={buildings} onProject={onProject} />
      <Launchpad buildings={buildings} onProject={onProject} graduation={props.graduation} />
      <Slum slum={props.slum ?? null} onPick={(id) => props.onSlumPick?.(id)} />
      <SlumLife />
      <CityGates reading={props.gates ?? null} onPick={props.onGates} />
      <CityCentre reservePct={flow?.reservePct ?? null} night={night} />
      <Suspense fallback={null}>
        <Billboards districts={districts} onPick={onDistrict} />
      </Suspense>
      {landmarks.map((b) => {
        const s = spotMap.get(b.coinId);
        if (!s) return null;
        return (
          <Suspense key={b.coinId} fallback={null}>
            {s.theme === "defi" ? (
              <ContainerStack b={b} spot={s} capRange={capRange} onPick={onProject} />
            ) : s.theme === "ai" ? (
              <AIFactory b={b} spot={s} capRange={capRange} onPick={onProject} />
            ) : s.theme === "lp" ? (
              <LaunchRocket b={b} spot={s} capRange={capRange} onPick={onProject} />
            ) : s.theme === "meme" ? (
              <MemeHall b={b} spot={s} capRange={capRange} onPick={onProject} />
            ) : s.theme === "depin" ? (
              <DepinMast b={b} spot={s} capRange={capRange} onPick={onProject} />
            ) : (
              <Landmark b={b} spot={s} capRange={capRange} night={night} onPick={onProject} />
            )}
          </Suspense>
        );
      })}
      <PulseRings spots={spots} net5m={props.net5m} />
      {!props.replay && <Spotlights spots={trendingSpots} />}
      {!props.replay && flow && <Flows flow={flow} slotOf={slotOf} show={layers} />}
      {props.replayCrowd && <ReplayCrowd routes={props.routes} districts={districts} />}
      <Movers />
      {avatar && <Home x={districtCentre(SLOTS[avatar.slot])[0]} z={districtCentre(SLOTS[avatar.slot])[1]} tint={avatar.tint} />}
    </>
  );
}

function CityScene(props: SceneProps) {
  const { districts, buildings, capRange, ltRange, selected, onDistrict, avatarDistrict } = props;
  const spots = useSpots(districts, buildings, capRange, ltRange);
  const spotMap = useMemo(() => new Map(spots.map((s) => [s.coinId, s])), [spots]);
  useEffect(() => {
    const m = new Map<string, Theme>(districts.map((d) => [d.id, d.theme]));
    sim.configure(spots, (id) => m.get(id) ?? "defi");
  }, [spots, districts]);
  const bySym = useMemo(() => new Map(buildings.map((b) => [b.coinId, b])), [buildings]);

  const labels = useMemo<Label[]>(() => {
    const out: Label[] = districts.map((d) => {
      const s = SLOTS[d.slot];
      return {
        key: `d-${d.id}`,
        // Over the block's empty centre lot, so the sign stays inside its own district.
        pos: [(s.X + s.X1) / 2, 0.8, (s.Y + s.Y1) / 2] as [number, number, number],
        min: 0,
        max: 1,
        node: <DistrictSign d={d} selected={selected === d.id} />,
        onClick: () => onDistrict(d.id),
      };
    });
    for (const s of spots) {
      if (!s.landmark) continue;
      const b = bySym.get(s.coinId);
      const ch = b?.change24h;
      out.push({
        key: `l-${s.coinId}`,
        pos: [s.x, s.y + s.top + 0.35, s.z],
        min: 1,
        node: (
          <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_4px_rgba(60,50,30,0.25)] ring-1 ring-[#e6e1d5]">
            ${s.symbol}
            {ch != null && <span className={`ml-1 font-mono ${ch >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{(ch >= 0 ? "+" : "") + ch.toFixed(1)}%</span>}
          </span>
        ),
        onClick: () => props.onProject(s.coinId),
      });
    }
    for (const d of districts) {
      if (!d.more) continue;
      const s = SLOTS[d.slot];
      out.push({
        key: `more-${d.id}`,
        pos: [s.X1 - 0.8, 0.3, s.Y1 - 0.8],
        min: 1,
        node: <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_4px_rgba(60,50,30,0.25)] ring-1 ring-[#e6e1d5] opacity-80">+{d.more} more on CoinGecko</span>,
      });
    }
    out.push(
      { key: "square", pos: [SQUARE[0], 0.4, SQUARE[1] + 3.2], min: 1, node: <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_4px_rgba(60,50,30,0.25)] ring-1 ring-[#e6e1d5]"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" />Exchange Square</span> },
      { key: "gates", pos: [RIVER.x1 - 0.55, 6.2, GATE_Z[0]], min: 0, node: <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_4px_rgba(60,50,30,0.25)] ring-1 ring-[#e6e1d5]"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-sky-500 align-middle" />City gates · stablecoins</span> },
    );
    // Numbered pins, like a tourist map; the index lists them.
    for (const p of pois(districts)) {
      out.push({
        key: `poi-${p.n}`,
        pos: [p.x, 2.6, p.z],
        min: 0,
        max: 1,
        node: (
          <span className="flex flex-col items-center">
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-rose-600 text-[10px] font-black text-white shadow-md">{p.n}</span>
            <span className="h-2 w-0.5 bg-rose-600" />
          </span>
        ),
      });
    }
    const av = avatarDistrict ? districts.find((d) => d.id === avatarDistrict) : null;
    if (av) {
      const [x, z] = districtCentre(SLOTS[av.slot]);
      out.push({ key: "avatar", pos: [x, 4.6, z], min: 0, node: <div className="whitespace-nowrap rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-slate-900 shadow">You live here</div> });
    }
    out.push(...slumLabels(props.slum ?? null, (id) => props.onSlumPick?.(id), () => props.onSlum?.()));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districts, spots, bySym, selected, onDistrict, avatarDistrict, props.onProject, props.slum, props.onSlumPick, props.onSlum]);

  // Clicks over a label go to the label and stop there; a drag never counts as a click.
  // Read loading progress from the store without re-rendering the scene for every model.
  const onModels = props.onModels;
  useEffect(() => {
    let timer: number | undefined;
    const report = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        const { active, progress, total } = useProgress.getState();
        onModels?.(progress, total > 0 && !active && progress >= 100);
      }, 200);
    };
    report();
    const unsub = useProgress.subscribe(report);
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [onModels]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let down: [number, number] | null = null;
    const onDown = (e: PointerEvent) => void (down = [e.clientX, e.clientY]);
    const onClick = (e: MouseEvent) => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const fn = hitLabel(e.clientX, e.clientY);
      if (fn) {
        e.stopPropagation();
        fn();
      }
    };
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("click", onClick, true);
    };
  }, []);

  return (
    <div ref={box} className="relative h-full w-full">
      <Canvas
        orthographic
        flat
        shadows
        dpr={[1, 2]}
        camera={{ position: [59, 62, 53], zoom: fitZoom(typeof window !== "undefined" ? window.innerWidth : 1400, typeof window !== "undefined" ? window.innerHeight : 900), near: -300, far: 500 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        onCreated={({ gl }) => props.onCanvas?.(gl.domElement)}
        onPointerMissed={() => {
          hoverStore.set(null);
          sim.setSelected(null);
        }}
      >
        <SceneContents {...props} spots={spots} spotMap={spotMap} />
        <Projector labels={labels} />
      </Canvas>
      <LabelLayer labels={labels} hidden={props.hideLabels} />
    </div>
  );
}

export default memo(CityScene);

if (typeof window !== "undefined") ALL_MODEL_URLS().forEach((u) => useGLTF.preload(u));
