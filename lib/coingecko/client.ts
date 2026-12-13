// Typed server-side CoinGecko client. Never import this from a client component:
// the key must stay on the server.

type Mode = "pro" | "demo" | "public";

function config(): { mode: Mode; base: string; headers: Record<string, string>; minIntervalMs: number } {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const type = (process.env.COINGECKO_API_KEY_TYPE ?? "pro").trim().toLowerCase();
  const override = Number(process.env.COINGECKO_MIN_INTERVAL_MS);
  if (key && type !== "demo") {
    return {
      mode: "pro",
      base: "https://pro-api.coingecko.com/api/v3",
      headers: { "x-cg-pro-api-key": key },
      // Analyst plan: 500 calls/min. Stay well under it.
      minIntervalMs: override || 150,
    };
  }
  if (key) {
    return {
      mode: "demo",
      base: "https://api.coingecko.com/api/v3",
      headers: { "x-cg-demo-api-key": key },
      minIntervalMs: override || 2100, // 30 calls/min
    };
  }
  return {
    mode: "public",
    base: "https://api.coingecko.com/api/v3",
    headers: {},
    minIntervalMs: override || 6500, // keyless: roughly 5-15 calls/min
  };
}

let lastCall = 0;
let callCount = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function cgMode(): Mode {
  return config().mode;
}

export function cgCallCount(): number {
  return callCount;
}

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** GET a CoinGecko path with throttling and retry on 429 / 5xx. */
export async function cg<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const { base, headers, minIntervalMs, mode } = config();
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));

  let attempt = 0;
  for (;;) {
    const wait = lastCall + minIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    callCount++;
    const label = `${path}${url.search ? "?" + url.searchParams.toString() : ""}`;
    console.log(`[coingecko:${mode}] #${callCount} GET ${label}`);

    let res: Response;
    try {
      res = await fetch(url, { headers: { accept: "application/json", ...headers }, cache: "no-store" });
    } catch (e) {
      if (attempt++ < 4) {
        await sleep(2000 * attempt);
        continue;
      }
      throw e;
    }
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 429 || res.status >= 500) && attempt++ < 6) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const backoff = retryAfter > 0 ? retryAfter * 1000 : Math.min(60000, 5000 * 2 ** (attempt - 1));
      console.warn(`[coingecko] ${res.status} on ${path}, retrying in ${Math.round(backoff / 1000)}s`);
      await sleep(backoff);
      continue;
    }
    const body = await res.text().catch(() => "");
    throw new CoinGeckoError(`CoinGecko ${res.status} on ${path}: ${body.slice(0, 200)}`, res.status);
  }
}

// ---- Response types (only the fields we use) ----

export interface CgMarket {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_24h: number | null;
  last_updated: string | null;
}

export interface CgCoinListItem {
  id: string;
  symbol: string;
  name: string;
  platforms: Record<string, string>;
}

export interface CgMarketChart {
  prices: [number, number][];
  market_caps: [number, number][];
  total_volumes: [number, number][];
}

// ---- Endpoints ----

export const categoriesList = () =>
  cg<{ category_id: string; name: string }[]>("/coins/categories/list");

export const keyInfo = () => cg<Record<string, unknown>>("/key");

export function marketsPage(opts: { category?: string; ids?: string[]; page?: number; perPage?: number }) {
  return cg<CgMarket[]>("/coins/markets", {
    vs_currency: "usd",
    category: opts.category,
    ids: opts.ids?.join(","),
    order: "market_cap_desc",
    per_page: opts.perPage ?? 250,
    page: opts.page ?? 1,
    price_change_percentage: "24h",
  });
}

/** Page through a category until a page is short, the caps fall below minCap, or maxPages is hit. */
export async function marketsByCategory(category: string, opts: { minCap?: number; maxPages?: number } = {}) {
  const out: CgMarket[] = [];
  const maxPages = opts.maxPages ?? 10;
  for (let page = 1; page <= maxPages; page++) {
    const rows = await marketsPage({ category, page });
    out.push(...rows);
    const last = rows[rows.length - 1];
    if (rows.length < 250) break;
    if (opts.minCap && (last?.market_cap ?? 0) < opts.minCap) break;
  }
  return out;
}

export const coinsListWithPlatforms = () =>
  cg<CgCoinListItem[]>("/coins/list", { include_platform: "true" });

export const marketChart = (id: string, days: number) =>
  cg<CgMarketChart>(`/coins/${encodeURIComponent(id)}/market_chart`, { vs_currency: "usd", days });

/** pump.fun pools from GeckoTerminal data (onchain endpoints are on paid plans). */
export const onchainCategoryPools = (category: string, page = 1) =>
  cg<{
    data: { relationships?: { base_token?: { data?: { id: string } } } }[];
    included?: { id: string; type: string; attributes: { address: string; coingecko_coin_id: string | null; name: string; symbol: string } }[];
  }>(`/onchain/categories/${encodeURIComponent(category)}/pools`, {
    include: "base_token",
    sort: "h24_volume_usd_desc",
    page,
  });
