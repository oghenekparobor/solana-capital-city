// Seed, backfill and refresh. Called from /scripts and from the job worker.
import {
  BUILDINGS_PER_DISTRICT,
  LANDMARKS_PER_DISTRICT,
  EXCLUDED_CATEGORIES,
  EXCLUDED_COINS,
  FALLBACK_DISTRICTS,
  MIN_DISTRICT_SIZE,
  PRIMARY_DISTRICTS,
  RESERVED_CATEGORY,
  SOLANA_NATIVE_OVERRIDES,
  type DistrictDef,
} from "../districts";
import { getMeta, migrate, pool, q, setMeta } from "../db";
import {
  categoriesList,
  cgCallCount,
  cgMode,
  coinsListWithPlatforms,
  marketChart,
  marketsByCategory,
  marketsPage,
  onchainCategoryPools,
  type CgMarket,
} from "./client";
import { mainPool } from "./onchain";

const MIN_CAP = 200_000;

export interface SeedReport {
  mode: string;
  missingCategories: string[];
  solanaSetSize: number;
  districts: { id: string; name: string; candidates: number; members: { id: string; cap: number }[]; replaced?: string }[];
  calls: number;
}

export async function seed(log = console.log): Promise<SeedReport> {
  await migrate();
  const startCalls = cgCallCount();

  // 1. Confirm category IDs exist.
  const cats = new Set((await categoriesList()).map((c) => c.category_id));
  const needed = [
    "solana-ecosystem",
    ...PRIMARY_DISTRICTS.flatMap((d) => d.categories),
    ...FALLBACK_DISTRICTS.flatMap((d) => d.categories),
    ...EXCLUDED_CATEGORIES,
    ...Object.keys(RESERVED_CATEGORY),
  ];
  const missingCategories = [...new Set(needed)].filter((c) => !cats.has(c));
  if (missingCategories.length) log(`! categories not found on CoinGecko: ${missingCategories.join(", ")}`);

  // 2. Platforms for every coin: Solana-native test and Solana mint addresses in one call.
  const list = await coinsListWithPlatforms();
  const platforms = new Map(list.map((c) => [c.id, c.platforms ?? {}]));
  const isSolanaNative = (id: string) => {
    if (SOLANA_NATIVE_OVERRIDES.includes(id)) return true;
    const keys = Object.keys(platforms.get(id) ?? {});
    return keys[0] === "solana";
  };
  const mintOf = (id: string) => platforms.get(id)?.solana || null;

  // 3. The Solana pool every district draws from.
  const solana = new Map<string, CgMarket>();
  for (const m of await marketsByCategory("solana-ecosystem", { minCap: MIN_CAP, maxPages: 12 })) solana.set(m.id, m);
  log(`Solana set: ${solana.size} coins (paged down to ~$${(MIN_CAP / 1e6).toFixed(1)}M cap)`);

  // 4. Exclusions: stablecoins, wrapped and bridged assets, SOL.
  const excluded = new Set(Object.keys(EXCLUDED_COINS));
  // Tokens a previous backfill found without any history on CoinGecko: no timelapse, no building.
  const noHistory: string[] = JSON.parse((await getMeta("no_history")) ?? "[]");
  noHistory.forEach((id) => excluded.add(id));
  if (noHistory.length) log(`Skipping tokens without history: ${noHistory.join(", ")}`);
  for (const c of EXCLUDED_CATEGORIES) {
    if (!cats.has(c)) continue;
    for (const m of await marketsByCategory(c, { minCap: MIN_CAP, maxPages: 4 })) excluded.add(m.id);
  }
  // Dollar-pegged yield products that no category catches: priced near $1 and barely moving.
  for (const m of solana.values()) {
    const p = m.current_price ?? 0;
    if (p >= 0.97 && p <= 1.2 && Math.abs(m.price_change_percentage_24h ?? 99) < 0.5) {
      if (!excluded.has(m.id) && (m.market_cap ?? 0) > 5e6) log(`  excluded as dollar-pegged: ${m.id} ($${p.toFixed(3)})`);
      excluded.add(m.id);
    }
  }
  const reserved = new Map<string, string>();
  for (const [c, district] of Object.entries(RESERVED_CATEGORY)) {
    for (const m of await marketsByCategory(c, { minCap: MIN_CAP, maxPages: 4 })) reserved.set(m.id, district);
  }

  // 5. Districts in priority order.
  const taken = new Set<string>();
  const capOf = (id: string) => solana.get(id)?.market_cap ?? 0;
  async function membersFor(d: DistrictDef) {
    const ids = new Set<string>();
    for (const c of d.categories) {
      if (!cats.has(c)) continue;
      for (const m of await marketsByCategory(c, { minCap: MIN_CAP, maxPages: 8 })) ids.add(m.id);
    }
    if (d.onchainCategory && cgMode() === "pro") {
      try {
        for (let page = 1; page <= 3; page++) {
          const res = await onchainCategoryPools(d.onchainCategory, page);
          for (const inc of res.included ?? []) if (inc.attributes?.coingecko_coin_id) ids.add(inc.attributes.coingecko_coin_id);
          if ((res.data ?? []).length < 20) break;
        }
      } catch (e) {
        log(`! onchain category ${d.onchainCategory} unavailable: ${(e as Error).message}`);
      }
    }
    const candidates = [...ids].filter(
      (id) =>
        solana.has(id) &&
        isSolanaNative(id) &&
        !excluded.has(id) &&
        !taken.has(id) &&
        (!reserved.has(id) || reserved.get(id) === d.id) &&
        capOf(id) > 0,
    );
    candidates.sort((a, b) => capOf(b) - capOf(a));
    return candidates;
  }

  const report: SeedReport = { mode: cgMode(), missingCategories, solanaSetSize: solana.size, districts: [], calls: 0 };
  const chosen: { def: DistrictDef; members: string[] }[] = [];
  const candidateCount: Record<string, number> = {};
  const thin: DistrictDef[] = [];
  for (const d of PRIMARY_DISTRICTS) {
    const cands = await membersFor(d);
    if (cands.length < MIN_DISTRICT_SIZE) {
      log(`! ${d.name} has only ${cands.length} Solana tokens, will be replaced`);
      thin.push(d);
      chosen.push({ def: d, members: [] });
      continue;
    }
    const members = cands.slice(0, BUILDINGS_PER_DISTRICT);
    members.forEach((id) => taken.add(id));
    chosen.push({ def: d, members });
    report.districts.push({ id: d.id, name: d.name, candidates: cands.length, members: members.map((id) => ({ id, cap: capOf(id) })) });
    candidateCount[d.id] = cands.length;
  }
  const fallbacks = [...FALLBACK_DISTRICTS];
  for (const d of thin) {
    const slot = chosen.findIndex((c) => c.def.id === d.id);
    let replaced = false;
    while (fallbacks.length && !replaced) {
      const f = fallbacks.shift()!;
      const cands = await membersFor(f);
      if (cands.length >= MIN_DISTRICT_SIZE) {
        const members = cands.slice(0, BUILDINGS_PER_DISTRICT);
        members.forEach((id) => taken.add(id));
        chosen[slot] = { def: f, members };
        report.districts.push({ id: f.id, name: f.name, candidates: cands.length, members: members.map((id) => ({ id, cap: capOf(id) })), replaced: d.name });
        candidateCount[f.id] = cands.length;
        replaced = true;
      }
    }
    if (!replaced) throw new Error(`Could not fill a replacement for ${d.name}`);
  }

  // 6. Write tokens and an initial snapshot in one transaction.
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const all = chosen.flatMap((c) => c.members.map((id, rank) => ({ id, district: c.def.id, rank })));
    await client.query(`DELETE FROM tokens WHERE NOT (coin_id = ANY($1))`, [all.map((a) => a.id)]);
    for (const a of all) {
      const m = solana.get(a.id)!;
      await client.query(
        `INSERT INTO tokens (coin_id, name, symbol, solana_mint, district, image, rank_in_district, tier, seeded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
         ON CONFLICT (coin_id) DO UPDATE SET name=EXCLUDED.name, symbol=EXCLUDED.symbol,
           solana_mint=EXCLUDED.solana_mint, district=EXCLUDED.district, image=EXCLUDED.image,
           rank_in_district=EXCLUDED.rank_in_district, tier=EXCLUDED.tier, seeded_at=now()`,
        [a.id, m.name, m.symbol.toUpperCase(), mintOf(a.id), a.district, m.image, a.rank,
         a.rank < LANDMARKS_PER_DISTRICT ? "landmark" : "longtail"],
      );
    }
    await insertMarkets(client, all.map((a) => solana.get(a.id)!), new Date(), "seed");
    await client.query(
      `INSERT INTO meta (key, value) VALUES ('districts', $1), ('seeded_at', $2), ('district_counts', $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify(chosen.map((c) => c.def.id)), new Date().toISOString(), JSON.stringify(candidateCount)],
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  report.calls = cgCallCount() - startCalls;
  return report;
}

type Queryable = { query: (text: string, params?: unknown[]) => Promise<unknown> };

async function insertMarkets(db: Queryable, rows: CgMarket[], at: Date, source: string) {
  if (!rows.length) return;
  const ts = new Date(Math.floor(at.getTime() / 60000) * 60000).toISOString();
  const values: unknown[] = [];
  const tuples = rows.map((m, i) => {
    values.push(m.id, ts, m.market_cap, m.total_volume, m.current_price, m.price_change_percentage_24h, source);
    const b = i * 7;
    return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`;
  });
  await db.query(
    `INSERT INTO snapshots (coin_id, ts, market_cap, volume, price, change_24h, source) VALUES ${tuples.join(",")}
     ON CONFLICT (coin_id, ts) DO UPDATE SET market_cap=EXCLUDED.market_cap, volume=EXCLUDED.volume,
       price=EXCLUDED.price, change_24h=EXCLUDED.change_24h, source=EXCLUDED.source`,
    values,
  );
}

