// The Slum: a district at the back of the city for Solana projects that collapsed or went quiet.
// Every resident is picked by a fixed, published rule over CoinGecko data, and the scene shows
// the number behind it, so the slum reports data and does not pass judgement on a project.
import { cg, coinsListWithPlatforms, type CgMarket } from "./coingecko/client";
import { getMeta, migrate, q, setMeta } from "./db";
import { EXCLUDED_CATEGORIES, EXCLUDED_COINS } from "./districts";

/** The published rules. The scene and the panel quote these numbers. */
export const SLUM_RULES = {
  /** Deep faller: price this far below its all-time high, or further (percent). */
  fallIn: -90,
  /** A faller leaves when it recovers above this (hysteresis, so a coin does not flicker at the line). */
  fallOut: -85,
  /** Ghost: CoinGecko 24h volume under this (USD)... */
  ghostVolume: 1_000,
  /** ...and onchain liquidity across its pools under this (USD). */
  ghostLiquidity: 10_000,
  /** A ghost leaves when its 24h volume passes this (USD). */
  ghostOut: 5_000,
  /** Trust: a GeckoTerminal score (0-100) under this puts a patrol car outside. */
  lowTrust: 30,
  /** Projects shown as buildings: the biggest collapses by former peak value. */
  shown: 36,
  /** Graves shown for delisted coins. */
  graves: 24,
} as const;

const CANDIDATE_PAGES = 4;
/** Staked-SOL tokens track SOL itself; their all-time highs on CoinGecko are often bad prints. */
/** Tokenized stocks and funds track an outside price, so they are not projects either. */
const NOT_PROJECTS = ["liquid-staked-sol", "liquid-restaked-sol", "liquid-staking-tokens", "tokenized-stock", "xstocks-ecosystem", "tokenized-assets", "real-world-assets-rwa"];

interface Market extends CgMarket {
  ath: number | null;
  ath_change_percentage: number | null;
  ath_date: string | null;
  price_change_percentage_30d_in_currency?: number | null;
  price_change_percentage_1y_in_currency?: number | null;
}

interface PoolsRes {
  data: {
    attributes: {
      reserve_in_usd: string | null;
      volume_usd?: { h24?: string };
      transactions?: { h24?: { buys?: number; sells?: number } };
    };
    relationships?: { base_token?: { data?: { id: string } } };
  }[];
}
interface InfoRes {
  data: { attributes: { gt_score?: number | null; holders?: { count?: number | null } | null } };
}
interface HoldersRes {
  data: { attributes: { holders: { address: string; percentage: string; value: string | null }[] } };
}

/** Former peak value, a rough size of the collapse: today's cap scaled back up to the ATH price. */
const peakOf = (m: { market_cap: number | null; ath_change_percentage: number | null }) =>
  (m.market_cap ?? 0) / Math.max(0.0001, 1 + (m.ath_change_percentage ?? 0) / 100);

async function onchain(mint: string) {
  const pools = await cg<PoolsRes>(`/onchain/networks/solana/tokens/${mint}/pools`, { page: 1 }).catch(() => null);
  let liquidity = 0, volume = 0, buys = 0, sells = 0;
  for (const p of pools?.data ?? []) {
    liquidity += Number(p.attributes.reserve_in_usd ?? 0);
    volume += Number(p.attributes.volume_usd?.h24 ?? 0);
    buys += p.attributes.transactions?.h24?.buys ?? 0;
    sells += p.attributes.transactions?.h24?.sells ?? 0;
  }
  return { liquidity, volume, buys, sells, found: !!pools };
}

