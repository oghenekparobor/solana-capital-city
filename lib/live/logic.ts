// Pure logic for the live layer: mover size, trade batching and rotation linking.
// No I/O here, so it is unit-tested in logic.test.ts.

export type Side = "buy" | "sell";

export interface Trade {
  id: string;
  ts: number; // ms
  coinId: string;
  district: string;
  pool: string;
  wallet: string | null;
  side: Side;
  usd: number;
  tx: string;
}

export type MoverKind = "walker" | "car" | "truck";

/** Spec thresholds: under $1,000 walks, $1,000 to $25,000 drives, over $25,000 comes by truck. */
export function moverKind(usd: number): MoverKind {
  if (usd > 25_000) return "truck";
  if (usd >= 1_000) return "car";
  return "walker";
}

export interface Batch {
  key: string;
  coinId: string;
  district: string;
  pool: string;
  side: Side;
  usd: number;
  count: number;
  /** Wallet of the largest trade in the batch: the mover's identity. */
  wallet: string | null;
  tx: string;
  ts: number;
}

/** Trades on the same pool and side within `windowMs` of the first one merge into one mover carrying the total. */
export function batchTrades(trades: Trade[], windowMs = 2000): Batch[] {
  const sorted = [...trades].sort((a, b) => a.ts - b.ts);
  const open = new Map<string, Batch & { start: number; top: number }>();
  const out: Batch[] = [];
  for (const t of sorted) {
    const k = `${t.pool}:${t.side}`;
    const b = open.get(k);
    if (b && t.ts - b.start <= windowMs) {
      b.usd += t.usd;
      b.count++;
      if (t.usd > b.top) {
        b.top = t.usd;
        b.wallet = t.wallet;
        b.tx = t.tx;
      }
      continue;
    }
    if (b) out.push(strip(b));
    open.set(k, { key: t.id, coinId: t.coinId, district: t.district, pool: t.pool, side: t.side, usd: t.usd, count: 1, wallet: t.wallet, tx: t.tx, ts: t.ts, start: t.ts, top: t.usd });
  }
  for (const b of open.values()) out.push(strip(b));
  return out.sort((a, b) => a.ts - b.ts);
}
function strip(b: Batch & { start: number; top: number }): Batch {
  const { start: _s, top: _t, ...rest } = b;
  return rest;
}

/** When the mover cap is hit, drop the smallest first. Returns the kept movers and how many were dropped. */
export function capMovers<T extends { usd: number }>(items: T[], cap: number): { kept: T[]; dropped: number } {
  if (items.length <= cap) return { kept: items, dropped: 0 };
  const keep = new Set([...items].sort((a, b) => b.usd - a.usd).slice(0, cap));
  return { kept: items.filter((i) => keep.has(i)), dropped: items.length - cap };
}

export interface Rotation {
  id: string;
  ts: number;
  wallet: string;
  fromCoin: string;
  toCoin: string;
  fromDistrict: string;
  toDistrict: string;
  usd: number;
  method: "same_tx" | "linked" | "helius";
}

export const LINK_WINDOW_MS = 10 * 60_000;

/**
 * Links a wallet's sell in one district to its buy in another.
 * Same transaction: a swap routed through both pools. Otherwise a sell followed by a buy
 * within 10 minutes. Trades can arrive out of order, so both directions are checked.
 * Each trade is used in at most one rotation.
 */
export class RotationLinker {
  private recent = new Map<string, (Trade & { used?: boolean })[]>();

  add(t: Trade): Rotation | null {
    if (!t.wallet) return null;
    const list = (this.recent.get(t.wallet) ?? []).filter((x) => Math.abs(x.ts - t.ts) <= LINK_WINDOW_MS * 2);
    const mine: Trade & { used?: boolean } = { ...t };
    let match: (Trade & { used?: boolean }) | undefined;
    const candidates = list.filter((x) => !x.used && x.district !== t.district && x.side !== t.side);
    // Same transaction first.
    match = candidates.find((x) => x.tx === t.tx);
    let method: Rotation["method"] = "same_tx";
    if (!match) {
      method = "linked";
      match = candidates
        .filter((x) => {
          const sell = t.side === "sell" ? t : x;
          const buy = t.side === "buy" ? t : x;
          return buy.ts >= sell.ts && buy.ts - sell.ts <= LINK_WINDOW_MS;
        })
        .sort((a, b) => Math.abs(a.ts - t.ts) - Math.abs(b.ts - t.ts))[0];
    }
    list.push(mine);
    this.recent.set(t.wallet, list);
    if (!match) return null;
    match.used = true;
    mine.used = true;
    const sell = t.side === "sell" ? t : match;
    const buy = t.side === "buy" ? t : match;
    return {
      id: `${sell.id}>${buy.id}`,
      ts: Math.max(sell.ts, buy.ts),
      wallet: t.wallet,
      fromCoin: sell.coinId,
      toCoin: buy.coinId,
      fromDistrict: sell.district,
      toDistrict: buy.district,
      usd: Math.min(sell.usd, buy.usd),
      method,
    };
  }

