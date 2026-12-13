// Client-side replay: rebuild the city for any hour of stored history with the same pure
// rotation logic the server uses.
import type { HistoryPayload } from "./data";
import { buildHeadline, routeCrowd, shares, shifts, type Caps } from "./rotation";

export interface Frame {
  time: string;
  capByCoin: Record<string, number>;
  volByCoin: Record<string, number>;
  shares: Caps;
  shifts: Caps;
}

function at(arr: (number | null)[], i: number): number | null {
  const lo = Math.floor(i);
  const hi = Math.min(arr.length - 1, lo + 1);
  const a = arr[lo];
  const b = arr[hi];
  if (a == null) return b;
  if (b == null) return a;
  return a + (b - a) * (i - lo);
}

export function frameAt(h: HistoryPayload, idx: number): Frame {
  const i = Math.max(0, Math.min(h.hours - 1, idx));
  const j = Math.max(0, i - 24);
  const ids = h.districts.map((d) => d.id);
  const now: Caps = Object.fromEntries(ids.map((d) => [d, 0]));
  const before: Caps = Object.fromEntries(ids.map((d) => [d, 0]));
  const all: Caps = Object.fromEntries(ids.map((d) => [d, 0]));
  const capByCoin: Record<string, number> = {};
  const volByCoin: Record<string, number> = {};
  for (const t of h.tokens) {
    const c = at(t.mc, i);
    const c0 = at(t.mc, j);
    const v = at(t.vol, i);
    if (c != null) {
      capByCoin[t.coinId] = c;
      all[t.district] += c;
    }
    if (v != null) volByCoin[t.coinId] = v;
    // Shift uses only tokens present at both ends, like the server.
    if (c != null && c0 != null && c > 0 && c0 > 0) {
      now[t.district] += c;
      before[t.district] += c0;
    }
  }
  return {
    time: new Date(Date.parse(h.start) + i * 3600_000).toISOString(),
    capByCoin,
    volByCoin,
    shares: shares(all),
    shifts: shifts(now, before),
  };
}

export function frameRoutes(h: HistoryPayload, idx: number) {
  return routeCrowd(frameAt(h, idx).shifts);
}

export function frameHeadline(h: HistoryPayload, idx: number) {
  const names = Object.fromEntries(h.districts.map((d) => [d.id, d.name]));
  return buildHeadline(frameAt(h, idx).shifts, (d) => names[d] ?? d);
}

/** One district's share at every hour, for the panel's small line chart. */
export function shareSeries(h: HistoryPayload, district: string, step = 6): number[] {
  const out: number[] = [];
  for (let i = h.playFrom; i < h.hours; i += step) out.push(frameAt(h, i).shares[district] ?? 0);
  return out;
}

/** Replay lengths offered on the timeline: the last day (recorded trades), a week, a month. */
export type ReplayDays = 1 | 7 | 30;