/** Rebuild the slum from CoinGecko; record toll-gate crossings against the previous run. */
export async function buildSlum(log = console.log) {
  await migrate();
  const R = SLUM_RULES;

  // Solana-native coins and their mints, and the delisted ones for the graveyard.
  const list = await coinsListWithPlatforms();
  const mintOf = new Map<string, string>();
  for (const c of list) if (Object.keys(c.platforms ?? {})[0] === "solana" && c.platforms.solana) mintOf.set(c.id, c.platforms.solana);
  const inactive = await cg<{ id: string; name: string; symbol: string; platforms?: Record<string, string> }[]>("/coins/list", { status: "inactive", include_platform: "true" });
  const dead = inactive.filter((c) => c.id && c.platforms?.solana);
  await setMeta("slum_dead_count", String(dead.length));
  // A stable pick of names, so the graveyard does not change every run.
  const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const graves = [...dead].sort((a, b) => hash(a.id) - hash(b.id)).slice(0, R.graves);
  await q(`DELETE FROM slum_graves`);
  for (const g of graves) await q(`INSERT INTO slum_graves (coin_id, name, symbol, mint) VALUES ($1,$2,$3,$4)`, [g.id, g.name, g.symbol, g.platforms?.solana ?? null]);
  log(`Delisted Solana coins: ${dead.length} (${graves.length} graves)`);

  // Candidates: the Solana ecosystem by market cap, without stablecoins and wrapped assets.
  const excluded = new Set(Object.keys(EXCLUDED_COINS));
  for (const c of [...EXCLUDED_CATEGORIES, ...NOT_PROJECTS])
    for (const m of await cg<CgMarket[]>("/coins/markets", { vs_currency: "usd", category: c, per_page: 250, page: 1 }).catch(() => [])) excluded.add(m.id);
  const markets: Market[] = [];
  for (let page = 1; page <= CANDIDATE_PAGES; page++) {
    const rows = await cg<Market[]>("/coins/markets", {
      vs_currency: "usd",
      category: "solana-ecosystem",
      order: "market_cap_desc",
      per_page: 250,
      page,
      price_change_percentage: "30d,1y",
    });
    markets.push(...rows);
    if (rows.length < 250) break;
  }
  // City landmarks keep their towers whatever their chart; the slum houses everyone else. A
  // landmark that loses its place and qualifies is evicted to the slum (a truck at the toll gate).
  const city = new Map((await q<{ coin_id: string; district: string; tier: string }>(`SELECT coin_id, district, tier FROM tokens`)).map((r) => [r.coin_id, r]));
  const native = markets.filter((m) => mintOf.has(m.id) && !excluded.has(m.id) && m.ath && m.ath_change_percentage != null && city.get(m.id)?.tier !== "landmark");
  log(`Candidates: ${native.length} Solana-native coins (city landmarks excluded)`);

  const prev = new Map((await q<{ coin_id: string; kind: string }>(`SELECT coin_id, kind FROM slum`)).map((r) => [r.coin_id, r.kind]));
  const first = (await getMeta("slum_built_at")) == null;
  const cityDistrict = (id: string) => city.get(id)?.district ?? null;

  // Fallers by rule, with hysteresis for the ones already inside.
  const fallers = native.filter((m) => m.ath_change_percentage! <= (prev.has(m.id) ? R.fallOut : R.fallIn));
  // Ghost candidates: barely traded on CoinGecko; confirmed by onchain liquidity below.
  const quiet = native.filter((m) => !fallers.includes(m) && (m.total_volume ?? 0) < (prev.get(m.id) === "ghost" ? R.ghostOut : R.ghostVolume));

  const rows: { m: Market; kind: "faller" | "ghost"; oc: Awaited<ReturnType<typeof onchain>> | null }[] = [];
  for (const m of quiet.slice(0, 30)) {
    const oc = await onchain(mintOf.get(m.id)!);
    if (oc.found && oc.liquidity < R.ghostLiquidity) rows.push({ m, kind: "ghost", oc });
  }
  // Onchain detail for the fallers that will stand as buildings; the rest are counted only.
  const byPeak = [...fallers].sort((a, b) => peakOf(b) - peakOf(a));
  const shownFallers = Math.max(0, R.shown - Math.min(rows.length, 8));
  for (const [i, m] of byPeak.entries()) rows.push({ m, kind: "faller", oc: i < shownFallers ? await onchain(mintOf.get(m.id)!) : null });
  log(`Fallers: ${fallers.length} · ghosts: ${rows.filter((r) => r.kind === "ghost").length}`);

  const now = new Date();
  const keep = new Set<string>();
  const shownIds = new Set([...rows.filter((r) => r.kind === "ghost").slice(0, 8), ...rows.filter((r) => r.kind === "faller").slice(0, shownFallers)].map((r) => r.m.id));
  for (const { m, kind, oc } of rows) {
    keep.add(m.id);
    let gt: number | null = null, holders: number | null = null, top: unknown = null;
    if (shownIds.has(m.id)) {
      const mint = mintOf.get(m.id)!;
      const info = await cg<InfoRes>(`/onchain/networks/solana/tokens/${mint}/info`).catch(() => null);
      gt = info?.data.attributes.gt_score ?? null;
      holders = info?.data.attributes.holders?.count ?? null;
      const th = await cg<HoldersRes>(`/onchain/networks/solana/tokens/${mint}/top_holders`).catch(() => null);
      top = (th?.data.attributes.holders ?? []).slice(0, 5).map((h) => ({ address: h.address, pct: Number(h.percentage), usd: h.value == null ? null : Number(h.value) }));
    }
    await q(
      `INSERT INTO slum (coin_id, name, symbol, image, mint, kind, market_cap, ath, ath_change, ath_date, change_30d, change_1y,
                         volume_24h, liquidity, buys_24h, sells_24h, gt_score, holders, top_holders, city_district, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       ON CONFLICT (coin_id) DO UPDATE SET name = EXCLUDED.name, symbol = EXCLUDED.symbol, image = EXCLUDED.image, kind = EXCLUDED.kind,
         market_cap = EXCLUDED.market_cap, ath = EXCLUDED.ath, ath_change = EXCLUDED.ath_change, ath_date = EXCLUDED.ath_date,
         change_30d = EXCLUDED.change_30d, change_1y = EXCLUDED.change_1y, volume_24h = EXCLUDED.volume_24h,
         liquidity = COALESCE(EXCLUDED.liquidity, slum.liquidity), buys_24h = COALESCE(EXCLUDED.buys_24h, slum.buys_24h),
         sells_24h = COALESCE(EXCLUDED.sells_24h, slum.sells_24h), gt_score = COALESCE(EXCLUDED.gt_score, slum.gt_score),
         holders = COALESCE(EXCLUDED.holders, slum.holders), top_holders = COALESCE(EXCLUDED.top_holders, slum.top_holders),
         city_district = EXCLUDED.city_district, updated_at = EXCLUDED.updated_at`,
      [
        m.id, m.name, m.symbol.toUpperCase(), m.image, mintOf.get(m.id), kind, m.market_cap, m.ath, m.ath_change_percentage, m.ath_date,
        m.price_change_percentage_30d_in_currency ?? null, m.price_change_percentage_1y_in_currency ?? null, m.total_volume,
        oc?.liquidity ?? null, oc?.buys ?? null, oc?.sells ?? null, gt, holders, top == null ? null : JSON.stringify(top), cityDistrict(m.id), now,
      ],
    );
    if (!first && !prev.has(m.id)) {
      const reason = city.get(m.id)?.tier === "landmark" ? "" : city.has(m.id) ? `evicted from ${cityDistrict(m.id)}: fell ${Math.abs(m.ath_change_percentage!).toFixed(1)}% below its high` : kind === "ghost" ? `went quiet: $${Math.round(m.total_volume ?? 0)} traded in 24h` : `fell ${Math.abs(m.ath_change_percentage!).toFixed(1)}% below its high`;
      await q(`INSERT INTO slum_events (coin_id, name, symbol, direction, reason, city_district) VALUES ($1,$2,$3,'in',$4,$5)`, [m.id, m.name, m.symbol.toUpperCase(), reason, cityDistrict(m.id)]);
    }
  }
  // Leavers: seen this run and no longer qualifying. Coins not in this run's pages are kept.
  const seen = new Set(markets.map((m) => m.id));
  for (const [id, kind] of prev) {
    if (keep.has(id) || !seen.has(id)) continue;
    // Excluded by category (not a project): leaves without a crossing.
    if (excluded.has(id)) {
      await q(`DELETE FROM slum WHERE coin_id = $1`, [id]);
      continue;
    }
    const m = markets.find((x) => x.id === id)!;
    const reason = city.get(id)?.tier === "landmark" ? `back in the city: a top-8 project in its district again` : kind === "ghost" ? `trading again: $${Math.round(m.total_volume ?? 0)} in 24h` : `recovered to ${Math.abs(m.ath_change_percentage ?? 0).toFixed(1)}% below its high`;
    await q(`INSERT INTO slum_events (coin_id, name, symbol, direction, reason, city_district) VALUES ($1,$2,$3,'out',$4,$5)`, [id, m.name, m.symbol.toUpperCase(), reason, cityDistrict(id)]);
    await q(`DELETE FROM slum WHERE coin_id = $1`, [id]);
  }
  await setMeta("slum_built_at", now.toISOString());
  log(`Slum built: ${rows.length} residents${first ? " (first run: no crossings recorded)" : ""}`);
  return { residents: rows.length };
}

