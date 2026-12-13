import { cg, cgMode } from "./coingecko/client";
import { q } from "./db";
import { activeDistricts } from "./data";
import { walletHoldings } from "./solana";

export interface Residency {
  wallet: string;
  home: string | null;
  homePct: number;
  split: { district: string; name: string; tint: string; value: number; pct: number }[];
  outskirts: { tokens: number; value: number | null };
  trackedValue: number;
  holdings: { coinId: string; symbol: string; district: string; amount: number; value: number }[];
  label: string;
}

const cache = new Map<string, { at: number; data: Residency }>();

/** Prices for untracked mints, so "Outskirts" can show a value. Paid/demo keys only. */
async function priceMints(mints: string[]): Promise<Record<string, number>> {
  if (cgMode() === "public" || !mints.length) return {};
  const out: Record<string, number> = {};
  const chunk = cgMode() === "pro" ? 100 : 30;
  for (let i = 0; i < Math.min(mints.length, 200); i += chunk) {
    try {
      const res = await cg<{ data?: { attributes?: { token_prices?: Record<string, string | null> } } }>(
        `/onchain/simple/networks/solana/token_price/${mints.slice(i, i + chunk).join(",")}`,
      );
      for (const [k, v] of Object.entries(res.data?.attributes?.token_prices ?? {})) if (v) out[k] = Number(v);
    } catch {
      return out;
    }
  }
  return out;
}

export async function residency(wallet: string): Promise<Residency> {
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data;

  const districts = await activeDistricts();
  const holdings = await walletHoldings(wallet);
  const tokens = await q<{ coin_id: string; symbol: string; district: string; solana_mint: string; price: number | null }>(
    `SELECT t.coin_id, t.symbol, t.district, t.solana_mint,
            (SELECT price FROM snapshots s WHERE s.coin_id = t.coin_id AND s.price > 0 ORDER BY ts DESC LIMIT 1) AS price
       FROM tokens t WHERE t.solana_mint IS NOT NULL`,
  );
  const byMint = new Map(tokens.map((t) => [t.solana_mint, t]));

  const tracked: Residency["holdings"] = [];
  const untracked: string[] = [];
  for (const h of holdings) {
    const t = byMint.get(h.mint);
    if (t && t.price) tracked.push({ coinId: t.coin_id, symbol: t.symbol, district: t.district, amount: h.amount, value: h.amount * Number(t.price) });
    else untracked.push(h.mint);
  }
  const prices = await priceMints(untracked);
  const priced = untracked.filter((m) => prices[m] != null);
  const outskirtsValue = priced.length
    ? untracked.reduce((s, m) => s + (prices[m] ? prices[m] * (holdings.find((h) => h.mint === m)?.amount ?? 0) : 0), 0)
    : null;

  const trackedValue = tracked.reduce((s, h) => s + h.value, 0);
  const denom = trackedValue + (outskirtsValue ?? 0);
  const split = districts.map((d) => {
    const value = tracked.filter((h) => h.district === d.id).reduce((s, h) => s + h.value, 0);
    return { district: d.id, name: d.name, tint: d.tint, value, pct: denom > 0 ? (value / denom) * 100 : 0 };
  });
  const top = [...split].sort((a, b) => b.value - a.value)[0];
  const home = top && top.value > 0 ? top.district : null;
  const data: Residency = {
    wallet,
    home,
    homePct: home ? top.pct : 0,
    split,
    outskirts: { tokens: untracked.length, value: outskirtsValue },
    trackedValue,
    holdings: tracked.sort((a, b) => b.value - a.value),
    label: home ? `${top.name} resident, ${Math.round(top.pct)}% of bag` : "You live in the Outskirts.",
  };

  if (home) {
    await q(
      `INSERT INTO players (wallet, home_district) VALUES ($1, $2)
       ON CONFLICT (wallet) DO UPDATE SET home_district = EXCLUDED.home_district, updated_at = now()`,
      [wallet, home],
    );
  }
  cache.set(wallet, { at: Date.now(), data });
  return data;
}
