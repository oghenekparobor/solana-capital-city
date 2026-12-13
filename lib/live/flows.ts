// Read models for the live layer: flow windows, recent trades, relay status, project cards.
import { cg } from "../coingecko/client";
import { getMeta, q } from "../db";
import { activeDistricts, districtName, latestSnapshotTime } from "../data";
import { flowHeadline, netByDistrict, topRotations } from "./logic";

export type FlowWindow = "now" | "day" | "week";

export async function relayStatus() {
  const [hb, mode] = [await getMeta("relay_heartbeat"), await getMeta("relay_mode")];
  const age = hb ? (Date.now() - Date.parse(hb)) / 1000 : null;
  return { live: age != null && age < 60, mode: mode ?? null, heartbeatAge: age };
}

/** "Now" is 5 minutes on the WebSocket stream; REST polling lags, so it uses 15. */
export async function nowMinutes() {
  return (await getMeta("relay_mode")) === "ws" ? 5 : 15;
}

async function windowStart(w: FlowWindow): Promise<Date> {
  const now = Date.now();
  if (w === "now") return new Date(now - (await nowMinutes()) * 60_000);
  if (w === "day") return new Date(Math.floor(now / 86_400_000) * 86_400_000);
  return new Date(now - 7 * 86_400_000);
}

export interface FlowsPayload {
  window: FlowWindow;
  label: string;
  from: string;
  /** Earliest stored trade: when the relay started, the window may cover less than it says. */
  coverageFrom: string | null;
  net: Record<string, number>;
  byToken: Record<string, number>;
  volume: number;
  trades: number;
  rotations: { from: string; to: string; usd: number }[];
  rotationCount: number;
  gate: { net: number | null; supply: number | null; usdc: number | null; usdt: number | null };
  reserve: { stables: number | null; pctOfCity: number | null };
  headline: string;
  extras: { trending: string[]; globalChange24h: number | null; launchesPerHour: number | null };
  status: Awaited<ReturnType<typeof relayStatus>>;
}

export async function flows(w: FlowWindow): Promise<FlowsPayload> {
  const districts = (await activeDistricts()).map((d) => d.id);
  const from = await windowStart(w);
  const rows = await q<{ district: string; coin_id: string; side: "buy" | "sell"; usd: number; n: number }>(
    `SELECT district, coin_id, side, sum(usd) AS usd, count(*)::int AS n FROM trades WHERE ts >= $1 GROUP BY 1, 2, 3`,
    [from.toISOString()],
  );
  const agg = rows.map((r) => ({ district: r.district, side: r.side, usd: Number(r.usd) }));
  const net = netByDistrict(agg, districts);
  const byToken: Record<string, number> = {};
  for (const r of rows) byToken[r.coin_id] = (byToken[r.coin_id] ?? 0) + (r.side === "buy" ? 1 : -1) * Number(r.usd);

  const rots = await q<{ from_district: string; to_district: string; usd: number }>(
    `SELECT from_district, to_district, usd FROM rotations WHERE ts >= $1`,
    [from.toISOString()],
  );
  const cover = await q<{ ts: Date | null }>(`SELECT min(ts) AS ts FROM trades`);

  // City gates: change in stablecoin supply over the window.
  const gNow = await q<{ ts: Date; usdc: number; usdt: number }>(`SELECT * FROM gate_snapshots ORDER BY ts DESC LIMIT 1`);
  const gThen = await q<{ ts: Date; usdc: number; usdt: number }>(
    `SELECT * FROM gate_snapshots WHERE ts >= $1 ORDER BY ts ASC LIMIT 1`,
    [from.toISOString()],
  );
  const supply = gNow[0] ? Number(gNow[0].usdc) + Number(gNow[0].usdt) : null;
  const then = gThen[0] ? Number(gThen[0].usdc) + Number(gThen[0].usdt) : null;

  // Exchange Square: stablecoins on the sidelines against the value of the city's buildings.
  const asOf = await latestSnapshotTime();
  let cityCap: number | null = null;
  if (asOf) {
    const c = await q<{ cap: number }>(
      `SELECT sum(mc) AS cap FROM (SELECT DISTINCT ON (s.coin_id) s.market_cap AS mc FROM snapshots s
         JOIN tokens t ON t.coin_id = s.coin_id WHERE t.tier = 'landmark' AND s.ts > $1::timestamptz - interval '3 hours'
        ORDER BY s.coin_id, s.ts DESC) x`,
      [asOf.toISOString()],
    );
    cityCap = Number(c[0]?.cap ?? 0) || null;
  }

  const trending = JSON.parse((await getMeta("trending")) ?? "{}") as { ids?: string[] };
  const global = JSON.parse((await getMeta("global")) ?? "{}") as { change24h?: number };
  const launches = JSON.parse((await getMeta("launches")) ?? "{}") as { perHour?: number };
  const mins = await nowMinutes();
  return {
    window: w,
    label: w === "now" ? `net, last ${mins} min` : w === "day" ? "net, today (UTC)" : "net, last 7 days",
    from: from.toISOString(),
    coverageFrom: cover[0]?.ts ? new Date(cover[0].ts).toISOString() : null,
    net,
    byToken,
    volume: agg.reduce((s, r) => s + r.usd, 0),
    trades: rows.reduce((s, r) => s + r.n, 0),
    rotations: topRotations(rots.map((r) => ({ fromDistrict: r.from_district, toDistrict: r.to_district, usd: Number(r.usd) })), 3),
    rotationCount: rots.length,
    gate: {
      net: supply != null && then != null && gThen[0].ts !== gNow[0].ts ? supply - then : supply != null ? 0 : null,
      supply,
      usdc: gNow[0] ? Number(gNow[0].usdc) : null,
      usdt: gNow[0] ? Number(gNow[0].usdt) : null,
    },
    reserve: { stables: supply, pctOfCity: supply && cityCap ? (supply / (supply + cityCap)) * 100 : null },
    headline: flowHeadline(net, districtName, w),
    extras: { trending: trending.ids ?? [], globalChange24h: global.change24h ?? null, launchesPerHour: launches.perHour ?? null },
    status: await relayStatus(),
  };
}