export interface SlumResident {
  coinId: string;
  name: string;
  symbol: string;
  image: string | null;
  kind: "faller" | "ghost";
  marketCap: number | null;
  athChange: number | null;
  athDate: string | null;
  change30d: number | null;
  change1y: number | null;
  volume24h: number | null;
  liquidity: number | null;
  buys24h: number | null;
  sells24h: number | null;
  gtScore: number | null;
  holders: number | null;
  topHolders: { address: string; pct: number; usd: number | null }[];
  cityDistrict: string | null;
  since: string;
}
export interface SlumPayload {
  rules: typeof SLUM_RULES;
  builtAt: string | null;
  counts: { fallers: number; ghosts: number; dead: number };
  /** Shown as buildings, biggest collapse first; the scene gives each a lot in this order. */
  residents: SlumResident[];
  graves: { coinId: string; name: string; symbol: string }[];
  events: { id: number; ts: string; coinId: string; name: string; symbol: string; direction: "in" | "out"; reason: string; cityDistrict: string | null }[];
}

export async function slumPayload(): Promise<SlumPayload> {
  const rows = await q<Record<string, unknown>>(`SELECT * FROM slum ORDER BY kind, (market_cap / GREATEST(0.0001, 1 + ath_change / 100)) DESC NULLS LAST`);
  const n = (v: unknown) => (v == null ? null : Number(v));
  const all: SlumResident[] = rows.map((r) => ({
    coinId: r.coin_id as string,
    name: r.name as string,
    symbol: r.symbol as string,
    image: (r.image as string) ?? null,
    kind: r.kind as "faller" | "ghost",
    marketCap: n(r.market_cap),
    athChange: n(r.ath_change),
    athDate: r.ath_date ? new Date(r.ath_date as string).toISOString() : null,
    change30d: n(r.change_30d),
    change1y: n(r.change_1y),
    volume24h: n(r.volume_24h),
    liquidity: n(r.liquidity),
    buys24h: n(r.buys_24h),
    sells24h: n(r.sells_24h),
    gtScore: n(r.gt_score),
    holders: n(r.holders),
    topHolders: (r.top_holders as SlumResident["topHolders"]) ?? [],
    cityDistrict: (r.city_district as string) ?? null,
    since: new Date(r.since as string).toISOString(),
  }));
  const fallers = all.filter((r) => r.kind === "faller");
  const ghosts = all.filter((r) => r.kind === "ghost");
  const residents = [...ghosts.slice(0, 8), ...fallers].slice(0, SLUM_RULES.shown);
  const graves = await q<{ coin_id: string; name: string; symbol: string }>(`SELECT coin_id, name, symbol FROM slum_graves ORDER BY name`);
  const events = await q<{ id: number; ts: Date; coin_id: string; name: string; symbol: string; direction: "in" | "out"; reason: string; city_district: string | null }>(
    `SELECT * FROM slum_events WHERE ts > now() - interval '7 days' ORDER BY ts DESC LIMIT 40`,
  );
  return {
    rules: SLUM_RULES,
    builtAt: await getMeta("slum_built_at"),
    counts: { fallers: fallers.length, ghosts: ghosts.length, dead: Number((await getMeta("slum_dead_count")) ?? 0) },
    residents,
    graves: graves.map((g) => ({ coinId: g.coin_id, name: g.name, symbol: g.symbol.toUpperCase() })),
    events: events.map((e) => ({ id: e.id, ts: new Date(e.ts).toISOString(), coinId: e.coin_id, name: e.name, symbol: e.symbol, direction: e.direction, reason: e.reason, cityDistrict: e.city_district })),
  };
}
