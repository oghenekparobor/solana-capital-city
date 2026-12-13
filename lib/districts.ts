// District definitions shared by the seed script, the API and the 3D scene.
// The order of DISTRICTS is the membership priority: a token that appears in two
// narratives belongs to the first district in this list.

export type DistrictId =
  | "meme-town"
  | "ai-row"
  | "defi-docks"
  | "depin-yards"
  | "stake-hill"
  | "launchpad-alley"
  | "game-garden"
  | "rwa-row";

export type Kit = "suburban" | "commercial" | "industrial";

export interface DistrictDef {
  id: DistrictId;
  name: string;
  narrative: string;
  /** CoinGecko coin category IDs, confirmed against /coins/categories/list on 7 Dec 2026. */
  categories: string[];
  /** GeckoTerminal onchain category whose pools add members (pro key only). */
  onchainCategory?: string;
  kit: Kit;
  tint: string;
  /** Construction fences from City Kit (Roads). */
  construction?: boolean;
}

export const PRIMARY_DISTRICTS: DistrictDef[] = [
  {
    id: "meme-town",
    name: "Meme Town",
    narrative: "Meme coins",
    categories: ["meme-token"],
    kit: "suburban",
    tint: "#f5c518",
  },
  {
    id: "ai-row",
    name: "AI Row",
    narrative: "AI tokens and agents",
    categories: ["artificial-intelligence", "ai-agents"],
    kit: "commercial",
    tint: "#9b5cff",
  },
  {
    id: "defi-docks",
    name: "DeFi Docks",
    narrative: "DEXs, lending, perps",
    categories: ["decentralized-finance-defi"],
    kit: "commercial",
    tint: "#3b82f6",
  },
  {
    id: "depin-yards",
    name: "DePIN Yards",
    narrative: "DePIN",
    categories: ["depin"],
    kit: "industrial",
    tint: "#f97316",
  },
  {
    id: "stake-hill",
    name: "Stake Hill",
    narrative: "Liquid staking tokens",
    categories: ["liquid-staking-tokens"],
    kit: "commercial",
    tint: "#22c55e",
  },
  {
    id: "launchpad-alley",
    name: "Launchpad Alley",
    narrative: "Launchpad tokens (pump.fun)",
    categories: ["pump-fun"],
    onchainCategory: "pump-fun",
    kit: "suburban",
    tint: "#ec4899",
    construction: true,
  },
];

/** Replacements for a district with fewer than five Solana tokens, in order. */
export const FALLBACK_DISTRICTS: DistrictDef[] = [
  {
    id: "game-garden",
    name: "Game Garden",
    narrative: "Gaming",
    categories: ["gaming"],
    kit: "suburban",
    tint: "#14b8a6",
  },
  {
    id: "rwa-row",
    name: "RWA Row",
    narrative: "Real-world assets",
    categories: ["real-world-assets-rwa"],
    kit: "commercial",
    tint: "#a3a3a3",
  },
];

export const ALL_DISTRICTS = [...PRIMARY_DISTRICTS, ...FALLBACK_DISTRICTS];

export function districtById(id: string): DistrictDef | undefined {
  return ALL_DISTRICTS.find((d) => d.id === id);
}

/** Categories whose members are never buildings: they would dwarf every district. */
export const EXCLUDED_CATEGORIES = [
  "stablecoins",
  "wrapped-tokens",
  "bridged-tokens",
  "yield-bearing-stablecoins",
  "tokenized-gold",
];

/** Coins excluded by hand, with the reason. */
export const EXCLUDED_COINS: Record<string, string> = {
  solana: "SOL itself is the unit of the city, not a building",
  "wrapped-solana": "wrapped SOL",
  "jupiter-perpetuals-liquidity-provider-token": "LP basket of SOL, ETH, BTC and stablecoins",
  "payfi-strategy-token-usdc": "USDC yield strategy token, tracks a stablecoin",
  "hastra-prime": "dollar-denominated yield token",
  "hastra-auto": "dollar-denominated yield token",
};

/**
 * Liquid staking tokens always live on Stake Hill, even if CoinGecko also tags them DeFi.
 * An LST is a SOL wrapper first; in DeFi Docks it would only mirror SOL's price.
 */
export const RESERVED_CATEGORY: Record<string, DistrictId> = {
  "liquid-staking-tokens": "stake-hill",
};

/**
 * Tokens whose primary chain listed by CoinGecko is not Solana but whose network now runs
 * on Solana. Everything else must list Solana as its first platform to count as a Solana token.
 */
export const SOLANA_NATIVE_OVERRIDES = ["render-token"];

/** Top tokens by market cap per district: each owns a city block and a tower. Shares use these. */
export const LANDMARKS_PER_DISTRICT = 8;
/** The next tokens by market cap: smaller buildings with street-level signs. */
export const LONG_TAIL_PER_DISTRICT = 24;
export const BUILDINGS_PER_DISTRICT = LANDMARKS_PER_DISTRICT + LONG_TAIL_PER_DISTRICT;
export const MIN_DISTRICT_SIZE = 5;

export const APP_NAME = "Capital City";
export const MEMO_APP_TAG = "capital-city";
