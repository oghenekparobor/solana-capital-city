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

/** Recorded activity for one replayed hour, as the replay API returns it. */
export interface ReplayHourRec {
  trades: { d: string; side: "buy" | "sell"; usd: number }[];
  rotations: { fromD: string; toD: string; usd: number }[];
}

/**
 * The flow layer for a replayed moment, so a replay shows money moving the way live does.
 * Where trades were recorded over the trailing hours, districts are tinted by their net buying
 * and arcs follow the biggest recorded rotations. Before the relay was recording, the frame's
 * 24-hour share shifts stand in: share of market cap moved from the districts that lost it to
 * the ones that gained it.
 */
export function replayFlowLayer(
  shiftsNow: Caps,
  recs: ReplayHourRec[],
): { net: Record<string, number>; rotations: { from: string; to: string; usd: number }[]; recorded: boolean } {
  const trades = recs.flatMap((r) => r.trades);
  if (trades.length) {
    const net: Record<string, number> = Object.fromEntries(Object.keys(shiftsNow).map((d) => [d, 0]));
    for (const t of trades) net[t.d] = (net[t.d] ?? 0) + (t.side === "buy" ? t.usd : -t.usd);
    const pairs = new Map<string, { from: string; to: string; usd: number }>();
    for (const r of recs.flatMap((x) => x.rotations)) {
      if (r.fromD === r.toD) continue;
      const k = `${r.fromD}>${r.toD}`;
      const p = pairs.get(k) ?? { from: r.fromD, to: r.toD, usd: 0 };
      p.usd += r.usd;
      pairs.set(k, p);
    }
    const rotations = [...pairs.values()].sort((a, b) => b.usd - a.usd).slice(0, 3);
    return { net, rotations: rotations.length ? rotations : sharePairs(net), recorded: true };
  }
  return { net: { ...shiftsNow }, rotations: sharePairs(shiftsNow), recorded: false };
}

/** Up to three arcs from the biggest losers to the biggest gainers, weighted by the smaller side. */
function sharePairs(net: Record<string, number>): { from: string; to: string; usd: number }[] {
  const entries = Object.entries(net);
  const losers = entries.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
  const gainers = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const out: { from: string; to: string; usd: number }[] = [];
  for (let i = 0; i < 3 && losers.length && gainers.length; i++) {
    const [from, l] = losers[i % losers.length];
    const [to, g] = gainers[Math.floor(i / losers.length) % gainers.length] ?? gainers[0];
    if (out.some((p) => p.from === from && p.to === to)) break;
    out.push({ from, to, usd: Math.min(-l, g) });
  }
  return out.sort((a, b) => b.usd - a.usd);
}
