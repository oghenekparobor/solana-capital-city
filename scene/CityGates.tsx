"use client";

// The city gates: a gatehouse at the downtown end of each arched river bridge.
// Each has a USDC tower and a USDT tower, a lintel sign with the live supply of both
// stablecoins on Solana, and a beacon that lights while supply is moving through it:
// the north gate glows green while stablecoins enter, the south gate red while they leave.

import { useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { usd } from "@/lib/format";
import { GATE_Z, RIVER, WATER } from "./layout";

export interface GateReading {
  usdc: number | null;
  usdt: number | null;
  /** Change in USDC + USDT supply over the flow window: positive = entering. */
  net: number | null;
}

const USDC = "#2775ca";
const USDT = "#26a17b";
const STONE = "#efe9dc";
const TRIM = "#c9bfa9";
/** Gatehouse x: the downtown (east) end of each bridge, just inside the river bank. */
const GX = RIVER.x1 - 0.55;
const TOWER_Z = 2.3;
const TOWER_H = 5.6;

function coinTexture(color: string, label: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.beginPath();
  g.arc(128, 128, 126, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.lineWidth = 10;
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "800 112px ui-sans-serif, system-ui, sans-serif";
  g.fillText("$", 128, 116);
  g.font = "800 36px ui-sans-serif, system-ui, sans-serif";
  g.fillText(label, 128, 196);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function signTexture(dir: "in" | "out", r: GateReading) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#14213d";
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = "#d4af37";
  g.lineWidth = 8;
  g.strokeRect(10, 10, 1004, 236);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#f8f4ea";
  g.font = "800 64px ui-sans-serif, system-ui, sans-serif";
  g.fillText(dir === "in" ? "CITY GATE · STABLECOINS IN" : "CITY GATE · STABLECOINS OUT", 512, 66);
  g.font = "700 48px ui-monospace, monospace";
  g.fillStyle = "#7fb2ec";
  g.fillText(`USDC ${usd(r.usdc)}`, 290, 144);
  g.fillStyle = "#6fd3ac";
  g.fillText(`USDT ${usd(r.usdt)}`, 734, 144);
  const n = r.net;
  const active = n != null && (dir === "in" ? n > 0 : n < 0);
  g.font = "700 40px ui-sans-serif, system-ui, sans-serif";
  g.fillStyle = active ? (dir === "in" ? "#4ade80" : "#f87171") : "#94a3b8";
  g.fillText(
    n == null ? "Reading supply…" : n === 0 ? "Supply flat" : active ? `${dir === "in" ? "Entering" : "Leaving"} ${usd(Math.abs(n))}` : "Quiet",
    512,
    212,
  );
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function Tower({ z, color, coin }: { z: number; color: string; coin: THREE.Texture }) {
  const disc = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (disc.current) disc.current.rotation.y += dt * 0.8;
  });
  const base = WATER - 0.4;
  return (
    <group position={[0, 0, z]}>
      {/* Plinth rising out of the river. */}
      <mesh position={[0, (base + 0.1) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 0.1 - base, 1.4]} />
        <meshStandardMaterial color={TRIM} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.35, 0]} castShadow>
        <boxGeometry args={[1.15, 0.5, 1.15]} />
        <meshStandardMaterial color={STONE} roughness={0.8} />
      </mesh>
      {/* The tower in its coin's colour, with stone bands. */}
      <mesh position={[0, TOWER_H / 2 + 0.3, 0]} castShadow>
        <boxGeometry args={[0.95, TOWER_H - 0.6, 0.95]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0.1} />
      </mesh>
      {[1.6, 3.2].map((y) => (
        <mesh key={y} position={[0, y, 0]}>
          <boxGeometry args={[1.0, 0.08, 1.0]} />
          <meshStandardMaterial color={STONE} roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, TOWER_H + 0.05, 0]} castShadow>
        <boxGeometry args={[1.2, 0.3, 1.2]} />
        <meshStandardMaterial color={STONE} roughness={0.8} />
      </mesh>
      {/* Spinning coin on top. */}
      <mesh ref={disc} position={[0, TOWER_H + 0.75, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 0.1, 40]} />
        <meshStandardMaterial attach="material-0" color={color} metalness={0.4} roughness={0.35} />
        <meshStandardMaterial attach="material-1" map={coin} metalness={0.2} roughness={0.4} />
        <meshStandardMaterial attach="material-2" map={coin} metalness={0.2} roughness={0.4} />
      </mesh>
    </group>
  );
}

