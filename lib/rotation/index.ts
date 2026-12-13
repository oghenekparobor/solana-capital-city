// Rotation as share shift. Pure functions, no I/O: used by the API, the jobs and the browser
// (the timelapse recomputes shifts and headlines for every replayed hour).
//
// share_d(t) = C_d(t) / sum_k C_k(t)            (percent)
// shift_d(t) = share_d(t) - share_d(t - 24h)    (percentage points)

export type Caps = Record<string, number>;

export const POINTS_PER_WALKER = 0.1;
export const MAX_WALKERS = 80;
export const QUIET_THRESHOLD = 0.3;

/** Sum token market caps into district caps. Tokens without a cap are skipped. */
export function districtCaps(
  tokens: { coinId: string; district: string }[],
  capByCoin: Record<string, number | null | undefined>,
): Caps {
  const caps: Caps = {};
  for (const t of tokens) {
    if (!(t.district in caps)) caps[t.district] = 0;
    const c = capByCoin[t.coinId];
    if (typeof c === "number" && Number.isFinite(c) && c > 0) caps[t.district] += c;
  }
  return caps;
}

/** Each district's share of the city cap, in percent. All zero when the city is empty. */
export function shares(caps: Caps): Caps {
  const total = Object.values(caps).reduce((a, b) => a + b, 0);
  const out: Caps = {};
  for (const [d, c] of Object.entries(caps)) out[d] = total > 0 ? (c / total) * 100 : 0;
  return out;
}

/** share now minus share 24 hours earlier, in percentage points. */
export function shifts(capsNow: Caps, capsBefore: Caps): Caps {
  const now = shares(capsNow);
  const before = shares(capsBefore);
  const out: Caps = {};
  for (const d of Object.keys(now)) out[d] = now[d] - (before[d] ?? 0);
  return out;
}

/** One walker per 0.1 points of shift. */
export function walkerCount(shift: number): number {
  return Math.floor(Math.abs(shift) / POINTS_PER_WALKER + 1e-9);
}

export interface Route {
  from: string;
  to: string;
  /** Share points carried along this route. */
  points: number;
  walkers: number;
}

/**
 * Crowd routing. Districts with a negative shift are sources, districts with a positive shift
 * are destinations. Walkers go from the largest source to the largest destination first, then
 * the remainders are matched the same way. One walker per 0.1 points, capped at 80 on screen.
 */
export function routeCrowd(
  shiftByDistrict: Caps,
  opts: { perWalker?: number; maxWalkers?: number } = {},
): Route[] {
  const perWalker = opts.perWalker ?? POINTS_PER_WALKER;
  const maxWalkers = opts.maxWalkers ?? MAX_WALKERS;

  const sources = Object.entries(shiftByDistrict)
    .filter(([, s]) => s < 0)
    .map(([d, s]) => ({ d, left: -s }))
    .sort((a, b) => b.left - a.left);
  const dests = Object.entries(shiftByDistrict)
    .filter(([, s]) => s > 0)
    .map(([d, s]) => ({ d, left: s }))
    .sort((a, b) => b.left - a.left);

  const routes: Route[] = [];
  let i = 0;
  let j = 0;
  while (i < sources.length && j < dests.length) {
    const flow = Math.min(sources[i].left, dests[j].left);
    if (flow > 1e-9) {
      routes.push({ from: sources[i].d, to: dests[j].d, points: flow, walkers: 0 });
    }
    sources[i].left -= flow;
    dests[j].left -= flow;
    if (sources[i].left <= 1e-9) i++;
    if (dests[j].left <= 1e-9) j++;
  }

  // Walkers per route, then scale down to the on-screen cap with largest-remainder rounding.
  const raw = routes.map((r) => r.points / perWalker);
  const wanted = raw.reduce((a, b) => a + Math.floor(b + 1e-9), 0);
  if (wanted <= maxWalkers) {
    routes.forEach((r, k) => (r.walkers = Math.floor(raw[k] + 1e-9)));
  } else {
    const scale = maxWalkers / raw.reduce((a, b) => a + b, 0);
    const scaled = raw.map((x) => x * scale);
    routes.forEach((r, k) => (r.walkers = Math.floor(scaled[k])));
    let left = maxWalkers - routes.reduce((a, r) => a + r.walkers, 0);
    const order = scaled
      .map((x, k) => ({ k, frac: x - Math.floor(x) }))
      .sort((a, b) => b.frac - a.frac);
    for (const { k } of order) {
      if (left <= 0) break;
      routes[k].walkers++;
      left--;
    }
  }
  return routes.filter((r) => r.walkers > 0);
}

export interface Headline {
  text: string;
  quiet: boolean;
  source?: { district: string; shift: number };
  destination?: { district: string; shift: number };
}

export function formatPts(x: number): string {
  const v = (Math.sign(x) * Math.round(Math.abs(x) * 10)) / 10; // half away from zero
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(1)}`;
}

/** Headline from the largest source and the largest destination, or "No rotation today." */
export function buildHeadline(
  shiftByDistrict: Caps,
  nameOf: (district: string) => string = (d) => d,
  threshold = QUIET_THRESHOLD,
): Headline {
  const entries = Object.entries(shiftByDistrict);
  const maxAbs = entries.reduce((m, [, s]) => Math.max(m, Math.abs(s)), 0);
  if (entries.length === 0 || maxAbs <= threshold) {
    return { text: "No rotation today.", quiet: true };
  }
  const [srcD, srcS] = entries.reduce((a, b) => (b[1] < a[1] ? b : a));
  const [dstD, dstS] = entries.reduce((a, b) => (b[1] > a[1] ? b : a));
  return {
    text: `Money left ${nameOf(srcD)} for ${nameOf(dstD)}: ${formatPts(srcS)} pts, ${formatPts(dstS)} pts.`,
    quiet: false,
    source: { district: srcD, shift: srcS },
    destination: { district: dstD, shift: dstS },
  };
}

/** The district that gained the most share. Used to settle daily calls. */
export function topGainer(shiftByDistrict: Caps): string | null {
  const entries = Object.entries(shiftByDistrict);
  if (entries.length === 0) return null;
  return entries.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/** Map market cap onto five height tiers on a log scale across the whole city. */
export function heightTier(cap: number, minCap: number, maxCap: number, tiers = 5): number {
  if (!(cap > 0) || !(minCap > 0) || maxCap <= minCap) return 0;
  const f = (Math.log10(cap) - Math.log10(minCap)) / (Math.log10(maxCap) - Math.log10(minCap));
  return Math.max(0, Math.min(tiers - 1, Math.floor(f * tiers)));
}

/** Position within the log range, 0..1, for smooth height changes inside a tier. */
export function logPosition(cap: number, minCap: number, maxCap: number): number {
  if (!(cap > 0) || !(minCap > 0) || maxCap <= minCap) return 0;
  const f = (Math.log10(cap) - Math.log10(minCap)) / (Math.log10(maxCap) - Math.log10(minCap));
  return Math.max(0, Math.min(1, f));
}

/** Window glow 0..1 from 24h volume / market cap (turnover). 0.3% -> 0, 100% -> 1. */
export function glowLevel(volume: number, cap: number): number {
  if (!(cap > 0) || !(volume > 0)) return 0;
  const t = Math.log10(volume / cap);
  return Math.max(0, Math.min(1, (t + 2.5) / 2.5));
}
