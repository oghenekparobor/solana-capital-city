"use client";
// The flow layer for the chosen window (Now / Today / This week):
// - each district's ground tinted green (net buying) or red (net selling);
// - a ribbon of moving dashes on each district's road to Exchange Square;
// - arcs over the top-3 rotation pairs;
// - a dashed ribbon on the bridge for stablecoins entering or leaving (city gates);
// - a gold column at Exchange Square for the stablecoins held there.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useLevel } from "./sim";
import { CURB, deckY, polyline, ribbonPath, route, sample, SLOTS, SQUARE, type Polyline } from "./layout";

export interface FlowLayer {
  net: Record<string, number>;
  rotations: { from: string; to: string; usd: number }[];
  gateNet: number | null;
  reservePct: number | null;
}

const GREEN = "#22c55e";
const RED = "#ef4444";

export function Flows({ flow, slotOf, show }: { flow: FlowLayer; slotOf: Record<string, number>; show: { trades: boolean; rotation: boolean; gates: boolean } }) {
  const max = useMemo(() => Math.max(1, ...Object.values(flow.net).map((v) => Math.abs(v))), [flow.net]);
  // Arcs read from above; at street level they would only cover the movers.
  const level = useLevel();
  return (
    <group>
      {show.trades &&
        Object.entries(slotOf).map(([id, s]) => {
          const v = flow.net[id] ?? 0;
          const k = Math.min(1, Math.abs(v) / max);
          if (k < 0.03) return null;
          return (
            <group key={id}>
              <Tint slot={s} color={v >= 0 ? GREEN : RED} strength={k} />
              <Ribbon pl={polyline(v >= 0 ? [...ribbonPath(SLOTS[s])].reverse() : ribbonPath(SLOTS[s]))} color={v >= 0 ? GREEN : RED} width={0.12 + 0.28 * k} speed={1.2 + k} />
            </group>
          );
        })}
      {show.rotation &&
        level < 2 &&
        flow.rotations.map((r, i) => {
          const a = slotOf[r.from], b = slotOf[r.to];
          if (a == null || b == null) return null;
          const top = flow.rotations[0]?.usd || 1;
          return <Arc key={`${r.from}-${r.to}`} a={SLOTS[a]} b={SLOTS[b]} weight={Math.max(0.3, r.usd / top)} rank={i} />;
        })}
      {show.gates && flow.gateNet != null && Math.abs(flow.gateNet) > 0 && (
        <Ribbon
          pl={polyline(route(flow.gateNet > 0 ? "in" : "out"))}
          color={flow.gateNet > 0 ? "#f8fafc" : "#fca5a5"}
          width={0.3}
          speed={2}
        />
      )}
      {flow.reservePct != null && <GoldColumn pct={flow.reservePct} />}
    </group>
  );
}

function Tint({ slot, color, strength }: { slot: number; color: string; strength: number }) {
  const s = SLOTS[slot];
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (m) (m.material as THREE.MeshBasicMaterial).opacity = (0.1 + 0.22 * strength) * (0.85 + 0.15 * Math.sin(clock.elapsedTime * 1.6));
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position={[(s.X + s.X1) / 2, CURB + 0.05, (s.Y + s.Y1) / 2]} renderOrder={2}>
      <planeGeometry args={[11.6, 11.6]} />
      <meshBasicMaterial color={color} transparent opacity={0.2} depthWrite={false} />
    </mesh>
  );
}

const DASH = 0.45;
const GAP = 0.35;
const tmp = new THREE.Object3D();

/** Dashes that move along a road polyline. */
function Ribbon({ pl, color, width, speed }: { pl: Polyline; color: string; width: number; speed: number }) {
  const count = Math.max(1, Math.floor(pl.length / (DASH + GAP)));
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const off = (clock.elapsedTime * speed) % (DASH + GAP);
    for (let i = 0; i < count; i++) {
      const s = i * (DASH + GAP) + off;
      const p = sample(pl, Math.min(pl.length, s));
      tmp.position.set(p.x, deckY(p.x, p.z) + 0.09, p.z);
      tmp.rotation.set(0, p.angle, 0);
      tmp.scale.set(width, 1, s > pl.length ? 0.001 : 1);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false} renderOrder={3}>
      <boxGeometry args={[1, 0.02, DASH]} />
      <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} />
    </instancedMesh>
  );
}

/** A yellow arc between two districts with tokens of light travelling along it. */
function Arc({ a, b, weight, rank }: { a: (typeof SLOTS)[number]; b: (typeof SLOTS)[number]; weight: number; rank: number }) {
  const curve = useMemo(() => {
    const p0 = new THREE.Vector3((a.X + a.X1) / 2, 1, (a.Y + a.Y1) / 2);
    const p2 = new THREE.Vector3((b.X + b.X1) / 2, 1, (b.Y + b.Y1) / 2);
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    mid.y = 5 + p0.distanceTo(p2) * 0.18 + rank * 0.8;
    return new THREE.QuadraticBezierCurve3(p0, mid, p2);
  }, [a, b, rank]);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 48, 0.05 + 0.12 * weight, 8, false), [curve, weight]);
  const dots = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    dots.current?.children.forEach((c, i) => {
      const t = (clock.elapsedTime * 0.25 + i / 3) % 1;
      c.position.copy(curve.getPoint(t));
    });
  });
  return (
    <group>
      <mesh geometry={geo}>
        <meshBasicMaterial color="#facc15" transparent opacity={0.75 - rank * 0.15} depthWrite={false} />
      </mesh>
      <group ref={dots}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[0.12 + 0.1 * weight, 12, 10]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Stablecoins held at Exchange Square, as a share of the city's market cap. */
function GoldColumn({ pct }: { pct: number }) {
  const h = 0.6 + Math.min(1, pct / 25) * 5;
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) (ref.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35 + 0.15 * Math.sin(clock.elapsedTime * 2);
  });
  return (
    <group position={[SQUARE[0], CURB + 0.2, SQUARE[1]]}>
      <mesh position-y={0.1}>
        <cylinderGeometry args={[0.75, 0.85, 0.2, 32]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
      <mesh ref={ref} position-y={0.2 + h / 2} castShadow>
        <cylinderGeometry args={[0.42, 0.42, h, 32]} />
        <meshStandardMaterial color="#f5c542" emissive="#f59e0b" emissiveIntensity={0.4} metalness={0.5} roughness={0.35} />
      </mesh>
    </group>
  );
}
