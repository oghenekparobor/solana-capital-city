"use client";
// The island city after the "Wallet City" design: grass island with earth banks on open water,
// a river crossed by flat and arched bridges, two-lane roads with markings and crosswalks,
// raised blocks of houses, shops and parks, a lake and a pond, street lamps and working
// traffic lights. District blocks get their lots and lanes here; their buildings live in City.
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Water } from "./Water";
import { Instances, isDrag, ObjInstances, type InstanceItem } from "./gltf";
import {
  ANNEX,
  DEPOT,
  SPACEPORT,
  TOWN,
  CITY_CENTRE,
  crossesRiver,
  CURB,
  SHIPYARD,
  SLUM,
  GATE_Z,
  gridBlocks,
  hillY,
  HW,
  inLake,
  inPond,
  inRiver,
  ISLAND,
  LAKE,
  lightState,
  LX,
  LZ,
  PLAZA_R,
  POND,
  RIVER,
  rng,
  SIGNALS,
  SQUARE,
  STOP,
  type GridBlock,
  type Light,
} from "./layout";
import { sim } from "./sim";

export const COL = {
  grass: "#9cc982",
  bank: "#c9bfae",
  asphalt: "#565c69",
  walk: "#dfdbd2",
  lawn: "#aed694",
  plaza: "#e9e4d9",
  yard: "#b4b6b4",
  water: "#4f9fcb",
  mark: "#f3efe4",
  deck: "#a3a8b1",
  rail: "#efece6",
  arch: "#d8613f",
  lane: "#9aa0aa",
};

const K = (n: string) => `/models/kaykit/${n}.obj`;
const C = (n: string) => `/models/commercial/${n}.glb`;
const HOUSES = ["A", "B", "C", "D", "E", "F", "G", "H"].map((c) => K(`building_${c}_withoutBase`));
const SHOPS = ["a", "b", "c", "d", "e", "f", "g", "h", "k", "l"].map((c) => C(`building-${c}`));
const TREE_L = "/models/suburban/tree_large.glb";
const TREE_S = "/models/suburban/tree_small.glb";
const STREETLIGHT = K("streetlight");
const TRAFFICLIGHT = K("trafficlight_A");
const BENCH = K("bench");
const BUSH = K("bush");


// ---------- merged static geometry ----------

class Builder {
  private parts: THREE.BufferGeometry[] = [];
  private c = new THREE.Color();
  /** An axis-aligned box from its centre and size. */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, color: string) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.translate(cx, cy, cz);
    this.paint(g, color);
    this.parts.push(g);
  }
  /** A slab from x0..x1, z0..z1 whose top is at y. */
  slab(x0: number, z0: number, x1: number, z1: number, top: number, h: number, color: string) {
    this.box((x0 + x1) / 2, top - h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0, color);
  }
  geo(g: THREE.BufferGeometry, color: string) {
    const n = g.index ? g.toNonIndexed() : g;
    this.paint(n, color);
    this.parts.push(n);
  }
  private paint(g: THREE.BufferGeometry, color: string) {
    this.c.set(color);
    const n = g.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([this.c.r, this.c.g, this.c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "color") g.deleteAttribute(k);
  }
  build() {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    return g;
  }
}

