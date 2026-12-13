"use client";
// Life in the Slum, around the fallen projects' buildings: a wasteland strip to the west with a
// junkyard of wrecked cars, burnt-out blocks and a tent camp round a bonfire; burning oil drums
// with people warming their hands, abandoned cars, trash, graffiti and broken street lights in the
// streets; and the cemetery's mausoleum, gate, dead trees, candles, fog and crows.
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CHARS } from "./assets";
import { cloneMaterials, Instances, useNormalized, useParts, type InstanceItem } from "./gltf";
import { GRAVEYARD, rng, SLUM } from "./layout";

const GROUND = "#a89c74";
const DIRT = "#6f6a5e";
const RUST = ["#7c4a2d", "#8b5a3c", "#5c3b2a", "#6b4f3a", "#4a3b31", "#7a6a55"];
const BURNT = "#3a3330";
const RGS = (n: string) => `/models/rgs/${n}.glb`;
const COM = (n: string) => `/models/commercial/${n}.glb`;
const CAR_BODY = /^body (?!black|white|beige)/;

/** The wasteland strip west of the slum's quarters. */
export const WASTE = { x0: -66, x1: SLUM.x0 - 1.0, z0: SLUM.z0 - 1.5, z1: SLUM.z1 + 1.2, r: 3 };
const JUNK = { x0: WASTE.x0 + 1.5, x1: WASTE.x1 - 1.5, z0: WASTE.z0 + 1.5, z1: SLUM.cross - 3.2 };
const BURN = { x0: WASTE.x0 + 1.5, x1: WASTE.x1 - 1.5, z0: SLUM.cross + 1.8, z1: SLUM.cross + 9.5 };
const CAMP = { x0: WASTE.x0 + 1.5, x1: WASTE.x1 - 1.5, z0: SLUM.cross + 10.5, z1: WASTE.z1 - 1.2 };

// Lot grid gaps (from slumLots): between columns and rows of each quarter.
const SW_GX = [-38.1, -32.8, -27.5];
const SE_GX = [-14.5, -9.2, -3.9];
const S_GZ = [-78.07, -72.33];
const N_GZ = [-97.67, -91.93];

