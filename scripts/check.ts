// npm run check: the day-one checks from the spec, against the configured key.
import "./env";
import { categoriesList, cg, cgMode, coinsListWithPlatforms, keyInfo, marketsPage, onchainCategoryPools } from "../lib/coingecko/client";
import { PRIMARY_DISTRICTS, FALLBACK_DISTRICTS } from "../lib/districts";
import { rpc } from "../lib/solana";

async function step(name: string, fn: () => Promise<string>) {
  try {
    console.log(`✔ ${name}: ${await fn()}`);
  } catch (e) {
    console.log(`✘ ${name}: ${(e as Error).message}`);
  }
}

(async () => {
  console.log(`CoinGecko mode: ${cgMode()}\n`);
  await step("/key quota", async () => (cgMode() === "public" ? "skipped (no key)" : JSON.stringify(await keyInfo())));
  await step("category IDs", async () => {
    const ids = new Set((await categoriesList()).map((c) => c.category_id));
    return [...PRIMARY_DISTRICTS, ...FALLBACK_DISTRICTS]
      .flatMap((d) => d.categories.map((c) => `${d.name}=${c}${ids.has(c) ? "" : " (MISSING)"}`))
      .join(", ");
  });
  await step("solana-ecosystem markets", async () => {
    const rows = await marketsPage({ category: "solana-ecosystem", perPage: 5 });
    return rows.map((r) => `${r.symbol} $${((r.market_cap ?? 0) / 1e6).toFixed(0)}M`).join(", ");
  });
  await step("Solana mint under platforms", async () => {
    const list = await coinsListWithPlatforms();
    const bonk = list.find((c) => c.id === "bonk");
    return `bonk -> ${bonk?.platforms?.solana ?? "missing"}`;
  });
  await step("/coins/{id} platforms", async () => {
    const coin = await cg<{ platforms: Record<string, string> }>("/coins/bonk", { localization: "false", tickers: "false", market_data: "false", community_data: "false", developer_data: "false" });
    return `solana=${coin.platforms.solana}`;
  });
  await step("onchain pump-fun pools", async () => {
    if (cgMode() !== "pro") return "skipped (paid plan only)";
    const r = await onchainCategoryPools("pump-fun");
    const withId = (r.included ?? []).filter((i) => i.attributes.coingecko_coin_id).length;
    return `${r.data.length} pools, ${withId} base tokens with a CoinGecko ID`;
  });
  await step("Solana RPC (Helius if keyed)", async () => `slot ${await rpc<number>("getSlot", [])}`);
})();