/** Rounded-rectangle island halves either side of the river, with the lake and pond cut out. */
function islandShapes() {
  const { x0, x1, z0, z1, r } = ISLAND;
  const west = new THREE.Shape();
  west.moveTo(RIVER.x0, z0);
  // Launchpad Alley's spaceport fills the north-west corner and runs into Meme Town's seaside town.
  const S = SPACEPORT, T = TOWN;
  west.lineTo(S.x1, z0);
  west.lineTo(S.x1, S.z0 + S.r);
  west.quadraticCurveTo(S.x1, S.z0, S.x1 - S.r, S.z0);
  west.lineTo(S.x0 + S.r, S.z0);
  west.quadraticCurveTo(S.x0, S.z0, S.x0, S.z0 + S.r);
  west.lineTo(T.x0, T.z1 - T.r);
  west.quadraticCurveTo(T.x0, T.z1, T.x0 + T.r, T.z1);
  west.lineTo(x0, T.z1);
  // DePIN Yards' logistics peninsula juts out of the west coast.
  const D = DEPOT;
  west.lineTo(x0, D.z0);
  west.lineTo(D.x0 + D.r, D.z0);
  west.quadraticCurveTo(D.x0, D.z0, D.x0, D.z0 + D.r);
  west.lineTo(D.x0, D.z1 - D.r);
  west.quadraticCurveTo(D.x0, D.z1, D.x0 + D.r, D.z1);
  west.lineTo(x0, D.z1);
  west.lineTo(x0, z1 - r);
  west.quadraticCurveTo(x0, z1, x0 + r, z1);
  west.lineTo(RIVER.x0, z1);
  west.closePath();
  const pond = new THREE.Path();
  pond.absarc(POND.x, POND.z, POND.r, 0, Math.PI * 2, true);
  west.holes.push(pond);
  const east = new THREE.Shape();
  east.moveTo(RIVER.x1, z0);
  east.lineTo(RIVER.x1, z1);
  east.lineTo(x1 - r, z1);
  east.quadraticCurveTo(x1, z1, x1, z1 - r);
  // AI Row's industrial peninsula juts out of the east coast.
  const A = ANNEX;
  east.lineTo(x1, A.z1);
  east.lineTo(A.x1 - A.r, A.z1);
  east.quadraticCurveTo(A.x1, A.z1, A.x1, A.z1 - A.r);
  east.lineTo(A.x1, A.z0 + A.r);
  east.quadraticCurveTo(A.x1, A.z0, A.x1 - A.r, A.z0);
  east.lineTo(x1, A.z0);
  east.lineTo(x1, z0 + r);
  east.quadraticCurveTo(x1, z0, x1 - r, z0);
  // A notch in the north coast for the shipyard's slipway.
  const sl = SHIPYARD.slip;
  east.lineTo(sl.x + 1.8, z0);
  east.lineTo(sl.x + 1.8, sl.z0);
  east.lineTo(sl.x - 1.8, sl.z0);
  east.lineTo(sl.x - 1.8, z0);
  east.closePath();
  const { x0: a, x1: b, z0: c, z1: d, r: lr } = LAKE;
  const lake = new THREE.Path();
  lake.moveTo(a + lr, c);
  lake.lineTo(b - lr, c);
  lake.quadraticCurveTo(b, c, b, c + lr);
  lake.lineTo(b, d - lr);
  lake.quadraticCurveTo(b, d, b - lr, d);
  lake.lineTo(a + lr, d);
  lake.quadraticCurveTo(a, d, a, d - lr);
  lake.lineTo(a, c + lr);
  lake.quadraticCurveTo(a, c, a + lr, c);
  east.holes.push(lake);
  // The shipyard's dry dock is dug into the island.
  const dd = SHIPYARD.basin;
  const dock = new THREE.Path();
  dock.moveTo(dd.x0, dd.z0);
  dock.lineTo(dd.x0, dd.z1);
  dock.lineTo(dd.x1, dd.z1);
  dock.lineTo(dd.x1, dd.z0);
  dock.lineTo(dd.x0, dd.z0);
  east.holes.push(dock);

  return [west, east];
}