function WasteGround() {
  const geo = useMemo(() => {
    const { x0, x1, z0, z1, r } = WASTE;
    const s = new THREE.Shape();
    s.moveTo(x1, z0);
    s.lineTo(x1, z1);
    s.lineTo(x0 + r, z1);
    s.quadraticCurveTo(x0, z1, x0, z1 - r);
    s.lineTo(x0, z0 + r);
    s.quadraticCurveTo(x0, z0, x0 + r, z0);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  return (
    <group>
      <mesh geometry={geo} receiveShadow>
        <meshStandardMaterial color={GROUND} roughness={1} />
      </mesh>
      {/* The cross street carries on west as a dirt track. */}
      <mesh position={[(WASTE.x0 + 2 + WASTE.x1) / 2, 0.021, SLUM.cross]} receiveShadow>
        <boxGeometry args={[WASTE.x1 - WASTE.x0 - 2, 0.04, 2.0]} />
        <meshStandardMaterial color={DIRT} roughness={1} />
      </mesh>
      {/* Muddy patches. */}
      {[
        [-58, -70, 3.2],
        [-50, -96, 2.4],
        [-61, -88, 1.8],
      ].map(([x, z, r], i) => (
        <mesh key={i} position={[x, 0.012, z]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[r, 20]} />
          <meshStandardMaterial color="#5f5847" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

// ---------- wrecked cars ----------

type Wreck = { url: string; x: number; z: number; y?: number; rot: number; pose?: "flip" | "side" | "sunk"; color: string };

/** Wrecked cars of one model: rusty paint, flat tyres, some on their roofs or sides. */
function WreckSet({ url, list, foot }: { url: string; list: Wreck[]; foot: number }) {
  const { size } = useParts(url);
  const k = foot / Math.max(size.x, size.z);
  const h = size.y * k, w = Math.min(size.x, size.z) * k;
  const items = useMemo<InstanceItem[]>(
    () =>
      list.map((c) => {
        const y = c.y ?? 0.02;
        if (c.pose === "flip") return { x: c.x, z: c.z, y: y + h * 0.92, rot: c.rot, foot, color: c.color, tilt: [Math.PI, 0.05] };
        if (c.pose === "side") return { x: c.x, z: c.z, y: y + w / 2, rot: c.rot, foot, color: c.color, tilt: [0, Math.PI / 2] };
        return { x: c.x, z: c.z, y: y - 0.06, rot: c.rot, foot, color: c.color, tilt: [0.04, c.pose === "sunk" ? 0.12 : -0.05] };
      }),
    [list, foot, h, w],
  );
  return <Instances url={url} items={items} paint={CAR_BODY} />;
}

function useWrecks() {
  return useMemo(() => {
    const r = rng(1313);
    const models = ["sedan", "hatchback", "suv", "pickup", "van", "muscle"].map(RGS);
    const out: Wreck[] = [];
    const rust = () => RUST[Math.floor(r() * RUST.length)];
    const pose = (): Wreck["pose"] => (r() < 0.15 ? "flip" : r() < 0.1 ? "side" : r() < 0.4 ? "sunk" : undefined);
    // Abandoned along the kerbs, between the lots.
    for (const z of S_GZ) {
      out.push({ url: models[Math.floor(r() * 6)], x: SLUM.x - 1.9, z, rot: Math.PI / 2 + (r() - 0.5) * 0.6, pose: pose(), color: rust() });
      out.push({ url: models[Math.floor(r() * 6)], x: SLUM.x + 1.9, z: z + 0.6, rot: -Math.PI / 2 + (r() - 0.5) * 0.6, pose: pose(), color: rust() });
    }
    for (const x of [SW_GX[0], SW_GX[2], SE_GX[1]]) out.push({ url: models[Math.floor(r() * 6)], x, z: SLUM.cross + 1.75, rot: (r() - 0.5) * 0.8, pose: pose(), color: rust() });
    for (const x of [SE_GX[0], SE_GX[2]]) out.push({ url: models[Math.floor(r() * 6)], x, z: SLUM.cross - 1.75, rot: Math.PI + (r() - 0.5) * 0.8, pose: pose(), color: rust() });
    // One burnt out in the middle of the cross street, on its roof.
    out.push({ url: models[0], x: -33.5, z: SLUM.cross + 0.4, rot: 0.7, pose: "flip", color: BURNT });
    out.push({ url: models[2], x: -8.0, z: N_GZ[0], rot: 1.2, pose: "side", color: BURNT });
    // The junkyard: rows of stacks, two or three high.
    for (let x = JUNK.x0 + 1.2; x < JUNK.x1 - 5; x += 1.75)
      for (const z of [JUNK.z0 + 1.4, JUNK.z0 + 3.0, JUNK.z0 + 6.2, JUNK.z0 + 7.8, JUNK.z0 + 11.0, JUNK.z0 + 12.6]) {
        if (r() < 0.12) continue;
        const n = 1 + Math.floor(r() * r() * 4);
        for (let t = 0; t < n; t++)
          out.push({ url: models[Math.floor(r() * 4)], x: x + (r() - 0.5) * 0.3, z: z + (r() - 0.5) * 0.4, y: 0.02 + t * 0.48, rot: Math.PI / 2 + (r() - 0.5) * 0.4, color: t % 2 ? rust() : BURNT });
      }
    return out;
  }, []);
}

function Wrecks() {
  const all = useWrecks();
  const byModel = useMemo(() => {
    const m = new Map<string, Wreck[]>();
    for (const w of all) m.set(w.url, [...(m.get(w.url) ?? []), w]);
    return [...m.entries()];
  }, [all]);
  return (
    <Suspense fallback={null}>
      {byModel.map(([url, list]) => (
        <WreckSet key={url} url={url} list={list} foot={url.includes("van") ? 1.35 : 1.2} />
      ))}
    </Suspense>
  );
}

/** A crawler crane with a magnet, slowly swinging over the junk. */
function JunkCrane() {
  const swing = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (swing.current) swing.current.rotation.y = Math.sin(t * 0.18) * 1.1 + 0.6;
    if (cable.current) cable.current.scale.y = 1.6 + Math.sin(t * 0.5) * 0.9;
  });
  return (
    <group position={[JUNK.x1 - 2.6, 0.02, (JUNK.z0 + JUNK.z1) / 2]}>
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, 0.2, 0]}>
          <boxGeometry args={[0.35, 0.4, 2.0]} />
          <meshStandardMaterial color="#292524" />
        </mesh>
      ))}
      <group ref={swing} position-y={0.45}>
        <mesh position-y={0.35} castShadow>
          <boxGeometry args={[1.2, 0.7, 1.4]} />
          <meshStandardMaterial color="#b45309" />
        </mesh>
        <mesh position={[0.35, 0.9, 0.35]}>
          <boxGeometry args={[0.5, 0.5, 0.5]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <group position={[0, 0.7, 0]} rotation-x={-0.75}>
          <mesh position-z={2.0} castShadow>
            <boxGeometry args={[0.18, 0.18, 4.2]} />
            <meshStandardMaterial color="#d97706" />
          </mesh>
        </group>
        {/* Tip of the boom: about 2.9 out and 3.8 up. */}
        <group position={[0, 3.8, 2.85]}>
          <group ref={cable}>
            <mesh position-y={-0.5}>
              <cylinderGeometry args={[0.015, 0.015, 1, 4]} />
              <meshStandardMaterial color="#111827" />
            </mesh>
          </group>
          <Magnet cable={cable} />
        </group>
      </group>
    </group>
  );
}
function Magnet({ cable }: { cable: React.RefObject<THREE.Group | null> }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (ref.current && cable.current) ref.current.position.y = -cable.current.scale.y - 0.06;
  });
  return (
    <mesh ref={ref}>
      <cylinderGeometry args={[0.38, 0.38, 0.14, 16]} />
      <meshStandardMaterial color="#374151" metalness={0.4} />
    </mesh>
  );
}

/** Corrugated fence round the junkyard, with a gap for the gate. */
function JunkFence() {
  const { x0, x1, z0, z1 } = JUNK;
  const panels: [number, number, number, number][] = [
    [(x0 + x1) / 2, z0, x1 - x0, 0],
    [x0, (z0 + z1) / 2, 0, z1 - z0],
    [x1, (z0 + z1) / 2, 0, z1 - z0],
    [x0 + (x1 - x0) * 0.3, z1, (x1 - x0) * 0.6, 0],
  ];
  return (
    <group>
      {panels.map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.5, z]} castShadow>
          <boxGeometry args={[w || 0.06, 1.0, d || 0.06]} />
          <meshStandardMaterial color={i % 2 ? "#7d8590" : "#8a6f5a"} metalness={0.2} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** Piles of old tyres. */
function Tyres({ spots }: { spots: [number, number, number][] }) {
  return (
    <group>
      {spots.map(([x, z, n], i) =>
        Array.from({ length: n }, (_, k) => (
          <mesh key={`${i}-${k}`} position={[x + (k % 2) * 0.05, 0.08 + k * 0.13, z]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.24, 0.08, 6, 14]} />
            <meshStandardMaterial color="#1c1917" roughness={1} />
          </mesh>
        )),
      )}
    </group>
  );
}

