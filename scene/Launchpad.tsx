"use client";
// Launchpad Alley. On the block, each big project is a rocket on its launch pad, its height set by
// market cap and its logo on the side; the narrow lanes between the pads are an alley of string
// lights and neon signs, with a countdown board in the middle. On the spaceport to the north-west:
// an airport with a runway and an airliner that flies a circuit round the city, a launch complex
// whose rocket really launches, a rocket garden (one small rocket per smaller project, hover and
// click like any building) and a fenced military base with a helicopter, tanks, jets and a radar.
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { hoverHandlers } from "./AIRow";
import { CHARS, pick } from "./assets";
import { landmarkHeight, type CapRange, type SceneBuilding } from "./City";
import { Driving, Lattice } from "./DepinYard";
import { useNormalized } from "./gltf";
import { CURB, HW, LOT_INSET, LX, LZ, SLOTS, SPACEPORT } from "./layout";
import { useLogos } from "./logo";
import type { Spot } from "./sim";

const OLIVE = "#5b6b3f";
const OLIVE_DARK = "#434f2e";
const ROCKET_BANDS = ["#ef4444", "#3b82f6", "#f59e0b", "#10b981", "#a855f7", "#ec4899", "#0ea5e9"];
const NEON = ["#f472b6", "#22d3ee", "#a3e635", "#facc15", "#c084fc", "#fb923c"];
const CAR_BODY = /^body (?!black|white|beige)/;

// ---------- shared pieces ----------

/**
 * The spaceport's big rocket launches once for each token that graduates from a launchpad (the
 * live feed's "graduated" event). A launch runs SEQ seconds from the graduation: a short countdown,
 * ignition, liftoff, then a new rocket is rolled out onto the pad. Graduations that land mid-launch
 * wait their turn, one at a time. The alley's countdown board follows the same launch.
 */
const SEQ = 31;
const IGNITION = 5;
const LIFTOFF = 7.5;
export interface Graduation {
  /** Arrival time (any increasing number: a new value means a new graduation). */
  at: number;
  name: string;
}
const launches = { start: -Infinity, name: "", queue: [] as string[], lastAt: 0 };
/** Seconds into the current launch at scene time t, or null when the pad is idle. */
function launchT(t: number): number | null {
  if (t - launches.start >= SEQ && launches.queue.length) {
    launches.name = launches.queue.shift()!;
    launches.start = t;
  }
  const T = t - launches.start;
  return T >= 0 && T < SEQ ? T : null;
}
/** Feeds graduations from the live feed into the launch schedule. */
function useGraduations(grad: Graduation | null | undefined) {
  useEffect(() => {
    if (!grad || grad.at === launches.lastAt) return;
    launches.lastAt = grad.at;
    // Keep at most one waiting: a burst of graduations is one more launch, not a long backlog.
    launches.queue = [grad.name];
  }, [grad]);
}

/** A logo plate turned toward the city view (the camera looks from the south-east). */
function LogoPlate({ tex, w }: { tex: THREE.Texture; w: number }) {
  return (
    <mesh rotation-y={Math.PI / 4}>
      <planeGeometry args={[w, w]} />
      <meshBasicMaterial map={tex} transparent alphaTest={0.05} toneMapped={false} />
    </mesh>
  );
}