export interface HourlyPayload {
  /** ISO start of each hour, oldest first: the last 24 hours, the current hour included. */
  hours: string[];
  /** Net USD (buys minus sells) per district per hour, aligned with hours. */
  net: Record<string, number[]>;
  /** Trade count per hour across the city. */
  trades: number[];
  /** Notable moments for the timeline: the biggest trades and rotations. */
  events: { ts: string; kind: "whale" | "rotation"; coin?: string; from?: string; to?: string; side?: string; usd: number }[];
}

/** Hour-by-hour net flow per district over the last 24 hours: the Overview board. */
export async function hourly(): Promise<HourlyPayload> {
  const districts = (await activeDistricts()).map((d) => d.id);
  const end = new Date();
  end.setUTCMinutes(0, 0, 0);
  const start = new Date(end.getTime() - 23 * 3600_000);
  const hours = Array.from({ length: 24 }, (_, i) => new Date(start.getTime() + i * 3600_000).toISOString());
  const rows = await q<{ h: Date; district: string; side: "buy" | "sell"; usd: number; n: number }>(
    `SELECT date_trunc('hour', ts) AS h, district, side, sum(usd) AS usd, count(*)::int AS n
       FROM trades WHERE ts >= $1 GROUP BY 1, 2, 3`,
    [start.toISOString()],
  );
  const net: Record<string, number[]> = Object.fromEntries(districts.map((d) => [d, Array(24).fill(0)]));
  const trades: number[] = Array(24).fill(0);
  for (const r of rows) {
    const i = Math.round((new Date(r.h).getTime() - start.getTime()) / 3600_000);
    if (i < 0 || i > 23) continue;
    if (net[r.district]) net[r.district][i] += (r.side === "buy" ? 1 : -1) * Number(r.usd);
    trades[i] += r.n;
  }
  const whales = await q<{ ts: Date; coin_id: string; side: string; usd: number }>(
    `SELECT ts, coin_id, side, usd FROM trades WHERE ts >= $1 ORDER BY usd DESC LIMIT 6`,
    [start.toISOString()],
  );
  const rots = await q<{ ts: Date; from_district: string; to_district: string; usd: number }>(
    `SELECT ts, from_district, to_district, usd FROM rotations WHERE ts >= $1 ORDER BY usd DESC LIMIT 4`,
    [start.toISOString()],
  );
  const events: HourlyPayload["events"] = [
    ...whales.map((w) => ({ ts: new Date(w.ts).toISOString(), kind: "whale" as const, coin: w.coin_id, side: w.side, usd: Number(w.usd) })),
    ...rots.map((r) => ({ ts: new Date(r.ts).toISOString(), kind: "rotation" as const, from: r.from_district, to: r.to_district, usd: Number(r.usd) })),
  ].sort((a, b) => a.ts.localeCompare(b.ts));
  return { hours, net, trades, events };
}