// ---------- burnt-out blocks ----------

function BurntBlocks() {
  const shells = useMemo<{ url: string; items: InstanceItem[] }[]>(
    () => [
      { url: COM("building-skyscraper-a"), items: [{ x: BURN.x0 + 2.4, z: BURN.z0 + 3.4, y: -0.9, rot: 0.3, foot: 3.6, color: BURNT, tilt: [0.13, 0.09] }] },
      { url: COM("building-g"), items: [{ x: BURN.x0 + 8.0, z: BURN.z0 + 3.2, y: -0.25, rot: -0.2, foot: 3.4, color: "#4b4440", tilt: [-0.05, 0.1] }] },
    ],
    [],
  );
  // A concrete frame with floors missing: columns and broken slabs.
  const frame = useMemo(() => {
    const r = rng(77);
    const cols: [number, number, number][] = [];
    const slabs: [number, number, number, number][] = [];
    const ox = BURN.x1 - 3.0, oz = BURN.z0 + 3.4;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const h = 0.8 + r() * 2.6;
        if (r() < 0.85) cols.push([ox - 1.4 + i * 1.4, oz - 1.4 + j * 1.4, h]);
      }
    for (let f = 1; f <= 3; f++) if (r() < 0.8) slabs.push([ox + (r() - 0.5) * 0.6, oz + (r() - 0.5) * 0.6, f * 0.95, 0.2 + r() * 0.25]);
    return { cols, slabs, ox, oz };
  }, []);
  const rubble = useMemo(() => {
    const r = rng(55);
    return Array.from({ length: 40 }, () => ({
      x: BURN.x0 + r() * (BURN.x1 - BURN.x0),
      z: BURN.z0 + r() * (BURN.z1 - BURN.z0),
      s: 0.15 + r() * 0.35,
      rot: r() * 3,
      c: r() < 0.5 ? "#8d8478" : "#6b625a",
    }));
  }, []);
  return (
    <group>
      <Suspense fallback={null}>
        {shells.map((s) => (
          <Instances key={s.url} url={s.url} items={s.items} />
        ))}
      </Suspense>
      {frame.cols.map(([x, z, h], i) => (
        <mesh key={i} position={[x, h / 2, z]} castShadow>
          <boxGeometry args={[0.24, h, 0.24]} />
          <meshStandardMaterial color="#9c968c" roughness={1} />
        </mesh>
      ))}
      {frame.slabs.map(([x, z, y, tilt], i) => (
        <mesh key={`s${i}`} position={[x, y, z]} rotation={[tilt * (i % 2 ? 1 : -1), 0, tilt]} castShadow>
          <boxGeometry args={[2.8, 0.14, 2.6]} />
          <meshStandardMaterial color="#a39d92" roughness={1} />
        </mesh>
      ))}
      {rubble.map((b, i) => (
        <mesh key={`r${i}`} position={[b.x, b.s / 2 - 0.05, b.z]} rotation={[b.rot, b.rot * 2, 0]} castShadow>
          <boxGeometry args={[b.s * 1.4, b.s, b.s]} />
          <meshStandardMaterial color={b.c} roughness={1} />
        </mesh>
      ))}
      {/* Still smouldering. */}
      <Smoke x={BURN.x0 + 2.8} z={BURN.z0 + 3.0} y={3.2} n={14} spread={0.5} dark />
      <Smoke x={frame.ox} z={frame.oz} y={1.2} n={10} spread={0.6} dark />
    </group>
  );
}

// ---------- fire, smoke and the people round it ----------

