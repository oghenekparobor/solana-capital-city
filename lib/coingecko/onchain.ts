// Onchain (GeckoTerminal) data. With a paid CoinGecko key these go through
// pro-api.coingecko.com/api/v3/onchain; without one, through GeckoTerminal's public API,
// which is CoinGecko's own onchain service and returns the same JSON:API shapes.
import { cg, cgMode } from "./client";

const GT_BASE = "https://api.geckoterminal.com/api/v2";
const GT_INTERVAL = 2200; // public limit is 30 calls/min
let gtLast = 0;
let gtCalls = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const onchainKeyed = () => cgMode() === "pro";
export const onchainCallCount = () => gtCalls;

async function gt<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  if (onchainKeyed()) return cg<T>(`/onchain${path}`, params);
  const url = new URL(GT_BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    const wait = gtLast + GT_INTERVAL - Date.now();
    if (wait > 0) await sleep(wait);
    gtLast = Date.now();
    gtCalls++;
    let res: Response;
    try {
      res = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
    } catch (e) {
      if (attempt < 3) {
        await sleep(3000 * (attempt + 1));
        continue;
      }
      throw e;
    }
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep(Math.min(60000, 8000 * 2 ** attempt));
      continue;
    }
    throw new Error(`GeckoTerminal ${res.status} on ${path}`);
  }
}

export interface GtPool {
  id: string;
  attributes: {
    address: string;
    name: string;
    reserve_in_usd: string | null;
    volume_usd: { m5?: string; h1?: string; h24?: string };
  };
  relationships?: { base_token?: { data?: { id: string } }; quote_token?: { data?: { id: string } } };
}

export interface GtTrade {
  id: string;
  attributes: {
    block_timestamp: string;
    tx_hash: string;
    tx_from_address: string | null;
    kind: "buy" | "sell";
    volume_in_usd: string;
    from_token_address: string;
    to_token_address: string;
  };
}

/** Pools for a token; the main pool is the one with the most 24h volume where the token is the base. */
export async function mainPool(mint: string): Promise<string | null> {
  const res = await gt<{ data: GtPool[] }>(`/networks/solana/tokens/${mint}/pools`, { page: 1 });
  const pools = (res.data ?? []).filter((p) => p.relationships?.base_token?.data?.id === `solana_${mint}`);
  const pick = (pools.length ? pools : res.data ?? []).sort(
    (a, b) => Number(b.attributes.volume_usd?.h24 ?? 0) - Number(a.attributes.volume_usd?.h24 ?? 0),
  )[0];
  return pick?.attributes.address ?? null;
}

/** The last 300 trades on a pool within 24 hours, newest first. */
export async function poolTrades(pool: string): Promise<GtTrade[]> {
  const res = await gt<{ data: GtTrade[] }>(`/networks/solana/pools/${pool}/trades`);
  return res.data ?? [];
}

/** Recently created Solana pools: drives the launch counter. */
export async function newPools(): Promise<{ attributes: { address: string; name: string; pool_created_at: string } }[]> {
  const res = await gt<{ data: { attributes: { address: string; name: string; pool_created_at: string } }[] }>(
    `/networks/solana/new_pools`,
    { page: 1 },
  );
  return res.data ?? [];
}