export async function trackedTokens(tier?: "landmark" | "longtail") {
  return q<{ coin_id: string; name: string; symbol: string; district: string; solana_mint: string | null; pool_address: string | null; tier: string }>(
    `SELECT coin_id, name, symbol, district, solana_mint, pool_address, tier FROM tokens
      WHERE ($1::text IS NULL OR tier = $1) ORDER BY district, rank_in_district`,
    [tier ?? null],
  );
}

/** Main DEX pool for each landmark, for the live trade stream. One onchain call per token. */
export async function findPools(log = console.log, opts: { all?: boolean } = {}) {
  await migrate();
  const tokens = (await trackedTokens("landmark")).filter((t) => t.solana_mint && (opts.all || !t.pool_address));
  let found = 0;
  for (const [i, t] of tokens.entries()) {
    try {
      const pool = await mainPool(t.solana_mint!);
      if (pool) {
        await q(`UPDATE tokens SET pool_address = $2 WHERE coin_id = $1`, [t.coin_id, pool]);
        found++;
      }
      log(`[${i + 1}/${tokens.length}] ${t.coin_id}: ${pool ?? "no pool"}`);
    } catch (e) {
      log(`[${i + 1}/${tokens.length}] ${t.coin_id}: ${(e as Error).message}`);
    }
  }
  return { looked: tokens.length, found };
}