  /** Forget wallets with nothing in the last 20 minutes. */
  prune(now: number) {
    for (const [w, list] of this.recent) {
      const keep = list.filter((x) => now - x.ts <= LINK_WINDOW_MS * 2);
      if (keep.length) this.recent.set(w, keep);
      else this.recent.delete(w);
    }
  }
}

/**
 * Helius parse result to rotations: a fee payer who gave up a tracked token from one district
 * and received a tracked token from another in the same transaction.
 */
export function rotationFromTransfers(
  tx: { signature: string; feePayer?: string; timestamp?: number; tokenTransfers?: { fromUserAccount?: string; toUserAccount?: string; mint?: string; tokenAmount?: number }[] },
  byMint: Map<string, { coinId: string; district: string; price: number }>,
): Rotation | null {
  const payer = tx.feePayer;
  if (!payer || !tx.tokenTransfers?.length) return null;
  const out: { coinId: string; district: string; usd: number }[] = [];
  const inn: { coinId: string; district: string; usd: number }[] = [];
  for (const tr of tx.tokenTransfers) {
    const t = tr.mint ? byMint.get(tr.mint) : undefined;
    if (!t) continue;
    const usd = Math.abs(Number(tr.tokenAmount ?? 0)) * t.price;
    if (tr.fromUserAccount === payer) out.push({ ...t, usd });
    if (tr.toUserAccount === payer) inn.push({ ...t, usd });
  }
  const a = out.sort((x, y) => y.usd - x.usd)[0];
  const b = inn.filter((x) => x.district !== a?.district).sort((x, y) => y.usd - x.usd)[0];
  if (!a || !b) return null;
  return {
    id: `helius:${tx.signature}`,
    ts: (tx.timestamp ?? Date.now() / 1000) * 1000,
    wallet: payer,
    fromCoin: a.coinId,
    toCoin: b.coinId,
    fromDistrict: a.district,
    toDistrict: b.district,
    usd: Math.min(a.usd, b.usd),
    method: "helius",
  };
}

/** Net flow per district (buy volume minus sell volume). */
export function netByDistrict(trades: { district: string; side: Side; usd: number }[], districts: string[]) {
  const net: Record<string, number> = Object.fromEntries(districts.map((d) => [d, 0]));
  for (const t of trades) if (t.district in net) net[t.district] += t.side === "buy" ? t.usd : -t.usd;
  return net;
}

/** Net district-to-district rotation, largest first: A to B minus B to A. */
export function topRotations(rots: { fromDistrict: string; toDistrict: string; usd: number }[], n = 3) {
  const m = new Map<string, number>();
  for (const r of rots) {
    if (r.fromDistrict === r.toDistrict) continue;
    const [a, b] = [r.fromDistrict, r.toDistrict].sort();
    const sign = a === r.fromDistrict ? 1 : -1;
    m.set(`${a}|${b}`, (m.get(`${a}|${b}`) ?? 0) + sign * r.usd);
  }
  return [...m.entries()]
    .map(([k, v]) => {
      const [a, b] = k.split("|");
      return v >= 0 ? { from: a, to: b, usd: v } : { from: b, to: a, usd: -v };
    })
    .filter((r) => r.usd > 0)
    .sort((x, y) => y.usd - x.usd)
    .slice(0, n);
}

/** Headline for a flow window. Says "net buying" and "net selling": DEX flow is not token-to-token. */
export function flowHeadline(net: Record<string, number>, name: (id: string) => string, window: "now" | "day" | "week") {
  const rows = Object.entries(net).sort((a, b) => b[1] - a[1]);
  const lead = { now: "Right now", day: "Today", week: "This week" }[window];
  if (!rows.length || rows.every(([, v]) => Math.abs(v) < 1)) return `${lead}: no DEX flow recorded yet.`;
  const [topId, topV] = rows[0];
  const [botId, botV] = rows[rows.length - 1];
  if (topV > 0 && botV < 0) return `${lead}, net selling in ${name(botId)} and net buying in ${name(topId)}.`;
  if (topV > 0) return `${lead}, net buying led by ${name(topId)}.`;
  return `${lead}, net selling led by ${name(botId)}.`;
}
