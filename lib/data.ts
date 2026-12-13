// Server-side read models built from stored snapshots. The app only ever serves stored data,
// so the demo works without a live CoinGecko key.
import { districtById, type DistrictDef } from "./districts";
import { getMeta, q } from "./db";
import { buildHeadline, routeCrowd, shares, shifts, topGainer, type Caps, type Route } from "./rotation";

export interface TokenRow {
  coin_id: string;
  name: string;
  symbol: string;
  district: string;
  image: string | null;
  solana_mint: string | null;
  tier: string;
  pool_address: string | null;
}

const TOKEN_COLS = `coin_id, name, symbol, district, image, solana_mint, tier, pool_address`;

export async function activeDistricts(): Promise<DistrictDef[]> {
  const raw = await getMeta("districts");
  const ids: string[] = raw ? JSON.parse(raw) : [];
  return ids.map((id) => districtById(id)).filter((d): d is DistrictDef => !!d);
}

export const districtName = (id: string) => districtById(id)?.name ?? id;

/** Market cap per coin from the latest snapshot at or before t (within 3 hours). */
export async function capsAt(t: Date): Promise<Record<string, number>> {
  const rows = await q<{ coin_id: string; market_cap: number }>(
    `SELECT DISTINCT ON (s.coin_id) s.coin_id, s.market_cap
       FROM snapshots s JOIN tokens t ON t.coin_id = s.coin_id
      WHERE s.ts <= $1 AND s.ts > $1::timestamptz - interval '3 hours' AND s.market_cap > 0
      ORDER BY s.coin_id, s.ts DESC`,
    [t.toISOString()],
  );
  return Object.fromEntries(rows.map((r) => [r.coin_id, Number(r.market_cap)]));
}

/** District caps at two times, using only tokens present at both so a data gap is not a shift. */
export function pairedDistrictCaps(
  tokens: { coin_id: string; district: string }[],
  districts: string[],
  a: Record<string, number>,
  b: Record<string, number>,
): [Caps, Caps] {
  const ca: Caps = Object.fromEntries(districts.map((d) => [d, 0]));
  const cb: Caps = Object.fromEntries(districts.map((d) => [d, 0]));
  for (const t of tokens) {
    if (!(t.district in ca)) continue;
    if (a[t.coin_id] > 0 && b[t.coin_id] > 0) {
      ca[t.district] += a[t.coin_id];
      cb[t.district] += b[t.coin_id];
    }
  }
  return [ca, cb];
}

export async function latestSnapshotTime(): Promise<Date | null> {
  const rows = await q<{ ts: Date | null }>(`SELECT max(ts) AS ts FROM snapshots`);
  return rows[0]?.ts ? new Date(rows[0].ts) : null;
}

export interface CityPayload {
  asOf: string | null;
  refreshedAt: string | null;
  districts: {
    id: string;
    name: string;
    narrative: string;
    kit: string;
    tint: string;
    construction: boolean;
    cap: number;
    share: number;
    shift: number;
    /** Solana tokens in this narrative beyond the drawn buildings: "+N more". */
    more: number;
  }[];
  buildings: {
    coinId: string;
    name: string;
    symbol: string;
    district: string;
    image: string | null;
    marketCap: number;
    volume: number;
    price: number | null;
    change24h: number | null;
    landmark: boolean;
    rank: number;
    pool: string | null;
  }[];
  routes: Route[];
  headline: ReturnType<typeof buildHeadline>;
}