function Island() {
  const geos = useMemo(
    () =>
      islandShapes().map((sh) => {
        const g = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false, curveSegments: 28 });
        // Shape (x, z) lies flat with its depth going down: the top face is at y = 0.
        g.rotateX(Math.PI / 2);
        return g;
      }),
    [],
  );
  const water = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => water.current?.color.setHSL(0.56, 0.54, 0.55 + Math.sin(clock.elapsedTime * 0.7) * 0.01));
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.55} receiveShadow>
        <planeGeometry args={[1400, 1400]} />
        <meshStandardMaterial ref={water} color={COL.water} roughness={0.18} metalness={0.05} />
      </mesh>
      {geos.map((g, i) => (
        // Grass on top, earth banks on the sides.
        <mesh key={i} geometry={g} receiveShadow>
          <meshStandardMaterial attach="material-0" color={COL.grass} roughness={0.95} />
          <meshStandardMaterial attach="material-1" color={COL.bank} roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/** Roads, kerbs, blocks, lots, lanes, the plaza and the bridges, merged into one mesh. */
function useCityGeometry() {
  return useMemo(() => {
    const B = new Builder();
    const xMin = LX[0] - HW, xMax = LX[LX.length - 1] + HW, zMin = LZ[0] - HW, zMax = LZ[LZ.length - 1] + HW;
    for (const z of LZ) {
      if (crossesRiver(z)) B.slab(xMin, z - HW, xMax, z + HW, 0.04, 0.04, COL.asphalt);
      else {
        // Ends at the river: only the gate bridges cross it.
        B.slab(xMin, z - HW, LX[2] + HW, z + HW, 0.04, 0.04, COL.asphalt);
        B.slab(LX[3] - HW, z - HW, xMax, z + HW, 0.04, 0.04, COL.asphalt);
      }
    }
    for (const x of LX) B.slab(x - HW, zMin, x + HW, zMax, 0.041, 0.04, COL.asphalt);
    for (const b of gridBlocks()) block(B, b);
    // Bridges: the two arched gates over the river, and the arched lake road.
    for (const z of GATE_Z) bridge(B, "x", z, RIVER.x0 - 0.5, RIVER.x1 + 0.5, true);
    bridge(B, "z", LX[4], LAKE.z0 - 0.3, LAKE.z1 + 0.3, true);
    return B.build();
  }, []);
}

function block(B: Builder, b: GridBlock) {
  const { x0, z0, x1, z1 } = b;
  const ring = 0.95;
  const walkRing = () => {
    B.slab(x0, z0, x1, z0 + ring, CURB, CURB, COL.walk);
    B.slab(x0, z1 - ring, x1, z1, CURB, CURB, COL.walk);
    B.slab(x0, z0 + ring, x0 + ring, z1 - ring, CURB, CURB, COL.walk);
    B.slab(x1 - ring, z0 + ring, x1, z1 - ring, CURB, CURB, COL.walk);
  };
  switch (b.kind) {
    case "river":
    case "lake":
      return;
    case "pond":
      walkRing();
      return;
    case "square": {
      B.slab(x0, z0, x1, z1, CURB, CURB, COL.walk);
      const inset = 1.15;
      B.slab(x0 + inset, z0 + inset, x1 - inset, z1 - inset, CURB + 0.01, 0.01, COL.lawn);
      // Spokes to the four roads and the paved circle.
      B.slab(SQUARE[0] - 0.9, z0, SQUARE[0] + 0.9, z1, CURB + 0.02, 0.02, COL.plaza);
      B.slab(x0, SQUARE[1] - 0.9, x1, SQUARE[1] + 0.9, CURB + 0.021, 0.02, COL.plaza);
      const disc = new THREE.CylinderGeometry(PLAZA_R + 1.5, PLAZA_R + 1.5, 0.03, 64);
      disc.translate(SQUARE[0], CURB + 0.03, SQUARE[1]);
      B.geo(disc, COL.plaza);
      const road = new THREE.RingGeometry(PLAZA_R - 0.5, PLAZA_R + 0.5, 64);
      road.rotateX(-Math.PI / 2);
      road.translate(SQUARE[0], CURB + 0.05, SQUARE[1]);
      B.geo(road, "#7d828c");
      return;
    }
    case "district":
      B.slab(x0, z0, x1, z1, CURB, CURB, COL.walk);
      B.slab(x0 + 1.15, z0 + 1.15, x1 - 1.15, z1 - 1.15, CURB + 0.02, 0.02, COL.plaza);
      return;
    case "residential":
      B.slab(x0, z0, x1, z1, CURB, CURB, COL.walk);
      B.slab(x0 + 1.15, z0 + 1.15, x1 - 1.15, z1 - 1.15, CURB + 0.02, 0.02, COL.lawn);
      return;
    case "shipyard": {
      // Concrete yard round the dry dock.
      const d = SHIPYARD.basin;
      B.slab(x0, z0, x1, d.z0, CURB, CURB, COL.yard);
      B.slab(x0, d.z1, x1, z1, CURB, CURB, COL.yard);
      B.slab(x0, d.z0, d.x0, d.z1, CURB, CURB, COL.yard);
      B.slab(d.x1, d.z0, x1, d.z1, CURB, CURB, COL.yard);
      return;
    }
    case "hills":
      // Stake Hill's rolling hills are drawn over this (StakeHill.tsx).
      B.slab(x0, z0, x1, z1, CURB, CURB, COL.grass);
      return;
    case "commercial":
      B.slab(x0, z0, x1, z1, CURB, CURB, COL.walk);
      B.slab(x0 + 1.15, z0 + 1.15, x1 - 1.15, z1 - 1.15, CURB + 0.02, 0.02, COL.plaza);
      return;
  }
}

/** A deck with railings and piers; an arched bridge adds two red arches with hangers. */
function bridge(B: Builder, axis: "x" | "z", c: number, a: number, b: number, arch: boolean) {
  const len = b - a, mid = (a + b) / 2;
  // u runs along the road, v across it.
  const box = (lu: number, h: number, lv: number, u: number, y: number, v: number, color: string) =>
    axis === "x" ? B.box(u, y, c + v, lu, h, lv, color) : B.box(c + v, y, u, lv, h, lu, color);
  box(len, 0.42, 3.1, mid, -0.21, 0, COL.deck);
  for (const side of [-1.45, 1.45]) {
    box(len, 0.07, 0.1, mid, 0.42, side, COL.rail);
    for (let u = a + 0.3; u <= b - 0.29; u += 0.9) box(0.07, 0.38, 0.07, u, 0.2, side, COL.rail);
  }
  const piers = Math.max(1, Math.round(len / 4) - 1);
  for (let k = 1; k <= piers; k++) box(0.6, 1.2, 2.6, a + (len * k) / (piers + 1), -0.95, 0, COL.deck);
  if (!arch) return;
  const H = 2.6;
  for (const side of [-1.6, 1.6]) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) {
      const t = k / 24, u = a + 0.3 + (len - 0.6) * t, y = Math.sin(Math.PI * t) * H + 0.05;
      pts.push(axis === "x" ? new THREE.Vector3(u, y, c + side) : new THREE.Vector3(c + side, y, u));
    }
    B.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.11, 8, false), COL.arch);
    for (let k = 2; k <= 22; k += 2) {
      const t = k / 24, u = a + 0.3 + (len - 0.6) * t, h = Math.sin(Math.PI * t) * H;
      box(0.04, h, 0.04, u, h / 2 + 0.05, side, COL.arch);
    }
  }
  for (let k = 4; k <= 20; k += 4) {
    const t = k / 24, u = a + 0.3 + (len - 0.6) * t, h = Math.sin(Math.PI * t) * H + 0.05;
    box(0.08, 0.08, 3.2, u, h, 0, COL.arch);
  }
}

