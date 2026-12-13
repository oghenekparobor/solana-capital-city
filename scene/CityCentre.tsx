"use client";

// Exchange Square as a downtown: Exchange Tower, the tallest building in the city, rises from the
// roundabout where every trade starts and ends, with four office towers on the block's corners.
// The tower's glass base holds the city's stablecoin reserve: a gold core that fills with the share
// of the city's value parked in USDC and USDT (it replaces the old gold column on the plaza).

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CURB, SQUARE } from "./layout";

/** One shared window pattern: rows of panes on a facade colour; tinted per tower through the material. */
function windowCanvas() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#1f2a3a";
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) g.fillRect(4 + x * 32, 6 + y * 32, 24, 20);
  return c;
}

function useWindows(canvas: HTMLCanvasElement, rx: number, ry: number) {
  return useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 4;
    return t;
  }, [canvas, rx, ry]);
}

function Office({ x, z, w, h, color, cap, canvas, night }: { x: number; z: number; w: number; h: number; color: string; cap: string; canvas: HTMLCanvasElement; night: boolean }) {
  const tex = useWindows(canvas, Math.round(w * 2), Math.round(h * 1.6));
  return (
    <group position={[x, CURB, z]}>
      <mesh position-y={0.2} castShadow receiveShadow>
        <boxGeometry args={[w + 0.3, 0.4, w + 0.3]} />
        <meshStandardMaterial color="#d9d3c5" roughness={0.9} />
      </mesh>
      <mesh position-y={0.4 + h / 2} castShadow receiveShadow>
        <boxGeometry args={[w, h, w]} />
        <meshStandardMaterial color={color} map={tex} emissive="#ffd58a" emissiveMap={tex} emissiveIntensity={night ? 0.55 : 0} roughness={0.45} metalness={0.15} />
      </mesh>
      <mesh position-y={0.4 + h + 0.12} castShadow>
        <boxGeometry args={[w + 0.12, 0.24, w + 0.12]} />
        <meshStandardMaterial color={cap} roughness={0.7} />
      </mesh>
      {/* Rooftop plant room. */}
      <mesh position={[w * 0.15, 0.4 + h + 0.45, -w * 0.15]} castShadow>
        <boxGeometry args={[w * 0.4, 0.42, w * 0.35]} />
        <meshStandardMaterial color="#9aa3ad" roughness={0.8} />
      </mesh>
    </group>
  );
}

function signTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0f172a";
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = "#f5c542";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "800 54px ui-sans-serif, system-ui, sans-serif";
  g.fillText("EXCHANGE", 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Exchange Tower: three stepped glass tiers, a crown with the EXCHANGE sign, and a spire. */
function ExchangeTower({ reservePct, canvas, night }: { reservePct: number | null; canvas: HTMLCanvasElement; night: boolean }) {
  const base = { w: 2.5, h: 4.2 };
  const mid = { w: 2.0, h: 4.4 };
  const top = { w: 1.45, h: 3.4 };
  const y1 = 0.45, y2 = y1 + base.h, y3 = y2 + mid.h, y4 = y3 + top.h;
  const midTex = useWindows(canvas, 4, 7);
  const topTex = useWindows(canvas, 3, 5);
  const sign = useMemo(() => signTexture(), []);
  const fill = reservePct == null ? 0 : Math.max(0.04, Math.min(1, reservePct / 100));
  const core = useRef<THREE.Mesh>(null);
  const beacon = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (core.current) {
      // Ease the gold toward its level; it shimmers gently.
      const s = core.current.scale;
      s.y += (fill - s.y) * (1 - Math.exp(-dt * 2));
      core.current.position.y = y1 + 0.05 + (base.h - 0.1) * s.y * 0.5;
      (core.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35 + 0.15 * Math.sin(t * 2);
    }
    if (beacon.current) beacon.current.emissiveIntensity = Math.sin(t * 3) > 0.6 ? 3 : 0.3;
  });
  const glass = night ? 0.3 : 0.0;
  return (
    <group position={[SQUARE[0], CURB + 0.05, SQUARE[1]]}>
      {/* Podium inside the roundabout. */}
      <mesh position-y={0.2} castShadow receiveShadow>
        <cylinderGeometry args={[1.95, 2.0, 0.4, 48]} />
        <meshStandardMaterial color="#d6cfbf" roughness={0.85} />
      </mesh>
      <mesh position-y={0.42}>
        <cylinderGeometry args={[1.85, 1.85, 0.05, 48]} />
        <meshStandardMaterial color="#5aa9d6" roughness={0.15} />
      </mesh>
      {/* Base tier: clear glass around the gold reserve. */}
      <mesh position-y={y1 + base.h / 2}>
        <boxGeometry args={[base.w, base.h, base.w]} />
        <meshPhysicalMaterial color="#bfe3ff" transparent opacity={0.32} roughness={0.05} metalness={0.1} depthWrite={false} />
      </mesh>
      <mesh ref={core} position-y={y1 + 0.05} scale={[1, 0.01, 1]} castShadow>
        <boxGeometry args={[base.w - 0.5, base.h - 0.1, base.w - 0.5]} />
        <meshStandardMaterial color="#f5c542" emissive="#f59e0b" emissiveIntensity={0.4} metalness={0.55} roughness={0.3} />
      </mesh>
      {[1, 2, 3].map((k) => (
        <mesh key={k} position-y={y1 + (base.h * k) / 4}>
          <boxGeometry args={[base.w + 0.04, 0.06, base.w + 0.04]} />
          <meshStandardMaterial color="#e8edf3" />
        </mesh>
      ))}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[(sx * base.w) / 2, y1 + base.h / 2, (sz * base.w) / 2]} castShadow>
            <boxGeometry args={[0.14, base.h, 0.14]} />
            <meshStandardMaterial color="#e8edf3" metalness={0.3} roughness={0.4} />
          </mesh>
        )),
      )}
      <mesh position-y={y2 + 0.08} castShadow>
        <boxGeometry args={[base.w + 0.15, 0.16, base.w + 0.15]} />
        <meshStandardMaterial color="#e8edf3" />
      </mesh>
      {/* Middle and top tiers: blue glass office floors. */}
      <mesh position-y={y2 + mid.h / 2} castShadow>
        <boxGeometry args={[mid.w, mid.h, mid.w]} />
        <meshStandardMaterial color="#5b8fd9" map={midTex} emissive="#ffe2a8" emissiveMap={midTex} emissiveIntensity={glass} metalness={0.35} roughness={0.25} />
      </mesh>
      <mesh position-y={y3 + 0.07} castShadow>
        <boxGeometry args={[mid.w + 0.12, 0.14, mid.w + 0.12]} />
        <meshStandardMaterial color="#e8edf3" />
      </mesh>
      <mesh position-y={y3 + top.h / 2} castShadow>
        <boxGeometry args={[top.w, top.h, top.w]} />
        <meshStandardMaterial color="#3f74c4" map={topTex} emissive="#ffe2a8" emissiveMap={topTex} emissiveIntensity={glass} metalness={0.35} roughness={0.25} />
      </mesh>
      {/* Crown with the EXCHANGE sign on all four faces. */}
      <mesh position-y={y4 + 0.35} castShadow>
        <boxGeometry args={[top.w + 0.1, 0.7, top.w + 0.1]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} rotation-y={(k * Math.PI) / 2} position={[Math.sin((k * Math.PI) / 2) * (top.w / 2 + 0.06), y4 + 0.35, Math.cos((k * Math.PI) / 2) * (top.w / 2 + 0.06)]}>
          <planeGeometry args={[top.w, 0.32]} />
          <meshStandardMaterial map={sign} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.6} />
        </mesh>
      ))}
      <mesh position-y={y4 + 1.7}>
        <cylinderGeometry args={[0.03, 0.07, 2.0, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position-y={y4 + 2.75}>
        <sphereGeometry args={[0.09, 12, 10]} />
        <meshStandardMaterial ref={beacon} color="#ef4444" emissive="#ef4444" emissiveIntensity={0.3} />
      </mesh>
    </group>
  );
}

/** Corner towers on the Exchange Square block: offset from the centre, height, facade and roof colours. */
const OFFICES: { dx: number; dz: number; w: number; h: number; color: string; cap: string }[] = [
  // The camera looks from the +x/+z corner: the tallest stands at the back, a low block at the front keeps the plaza in view.
  { dx: -3.85, dz: -3.85, w: 1.9, h: 9.0, color: "#9aa8c4", cap: "#334155" },
  { dx: 3.85, dz: -3.85, w: 1.7, h: 6.4, color: "#c9b79a", cap: "#6b5b45" },
  { dx: -3.85, dz: 3.85, w: 1.7, h: 5.6, color: "#a7b8a3", cap: "#475569" },
  { dx: 3.85, dz: 3.85, w: 1.8, h: 2.6, color: "#8fb3c9", cap: "#4b5563" },
];

export function CityCentre({ reservePct, night }: { reservePct: number | null; night: boolean }) {
  const canvas = useMemo(() => windowCanvas(), []);
  return (
    <group>
      <ExchangeTower reservePct={reservePct} canvas={canvas} night={night} />
      {OFFICES.map((o, i) => (
        <Office key={i} x={SQUARE[0] + o.dx} z={SQUARE[1] + o.dz} w={o.w} h={o.h} color={o.color} cap={o.cap} canvas={canvas} night={night} />
      ))}
    </group>
  );
}
