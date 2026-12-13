"use client";
// Screen-space labels: plain DOM elements moved every frame to their projected 3D anchor
// (drei's Html does not work under React 19). Each label shows from a zoom level up.
// Movers get address and amount labels at street level; arrivals float "+$12k" above roofs.
import { useFrame } from "@react-three/fiber";
import { useMemo, type ReactNode } from "react";
import * as THREE from "three";
import { levelStore, sim, usdShort, type Level } from "./sim";

export interface Label {
  key: string;
  pos: [number, number, number];
  /** Shown from this level up (0 city, 1 district, 2 street). */
  min: Level;
  /** Hidden above this level. */
  max?: Level;
  node: ReactNode;
  /** Called when the label is clicked (labels never take the pointer themselves; see hitLabel). */
  onClick?: () => void;
}

export const MOVER_LABELS = 36;
export const FX_LABELS = 24;

/**
 * Labels never receive pointer events, so a drag or scroll that starts over one still reaches
 * the map. Clicks are matched to labels by position instead: the scene calls hitLabel on click.
 */
const clickers: Record<string, (() => void) | undefined> = {};

function inside(el: HTMLElement | null | undefined, x: number, y: number) {
  if (!el || el.style.display === "none") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2;
}

/** The click handler of the label under a screen point, if any. Movers first, they sit on top. */
export function hitLabel(x: number, y: number): (() => void) | null {
  for (const el of labelEls.movers) {
    if (el && inside(el, x, y)) {
      const id = Number(el.dataset.id);
      if (id) return () => sim.setSelected(id);
    }
  }
  for (const [key, fn] of Object.entries(clickers)) {
    if (!fn) continue;
    const el = labelEls.fixed[key];
    if (el && inside(el.firstElementChild as HTMLElement, x, y) && el.style.display !== "none") return fn;
  }
  return null;
}

/** DOM nodes filled in by LabelLayer, read by Projector. */
export const labelEls = {
  fixed: {} as Record<string, HTMLDivElement | null>,
  movers: [] as (HTMLDivElement | null)[],
  fx: [] as (HTMLDivElement | null)[],
};

const short = (w: string | null) => (w ? `${w.slice(0, 4)}…${w.slice(-4)}` : "wallet");

export function Projector({ labels }: { labels: Label[] }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const level = levelStore.get();
    const place = (el: HTMLDivElement, x: number, y: number, z: number) => {
      v.set(x, y, z).project(camera);
      const sx = ((v.x + 1) / 2) * size.width;
      const sy = ((1 - v.y) / 2) * size.height;
      const on = sx > -80 && sx < size.width + 80 && sy > -40 && sy < size.height + 40;
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
      return on;
    };
    for (const l of labels) {
      const el = labelEls.fixed[l.key];
      if (!el) continue;
      const show = level >= l.min && (l.max == null || level <= l.max);
      el.style.display = show ? "" : "none";
      if (show) place(el, ...l.pos);
    }
    // Movers: the largest trades get wallet labels at every level (more as you zoom in),
    // the selected one always. Labels that would overlap one already placed are skipped.
    // Fewer on a phone, where the labels would cover the map.
    const narrow = window.innerWidth < 768;
    const cap = level === 0 ? (narrow ? 3 : 8) : level === 1 ? (narrow ? 8 : 20) : MOVER_LABELS;
    const sel = sim.selected;
    const ranked = [...sim.movers].sort((a, b) => (b.id === sel ? 1 : 0) - (a.id === sel ? 1 : 0) || b.usd - a.usd);
    const placed: [number, number][] = [];
    let k = 0;
    for (const m of ranked) {
      if (k >= cap) break;
      const el = labelEls.movers[k];
      if (!el) break;
      const y = m.y + (m.vehicle ? 1.0 : 1.05) * (level === 0 ? 1.6 : level === 1 ? 1.3 : 1);
      v.set(m.x, y, m.z).project(camera);
      const sx = ((v.x + 1) / 2) * size.width;
      const sy = ((1 - v.y) / 2) * size.height;
      if (sx < -80 || sx > size.width + 80 || sy < -40 || sy > size.height + 40) continue;
      if (m.id !== sel && placed.some(([px, py]) => Math.abs(px - sx) < 110 && Math.abs(py - sy) < 18)) continue;
      placed.push([sx, sy]);
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
      const text = `${short(m.ev.wallet)} · ${usdShort(m.ev.usd)}`;
      if (el.dataset.t !== text) {
        el.dataset.t = text;
        el.textContent = text;
      }
      el.style.display = "";
      el.style.borderColor = m.color;
      el.style.outline = m.id === sel ? "2px solid #0f172a" : "";
      el.dataset.id = String(m.id);
      k++;
    }
    for (; k < MOVER_LABELS; k++) {
      const el = labelEls.movers[k];
      if (el) el.style.display = "none";
    }
    // Floating amounts.
    sim.fx.slice(-FX_LABELS).forEach((f, i) => {
      const el = labelEls.fx[i];
      if (!el) return;
      place(el, f.x, f.y, f.z);
      if (el.dataset.t !== f.text) {
        el.dataset.t = f.text;
        el.textContent = f.text;
      }
      el.style.color = f.color;
      el.style.opacity = String(Math.max(0, 1 - f.age / 2.2));
      el.style.display = level >= 1 || f.text.length < 9 ? "" : "none";
    });
    for (let i = Math.min(sim.fx.length, FX_LABELS); i < FX_LABELS; i++) {
      const el = labelEls.fx[i];
      if (el) el.style.display = "none";
    }
  });
  return null;
}

/** The DOM half: sits over the canvas. */
export function LabelLayer({ labels, hidden }: { labels: Label[]; hidden?: boolean }) {
  for (const k of Object.keys(clickers)) delete clickers[k];
  for (const l of labels) if (l.onClick) clickers[l.key] = l.onClick;
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${hidden ? "invisible" : ""}`}>
      {labels.map((l) => (
        <div
          key={l.key}
          ref={(el) => {
            labelEls.fixed[l.key] = el;
          }}
          className="absolute left-0 top-0 will-change-transform"
          style={{ transform: "translate(-9999px, -9999px)" }}
        >
          {l.node}
        </div>
      ))}
      {Array.from({ length: MOVER_LABELS }, (_, i) => (
        <div
          key={`m${i}`}
          ref={(el) => {
            labelEls.movers[i] = el;
          }}
          className="absolute left-0 top-0 whitespace-nowrap rounded-full border-l-4 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_4px_rgba(60,50,30,0.25)] will-change-transform"
          style={{ display: "none" }}
        />
      ))}
      {Array.from({ length: FX_LABELS }, (_, i) => (
        <div
          key={`f${i}`}
          ref={(el) => {
            labelEls.fx[i] = el;
          }}
          className="absolute left-0 top-0 whitespace-nowrap text-xs font-black drop-shadow-[0_1px_1px_rgba(0,0,0,0.7)] will-change-transform"
          style={{ display: "none" }}
        />
      ))}
    </div>
  );
}