/** Lane dashes between intersections and zebra crossings at every traffic light. */
function Markings() {
  const { dashes, zebra } = useMemo(() => {
    const dashes: [number, number, boolean][] = [];
    const run = (lines: number[], cross: number[], alongX: boolean) => {
      for (const c of lines)
        for (let k = 0; k < cross.length - 1; k++)
          if (!(alongX && cross[k] === LX[2] && !crossesRiver(c)))
            for (let t = cross[k] + STOP + 0.35; t + 0.35 <= cross[k + 1] - STOP; t += 1.15) dashes.push(alongX ? [t, c, true] : [c, t, false]);
    };
    run(LZ, LX, true);
    run(LX, LZ, false);
    const zebra: [number, number, boolean][] = [];
    for (const s of SIGNALS)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = s.x + dx * 14, nz = s.z + dz * 14;
        if (nx < LX[0] || nx > LX[LX.length - 1] || nz < LZ[0] || nz > LZ[LZ.length - 1]) continue;
        // No crossing on the arm towards the river where the road ends at the bank.
        if (dz === 0 && !crossesRiver(s.z) && ((s.x === LX[2] && dx > 0) || (s.x === LX[3] && dx < 0))) continue;
        for (let v = -0.95; v <= 0.96; v += 0.38) zebra.push([s.x + dx * 1.95 + -dz * v, s.z + dz * 1.95 + dx * v, dx !== 0]);
      }
    return { dashes, zebra };
  }, []);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const zebraRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    place(dashRef.current, dashes, 0.046);
    place(zebraRef.current, zebra, 0.047);
  }, [dashes, zebra]);
  return (
    <group>
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashes.length]} receiveShadow>
        <boxGeometry args={[0.6, 0.012, 0.09]} />
        <meshStandardMaterial color={COL.mark} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={zebraRef} args={[undefined, undefined, zebra.length]} receiveShadow>
        {/* Bars run along the road, side by side across it. */}
        <boxGeometry args={[0.75, 0.012, 0.2]} />
        <meshStandardMaterial color={COL.mark} roughness={0.9} />
      </instancedMesh>
    </group>
  );
}