function Gatehouse({ z, dir, reading, coins, onPick }: { z: number; dir: "in" | "out"; reading: GateReading; coins: [THREE.Texture, THREE.Texture]; onPick?: () => void }) {
  const sign = useMemo(() => signTexture(dir, reading), [dir, reading]);
  const beacon = useRef<THREE.MeshStandardMaterial>(null);
  const active = reading.net != null && (dir === "in" ? reading.net > 0 : reading.net < 0);
  const tint = active ? (dir === "in" ? "#22c55e" : "#ef4444") : "#64748b";
  useFrame(({ clock }) => {
    if (beacon.current) beacon.current.emissiveIntensity = active ? 1.2 + Math.sin(clock.elapsedTime * 4) * 0.9 : 0.25;
  });
  const lintelY = 4.55;
  const span = TOWER_Z * 2 + 0.95;
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onPick?.();
  };
  return (
    <group position={[GX, 0, z]} onClick={click} onPointerOver={() => (document.body.style.cursor = "pointer")} onPointerOut={() => (document.body.style.cursor = "")}>
      <Tower z={-TOWER_Z} color={USDC} coin={coins[0]} />
      <Tower z={TOWER_Z} color={USDT} coin={coins[1]} />
      {/* Lintel spanning the road, with the sign on both faces. */}
      <mesh position={[0, lintelY, 0]} castShadow>
        <boxGeometry args={[0.7, 1.45, span]} />
        <meshStandardMaterial color={STONE} roughness={0.8} />
      </mesh>
      <mesh position={[0, lintelY - 0.78, 0]}>
        <boxGeometry args={[0.78, 0.12, span + 0.1]} />
        <meshStandardMaterial color={TRIM} roughness={0.8} />
      </mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * 0.36, lintelY, 0]} rotation-y={(s * Math.PI) / 2}>
          <planeGeometry args={[4.6, 1.15]} />
          <meshStandardMaterial map={sign} roughness={0.6} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.35} />
        </mesh>
      ))}
      {/* Beacon: pulses while supply moves through this gate. */}
      <mesh position={[0, lintelY + 0.98, 0]}>
        <sphereGeometry args={[0.22, 20, 14]} />
        <meshStandardMaterial ref={beacon} color={tint} emissive={tint} emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[0, lintelY + 0.78, 0]}>
        <cylinderGeometry args={[0.2, 0.26, 0.12, 16]} />
        <meshStandardMaterial color={TRIM} />
      </mesh>
    </group>
  );
}

export function CityGates({ reading, onPick }: { reading: GateReading | null; onPick?: () => void }) {
  const coins = useMemo<[THREE.Texture, THREE.Texture]>(() => [coinTexture(USDC, "USDC"), coinTexture(USDT, "USDT")], []);
  // Rebuild the signs only when the figures change.
  const r = useMemo<GateReading>(
    () => ({ usdc: reading?.usdc ?? null, usdt: reading?.usdt ?? null, net: reading?.net ?? null }),
    [reading?.usdc, reading?.usdt, reading?.net],
  );
  return (
    <>
      {/* Stablecoins arrive over the north bridge and leave over the south one (see route() in layout.ts). */}
      <Gatehouse z={GATE_Z[0]} dir="in" reading={r} coins={coins} onPick={onPick} />
      <Gatehouse z={GATE_Z[1]} dir="out" reading={r} coins={coins} onPick={onPick} />
    </>
  );
}