function Smoke({ x, z, y = 0.6, n = 10, spread = 0.2, dark = false, rise = 3.2 }: { x: number; z: number; y?: number; n?: number; spread?: number; dark?: boolean; rise?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => Array.from({ length: n }, (_, i) => ({ ph: i / n, dx: (Math.sin(i * 12.9) * 0.5) * spread, dz: (Math.cos(i * 7.3) * 0.5) * spread })), [n, spread]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime * 0.25;
    seeds.forEach((s, i) => {
      const f = (t + s.ph) % 1;
      o.position.set(x + s.dx + f * 0.8, y + f * rise, z + s.dz - f * 0.4);
      o.scale.setScalar((0.18 + f * 0.7) * (1 - f * 0.3));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} frustumCulled={false}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial color={dark ? "#3f3f46" : "#9ca3af"} transparent opacity={dark ? 0.55 : 0.4} depthWrite={false} roughness={1} />
    </instancedMesh>
  );
}

/** Flickering flames, an orange light and rising embers. */
function Flames({ x, z, y, size = 1, light = true }: { x: number; z: number; y: number; size?: number; light?: boolean }) {
  const cones = useRef<THREE.Mesh[]>([]);
  const lamp = useRef<THREE.PointLight>(null);
  const embers = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const N = 10;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    cones.current.forEach((c, i) => {
      if (!c) return;
      const f = 0.75 + Math.sin(t * (9 + i * 3) + i) * 0.18 + Math.sin(t * 23 + i * 5) * 0.08;
      c.scale.set(1, f, 1);
      c.rotation.y = t * (1 + i);
    });
    if (lamp.current) lamp.current.intensity = (2.2 + Math.sin(t * 17) * 0.5 + Math.sin(t * 7.3) * 0.4) * size;
    const m = embers.current;
    if (!m) return;
    for (let i = 0; i < N; i++) {
      const f = (t * 0.6 + i / N) % 1;
      o.position.set(x + Math.sin(i * 3.1 + t) * 0.2 * size, y + f * 1.6 * size, z + Math.cos(i * 2.3 + t) * 0.2 * size);
      o.scale.setScalar(0.035 * (1 - f) * size + 0.005);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <group position={[x, y, z]} scale={size}>
        {[
          ["#f97316", 0.28, 0.75, 0],
          ["#fbbf24", 0.18, 0.55, 0.05],
          ["#fff7ed", 0.09, 0.3, 0.02],
        ].map(([c, r, h, dy], i) => (
          <mesh key={i} ref={(m) => void (m && (cones.current[i] = m))} position-y={(h as number) / 2 + (dy as number)}>
            <coneGeometry args={[r as number, h as number, 7]} />
            <meshBasicMaterial color={c as string} transparent opacity={0.9} toneMapped={false} />
          </mesh>
        ))}
      </group>
      {light && <pointLight ref={lamp} position={[x, y + 0.6 * size, z]} color="#fb923c" distance={6 * size} decay={1.6} intensity={2} />}
      <instancedMesh ref={embers} args={[undefined, undefined, N]} frustumCulled={false}>
        <sphereGeometry args={[1, 5, 4]} />
        <meshBasicMaterial color="#fdba74" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** A person in drab clothes, playing one of the character's animations. */
function Vagrant({ url, x, z, face, anim, phase }: { url: string; x: number; z: number; face: number; anim: string; phase: number }) {
  const { inner, obj, animations, size } = useNormalized(url, true);
  useMemo(() => cloneMaterials(inner, (m) => m.color.lerp(new THREE.Color("#6b5f52"), 0.55), false), [inner]);
  const mixer = useMemo(() => new THREE.AnimationMixer(inner), [inner]);
  useLayoutEffect(() => {
    const clip = animations.find((a) => a.name === anim) ?? animations.find((a) => a.name === "idle");
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.time = phase;
    action.play();
    return () => void action.stop();
  }, [mixer, animations, anim, phase]);
  useFrame((_, dt) => mixer.update(dt * 0.7));
  return (
    <group position={[x, 0.02, z]} rotation-y={face} scale={0.6 / Math.max(size.y, 0.001)}>
      <primitive object={obj} />
    </group>
  );
}

/** People in a ring round a fire, facing it. */
function Circle({ x, z, r, n, seed }: { x: number; z: number; r: number; n: number; seed: number }) {
  const people = useMemo(() => {
    const anims = ["holding-both", "sit", "idle", "crouch", "sit", "emote-no", "idle"];
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + seed;
      const anim = anims[(i + seed) % anims.length];
      const rr = anim === "sit" || anim === "crouch" ? r * 0.9 : r;
      const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
      return { url: CHARS[(i * 3 + seed) % CHARS.length], x: px, z: pz, face: Math.atan2(x - px, z - pz), anim, phase: (i * 0.77) % 2 };
    });
  }, [x, z, r, n, seed]);
  return (
    <Suspense fallback={null}>
      {people.map((p, i) => (
        <Vagrant key={i} {...p} />
      ))}
    </Suspense>
  );
}

/** A burning oil drum with a few people warming their hands. */
function Drum({ x, z, n, seed }: { x: number; z: number; n: number; seed: number }) {
  return (
    <group>
      <mesh position={[x, 0.3, z]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, 0.6, 14]} />
        <meshStandardMaterial color="#6b3b22" roughness={0.9} metalness={0.3} />
      </mesh>
      <mesh position={[x, 0.61, z]}>
        <cylinderGeometry args={[0.2, 0.2, 0.02, 14]} />
        <meshBasicMaterial color="#7c2d12" />
      </mesh>
      <Flames x={x} z={z} y={0.6} size={0.75} />
      <Smoke x={x} z={z} y={1.3} n={6} rise={2.5} />
      <Circle x={x} z={z} r={0.7} n={n} seed={seed} />
    </group>
  );
}