/** One market_chart call per token; hourly market cap and volume for the timelapse. */
export async function backfill(days = 30, log = console.log, opts: { missingOnly?: boolean } = {}) {
  await migrate();
  let tokens = await trackedTokens("landmark");
  if (opts.missingOnly) {
    const have = await q<{ coin_id: string }>(
      `SELECT coin_id FROM snapshots WHERE source = 'backfill' GROUP BY coin_id HAVING count(*) > $1`,
      [days * 24 * 0.5],
    );
    const done = new Set(have.map((h) => h.coin_id));
    tokens = tokens.filter((t) => !done.has(t.coin_id));
    log(`backfilling ${tokens.length} tokens without history`);
  }
  const gaps: { coinId: string; hours: number; expected: number }[] = [];
  const noHistory = new Set<string>(JSON.parse((await getMeta("no_history")) ?? "[]"));
  for (const [i, t] of tokens.entries()) {
    const chart = await marketChart(t.coin_id, days);
    const byHour = new Map<number, { mc: number | null; vol: number | null; price: number | null }>();
    const hour = (ms: number) => Math.round(ms / 3_600_000) * 3_600_000;
    const now = Date.now();
    for (const [ms, mc] of chart.market_caps) {
      if (now - ms < 30 * 60_000) continue; // the last point is "now"; the refresh job owns it
      byHour.set(hour(ms), { mc: mc || null, vol: null, price: null });
    }
    for (const [ms, v] of chart.total_volumes) {
      const e = byHour.get(hour(ms));
      if (e) e.vol = v;
    }
    for (const [ms, p] of chart.prices) {
      const e = byHour.get(hour(ms));
      if (e) e.price = p;
    }
    const rows = [...byHour.entries()].filter(([, e]) => e.mc && e.mc > 0);
    // Insert in chunks.
    for (let k = 0; k < rows.length; k += 500) {
      const chunk = rows.slice(k, k + 500);
      const values: unknown[] = [];
      const tuples = chunk.map(([ms, e], n) => {
        values.push(t.coin_id, new Date(ms).toISOString(), e.mc, e.vol, e.price);
        const b = n * 5;
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},'backfill')`;
      });
      await q(
        `INSERT INTO snapshots (coin_id, ts, market_cap, volume, price, source) VALUES ${tuples.join(",")}
         ON CONFLICT (coin_id, ts) DO NOTHING`,
        values,
      );
    }
    const expected = days * 24;
    if (rows.length < expected * 0.9) gaps.push({ coinId: t.coin_id, hours: rows.length, expected });
    if (rows.length === 0) noHistory.add(t.coin_id);
    log(`[${i + 1}/${tokens.length}] ${t.coin_id}: ${rows.length} hourly points${rows.length < expected * 0.9 ? "  <- GAP" : ""}`);
  }
  await setMeta("backfilled_at", new Date().toISOString());
  await setMeta("no_history", JSON.stringify([...noHistory]));
  return { tokens: tokens.length, gaps, noHistory: [...noHistory].filter((id) => tokens.some((t) => t.coin_id === id)) };
}

/** One /coins/markets call with every tracked ID. Writes nothing if the call fails. */
export async function refresh(log = console.log) {
  const tokens = await trackedTokens();
  if (!tokens.length) throw new Error("No tracked tokens. Run `npm run seed` first.");
  const rows = await marketsPage({ ids: tokens.map((t) => t.coin_id), perPage: 250 });
  const valid = rows.filter((r) => r.market_cap && r.market_cap > 0);
  await insertMarkets(pool(), valid, new Date(), "refresh");
  await setMeta("refreshed_at", new Date().toISOString());
  log(`refresh: ${valid.length}/${tokens.length} tokens updated`);
  return { updated: valid.length, tracked: tokens.length };
}