export async function cityState(): Promise<CityPayload> {
  const districts = await activeDistricts();
  const ids: string[] = districts.map((d) => d.id);
  const asOf = await latestSnapshotTime();
  const allTokens = await q<TokenRow>(`SELECT ${TOKEN_COLS} FROM tokens ORDER BY district, rank_in_district`);
  // Shares and shifts use landmarks only, so long-tail churn never moves the headline.
  const tokens = allTokens.filter((t) => t.tier === "landmark");
  const counts: Record<string, number> = JSON.parse((await getMeta("district_counts")) ?? "{}");

  const latest = await q<{ coin_id: string; market_cap: number; volume: number; price: number; change_24h: number | null; ts: Date }>(
    `SELECT DISTINCT ON (coin_id) coin_id, market_cap, volume, price, change_24h, ts
       FROM snapshots WHERE market_cap > 0 ORDER BY coin_id, ts DESC`,
  );
  const latestBy = new Map(latest.map((r) => [r.coin_id, r]));

  let shiftBy: Caps = Object.fromEntries(ids.map((d) => [d, 0]));
  const capNow: Caps = Object.fromEntries(ids.map((d) => [d, 0]));
  let prev: Record<string, number> = {};
  if (asOf) {
    const now = await capsAt(asOf);
    prev = await capsAt(new Date(asOf.getTime() - 24 * 3600_000));
    const [a, b] = pairedDistrictCaps(tokens, ids, now, prev);
    shiftBy = shifts(a, b);
    for (const t of tokens) if (now[t.coin_id] > 0 && t.district in capNow) capNow[t.district] += now[t.coin_id];
  }
  const shareBy = shares(capNow);

  const prevPrice = asOf ? await pricesAt(new Date(asOf.getTime() - 24 * 3600_000)) : {};
  return {
    asOf: asOf?.toISOString() ?? null,
    refreshedAt: (await getMeta("refreshed_at")) ?? (await getMeta("seeded_at")),
    districts: districts.map((d) => ({
      id: d.id,
      name: d.name,
      narrative: d.narrative,
      kit: d.kit,
      tint: d.tint,
      construction: !!d.construction,
      cap: capNow[d.id] ?? 0,
      share: shareBy[d.id] ?? 0,
      shift: shiftBy[d.id] ?? 0,
      more: Math.max(0, (counts[d.id] ?? 0) - allTokens.filter((t) => t.district === d.id).length),
    })),
    buildings: allTokens
      .filter((t) => ids.includes(t.district))
      .map((t, _i, arr) => {
        const l = latestBy.get(t.coin_id);
        const p0 = prevPrice[t.coin_id];
        const change = l?.change_24h ?? (l?.price && p0 ? ((l.price - p0) / p0) * 100 : null);
        return {
          coinId: t.coin_id,
          name: t.name,
          symbol: t.symbol,
          district: t.district,
          image: t.image,
          marketCap: Number(l?.market_cap ?? 0),
          volume: Number(l?.volume ?? 0),
          price: l?.price != null ? Number(l.price) : null,
          change24h: change != null ? Number(change) : null,
          landmark: t.tier === "landmark",
          rank: arr.filter((x) => x.district === t.district).indexOf(t),
          pool: t.pool_address,
        };
      }),
    routes: routeCrowd(shiftBy),
    headline: buildHeadline(shiftBy, districtName),
  };
}

async function pricesAt(t: Date): Promise<Record<string, number>> {
  const rows = await q<{ coin_id: string; price: number }>(
    `SELECT DISTINCT ON (coin_id) coin_id, price FROM snapshots
      WHERE ts <= $1 AND ts > $1::timestamptz - interval '3 hours' AND price > 0
      ORDER BY coin_id, ts DESC`,
    [t.toISOString()],
  );
  return Object.fromEntries(rows.map((r) => [r.coin_id, Number(r.price)]));
}

export interface HistoryPayload {
  start: string;
  hours: number;
  /** First index the timelapse plays from (index - 24 is the comparison point). */
  playFrom: number;
  districts: { id: string; name: string; tint: string }[];
  tokens: { coinId: string; district: string; mc: (number | null)[]; vol: (number | null)[] }[];
  daily: { date: string; headline: string; shifts: Record<string, number>; shares: Record<string, number> }[];
}