/** The camp: tents and tarps round a big bonfire. */
function Camp() {
  const fx = (CAMP.x0 + CAMP.x1) / 2, fz = (CAMP.z0 + CAMP.z1) / 2 + 0.3;
  const tents = useMemo(
    () => [
      { x: CAMP.x0 + 1.6, z: CAMP.z0 + 1.4, c: "#4b6a8a", rot: 0.3 },
      { x: CAMP.x0 + 3.9, z: CAMP.z1 - 1.2, c: "#6b7d4f", rot: -0.4 },
      { x: CAMP.x1 - 1.8, z: CAMP.z0 + 1.3, c: "#a3612f", rot: 0.9 },
      { x: CAMP.x1 - 3.6, z: CAMP.z1 - 1.1, c: "#7c6f9a", rot: -0.2 },
      { x: CAMP.x0 + 6.4, z: CAMP.z0 + 1.0, c: "#8a8f6a", rot: 0.1 },
    ],
    [],
  );
  return (
    <group>
      {/* Fire ring, logs and the bonfire. */}
      {Array.from({ length: 10 }, (_, k) => {
        const a = (k / 10) * Math.PI * 2;
        return (
          <mesh key={k} position={[fx + Math.cos(a) * 0.55, 0.08, fz + Math.sin(a) * 0.55]}>
            <dodecahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial color="#57534e" roughness={1} />
          </mesh>
        );
      })}
      {[0, 1, 2].map((k) => (
        <mesh key={`l${k}`} position={[fx, 0.12, fz]} rotation={[0.25, (k * Math.PI) / 3, Math.PI / 2]}>
          <cylinderGeometry args={[0.06, 0.07, 0.8, 6]} />
          <meshStandardMaterial color="#3f2a1d" />
        </mesh>
      ))}
      <Flames x={fx} z={fz} y={0.1} size={1.5} />
      <Smoke x={fx} z={fz} y={1.4} n={12} spread={0.4} rise={4} />
      <Circle x={fx} z={fz} r={1.35} n={8} seed={2} />
      {/* Tents (four-sided ridge tents) and blue tarps. */}
      {tents.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]} rotation-y={t.rot}>
          <mesh position-y={0.42} rotation-y={Math.PI / 4} castShadow>
            <coneGeometry args={[0.85, 0.85, 4]} />
            <meshStandardMaterial color={t.c} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.2, 0.62]} rotation-y={Math.PI / 4}>
            <boxGeometry args={[0.02, 0.4, 0.02]} />
            <meshStandardMaterial color="#1f2937" />
          </mesh>
        </group>
      ))}
      <mesh position={[CAMP.x1 - 6.2, 0.75, CAMP.z1 - 1.0]} rotation={[0.25, 0.2, 0.08]} castShadow>
        <boxGeometry args={[2.2, 0.03, 1.4]} />
        <meshStandardMaterial color="#2563eb" roughness={0.8} />
      </mesh>
      {[
        [-1.0, -0.6],
        [1.0, -0.6],
        [-1.0, 0.6],
        [1.0, 0.6],
      ].map(([dx, dz], i) => (
        <mesh key={`p${i}`} position={[CAMP.x1 - 6.2 + dx, 0.38 + (dz < 0 ? 0.18 : 0), CAMP.z1 - 1.0 + dz]}>
          <boxGeometry args={[0.04, dz < 0 ? 1.1 : 0.75, 0.04]} />
          <meshStandardMaterial color="#5b4636" />
        </mesh>
      ))}
      <Trolley x={fx + 2.3} z={fz + 0.9} rot={0.6} />
      <Trolley x={CAMP.x0 + 2.6} z={fz - 0.4} rot={-1.2} />
      <Laundry x0={CAMP.x0 + 0.6} x1={CAMP.x0 + 5.0} z={CAMP.z1 - 0.3} />
      <Junk spots={[[CAMP.x1 - 1.0, fz + 0.4], [fx - 2.6, fz + 1.4], [CAMP.x0 + 1.2, CAMP.z1 - 0.8]]} seed={9} />
      {/* Mattresses and cardboard to sit on. */}
      {[
        [fx - 1.9, fz - 0.6, 0.4],
        [fx + 1.8, fz - 1.0, -0.3],
      ].map(([x, z, r], i) => (
        <mesh key={`m${i}`} position={[x, 0.05, z]} rotation-y={r}>
          <boxGeometry args={[0.6, 0.08, 1.1]} />
          <meshStandardMaterial color={i ? "#c2b59b" : "#9f8b6c"} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Trolley({ x, z, rot }: { x: number; z: number; rot: number }) {
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      <mesh position-y={0.42}>
        <boxGeometry args={[0.36, 0.3, 0.55]} />
        <meshStandardMaterial color="#cbd5e1" wireframe />
      </mesh>
      <mesh position-y={0.5}>
        <boxGeometry args={[0.3, 0.18, 0.45]} />
        <meshStandardMaterial color="#78716c" />
      </mesh>
      {[-0.15, 0.15].flatMap((dx) => [-0.22, 0.22].map((dz) => [dx, dz])).map(([dx, dz], i) => (
        <mesh key={i} position={[dx, 0.12, dz]}>
          <boxGeometry args={[0.02, 0.24, 0.02]} />
          <meshStandardMaterial color="#94a3b8" />
        </mesh>
      ))}
    </group>
  );
}

/** A washing line between two poles. */
function Laundry({ x0, x1, z }: { x0: number; x1: number; z: number }) {
  const cloths = useMemo(() => {
    const out: { x: number; c: string; h: number }[] = [];
    const cs = ["#e11d48", "#f8fafc", "#2563eb", "#facc15", "#16a34a", "#f97316"];
    for (let x = x0 + 0.4, i = 0; x < x1 - 0.3; x += 0.42, i++) out.push({ x, c: cs[i % cs.length], h: 0.22 + (i % 3) * 0.08 });
    return out;
  }, [x0, x1]);
  const refs = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => refs.current.forEach((m, i) => m && (m.rotation.x = Math.sin(clock.elapsedTime * 2 + i) * 0.25)));
  return (
    <group>
      {[x0, x1].map((x) => (
        <mesh key={x} position={[x, 0.6, z]}>
          <boxGeometry args={[0.05, 1.2, 0.05]} />
          <meshStandardMaterial color="#5b4636" />
        </mesh>
      ))}
      <mesh position={[(x0 + x1) / 2, 1.12, z]}>
        <boxGeometry args={[x1 - x0, 0.01, 0.01]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
      {cloths.map((c, i) => (
        <mesh key={i} ref={(m) => void (m && (refs.current[i] = m))} position={[c.x, 1.1, z]}>
          <boxGeometry args={[0.3, c.h * 2, 0.01]} />
          <meshStandardMaterial color={c.c} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/** Trash piles: bags, boxes and bits. */
function Junk({ spots, seed }: { spots: [number, number][]; seed: number }) {
  const bits = useMemo(() => {
    const r = rng(seed);
    const cs = ["#1f2937", "#374151", "#a16207", "#78716c", "#57534e", "#166534", "#b45309"];
    return spots.flatMap(([x, z]) =>
      Array.from({ length: 7 }, () => ({ x: x + (r() - 0.5) * 0.9, z: z + (r() - 0.5) * 0.9, s: 0.12 + r() * 0.18, c: cs[Math.floor(r() * cs.length)], bag: r() < 0.5, rot: r() * 3 })),
    );
  }, [spots, seed]);
  return (
    <group>
      {bits.map((b, i) =>
        b.bag ? (
          <mesh key={i} position={[b.x, b.s * 0.8, b.z]} scale={[1, 0.8, 1]}>
            <sphereGeometry args={[b.s, 8, 6]} />
            <meshStandardMaterial color={b.c} roughness={0.6} />
          </mesh>
        ) : (
          <mesh key={i} position={[b.x, b.s / 2, b.z]} rotation-y={b.rot}>
            <boxGeometry args={[b.s * 1.5, b.s, b.s * 1.2]} />
            <meshStandardMaterial color={b.c} roughness={1} />
          </mesh>
        ),
      )}
    </group>
  );
}

// ---------- the streets ----------

/** A broken wall with spray-painted slogans. */
function Graffiti({ x, z, rot, text, color }: { x: number; z: number; rot: number; text: string; color: string }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const g = c.getContext("2d")!;
    g.fillStyle = "#8d8478";
    g.fillRect(0, 0, 256, 96);
    // Bricks.
    g.strokeStyle = "rgba(60,50,40,0.35)";
    for (let y = 0; y < 96; y += 16)
      for (let x = (y / 16) % 2 ? -16 : 0; x < 256; x += 32) g.strokeRect(x, y, 32, 16);
    g.font = "italic 900 46px Impact, ui-sans-serif, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 6;
    g.strokeStyle = "#111827";
    g.strokeText(text, 128, 50);
    g.fillStyle = color;
    g.fillText(text, 128, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [text, color]);
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      <mesh position-y={0.42} castShadow>
        <boxGeometry args={[2.0, 0.84, 0.14]} />
        <meshStandardMaterial color="#8d8478" roughness={1} />
      </mesh>
      {[0.08, -0.08].map((dz, i) => (
        <mesh key={i} position={[0, 0.42, dz]} rotation-y={i ? Math.PI : 0}>
          <planeGeometry args={[1.98, 0.8]} />
          <meshStandardMaterial map={tex} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/** A street light that can't decide whether it works. */
function BrokenLamp({ x, z, lean }: { x: number; z: number; lean: number }) {
  const bulb = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + x;
    if (bulb.current) bulb.current.emissiveIntensity = Math.sin(t * 31) * Math.sin(t * 3.7) > 0.3 ? 2.2 : 0.05;
  });
  return (
    <group position={[x, 0, z]} rotation-z={lean}>
      <mesh position-y={1.0}>
        <cylinderGeometry args={[0.03, 0.04, 2.0, 6]} />
        <meshStandardMaterial color="#44403c" />
      </mesh>
      <mesh position={[0.2, 1.98, 0]}>
        <boxGeometry args={[0.45, 0.05, 0.08]} />
        <meshStandardMaterial color="#44403c" />
      </mesh>
      <mesh position={[0.38, 1.92, 0]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshStandardMaterial ref={bulb} color="#fde68a" emissive="#fde68a" emissiveIntensity={1} />
      </mesh>
    </group>
  );
}

// ---------- the cemetery ----------

function DeadTree({ x, z, s = 1, seed }: { x: number; z: number; s?: number; seed: number }) {
  const branches = useMemo(() => {
    const r = rng(seed);
    return Array.from({ length: 5 }, (_, i) => ({ y: 0.8 + i * 0.22, a: r() * 6.28, tilt: 0.6 + r() * 0.5, l: 0.5 + r() * 0.4 }));
  }, [seed]);
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position-y={0.75} rotation-z={0.06}>
        <cylinderGeometry args={[0.05, 0.11, 1.5, 6]} />
        <meshStandardMaterial color="#3f3a36" roughness={1} />
      </mesh>
      {branches.map((b, i) => (
        <group key={i} position-y={b.y} rotation={[0, b.a, b.tilt]}>
          <mesh position-y={b.l / 2}>
            <cylinderGeometry args={[0.015, 0.035, b.l, 5]} />
            <meshStandardMaterial color="#3f3a36" roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Mausoleum({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0.04, z]}>
      <mesh position-y={0.1}>
        <boxGeometry args={[2.6, 0.2, 2.2]} />
        <meshStandardMaterial color="#9a958c" roughness={1} />
      </mesh>
      <mesh position-y={0.85} castShadow>
        <boxGeometry args={[2.0, 1.3, 1.6]} />
        <meshStandardMaterial color="#b5afa4" roughness={1} />
      </mesh>
      <mesh position={[0, 1.75, 0]} rotation-y={Math.PI / 4} castShadow>
        <coneGeometry args={[1.55, 0.6, 4]} />
        <meshStandardMaterial color="#7d776e" roughness={1} />
      </mesh>
      {[-0.7, -0.25, 0.25, 0.7].map((dx) => (
        <mesh key={dx} position={[dx, 0.85, 0.85]}>
          <cylinderGeometry args={[0.07, 0.08, 1.3, 8]} />
          <meshStandardMaterial color="#d6d3d1" />
        </mesh>
      ))}
      <mesh position={[0, 0.65, 0.81]}>
        <boxGeometry args={[0.55, 0.9, 0.02]} />
        <meshStandardMaterial color="#1c1917" />
      </mesh>
      <mesh position={[0, 2.25, 0]}>
        <boxGeometry args={[0.05, 0.45, 0.05]} />
        <meshStandardMaterial color="#57534e" />
      </mesh>
      <mesh position={[0, 2.35, 0]}>
        <boxGeometry args={[0.25, 0.05, 0.05]} />
        <meshStandardMaterial color="#57534e" />
      </mesh>
    </group>
  );
}

/** Iron fence all round with a gate arch at the street. */
function CemeteryWalls() {
  const g = GRAVEYARD;
  const x0 = g.x0 - 0.8, x1 = g.x1 + 0.5, z0 = g.z0 - 0.8, z1 = g.z1 + 0.5;
  const gx = (x0 + x1) / 2 + 3;
  const sign = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#1f1b18";
    ctx.fillRect(0, 0, 512, 96);
    ctx.font = "700 44px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e7e0cf";
    ctx.fillText("HERE LIE THE RUGGED", 256, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const rails: [number, number, number, number][] = [
    [(x0 + x1) / 2, z0, x1 - x0, 0],
    [x0, (z0 + z1) / 2, 0, z1 - z0],
    [x1, (z0 + z1) / 2, 0, z1 - z0],
    [(x0 + gx - 1.1) / 2, z1, gx - 1.1 - x0, 0],
    [(gx + 1.1 + x1) / 2, z1, x1 - gx - 1.1, 0],
  ];
  return (
    <group>
      {rails.map(([x, z, w, d], i) => (
        <group key={i}>
          <mesh position={[x, 0.35, z]}>
            <boxGeometry args={[w || 0.04, 0.7, d || 0.04]} />
            <meshStandardMaterial color="#1f2328" transparent opacity={0.55} />
          </mesh>
          <mesh position={[x, 0.72, z]}>
            <boxGeometry args={[w || 0.06, 0.05, d || 0.06]} />
            <meshStandardMaterial color="#1f2328" />
          </mesh>
        </group>
      ))}
      {/* Gate arch. */}
      {[-1.1, 1.1].map((dx) => (
        <mesh key={dx} position={[gx + dx, 0.85, z1]} castShadow>
          <boxGeometry args={[0.28, 1.7, 0.28]} />
          <meshStandardMaterial color="#6b6560" roughness={1} />
        </mesh>
      ))}
      <mesh position={[gx, 1.95, z1]}>
        <boxGeometry args={[2.6, 0.5, 0.12]} />
        <meshStandardMaterial color="#1f1b18" />
      </mesh>
      {[0.065, -0.065].map((dz, i) => (
        <mesh key={i} position={[gx, 1.95, z1 + dz]} rotation-y={i ? Math.PI : 0}>
          <planeGeometry args={[2.5, 0.44]} />
          <meshStandardMaterial map={sign} />
        </mesh>
      ))}
    </group>
  );
}

/** Candles flickering on some graves, and low fog. */
function Vigil() {
  const g = GRAVEYARD;
  const spots = useMemo(() => {
    const r = rng(404);
    return Array.from({ length: 14 }, () => [g.x0 + r() * (g.x1 - g.x0), g.z0 + r() * (g.z1 - g.z0)] as [number, number]);
  }, [g]);
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const fog = useRef<THREE.Mesh[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    mats.current.forEach((m, i) => m && (m.opacity = 0.65 + Math.sin(t * 11 + i * 2.1) * 0.3));
    fog.current.forEach((f, i) => {
      if (!f) return;
      f.position.x = (g.x0 + g.x1) / 2 + Math.sin(t * 0.07 + i * 2) * 1.0;
      (f.material as THREE.MeshBasicMaterial).opacity = 0.09 + Math.sin(t * 0.3 + i) * 0.03;
    });
  });
  // Old wooden crosses between the headstone rows, some leaning.
  const crosses = useMemo(() => {
    const r = rng(808);
    const out: [number, number, number][] = [];
    const sx0 = g.x0 + 3.6, dx = (g.x1 - sx0) / 6, dz = (g.z1 - g.z0) / 4;
    for (let row = 0; row < 4; row++)
      for (let c = 0; c < 6; c++) if (r() < 0.7) out.push([sx0 + (c + 1) * dx - (r() * 0.3 + 0.15) * dx, g.z0 + (row + 0.5) * dz + (r() - 0.5) * 1.2, (r() - 0.5) * 0.4]);
    for (let k = 0; k < 6; k++) out.push([g.x0 + 0.6 + r() * 2.4, g.z0 + 4 + r() * (g.z1 - g.z0 - 5), (r() - 0.5) * 0.4]);
    return out;
  }, [g]);
  return (
    <group>
      {crosses.map(([x, z, lean], i) => (
        <group key={`c${i}`} position={[x, 0.04, z]} rotation={[0, 0.2, lean]}>
          <mesh position-y={0.32}>
            <boxGeometry args={[0.06, 0.64, 0.05]} />
            <meshStandardMaterial color="#5b4636" roughness={1} />
          </mesh>
          <mesh position-y={0.46}>
            <boxGeometry args={[0.3, 0.05, 0.05]} />
            <meshStandardMaterial color="#5b4636" roughness={1} />
          </mesh>
          <mesh position={[0, 0.02, 0.32]}>
            <boxGeometry args={[0.35, 0.04, 0.6]} />
            <meshStandardMaterial color="#7b6f55" roughness={1} />
          </mesh>
        </group>
      ))}
      {spots.map(([x, z], i) => (
        <group key={i} position={[x, 0.04, z]}>
          <mesh position-y={0.08}>
            <cylinderGeometry args={[0.035, 0.035, 0.16, 6]} />
            <meshStandardMaterial color="#f5f5f4" />
          </mesh>
          <mesh position-y={0.2}>
            <sphereGeometry args={[0.04, 6, 5]} />
            <meshBasicMaterial ref={(m) => void (m && (mats.current[i] = m))} color="#fbbf24" transparent toneMapped={false} />
          </mesh>
        </group>
      ))}
      {[0, 1, 2].map((i) => (
        <mesh key={`f${i}`} ref={(m) => void (m && (fog.current[i] = m))} position={[(g.x0 + g.x1) / 2, 0.25 + i * 0.12, g.z0 + (i + 0.5) * ((g.z1 - g.z0) / 3)]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[g.x1 - g.x0 - 2.5, (g.z1 - g.z0) / 3.4]} />
          <meshBasicMaterial color="#f1f5f9" transparent opacity={0.18} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Crows circling over the cemetery. */
function Crows() {
  const g = GRAVEYARD;
  const cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2;
  const refs = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    refs.current.forEach((b, i) => {
      if (!b) return;
      const a = t * (0.35 + i * 0.04) + i * 1.3;
      const r = 4 + (i % 3) * 1.5;
      b.position.set(cx + Math.cos(a) * r, 5 + Math.sin(t * 0.7 + i) * 0.6 + i * 0.25, cz + Math.sin(a) * r * 0.8);
      b.rotation.y = -a;
      const flap = Math.sin(t * 9 + i) * 0.5;
      (b.children[0] as THREE.Object3D).rotation.z = flap;
      (b.children[1] as THREE.Object3D).rotation.z = -flap;
    });
  });
  return (
    <group>
      {Array.from({ length: 7 }, (_, i) => (
        <group key={i} ref={(gr) => void (gr && (refs.current[i] = gr))}>
          <mesh position-x={0.16}>
            <boxGeometry args={[0.32, 0.015, 0.12]} />
            <meshBasicMaterial color="#111827" />
          </mesh>
          <mesh position-x={-0.16}>
            <boxGeometry args={[0.32, 0.015, 0.12]} />
            <meshBasicMaterial color="#111827" />
          </mesh>
          <mesh>
            <boxGeometry args={[0.07, 0.06, 0.22]} />
            <meshBasicMaterial color="#111827" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function SlumLife() {
  const g = GRAVEYARD;
  return (
    <group>
      <WasteGround />
      <JunkFence />
      <JunkCrane />
      <Wrecks />
      <Tyres
        spots={[
          [JUNK.x1 - 1.0, JUNK.z0 + 1.2, 5],
          [JUNK.x1 - 1.6, JUNK.z0 + 1.4, 3],
          [JUNK.x0 + 1.4, JUNK.z1 - 1.0, 4],
          [-30.2, SLUM.cross + 1.6, 3],
          [-6.0, S_GZ[1], 4],
        ]}
      />
      <BurntBlocks />
      <Camp />
      {/* Oil-drum fires in the quarters, where the lots meet. */}
      <Drum x={SW_GX[1]} z={S_GZ[1]} n={4} seed={1} />
      <Drum x={SE_GX[1]} z={S_GZ[0]} n={3} seed={3} />
      <Drum x={SE_GX[0]} z={N_GZ[1]} n={4} seed={5} />
      <Junk
        spots={[
          [SW_GX[0], S_GZ[0]],
          [SW_GX[2], S_GZ[1]],
          [SE_GX[2], S_GZ[1]],
          [SE_GX[1], N_GZ[0]],
          [SE_GX[2], N_GZ[1]],
        ]}
        seed={21}
      />
      <Graffiti x={SLUM.x - 1.7} z={S_GZ[1] + 1.6} rot={Math.PI / 2} text="RUGGED" color="#ef4444" />
      <Graffiti x={SLUM.x + 1.7} z={S_GZ[0] - 1.4} rot={-Math.PI / 2} text="NGMI" color="#a3e635" />
      <Graffiti x={SW_GX[1] + 0.2} z={SLUM.cross + 1.6} rot={0} text="-99%" color="#f472b6" />
      <Graffiti x={SE_GX[1]} z={SLUM.cross - 1.6} rot={Math.PI} text="WEN MOON?" color="#facc15" />
      <Graffiti x={SLUM.x + 1.7} z={N_GZ[0] - 1.3} rot={-Math.PI / 2} text="REKT" color="#38bdf8" />
      <Graffiti x={WASTE.x1 - 1.4} z={SLUM.cross - 1.6} rot={Math.PI} text="HODL :(" color="#fb923c" />
      <BrokenLamp x={SLUM.x - 1.5} z={-80} lean={0.12} />
      <BrokenLamp x={SLUM.x + 1.5} z={-95} lean={-0.08} />
      <BrokenLamp x={-36} z={SLUM.cross - 1.4} lean={0.2} />
      <BrokenLamp x={-52} z={SLUM.cross + 1.4} lean={-0.15} />
      {/* The cemetery. */}
      <CemeteryWalls />
      <Mausoleum x={g.x0 + 1.8} z={g.z0 + 1.6} />
      <DeadTree x={g.x0 + 0.4} z={g.z1 - 0.6} s={1.3} seed={1} />
      <DeadTree x={g.x1 - 0.2} z={g.z0 + 0.4} s={1.1} seed={2} />
      <DeadTree x={(g.x0 + g.x1) / 2 - 1.8} z={g.z0 - 0.2} s={1.2} seed={3} />
      <DeadTree x={-56} z={SLUM.cross + 9.9} s={1.0} seed={4} />
      <Vigil />
      <Crows />
    </group>
  );
}