/** Trades from the last few minutes, so movers appear on first load before the stream catches up. */
export async function recentTrades(minutes = 3) {
  const rows = await q<{ ts: Date; coin_id: string; district: string; side: "buy" | "sell"; usd: number; wallet: string | null; tx: string; home: string | null }>(
    `SELECT t.ts, t.coin_id, t.district, t.side, t.usd, t.wallet, t.tx, h.district AS home
       FROM trades t LEFT JOIN wallet_home h ON h.wallet = t.wallet
      WHERE t.ts > now() - ($1 || ' minutes')::interval ORDER BY t.ts DESC LIMIT 120`,
    [String(minutes)],
  );
  const rots = await q<{ ts: Date; wallet: string; from_coin: string; to_coin: string; from_district: string; to_district: string; usd: number; method: string }>(
    `SELECT * FROM rotations WHERE ts > now() - interval '15 minutes' ORDER BY ts DESC LIMIT 20`,
  );
  return {
    trades: rows.map((r) => ({
      coin: r.coin_id,
      d: r.district,
      side: r.side,
      usd: Number(r.usd),
      n: 1,
      wallet: r.wallet,
      home: r.home ?? r.district,
      tx: r.tx,
      ts: new Date(r.ts).getTime(),
    })),
    rotations: rots.map((r) => ({ wallet: r.wallet, from: r.from_coin, to: r.to_coin, fromD: r.from_district, toD: r.to_district, usd: Number(r.usd), ts: new Date(r.ts).getTime(), method: r.method, home: r.from_district })),
  };
}

// Coin detail is cached for an hour: descriptions and links rarely change.
const detailCache = new Map<string, { at: number; data: CoinDetail }>();
interface CoinDetail {
  description: string | null;
  homepage: string | null;
  twitter: string | null;
  categories: string[];
}

async function coinDetail(id: string): Promise<CoinDetail | null> {
  const hit = detailCache.get(id);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.data;
  try {
    const c = await cg<{
      description?: { en?: string };
      links?: { homepage?: string[]; twitter_screen_name?: string };
      categories?: string[];
    }>(`/coins/${encodeURIComponent(id)}`, { localization: "false", tickers: "false", market_data: "false", community_data: "false", developer_data: "false" });
    const text = (c.description?.en ?? "").replace(/<[^>]+>/g, "").trim();
    const data: CoinDetail = {
      description: text ? text.split(/(?<=\.)\s/).slice(0, 2).join(" ").slice(0, 320) : null,
      homepage: c.links?.homepage?.find((h) => h) ?? null,
      twitter: c.links?.twitter_screen_name || null,
      categories: (c.categories ?? []).slice(0, 4),
    };
    detailCache.set(id, { at: Date.now(), data });
    return data;
  } catch {
    return null;
  }
}

export async function tokenCard(id: string) {
  const t = await q<{ coin_id: string; name: string; symbol: string; district: string; image: string | null; tier: string; solana_mint: string | null; pool_address: string | null }>(
    `SELECT coin_id, name, symbol, district, image, tier, solana_mint, pool_address FROM tokens WHERE coin_id = $1`,
    [id],
  );
  if (!t[0]) return null;
  const s = await q<{ market_cap: number; volume: number; price: number; change_24h: number | null; ts: Date }>(
    `SELECT market_cap, volume, price, change_24h, ts FROM snapshots WHERE coin_id = $1 AND market_cap > 0 ORDER BY ts DESC LIMIT 1`,
    [id],
  );
  const flow = await q<{ win: string; net: number; vol: number; n: number }>(
    `SELECT CASE WHEN ts > now() - interval '5 minutes' THEN 'm5' ELSE 'h1' END AS win,
            sum(CASE WHEN side = 'buy' THEN usd ELSE -usd END) AS net, sum(usd) AS vol, count(*)::int AS n
       FROM trades WHERE coin_id = $1 AND ts > now() - interval '1 hour' GROUP BY 1`,
    [id],
  );
  const m5 = flow.find((f) => f.win === "m5");
  const h1 = flow.reduce((a, f) => a + Number(f.net), 0);
  const trades = await q<{ ts: Date; side: string; usd: number; wallet: string | null }>(
    `SELECT ts, side, usd, wallet FROM trades WHERE coin_id = $1 ORDER BY ts DESC LIMIT 6`,
    [id],
  );
  const rank = await q<{ n: number }>(
    `SELECT count(*)::int AS n FROM tokens WHERE district = $1 AND tier = $2 AND rank_in_district < (SELECT rank_in_district FROM tokens WHERE coin_id = $3)`,
    [t[0].district, t[0].tier, id],
  );
  return {
    coinId: id,
    name: t[0].name,
    symbol: t[0].symbol,
    district: t[0].district,
    districtName: districtName(t[0].district),
    image: t[0].image,
    landmark: t[0].tier === "landmark",
    rankInTier: (rank[0]?.n ?? 0) + 1,
    mint: t[0].solana_mint,
    pool: t[0].pool_address,
    marketCap: s[0] ? Number(s[0].market_cap) : null,
    volume: s[0] ? Number(s[0].volume) : null,
    price: s[0] ? Number(s[0].price) : null,
    change24h: s[0]?.change_24h != null ? Number(s[0].change_24h) : null,
    asOf: s[0]?.ts ? new Date(s[0].ts).toISOString() : null,
    netFlow5m: m5 ? Number(m5.net) : 0,
    netFlow1h: h1,
    recent: trades.map((r) => ({ ts: new Date(r.ts).toISOString(), side: r.side, usd: Number(r.usd), wallet: r.wallet })),
    detail: await coinDetail(id),
  };
}