/** Hourly market cap and volume per token, forward-filled, for the timelapse. */
export async function history(days: number): Promise<HistoryPayload> {
  const districts = await activeDistricts();
  const end = await latestSnapshotTime();
  const tokens = await q<TokenRow>(`SELECT ${TOKEN_COLS} FROM tokens WHERE tier = 'landmark' ORDER BY district, rank_in_district`);
  if (!end) return { start: new Date().toISOString(), hours: 0, playFrom: 0, districts: [], tokens: [], daily: [] };

  const endHour = Math.floor(end.getTime() / 3600_000) * 3600_000;
  // One extra day in front, so the first replayed hour already has a 24h-earlier point.
  const startHour = endHour - (days + 1) * 24 * 3600_000;
  const n = (days + 1) * 24 + 1;
  const rows = await q<{ coin_id: string; h: Date; mc: number; vol: number }>(
    `SELECT coin_id, date_trunc('hour', ts) AS h,
            (array_agg(market_cap ORDER BY ts DESC))[1] AS mc,
            (array_agg(volume ORDER BY ts DESC))[1] AS vol
       FROM snapshots
      WHERE ts >= $1 AND ts <= $2 AND market_cap > 0
      GROUP BY coin_id, h`,
    [new Date(startHour - 3 * 3600_000).toISOString(), end.toISOString()],
  );
  const series = new Map<string, { mc: (number | null)[]; vol: (number | null)[] }>();
  for (const t of tokens) series.set(t.coin_id, { mc: Array(n).fill(null), vol: Array(n).fill(null) });
  const sig = (x: number | null) => (x == null ? null : Number(Number(x).toPrecision(5)));
  // Values before the window seed the forward fill at index 0.
  const seedVals = new Map<string, { mc: number; vol: number; h: number }>();
  for (const r of rows) {
    const s = series.get(r.coin_id);
    if (!s) continue;
    const h = new Date(r.h).getTime();
    const idx = Math.round((h - startHour) / 3600_000);
    if (idx < 0) {
      const prev = seedVals.get(r.coin_id);
      if (!prev || prev.h < h) seedVals.set(r.coin_id, { mc: r.mc, vol: r.vol, h });
      continue;
    }
    if (idx >= n) continue;
    s.mc[idx] = sig(r.mc);
    s.vol[idx] = sig(r.vol);
  }
  for (const [id, s] of series) {
    const sv = seedVals.get(id);
    let lastMc: number | null = sv ? sig(sv.mc) : null;
    let lastVol: number | null = sv ? sig(sv.vol) : null;
    for (let i = 0; i < n; i++) {
      if (s.mc[i] == null) s.mc[i] = lastMc;
      else lastMc = s.mc[i];
      if (s.vol[i] == null) s.vol[i] = lastVol;
      else lastVol = s.vol[i];
    }
  }

  const daily = await q<{ date: string; district: string; share: number; shift: number; headline: string }>(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, district, share, shift, headline
       FROM district_daily WHERE date >= $1::date ORDER BY date`,
    [new Date(startHour).toISOString().slice(0, 10)],
  );
  const byDate = new Map<string, HistoryPayload["daily"][number]>();
  for (const r of daily) {
    const e = byDate.get(r.date) ?? { date: r.date, headline: r.headline, shifts: {}, shares: {} };
    e.shifts[r.district] = Number(r.shift);
    e.shares[r.district] = Number(r.share);
    byDate.set(r.date, e);
  }

  const active = new Set<string>(districts.map((d) => d.id));
  return {
    start: new Date(startHour).toISOString(),
    hours: n,
    playFrom: 24,
    districts: districts.map((d) => ({ id: d.id, name: d.name, tint: d.tint })),
    tokens: tokens
      .filter((t) => active.has(t.district))
      .map((t) => ({ coinId: t.coin_id, district: t.district, ...series.get(t.coin_id)! })),
    daily: [...byDate.values()],
  };
}

const DAY = 24 * 3600_000;
export const utcDate = (d: Date) => d.toISOString().slice(0, 10);
export const startOfUtcDay = (d: Date) => new Date(Math.floor(d.getTime() / DAY) * DAY);

/** Shares and shifts for a UTC day: 00:00 of the day to 00:00 of the next day. */
export async function dayShifts(date: string) {
  const districts = (await activeDistricts()).map((d) => d.id);
  const tokens = await q<{ coin_id: string; district: string }>(`SELECT coin_id, district FROM tokens WHERE tier = 'landmark'`);
  const start = new Date(`${date}T00:00:00Z`);
  const end = new Date(start.getTime() + DAY);
  const [a, b] = pairedDistrictCaps(tokens, districts, await capsAt(end), await capsAt(start));
  const covered = Object.values(a).some((x) => x > 0);
  return { covered, shares: shares(a), shifts: shifts(a, b) };
}

/**
 * Daily job, after 00:00 UTC. Writes district_daily for every finished day that has data,
 * then settles calls for those days and updates streaks.
 */
export async function settleDaily(log = console.log, now = new Date(), opts: { rebuild?: boolean } = {}) {
  // After a re-seed or backfill the history changed: recompute every unsettled day's row.
  if (opts.rebuild) {
    await q(`DELETE FROM district_daily WHERE date NOT IN (SELECT DISTINCT date FROM calls WHERE result IS NOT NULL)`);
  }
  const today = startOfUtcDay(now);
  const first = await q<{ ts: Date | null }>(`SELECT min(ts) AS ts FROM snapshots`);
  if (!first[0]?.ts) return { days: 0, settled: 0 };
  const firstDay = startOfUtcDay(new Date(new Date(first[0].ts).getTime() + DAY - 1));

  let days = 0;
  for (let d = firstDay.getTime(); d + DAY <= today.getTime(); d += DAY) {
    const date = utcDate(new Date(d));
    const exists = await q(`SELECT 1 FROM district_daily WHERE date = $1 LIMIT 1`, [date]);
    if (exists.length) continue;
    const { covered, shares: sh, shifts: sf } = await dayShifts(date);
    if (!covered) continue;
    const headline = buildHeadline(sf, districtName).text;
    for (const district of Object.keys(sf)) {
      await q(
        `INSERT INTO district_daily (district, date, share, shift, headline) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (district, date) DO UPDATE SET share=EXCLUDED.share, shift=EXCLUDED.shift, headline=EXCLUDED.headline`,
        [district, date, sh[district], sf[district], headline],
      );
    }
    days++;
    log(`district_daily ${date}: ${headline}`);
  }

  // Settle calls whose target day has ended.
  const pendingDates = await q<{ date: string }>(
    `SELECT DISTINCT to_char(date, 'YYYY-MM-DD') AS date FROM calls WHERE result IS NULL AND date < $1::date ORDER BY 1`,
    [utcDate(today)],
  );
  let settled = 0;
  for (const { date } of pendingDates) {
    const rows = await q<{ district: string; shift: number }>(`SELECT district, shift FROM district_daily WHERE date = $1`, [date]);
    if (!rows.length) {
      log(`! no district_daily for ${date}; calls stay pending`);
      continue;
    }
    const winner = topGainer(Object.fromEntries(rows.map((r) => [r.district, Number(r.shift)])));
    const calls = await q<{ wallet: string; district: string }>(`SELECT wallet, district FROM calls WHERE date = $1 AND result IS NULL`, [date]);
    for (const c of calls) {
      const ok = c.district === winner;
      await q(`UPDATE calls SET result = $3 WHERE wallet = $1 AND date = $2`, [c.wallet, date, ok ? "correct" : "wrong"]);
      await q(
        `INSERT INTO players (wallet, current_streak, best_streak, correct, total)
         VALUES ($1, $2, $2, $2, 1)
         ON CONFLICT (wallet) DO UPDATE SET
           current_streak = CASE WHEN $3 THEN players.current_streak + 1 ELSE 0 END,
           best_streak = GREATEST(players.best_streak, CASE WHEN $3 THEN players.current_streak + 1 ELSE 0 END),
           correct = players.correct + $2,
           total = players.total + 1,
           updated_at = now()`,
        [c.wallet, ok ? 1 : 0, ok],
      );
      settled++;
    }
    // A missed day resets the streak.
    await q(
      `UPDATE players SET current_streak = 0, updated_at = now()
        WHERE current_streak > 0 AND wallet NOT IN (SELECT wallet FROM calls WHERE date = $1)`,
      [date],
    );
    log(`settled ${calls.length} calls for ${date}; top gainer ${districtName(winner ?? "")}`);
  }
  return { days, settled };
}