/** Text drawn on a canvas, as a texture; redraw with the returned function. */
function useCanvasText(w: number, h: number) {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const draw = (text: string, color: string, bg = "#0b1020", size = h * 0.62) => {
      const g = c.getContext("2d")!;
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.font = `800 ${size}px ui-sans-serif, system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = color;
      g.shadowBlur = h * 0.18;
      g.fillStyle = color;
      g.fillText(text, w / 2, h / 2 + h * 0.04);
      tex.needsUpdate = true;
    };
    return { tex, draw };
  }, [w, h]);
}

/** A rocket: engine, fins, a body one unit tall (scaled in y), and a nose that rides on top. */
function Rocket({
  r,
  band,
  body,
  top,
  logo,
  flame,
}: {
  r: number;
  band: string;
  body: React.RefObject<THREE.Group | null>;
  top: React.RefObject<THREE.Group | null>;
  logo?: THREE.Texture;
  flame?: React.RefObject<THREE.Group | null>;
}) {
  return (
    <group>
      <mesh position-y={r * 0.35}>
        <cylinderGeometry args={[r * 0.55, r * 0.75, r * 0.7, 14]} />
        <meshStandardMaterial color="#374151" metalness={0.3} roughness={0.5} />
      </mesh>
      {[0, 1, 2, 3].map((k) => (
        <group key={k} rotation-y={(k * Math.PI) / 2 + Math.PI / 4} position-y={r * 1.3}>
          <mesh position-x={r * 1.05}>
            <boxGeometry args={[r * 0.9, r * 1.4, r * 0.08]} />
            <meshStandardMaterial color={band} />
          </mesh>
        </group>
      ))}
      <group ref={body} position-y={r * 0.7}>
        <mesh position-y={0.5} castShadow>
          <cylinderGeometry args={[r, r, 1, 18]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
      </group>
      <group ref={top}>
        <mesh position-y={-r * 0.5}>
          <cylinderGeometry args={[r * 1.01, r * 1.01, r * 0.5, 18]} />
          <meshStandardMaterial color={band} />
        </mesh>
        <mesh position-y={r * 1.3} castShadow>
          <coneGeometry args={[r, r * 2.6, 18]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
        <mesh position-y={r * 2.4}>
          <coneGeometry args={[r * 0.42, r * 0.5, 12]} />
          <meshStandardMaterial color={band} />
        </mesh>
        {logo && (
          <group position={[r * 0.74, -r * 2.2, r * 0.74]}>
            <LogoPlate tex={logo} w={r * 1.75} />
          </group>
        )}
      </group>
      {flame && (
        <group ref={flame} visible={false}>
          <mesh position-y={-r * 1.2} rotation-x={Math.PI}>
            <coneGeometry args={[r * 0.7, r * 3.2, 12]} />
            <meshBasicMaterial color="#fbbf24" transparent opacity={0.9} toneMapped={false} />
          </mesh>
          <mesh position-y={-r * 0.8} rotation-x={Math.PI}>
            <coneGeometry args={[r * 0.4, r * 1.8, 12]} />
            <meshBasicMaterial color="#fff7ed" toneMapped={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

// ---------- the district's landmarks: rockets on their pads ----------

const PAD = 2.2;

export function LaunchRocket({ b, spot, capRange, onPick }: { b: SceneBuilding; spot: Spot; capRange: CapRange; onPick: (coinId: string) => void }) {
  const body = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const tower = useRef<THREE.Group>(null);
  const puffs = useRef<THREE.Mesh[]>([]);
  const live = useRef(b.marketCap);
  live.current = b.marketCap;
  const tex = useLogos([b.image]).get(b.image ?? "");
  const band = pick(ROCKET_BANDS, b.coinId);
  const R = 0.36;
  useFrame(({ clock }, dt) => {
    const g = body.current;
    if (!g) return;
    const want = Math.max(0.5, landmarkHeight(live.current, capRange) - R * 3.3 - 0.12);
    g.scale.y += (want - g.scale.y) * (1 - Math.exp(-dt * 6));
    const h = R * 0.7 + g.scale.y;
    if (top.current) top.current.position.y = h;
    if (tower.current) tower.current.scale.y = h + 0.4;
    // Venting vapour drifts off the pad.
    const t = clock.elapsedTime + spot.x;
    puffs.current.forEach((p, i) => {
      if (!p) return;
      const f = (t * 0.35 + i / 3) % 1;
      p.position.set(0.3 + f * 0.6, 0.25 + f * 0.9, 0.3 + f * 0.4);
      p.scale.setScalar(0.15 + f * 0.35);
      (p.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - f);
    });
  });
  return (
    <group position={[spot.x, spot.y + 0.02, spot.z]} {...hoverHandlers(b, onPick)}>
      <mesh position-y={0.06} receiveShadow>
        <boxGeometry args={[PAD, 0.12, PAD]} />
        <meshStandardMaterial color="#9ca3af" roughness={1} />
      </mesh>
      <mesh position-y={0.125}>
        <boxGeometry args={[0.7, 0.01, PAD]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      {/* Yellow-black hazard edge. */}
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} rotation-y={(k * Math.PI) / 2} position={[Math.sin((k * Math.PI) / 2) * (PAD / 2 - 0.05), 0.126, Math.cos((k * Math.PI) / 2) * (PAD / 2 - 0.05)]}>
          <boxGeometry args={[PAD, 0.01, 0.1]} />
          <meshStandardMaterial color="#facc15" />
        </mesh>
      ))}
      <group ref={tower} position={[-0.72, 0.12, -0.72]} scale={[0.38, 3, 0.38]}>
        <Lattice />
      </group>
      <group position-y={0.12}>
        <Rocket r={R} band={band} body={body} top={top} logo={tex} />
      </group>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => void (m && (puffs.current[i] = m))}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshStandardMaterial color="#f1f5f9" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

// ---------- the alley ----------

const LP = SLOTS.find((s) => s.theme === "lp")!;
const LS = (LP.X1 - LP.X - 2 * LOT_INSET) / 3;
/** The lanes between the pads: two running north-south, two east-west. */
const LANES = [1, 2].map((k) => LP.X + LOT_INSET + LS * k);
const LANES_Z = [1, 2].map((k) => LP.Y + LOT_INSET + LS * k);

function Alley() {
  const cx = (LP.X + LP.X1) / 2, cz = (LP.Y + LP.Y1) / 2;
  // Strings of party lights down each lane, zigzagging between the pads.
  const bulbs = useMemo(() => {
    const out: { p: [number, number, number]; c: string }[] = [];
    const a = LP.Y + LOT_INSET + 0.2, b = LP.Y1 - LOT_INSET - 0.2;
    let n = 0;
    for (const x of LANES)
      for (let z = a; z <= b; z += 0.22, n++) {
        const f = ((z - a) / 1.55) % 1;
        out.push({ p: [x + (f < 0.5 ? f : 1 - f) * 0.9 - 0.22, 1.75 - Math.sin(f * Math.PI) * 0.25, z], c: NEON[n % NEON.length] });
      }
    for (const z of LANES_Z)
      for (let x = LP.X + LOT_INSET + 0.2; x <= LP.X1 - LOT_INSET - 0.2; x += 0.22, n++) {
        const f = ((x - LP.X) / 1.55) % 1;
        out.push({ p: [x, 1.85 - Math.sin(f * Math.PI) * 0.25, z + (f < 0.5 ? f : 1 - f) * 0.9 - 0.22], c: NEON[n % NEON.length] });
      }
    return out;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    bulbs.forEach((bb, i) => {
      o.position.set(bb.p[0], CURB + bb.p[1], bb.p[2]);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(bb.c));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [bulbs]);
  // The lights chase along the strings.
  const c = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m?.instanceColor) return;
    const t = Math.floor(clock.elapsedTime * 8);
    bulbs.forEach((bb, i) => m.setColorAt(i, (i + t) % 7 === 0 ? c.set("#ffffff") : c.set(bb.c)));
    m.instanceColor.needsUpdate = true;
  });
  const signs = ["LFG", "WAGMI", "GM", "MOON", "PUMP", "DEGEN", "LAUNCH", "HODL"];
  const entrances = useMemo(() => {
    const out: [number, number][] = [];
    for (const x of LANES) out.push([x, LP.Y + 0.55], [x, LP.Y1 - 0.55]);
    for (const z of LANES_Z) out.push([LP.X + 0.55, z], [LP.X1 - 0.55, z]);
    return out;
  }, []);
  return (
    <group>
      <mesh position={[cx, CURB + 0.02, cz]} receiveShadow>
        <boxGeometry args={[LP.X1 - LP.X - 0.6, 0.01, LP.Y1 - LP.Y - 0.6]} />
        <meshStandardMaterial color="#3f4350" roughness={1} />
      </mesh>
      {/* Poles holding the light strings at the lane ends. */}
      {entrances.map(([x, z], i) => (
        <mesh key={i} position={[x, CURB + 1.0, z]}>
          <cylinderGeometry args={[0.04, 0.05, 2.0, 6]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      ))}
      <instancedMesh ref={ref} args={[undefined, undefined, bulbs.length]} frustumCulled={false}>
        <sphereGeometry args={[0.055, 8, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {entrances.map(([x, z], i) => (
        <NeonSign key={`s${i}`} x={x} z={z} text={signs[i % signs.length]} color={NEON[i % NEON.length]} />
      ))}
      <Countdown x={cx} z={cz} />
      <FoodCarts />
    </group>
  );
}

function NeonSign({ x, z, text, color }: { x: number; z: number; text: string; color: string }) {
  const { tex, draw } = useCanvasText(256, 96);
  useLayoutEffect(() => draw(text, color), [draw, text, color]);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    // A bad neon tube now and then.
    if (mat.current) mat.current.opacity = Math.sin(clock.elapsedTime * 13 + x * 3) > 0.96 ? 0.35 : 1;
  });
  return (
    <group position={[x, CURB + 2.15, z]} rotation-y={Math.PI / 4}>
      <mesh>
        <planeGeometry args={[1.1, 0.42]} />
        <meshBasicMaterial ref={mat} map={tex} transparent toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** The countdown board in the middle of the alley, counting down to the spaceport's next launch. */
function Countdown({ x, z }: { x: number; z: number }) {
  const { tex, draw } = useCanvasText(512, 160);
  const last = useRef("");
  useFrame(({ clock }) => {
    const T = launchT(clock.elapsedTime);
    const name = launches.name.toUpperCase().slice(0, 14);
    const [text, color] =
      T == null ? ["STANDBY", "#94a3b8"]
      : T < IGNITION ? [`T-00:${String(Math.ceil(IGNITION - T)).padStart(2, "0")}`, "#fbbf24"]
      : T < LIFTOFF ? ["IGNITION", "#fb923c"]
      : T < LIFTOFF + 5 ? ["LIFTOFF!", "#4ade80"]
      : [name || "GRADUATED", "#f472b6"];
    if (text !== last.current) {
      last.current = text;
      draw(text, color, "#0b1020", text.length > 9 ? Math.max(44, Math.floor(880 / text.length)) : 100);
    }
  });
  return (
    <group position={[x, CURB, z]}>
      <mesh position-y={0.06}>
        <cylinderGeometry args={[1.2, 1.2, 0.08, 24]} />
        <meshStandardMaterial color="#4b5563" />
      </mesh>
      <mesh position-y={1.1}>
        <boxGeometry args={[0.12, 2.2, 0.12]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      <group position-y={2.55} rotation-y={Math.PI / 4}>
        <mesh>
          <boxGeometry args={[2.1, 0.72, 0.08]} />
          <meshStandardMaterial color="#111827" />
        </mesh>
        <mesh position-z={0.045}>
          <planeGeometry args={[1.95, 0.6]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
        <mesh position-z={-0.045} rotation-y={Math.PI}>
          <planeGeometry args={[1.95, 0.6]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** Street-food carts with striped canopies round the plaza. */
function FoodCarts() {
  const cx = (LP.X + LP.X1) / 2, cz = (LP.Y + LP.Y1) / 2;
  const carts: [number, number, string][] = [
    [cx - 1.0, cz + 1.0, "#ef4444"],
    [cx + 1.0, cz - 1.0, "#3b82f6"],
    [cx + 1.05, cz + 1.0, "#f59e0b"],
  ];
  return (
    <group>
      {carts.map(([x, z, c], i) => (
        <group key={i} position={[x, CURB, z]} rotation-y={Math.PI / 4}>
          <mesh position-y={0.3}>
            <boxGeometry args={[0.6, 0.4, 0.35]} />
            <meshStandardMaterial color="#e5e7eb" />
          </mesh>
          <mesh position-y={0.85}>
            <boxGeometry args={[0.75, 0.04, 0.5]} />
            <meshStandardMaterial color={c} />
          </mesh>
          {[-0.33, 0.33].map((dx) => (
            <mesh key={dx} position={[dx, 0.6, 0]}>
              <boxGeometry args={[0.03, 0.5, 0.03]} />
              <meshStandardMaterial color="#6b7280" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

// ---------- the spaceport ----------

const S = SPACEPORT;
const RWY = { x0: S.x0 + 2.2, x1: S.x1 - 1.6, z: S.runwayZ, w: 2.4 };
const TAXI_Z = RWY.z + 3.4;
/** Airport apron and terminal, partly on the island's old north edge. */
const APRON = { x0: -41, x1: S.x1 - 0.8, z0: TAXI_Z + 0.9, z1: LZ[0] - HW - 1.6 };
/** Rocket launch complex and rocket garden. */
const ROCKETS = { x0: -50.5, x1: -42.6, z0: TAXI_Z + 0.9, z1: -33.2 };
/** The military base. */
const BASE = { x0: S.x0 + 1.2, x1: -51.6, z0: TAXI_Z + 0.9, z1: -33.2 };

function Airfield() {
  const dashes = useMemo(() => {
    const out: number[] = [];
    for (let x = RWY.x0 + 3; x < RWY.x1 - 3; x += 1.6) out.push(x);
    return out;
  }, []);
  const lights = useMemo(() => {
    const out: [number, number][] = [];
    for (let x = RWY.x0; x <= RWY.x1; x += 1.2) out.push([x, RWY.z - RWY.w / 2 - 0.1], [x, RWY.z + RWY.w / 2 + 0.1]);
    return out;
  }, []);
  const lref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = lref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    lights.forEach(([x, z], i) => {
      o.position.set(x, 0.09, z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [lights]);
  return (
    <group>
      {/* Runway, threshold bars, centreline and edge lights. */}
      <mesh position={[(RWY.x0 + RWY.x1) / 2, 0.03, RWY.z]} receiveShadow>
        <boxGeometry args={[RWY.x1 - RWY.x0, 0.06, RWY.w]} />
        <meshStandardMaterial color="#3f434d" roughness={0.95} />
      </mesh>
      {dashes.map((x) => (
        <mesh key={x} position={[x, 0.065, RWY.z]}>
          <boxGeometry args={[0.8, 0.01, 0.08]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      ))}
      {[RWY.x0 + 0.9, RWY.x1 - 0.9].flatMap((x) =>
        Array.from({ length: 6 }, (_, k) => (
          <mesh key={`${x}-${k}`} position={[x, 0.065, RWY.z - 0.9 + k * 0.36]}>
            <boxGeometry args={[1.1, 0.01, 0.14]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
        )),
      )}
      <instancedMesh ref={lref} args={[undefined, undefined, lights.length]} frustumCulled={false}>
        <sphereGeometry args={[0.06, 6, 5]} />
        <meshBasicMaterial color="#fde68a" toneMapped={false} />
      </instancedMesh>
      {/* Taxiway with links to both runway ends. */}
      <mesh position={[(RWY.x0 + RWY.x1) / 2, 0.025, TAXI_Z]} receiveShadow>
        <boxGeometry args={[RWY.x1 - RWY.x0 - 1, 0.05, 1.2]} />
        <meshStandardMaterial color="#50555f" roughness={0.95} />
      </mesh>
      {[RWY.x0 + 1.4, RWY.x1 - 1.4, (RWY.x0 + RWY.x1) / 2].map((x) => (
        <mesh key={x} position={[x, 0.025, (RWY.z + TAXI_Z) / 2]}>
          <boxGeometry args={[1.2, 0.05, TAXI_Z - RWY.z]} />
          <meshStandardMaterial color="#50555f" roughness={0.95} />
        </mesh>
      ))}
      <mesh position={[(RWY.x0 + RWY.x1) / 2, 0.052, TAXI_Z]}>
        <boxGeometry args={[RWY.x1 - RWY.x0 - 1, 0.005, 0.05]} />
        <meshStandardMaterial color="#facc15" />
      </mesh>
    </group>
  );
}

/** A small airliner, nose along +z. */
function Airliner({ livery = "#2563eb" }: { livery?: string }) {
  return (
    <group>
      <mesh rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.24, 0.22, 3.0, 14]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position-z={1.5} scale={[1, 1, 1.6]}>
        <sphereGeometry args={[0.24, 14, 10]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position-z={-1.55} rotation-x={-Math.PI / 2} scale={[1, 1, 0.8]}>
        <coneGeometry args={[0.22, 0.6, 14]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      {/* Cheat line and windows. */}
      <mesh position={[0, 0.05, 0]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.245, 0.225, 2.6, 14, 1, true, Math.PI * 0.35, Math.PI * 0.3]} />
        <meshStandardMaterial color={livery} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -0.02, 0.15]} castShadow>
        <boxGeometry args={[3.4, 0.05, 0.7]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
      {[-0.8, 0.8].map((x) => (
        <mesh key={x} position={[x, -0.2, 0.35]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.1, 0.1, 0.45, 10]} />
          <meshStandardMaterial color="#94a3b8" />
        </mesh>
      ))}
      <mesh position={[0, 0.42, -1.35]}>
        <boxGeometry args={[0.05, 0.62, 0.5]} />
        <meshStandardMaterial color={livery} />
      </mesh>
      <mesh position={[0, 0.12, -1.45]}>
        <boxGeometry args={[1.2, 0.04, 0.32]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
    </group>
  );
}

/** A fighter jet, nose along +z. */
function Jet({ color = "#6b7280" }: { color?: string }) {
  return (
    <group>
      <mesh rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.1, 0.13, 1.4, 10]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position-z={0.95} rotation-x={Math.PI / 2}>
        <coneGeometry args={[0.1, 0.5, 10]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, 0.1, 0.45]} scale={[1, 0.8, 2]}>
        <sphereGeometry args={[0.08, 10, 8]} />
        <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.2} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.38, 0, -0.15]} rotation-y={-s * 0.5}>
          <boxGeometry args={[0.7, 0.03, 0.45]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`t${s}`} position={[s * 0.12, 0.2, -0.6]} rotation-z={s * 0.3}>
          <boxGeometry args={[0.03, 0.35, 0.3]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </group>
  );
}

/** The airliner's circuit: takeoff west, a loop round the city, landing from the west, taxi back. */
function Circuit() {
  const curve = useMemo(() => {
    const y = 0.32, z = RWY.z;
    return new THREE.CatmullRomCurve3(
      [
        [RWY.x1 - 2, y, z],
        [-45, y, z],
        [RWY.x0 - 1, 2.2, z],
        [-78, 6, z + 4],
        [-86, 11, -10],
        [-62, 14, 44],
        [0, 16, 60],
        [58, 16, 34],
        [70, 15, -28],
        [30, 13, -72],
        [-30, 10, -74],
        [-72, 6, -66],
        [-86, 3.2, z],
        [RWY.x0 - 6, 1.2, z],
        [RWY.x0 + 2, y, z],
        [-40, y, z],
        [RWY.x1 - 2, y, z],
      ].map(([a, b, c]) => new THREE.Vector3(a, b, c)),
      false,
      "centripetal",
    );
  }, []);
  const len = useMemo(() => curve.getLength(), [curve]);
  const ref = useRef<THREE.Group>(null);
  const st = useRef({ u: 0, wait: 3, bank: 0 });
  const p = useMemo(() => new THREE.Vector3(), []);
  const tan = useMemo(() => new THREE.Vector3(), []);
  const prev = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const s = st.current;
    if (s.wait > 0) s.wait -= dt;
    else {
      curve.getPointAt(s.u, p);
      // Slow on the ground, quicker once airborne.
      const v = p.y < 0.6 ? 2.2 + s.u * 4 : 7;
      s.u += (v * dt) / len;
      if (s.u >= 1) {
        s.u = 0;
        s.wait = 4;
      }
    }
    curve.getPointAt(Math.min(s.u, 0.9999), p);
    curve.getTangentAt(Math.min(s.u, 0.9999), tan);
    g.position.copy(p);
    g.lookAt(p.x + tan.x, p.y + tan.y, p.z + tan.z);
    const turn = prev.x * tan.z - prev.z * tan.x;
    s.bank += (THREE.MathUtils.clamp(turn * 60, -0.6, 0.6) - s.bank) * 0.05;
    g.rotateZ(p.y > 1 ? s.bank : 0);
    prev.copy(tan);
  });
  return (
    <group ref={ref}>
      <Airliner livery="#7c3aed" />
    </group>
  );
}

/** A pair of fighters flying a fast loop high over the city. */
function FlyBy() {
  const refs = useRef<THREE.Group[]>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.09;
    refs.current.forEach((g, i) => {
      if (!g) return;
      const a = t - i * 0.03;
      const x = Math.cos(a) * 62, z = Math.sin(a) * 50 - 6;
      g.position.set(x + i * 1.2, 20 + i * 0.4, z);
      g.lookAt(Math.cos(a + 0.01) * 62 + i * 1.2, 20 + i * 0.4, Math.sin(a + 0.01) * 50 - 6);
      g.rotateZ(-0.5);
    });
  });
  return (
    <group>
      {[0, 1].map((i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))} scale={1.2}>
          <Jet color="#64748b" />
        </group>
      ))}
    </group>
  );
}

function Terminal() {
  const tx0 = APRON.x0 + 0.6, tx1 = APRON.x1 - 3.0, tz = APRON.z1 - 0.9;
  const cab = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => cab.current && (cab.current.emissiveIntensity = Math.sin(clock.elapsedTime * 2.5) > 0.6 ? 2.5 : 0.2));
  const stands = [APRON.x0 + 3.0, APRON.x0 + 7.4];
  return (
    <group>
      <mesh position={[(APRON.x0 + APRON.x1) / 2, 0.05, (APRON.z0 + APRON.z1) / 2]} receiveShadow>
        <boxGeometry args={[APRON.x1 - APRON.x0, 0.1, APRON.z1 - APRON.z0]} />
        <meshStandardMaterial color="#a3a8b0" roughness={1} />
      </mesh>
      {/* Terminal: glass hall with a white roof. */}
      <mesh position={[(tx0 + tx1) / 2, 0.7, tz]} castShadow>
        <boxGeometry args={[tx1 - tx0, 1.2, 1.5]} />
        <meshStandardMaterial color="#7dd3fc" metalness={0.2} roughness={0.15} transparent opacity={0.85} />
      </mesh>
      <mesh position={[(tx0 + tx1) / 2, 1.35, tz]} castShadow>
        <boxGeometry args={[tx1 - tx0 + 0.4, 0.12, 1.9]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      {/* Parked airliners at their stands, with jet bridges. */}
      {stands.map((x, i) => {
        // Parked nose-in to the terminal, a jet bridge from the terminal to the front door.
        const pz = APRON.z0 + 3.0, door = pz + 1.0, front = tz - 0.75;
        return (
          <group key={x}>
            <group position={[x, 0.42, pz]}>
              <Airliner livery={i ? "#ef4444" : "#10b981"} />
            </group>
            <mesh position={[x - 0.42, 0.62, (door + front) / 2]}>
              <boxGeometry args={[0.3, 0.3, front - door]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>
          </group>
        );
      })}
      {/* Control tower. */}
      <group position={[APRON.x1 - 1.4, 0.1, tz - 0.4]}>
        <mesh position-y={1.9} castShadow>
          <cylinderGeometry args={[0.22, 0.32, 3.8, 12]} />
          <meshStandardMaterial color="#e5e7eb" />
        </mesh>
        <mesh position-y={4.05}>
          <cylinderGeometry args={[0.62, 0.42, 0.55, 12]} />
          <meshStandardMaterial color="#38bdf8" metalness={0.3} roughness={0.1} />
        </mesh>
        <mesh position-y={4.42}>
          <cylinderGeometry args={[0.68, 0.68, 0.12, 12]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
        <mesh position-y={4.75}>
          <sphereGeometry args={[0.08, 8, 6]} />
          <meshStandardMaterial ref={cab} color="#ef4444" emissive="#ef4444" emissiveIntensity={2} />
        </mesh>
      </group>
      {/* Terminal access road from the city's north-west corner. */}
      <mesh position={[LX[0], 0.02, (LZ[0] - HW + tz + 0.75) / 2]}>
        <boxGeometry args={[2.4, 0.04, LZ[0] - HW - tz - 0.75]} />
        <meshStandardMaterial color="#565c69" roughness={0.95} />
      </mesh>
    </group>
  );
}

/** The launch complex: a big pad with a gantry, and a rocket that launches every cycle. */
function LaunchComplex() {
  const px = (ROCKETS.x0 + ROCKETS.x1) / 2, pz = ROCKETS.z0 + 3.4;
  const body = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const flame = useRef<THREE.Group>(null);
  const rocket = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const R = 0.62, H = 6.2, N = 60;
  const puffs = useMemo(() => Array.from({ length: N }, () => ({ x: 0, y: -10, z: 0, s: 0, age: 9 })), []);
  const next = useRef(0);
  const o = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    if (body.current) body.current.scale.y = H;
    if (top.current) top.current.position.y = R * 0.7 + H;
  }, []);
  useFrame(({ clock }, dt) => {
    // Idle on the pad (no launch running) behaves like the moment before the countdown.
    const t = launchT(clock.elapsedTime) ?? -1;
    const g = rocket.current;
    if (!g) return;
    // Rolled back out after the last flight: grows up out of the pad.
    const lit = t > IGNITION && t < SEQ - 6;
    const flying = t > LIFTOFF;
    const climb = flying ? Math.min(400, 0.5 * 2.6 * (t - LIFTOFF) ** 2) : 0;
    g.position.y = 0.2 + climb;
    g.visible = climb < 380 && !(t > SEQ - 6 && t < SEQ - 3);
    const roll = t > SEQ - 3 ? (t - (SEQ - 3)) / 3 : 1;
    g.scale.setScalar(t > SEQ - 3 ? roll : 1);
    if (t > SEQ - 3) g.position.y = 0.2;
    if (flame.current) {
      flame.current.visible = lit && climb < 380;
      flame.current.scale.set(1, 0.8 + Math.random() * 0.5 + (flying ? 0.6 : 0), 1);
    }
    // The access arm swings away before ignition.
    if (arm.current) arm.current.rotation.y += ((t > IGNITION - 3 && t < SEQ - 3 ? -1.4 : 0) - arm.current.rotation.y) * 0.05;
    // Smoke: billowing from the pad at ignition, then a trail behind the rocket.
    if (lit && climb < 300) {
      const k = flying ? 2 : 3;
      for (let j = 0; j < k; j++) {
        const pf = puffs[next.current++ % N];
        pf.x = px + (Math.random() - 0.5) * (flying ? 0.3 : 1.5);
        pf.z = pz + (Math.random() - 0.5) * (flying ? 0.3 : 1.5);
        pf.y = flying ? g.position.y - 0.4 : 0.4;
        pf.s = flying ? 0.5 : 0.8;
        pf.age = 0;
      }
    }
    const m = smoke.current;
    if (!m) return;
    puffs.forEach((pf, i) => {
      pf.age += dt;
      const f = Math.min(1, pf.age / 4);
      o.position.set(pf.x + (pf.y < 1.5 ? (pf.x - px) * f * 2 : 0), pf.y + f * 0.6, pf.z + (pf.y < 1.5 ? (pf.z - pz) * f * 2 : 0));
      o.scale.setScalar(pf.age > 4 ? 0 : pf.s * (1 + f * 2.5) * (1 - f * 0.6));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh position={[px, 0.1, pz]} receiveShadow>
        <boxGeometry args={[5.2, 0.2, 5.2]} />
        <meshStandardMaterial color="#9ca3af" roughness={1} />
      </mesh>
      <mesh position={[px, 0.21, pz]}>
        <boxGeometry args={[1.4, 0.02, 5.2]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      {/* Gantry with its swinging access arm. */}
      <group position={[px - 1.6, 0.2, pz - 1.0]} scale={[0.7, 7.6, 0.7]}>
        <Lattice />
      </group>
      <group ref={arm} position={[px - 1.6, 5.6, pz - 1.0]}>
        <mesh position-x={0.65} rotation-y={-0.55}>
          <boxGeometry args={[1.4, 0.18, 0.3]} />
          <meshStandardMaterial color="#9ca3af" />
        </mesh>
      </group>
      {/* Water tower and lightning masts. */}
      {[
        [px + 2.2, pz - 2.2],
        [px + 2.2, pz + 2.2],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 4.0, z]}>
          <cylinderGeometry args={[0.05, 0.08, 8, 6]} />
          <meshStandardMaterial color="#e5e7eb" />
        </mesh>
      ))}
      <group ref={rocket} position={[px, 0.2, pz]}>
        <Rocket r={R} band="#ef4444" body={body} top={top} flame={flame} />
      </group>
      <instancedMesh ref={smoke} args={[undefined, undefined, N]} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshStandardMaterial color="#e5e7eb" transparent opacity={0.75} depthWrite={false} roughness={1} />
      </instancedMesh>
    </group>
  );
}

/** One small rocket per smaller Launchpad Alley project, with its logo. */
function RocketGarden({ projects, onPick }: { projects: SceneBuilding[]; onPick?: (id: string) => void }) {
  const tex = useLogos(projects.map((p) => p.image));
  const slots = useMemo(() => {
    const out: [number, number][] = [];
    const z0 = ROCKETS.z0 + 7.0;
    for (let z = z0; z < ROCKETS.z1 - 0.6; z += 1.45) for (let x = ROCKETS.x0 + 0.9; x < ROCKETS.x1 - 0.4; x += 1.4) out.push([x, z]);
    return out;
  }, []);
  return (
    <group>
      <mesh position={[(ROCKETS.x0 + ROCKETS.x1) / 2, 0.05, (ROCKETS.z0 + ROCKETS.z1) / 2]} receiveShadow>
        <boxGeometry args={[ROCKETS.x1 - ROCKETS.x0, 0.1, ROCKETS.z1 - ROCKETS.z0]} />
        <meshStandardMaterial color="#b9b5ab" roughness={1} />
      </mesh>
      {projects.slice(0, slots.length).map((b, i) => (
        <MiniRocket key={b.coinId} b={b} at={slots[i]} h={1.1 + 1.3 * (1 - i / Math.max(1, projects.length))} tex={b.image ? tex.get(b.image) : undefined} onPick={onPick} />
      ))}
    </group>
  );
}

function MiniRocket({ b, at, h, tex, onPick }: { b: SceneBuilding; at: [number, number]; h: number; tex?: THREE.Texture; onPick?: (id: string) => void }) {
  const body = useRef<THREE.Group>(null);
  const top = useRef<THREE.Group>(null);
  const R = 0.2;
  useLayoutEffect(() => {
    if (body.current) body.current.scale.y = h;
    if (top.current) top.current.position.y = R * 0.7 + h;
  }, [h]);
  return (
    <group position={[at[0], 0.1, at[1]]} {...hoverHandlers(b, onPick ?? (() => {}))}>
      <mesh position-y={0.04}>
        <cylinderGeometry args={[0.42, 0.46, 0.08, 16]} />
        <meshStandardMaterial color="#6b7280" />
      </mesh>
      <Rocket r={R} band={pick(ROCKET_BANDS, b.coinId)} body={body} top={top} logo={tex} />
    </group>
  );
}

// ---------- the military base ----------

function Fence({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const sides: [number, number, number, number][] = [
    [(x0 + x1) / 2, z0, x1 - x0, 0],
    [(x0 + x1) / 2, z1, x1 - x0, 0],
    [x0, (z0 + z1) / 2, 0, z1 - z0],
    [x1, (z0 + z1) / 2, 0, z1 - z0],
  ];
  return (
    <group>
      {sides.map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.42, z]}>
          <boxGeometry args={[w || 0.03, 0.6, d || 0.03]} />
          <meshStandardMaterial color="#94a3b8" transparent opacity={0.5} />
        </mesh>
      ))}
      {sides.map(([x, z, w, d], i) => (
        <mesh key={`w${i}`} position={[x, 0.76, z]}>
          <boxGeometry args={[w || 0.05, 0.05, d || 0.05]} />
          <meshStandardMaterial color="#475569" />
        </mesh>
      ))}
    </group>
  );
}

function Watchtower({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0.1, z]}>
      {[
        [-0.25, -0.25],
        [0.25, -0.25],
        [-0.25, 0.25],
        [0.25, 0.25],
      ].map(([dx, dz], i) => (
        <mesh key={i} position={[dx, 0.8, dz]}>
          <boxGeometry args={[0.06, 1.6, 0.06]} />
          <meshStandardMaterial color="#57534e" />
        </mesh>
      ))}
      <mesh position-y={1.8}>
        <boxGeometry args={[0.75, 0.45, 0.75]} />
        <meshStandardMaterial color={OLIVE} />
      </mesh>
      <mesh position-y={2.15}>
        <coneGeometry args={[0.6, 0.3, 4]} />
        <meshStandardMaterial color={OLIVE_DARK} />
      </mesh>
    </group>
  );
}

function Tank({ turret }: { turret?: React.RefObject<THREE.Group | null> }) {
  return (
    <group>
      <mesh position-y={0.2} castShadow>
        <boxGeometry args={[0.75, 0.22, 1.25]} />
        <meshStandardMaterial color={OLIVE} />
      </mesh>
      {[-0.42, 0.42].map((x) => (
        <mesh key={x} position={[x, 0.13, 0]}>
          <boxGeometry args={[0.18, 0.24, 1.35]} />
          <meshStandardMaterial color="#292524" />
        </mesh>
      ))}
      <group ref={turret} position-y={0.38}>
        <mesh castShadow>
          <boxGeometry args={[0.5, 0.18, 0.55]} />
          <meshStandardMaterial color={OLIVE_DARK} />
        </mesh>
        <mesh position={[0, 0.02, 0.62]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.035, 0.04, 0.8, 8]} />
          <meshStandardMaterial color="#292524" />
        </mesh>
      </group>
    </group>
  );
}

function Helicopter({ rotor }: { rotor: React.RefObject<THREE.Group | null> }) {
  return (
    <group>
      <mesh position-y={0.35} scale={[0.75, 0.7, 1.2]} castShadow>
        <sphereGeometry args={[0.38, 14, 10]} />
        <meshStandardMaterial color={OLIVE} />
      </mesh>
      <mesh position={[0, 0.45, 0.25]} scale={[0.6, 0.5, 0.6]}>
        <sphereGeometry args={[0.32, 12, 8]} />
        <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.45, -0.9]}>
        <boxGeometry args={[0.1, 0.1, 1.1]} />
        <meshStandardMaterial color={OLIVE} />
      </mesh>
      <mesh position={[0.07, 0.55, -1.42]}>
        <boxGeometry args={[0.02, 0.35, 0.08]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      {[-0.22, 0.22].map((x) => (
        <mesh key={x} position={[x, 0.03, 0]}>
          <boxGeometry args={[0.04, 0.04, 0.9]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      ))}
      <group ref={rotor} position-y={0.72}>
        {[0, 1].map((k) => (
          <mesh key={k} rotation-y={(k * Math.PI) / 2}>
            <boxGeometry args={[2.0, 0.02, 0.09]} />
            <meshStandardMaterial color="#1f2937" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Soldiers drilling on the parade ground: a squad marching up and down. */
function Squad({ x, z }: { x: number; z: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current) return;
    const f = (clock.elapsedTime * 0.06) % 2, u = f < 1 ? f : 2 - f;
    g.current.position.set(x, 0.1 + Math.abs(Math.sin(clock.elapsedTime * 7)) * 0.02, z - 1.6 + u * 3.2);
    g.current.rotation.y = f < 1 ? 0 : Math.PI;
  });
  return (
    <group ref={g}>
      <Suspense fallback={null}>
        {Array.from({ length: 6 }, (_, k) => (
          <Soldier key={k} url={CHARS[(k * 3) % CHARS.length]} x={(k % 3) * 0.32 - 0.32} z={Math.floor(k / 3) * 0.35} />
        ))}
      </Suspense>
    </group>
  );
}
function Soldier({ url, x, z }: { url: string; x: number; z: number }) {
  const { obj, size } = useNormalized(url);
  const o = useMemo(() => {
    const c = obj.clone(true);
    c.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color: OLIVE, roughness: 0.9 });
    });
    return c;
  }, [obj]);
  return <primitive object={o} position={[x, 0, z]} scale={0.42 / size.y} />;
}

function MilitaryBase() {
  const B = BASE;
  const cx = (B.x0 + B.x1) / 2;
  const heli = useRef<THREE.Group>(null);
  const rotor = useRef<THREE.Group>(null);
  const radar = useRef<THREE.Group>(null);
  const tank = useRef<THREE.Group>(null);
  const turret = useRef<THREE.Group>(null);
  const flag = useRef<THREE.Mesh>(null);
  const pad: [number, number] = [B.x0 + 2.2, B.z0 + 2.2];
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (rotor.current) rotor.current.rotation.y += dt * 18;
    if (radar.current) radar.current.rotation.y += dt * 0.9;
    if (flag.current) flag.current.rotation.y = Math.sin(t * 2) * 0.15;
    // Helicopter: sits on the pad, lifts, circles the base, comes back down.
    const c = t % 32;
    const h = heli.current;
    if (h) {
      if (c < 8) h.position.set(pad[0], 0.12, pad[1]);
      else if (c < 11) h.position.set(pad[0], 0.12 + (c - 8) * 1.4, pad[1]);
      else if (c < 29) {
        // A loop out over the base that starts and ends above the pad.
        const a = ((c - 11) / 18) * Math.PI * 2;
        h.position.set(pad[0] + 5 - 5 * Math.cos(a), 4.3 + Math.sin(a * 2) * 0.4, pad[1] + 5 * Math.sin(a));
        h.rotation.y = a;
      } else h.position.set(pad[0], 0.12 + (32 - c) * 1.4, pad[1]);
      if (c < 8 || c > 29) h.rotation.y = 0;
    }
    // A tank on exercise, back and forth with its turret sweeping.
    if (tank.current) {
      const f = (t * 0.05) % 2, u = f < 1 ? f : 2 - f;
      tank.current.position.set(B.x1 - 1.6, 0.1, B.z0 + 5 + u * (B.z1 - B.z0 - 7));
      tank.current.rotation.y = f < 1 ? 0 : Math.PI;
    }
    if (turret.current) turret.current.rotation.y = Math.sin(t * 0.5) * 1.2;
  });
  const hx = (B.x0 + B.x1) / 2 + 1.2;
  return (
    <group>
      <mesh position={[(B.x0 + B.x1) / 2, 0.05, (B.z0 + B.z1) / 2]} receiveShadow>
        <boxGeometry args={[B.x1 - B.x0, 0.1, B.z1 - B.z0]} />
        <meshStandardMaterial color="#8a8f6a" roughness={1} />
      </mesh>
      <Fence x0={B.x0} x1={B.x1} z0={B.z0} z1={B.z1} />
      <Watchtower x={B.x1 - 0.4} z={B.z1 - 0.4} />
      <Watchtower x={B.x0 + 0.4} z={B.z1 - 0.4} />
      <Watchtower x={B.x1 - 0.4} z={B.z0 + 0.4} />
      {/* Helipad. */}
      <mesh position={[pad[0], 0.11, pad[1]]}>
        <cylinderGeometry args={[1.2, 1.2, 0.02, 24]} />
        <meshStandardMaterial color="#374151" />
      </mesh>
      <mesh position={[pad[0], 0.125, pad[1]]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.85, 0.98, 24]} />
        <meshStandardMaterial color="#facc15" />
      </mesh>
      <group ref={heli}>
        <Helicopter rotor={rotor} />
      </group>
      {/* Hangar with jets in front. */}
      <group position={[hx, 0.1, B.z0 + 2.4]}>
        <mesh rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[1.5, 1.5, 3.6, 18, 1, false, 0, Math.PI]} />
          <meshStandardMaterial color="#6b7280" side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.7, -1.5]}>
          <boxGeometry args={[0.02, 1.4, 0.02]} />
          <meshStandardMaterial color="#6b7280" />
        </mesh>
      </group>
      {[-1.1, 1.1].map((dx, i) => (
        <group key={dx} position={[hx + dx, 0.25, B.z0 + 5.0]} rotation-y={Math.PI + (i ? -0.15 : 0.15)}>
          <Jet color="#6b7280" />
        </group>
      ))}
      {/* Barracks. */}
      {[0, 1, 2].map((k) => (
        <group key={k} position={[B.x0 + 1.8 + k * 0.01, 0.1, B.z1 - 1.6 - k * 1.5]}>
          <mesh position-y={0.35} castShadow>
            <boxGeometry args={[2.6, 0.7, 1.0]} />
            <meshStandardMaterial color={OLIVE} />
          </mesh>
          <mesh position-y={0.76}>
            <boxGeometry args={[2.75, 0.1, 1.15]} />
            <meshStandardMaterial color={OLIVE_DARK} />
          </mesh>
        </group>
      ))}
      {/* Radar. */}
      <group position={[B.x0 + 1.4, 0.1, B.z0 + 5.6]}>
        <mesh position-y={0.8}>
          <cylinderGeometry args={[0.1, 0.18, 1.6, 8]} />
          <meshStandardMaterial color="#d6d3d1" />
        </mesh>
        <group ref={radar} position-y={1.75}>
          <mesh rotation-x={-0.4}>
            <boxGeometry args={[1.5, 0.5, 0.06]} />
            <meshStandardMaterial color="#e5e7eb" />
          </mesh>
        </group>
      </group>
      {/* Parade ground with a flag and a drilling squad. */}
      <mesh position={[cx + 0.8, 0.11, B.z1 - 3.2]}>
        <boxGeometry args={[3.2, 0.02, 4.4]} />
        <meshStandardMaterial color="#c8b98f" />
      </mesh>
      <group position={[cx + 2.6, 0.1, B.z1 - 5.0]}>
        <mesh position-y={1.2}>
          <cylinderGeometry args={[0.025, 0.03, 2.4, 6]} />
          <meshStandardMaterial color="#e5e7eb" />
        </mesh>
        <mesh ref={flag} position={[0.3, 2.15, 0]}>
          <boxGeometry args={[0.6, 0.36, 0.01]} />
          <meshStandardMaterial color="#166534" side={THREE.DoubleSide} />
        </mesh>
      </group>
      <Squad x={cx + 0.8} z={B.z1 - 3.2} />
      <group ref={tank}>
        <Tank turret={turret} />
      </group>
      {[0, 1].map((k) => (
        <group key={`p${k}`} position={[B.x1 - 3.4 + k * 1.0, 0.1, B.z1 - 1.3]}>
          <Tank />
        </group>
      ))}
      <Suspense fallback={null}>
        <Driving
          url="/models/rgs/suv.glb"
          path={[
            [B.x0 + 0.8, B.z1 - 0.8],
            [B.x1 - 2.6, B.z1 - 0.8],
            [B.x1 - 2.6, B.z0 + 0.8],
            [B.x0 + 4.0, B.z0 + 0.8],
          ]}
          offset={0}
          foot={1.0}
          livery={OLIVE}
          paint={CAR_BODY}
          speed={1.5}
        />
      </Suspense>
    </group>
  );
}

export function Launchpad({ buildings = [], onProject, graduation }: { buildings?: SceneBuilding[]; onProject?: (coinId: string) => void; graduation?: Graduation | null }) {
  useGraduations(graduation);
  const garden = useMemo(
    () => buildings.filter((b) => b.district === "launchpad-alley" && !b.landmark).sort((a, b) => b.marketCap - a.marketCap),
    [buildings],
  );
  return (
    <group>
      <Alley />
      <Airfield />
      <Terminal />
      <Circuit />
      <FlyBy />
      <LaunchComplex />
      <RocketGarden projects={garden} onPick={onProject} />
      <MilitaryBase />
    </group>
  );
}