export interface ReplayTrades {
  /** ISO start of each hour that has recorded trades, oldest first. */
  hours: {
    h: string;
    /** Trades recorded in the hour, and how many of them are included below. */
    total: number;
    trades: { coin: string; d: string; side: "buy" | "sell"; usd: number; wallet: string | null; home: string; tx: string; ts: number }[];
    rotations: { wallet: string; from: string; to: string; fromD: string; toD: string; usd: number; ts: number; home: string }[];
  }[];
}

/**
 * Recorded trades for a replay, per hour: the largest trades of each hour plus an even sample of
 * the rest, so the streets show whales, cars and residents in proportion. Rotations: the largest.
 */
export async function replayTrades(from: Date, to: Date, perHour = 60): Promise<ReplayTrades> {
  const big = Math.ceil(perHour / 3);
  const rows = await q<{ h: Date; total: number; ts: Date; coin_id: string; district: string; side: "buy" | "sell"; usd: number; wallet: string | null; tx: string; home: string | null }>(
    `SELECT x.h, x.total, x.ts, x.coin_id, x.district, x.side, x.usd, x.wallet, x.tx, wh.district AS home
       FROM (SELECT date_trunc('hour', t.ts) AS h, t.*,
                    count(*) OVER (PARTITION BY date_trunc('hour', t.ts))::int AS total,
                    row_number() OVER (PARTITION BY date_trunc('hour', t.ts) ORDER BY t.usd DESC) AS rb,
                    row_number() OVER (PARTITION BY date_trunc('hour', t.ts) ORDER BY md5(t.id)) AS rr
               FROM trades t WHERE t.ts >= $1 AND t.ts < $2) x
       LEFT JOIN wallet_home wh ON wh.wallet = x.wallet
      WHERE x.rb <= $3 OR x.rr <= $4
      ORDER BY x.ts`,
    [from.toISOString(), to.toISOString(), big, perHour - big],
  );
  const rots = await q<{ h: Date; ts: Date; wallet: string; from_coin: string; to_coin: string; from_district: string; to_district: string; usd: number }>(
    `SELECT h, ts, wallet, from_coin, to_coin, from_district, to_district, usd
       FROM (SELECT date_trunc('hour', ts) AS h, r.*,
                    row_number() OVER (PARTITION BY date_trunc('hour', ts) ORDER BY usd DESC) AS rn
               FROM rotations r WHERE ts >= $1 AND ts < $2) x
      WHERE rn <= $3 ORDER BY ts`,
    [from.toISOString(), to.toISOString(), Math.ceil(perHour / 6)],
  );
  const by = new Map<string, ReplayTrades["hours"][number]>();
  const hour = (h: Date, total = 0) => {
    const k = new Date(h).toISOString();
    let e = by.get(k);
    if (!e) by.set(k, (e = { h: k, total, trades: [], rotations: [] }));
    if (total) e.total = total;
    return e;
  };
  for (const r of rows)
    hour(r.h, r.total).trades.push({
      coin: r.coin_id,
      d: r.district,
      side: r.side,
      usd: Number(r.usd),
      wallet: r.wallet,
      home: r.home ?? r.district,
      tx: r.tx,
      ts: new Date(r.ts).getTime(),
    });
  for (const r of rots)
    hour(r.h).rotations.push({ wallet: r.wallet, from: r.from_coin, to: r.to_coin, fromD: r.from_district, toD: r.to_district, usd: Number(r.usd), ts: new Date(r.ts).getTime(), home: r.from_district });
  return { hours: [...by.values()].sort((a, b) => a.h.localeCompare(b.h)) };
}