function place(mesh: THREE.InstancedMesh | null, list: [number, number, boolean][], y: number) {
  {
    if (!mesh) return;
    const o = new THREE.Object3D();
    list.forEach(([x, z, alongX], i) => {
      o.position.set(x, y, z);
      o.rotation.set(0, alongX ? 0 : Math.PI / 2, 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- traffic lights ----------

const LIGHT_COL: Record<Light, THREE.Color> = { g: new THREE.Color("#33d17a"), y: new THREE.Color("#ffc23d"), r: new THREE.Color("#ff4a3d") };

/** A pole at each corner of every signalled crossing, with a lamp showing its road's light. */
function TrafficLights() {
  const poles = useMemo(() => {
    const out: { x: number; z: number; y: number; rot: number; axis: "x" | "z"; sig: (typeof SIGNALS)[number] }[] = [];
    for (const sig of SIGNALS)
      for (const [sx, sz, axis] of [[1, 1, "z"], [-1, -1, "z"], [1, -1, "x"], [-1, 1, "x"]] as const) {
        const x = sig.x + sx * 1.55, z = sig.z + sz * 1.55;
        if (x < LX[0] || x > LX[LX.length - 1] || z < LZ[0] || z > LZ[LZ.length - 1]) continue;
        // No light for traffic that would come off the river where the road ends at the bank.
        if (axis === "x" && !crossesRiver(sig.z) && ((sig.x === LX[2] && sx > 0) || (sig.x === LX[3] && sx < 0))) continue;
        out.push({ x, z, rot: Math.atan2(-sx, -sz), axis, sig, y: inRiver(x, 1) || inLake(x, z, 0.5) ? 0 : CURB });
      }
    return out;
  }, []);
  const items = useMemo<InstanceItem[]>(() => poles.map((p) => ({ x: p.x, z: p.z, y: p.y, rot: p.rot, foot: 0.5, h: 1.7 })), [poles]);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const last = useRef<string[]>([]);
  useLayoutEffect(() => {
    const m = lamps.current;
    if (!m) return;
    const o = new THREE.Object3D();
    poles.forEach((p, i) => {
      o.position.set(p.x, p.y + 1.86, p.z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, LIGHT_COL.r);
    });
    m.instanceMatrix.needsUpdate = true;
    last.current = [];
  }, [poles]);
  useFrame(() => {
    const m = lamps.current;
    if (!m) return;
    let changed = false;
    poles.forEach((p, i) => {
      const st = lightState(p.sig, p.axis, sim.clock);
      if (last.current[i] === st) return;
      last.current[i] = st;
      m.setColorAt(i, LIGHT_COL[st]);
      changed = true;
    });
    if (changed && m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <Suspense fallback={null}>
        <ObjInstances url={TRAFFICLIGHT} items={items} />
      </Suspense>
      <instancedMesh ref={lamps} args={[undefined, undefined, poles.length]}>
        <sphereGeometry args={[0.13, 12, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ---------- scenery ----------

function useScenery() {
  return useMemo(() => {
    const R = rng(11);
    const by: Record<string, InstanceItem[]> = {};
    const kay: Record<string, InstanceItem[]> = {};
    const add = (u: string, it: InstanceItem) => (by[u] ??= []).push(it);
    const addK = (u: string, it: InstanceItem) => (kay[u] ??= []).push(it);
    const pick = <T,>(l: T[]) => l[Math.floor(R() * l.length)];
    const tree = (x: number, z: number, y = 0) => {
      const big = R() < 0.6;
      add(big ? TREE_L : TREE_S, { x, z, y, foot: big ? 1.2 : 0.9, h: (big ? 2.3 : 1.5) * (0.85 + R() * 0.4), rot: R() * 6.28 });
    };
    /** Rotation that turns a lot's front towards the nearest street. */
    const outward = (c: number, r: number, n: number) => {
      const opts: [number, number][] = [];
      if (c === 0) opts.push([-1, 0]);
      if (c === n - 1) opts.push([1, 0]);
      if (r === 0) opts.push([0, -1]);
      if (r === n - 1) opts.push([0, 1]);
      const o = opts.length ? pick(opts) : pick<[number, number]>([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      return Math.atan2(o[0], o[1]);
    };
    const lamps: InstanceItem[] = [];
    for (const b of gridBlocks()) {
      const { x0, z0, x1, z1 } = b;
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (b.kind === "river") continue;
      // Street lamps on the kerb, one per side.
      if (b.kind !== "lake")
        for (const [x, z, nx, nz] of [
          [x0 + w * 0.3, z0 + 0.18, 0, -1],
          [x0 + w * 0.7, z1 - 0.18, 0, 1],
          [x0 + 0.18, z0 + d * 0.7, -1, 0],
          [x1 - 0.18, z0 + d * 0.3, 1, 0],
        ])
          lamps.push({ x, z, y: CURB, rot: Math.atan2(nx, nz), foot: 0.6, h: 1.9 });
      const inset = 1.15, ix0 = x0 + inset, iz0 = z0 + inset, iw = w - 2 * inset;
      if (b.kind === "residential" || b.kind === "commercial") {
        const n = 3, ls = iw / n;
        for (let c = 0; c < n; c++)
          for (let r = 0; r < n; r++) {
            const x = ix0 + ls * (c + 0.5), z = iz0 + ls * (r + 0.5);
            if (b.kind === "residential") {
              if ((c === 1 && r === 1) || R() < 0.18) {
                tree(x + (R() - 0.5), z + (R() - 0.5), CURB);
                addK(BUSH, { x: x + 0.9, z: z - 0.8, y: CURB + 0.02, foot: 0.8, rot: R() * 6 });
              } else addK(pick(HOUSES), { x, z, y: CURB + 0.02, foot: 2.6, rot: outward(c, r, n) });
            } else if (c === 1 && r === 1) {
              tree(x - 0.7, z, CURB);
              tree(x + 0.7, z + 0.4, CURB);
              addK(BENCH, { x, z: z - 0.9, y: CURB + 0.02, foot: 0.9 });
            } else add(pick(SHOPS), { x, z, y: CURB + 0.02, foot: 2.9, rot: outward(c, r, n) });
          }
      } else if (b.kind === "district") {
        // The district billboard stands in the middle (Harbour.tsx); a bench and bushes at its feet.
        addK(BENCH, { x: cx + 0.9, z: cz - 0.9, y: (hillY(cx + 0.9, cz - 0.9) ?? CURB) + 0.02, foot: 0.9, rot: -Math.PI / 4 });
      } else if (b.kind === "lake") {
        for (let k = 0; k < 26; k++) {
          const x = x0 + 0.8 + R() * (w - 1.6), z = z0 + 0.8 + R() * (d - 1.6);
          if (!inLake(x, z, 1.0) && Math.abs(x - LX[4]) > 2) tree(x, z);
        }
        if (b.i === 3) for (let k = 0; k < 3; k++) addK(BENCH, { x: x0 + 2 + k * 3.6, z: LAKE.z0 - 0.7, foot: 0.9, rot: Math.PI });
      } else if (b.kind === "pond") {
        for (let k = 0; k < 22; k++) {
          const x = x0 + 1.6 + R() * (w - 3.2), z = z0 + 1.6 + R() * (d - 3.2);
          if (!inPond(x, z, 1.1)) tree(x, z);
        }
        for (let a = 0; a < 4; a++) {
          const ang = (a * Math.PI) / 2 + 0.4;
          addK(BENCH, { x: POND.x + Math.cos(ang) * (POND.r + 0.8), z: POND.z + Math.sin(ang) * (POND.r + 0.8), foot: 0.9, rot: -ang + Math.PI / 2 });
        }
      } else if (b.kind === "square") {
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
          for (let k = 0; k < 2; k++) tree(cx + sx * (3.9 + R() * 1.0), cz + sz * (3.9 + R() * 1.0), CURB);
      }
    }
    // The island's green edge beyond the outer roads, and along the river banks.
    const edge = 1.2;
    for (let k = 0; k < 140; k++) {
      const x = ISLAND.x0 + edge + R() * (ISLAND.x1 - ISLAND.x0 - 2 * edge);
      const z = ISLAND.z0 + edge + R() * (ISLAND.z1 - ISLAND.z0 - 2 * edge);
      const outer = x < LX[0] - HW - 0.6 || x > LX[LX.length - 1] + HW + 0.6 || z < LZ[0] - HW - 0.6 || z > LZ[LZ.length - 1] + HW + 0.6;
      const corner = (x < ISLAND.x0 + 4 || x > ISLAND.x1 - 4) && (z < ISLAND.z0 + 4 || z > ISLAND.z1 - 4);
      // Keep the causeway road to the Slum clear.
      const causeway = (Math.abs(x - SLUM.x) < 2.2 || Math.abs(x - SHIPYARD.slip.x) < 3.2) && z < LZ[0];
      // Stake Hill's coast is wooded by StakeHill.tsx.
      // Keep the roads out to AI Row's peninsula clear.
      const annexRoad =
        (x > LX[LX.length - 1] && (Math.abs(z - LZ[2]) < 2 || Math.abs(z - LZ[3]) < 2)) ||
        (x < LX[0] && (Math.abs(z - LZ[3]) < 2 || Math.abs(z - LZ[4]) < 2)) ||
        // DePIN Yards' peninsula plots reach onto the west edge.
        (x < LX[0] - HW && z > DEPOT.z0 - 1 && z < DEPOT.z1 + 1) ||
        // ...and so do Meme Town's.
        (x < LX[0] && z > TOWN.z0 - 1 && z < TOWN.z1 + 1) ||
        // ...and the airport apron on the north edge.
        (x < SPACEPORT.x1 && z < LZ[0] - HW - 1);
      if (outer && !corner && !causeway && !annexRoad && !inRiver(x, 1) && hillY(x, z) === null) tree(x, z);
    }
    return { by, kay, lamps };
  }, []);
}

function Plane() {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const a = clock.elapsedTime * 0.1;
    g.position.set(CITY_CENTRE[0] + Math.cos(a) * 48, 16 + Math.sin(a * 2) * 0.6, CITY_CENTRE[1] + Math.sin(a) * 40);
    g.rotation.set(0, -a, 0.25);
  });
  return (
    <group ref={ref}>
      <mesh castShadow>
        <boxGeometry args={[0.3, 0.3, 1.8]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh castShadow>
        <boxGeometry args={[2.2, 0.06, 0.45]} />
        <meshStandardMaterial color="#2f7de1" />
      </mesh>
      <mesh position={[0, 0.25, -0.8]}>
        <boxGeometry args={[0.06, 0.4, 0.3]} />
        <meshStandardMaterial color="#2f7de1" />
      </mesh>
    </group>
  );
}

/** Exchange Square: a fountain basin inside the plaza's ring road. */
function Fountain() {
  return (
    <group position={[SQUARE[0], CURB + 0.05, SQUARE[1]]}>
      <mesh position-y={0.06} receiveShadow castShadow>
        <cylinderGeometry args={[PLAZA_R - 0.75, PLAZA_R - 0.65, 0.14, 48]} />
        <meshStandardMaterial color="#d6cfbf" />
      </mesh>
      <mesh position-y={0.135}>
        <cylinderGeometry args={[PLAZA_R - 0.95, PLAZA_R - 0.95, 0.02, 48]} />
        <meshStandardMaterial color="#5aa9d6" roughness={0.15} />
      </mesh>
    </group>
  );
}

export function Ground({ onDistrict, districtAt }: { onDistrict: (id: string) => void; districtAt: (x: number, z: number) => string | null }) {
  const geo = useCityGeometry();
  return (
    <group>
      <Island />
      <mesh
        geometry={geo}
        receiveShadow
        castShadow
        onClick={(e) => {
          if (isDrag(e)) return;
          const id = districtAt(e.point.x, e.point.z);
          if (id) {
            e.stopPropagation();
            onDistrict(id);
          }
        }}
      >
        <meshStandardMaterial vertexColors roughness={0.9} />
      </mesh>
      <Markings />
      <Fountain />
      <Water />
      <Plane />
    </group>
  );
}

export function Scenery() {
  const { by, kay, lamps } = useScenery();
  return (
    <group>
      {Object.entries(by).map(([u, items]) => (
        <Suspense key={u} fallback={null}>
          <Instances url={u} items={items} />
        </Suspense>
      ))}
      {Object.entries(kay).map(([u, items]) => (
        <Suspense key={u} fallback={null}>
          <ObjInstances url={u} items={items} />
        </Suspense>
      ))}
      <Suspense fallback={null}>
        <ObjInstances url={STREETLIGHT} items={lamps} shadows={false} />
      </Suspense>
      <TrafficLights />
    </group>
  );
}
