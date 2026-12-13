import { Pool, type QueryResultRow } from "pg";

declare global {
  var __capitalCityPool: Pool | undefined;
}

export function pool(): Pool {
  if (!globalThis.__capitalCityPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
    globalThis.__capitalCityPool = new Pool({
      connectionString,
      max: 5,
      ssl: /sslmode=require|railway|neon|supabase/.test(connectionString)
        ? { rejectUnauthorized: false }
        : undefined,
    });
  }
  return globalThis.__capitalCityPool;
}

export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS tokens (
  coin_id      TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  symbol       TEXT NOT NULL,
  solana_mint  TEXT,
  district     TEXT NOT NULL,
  image        TEXT,
  rank_in_district INT NOT NULL DEFAULT 0,
  seeded_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tokens_mint_idx ON tokens (solana_mint);

CREATE TABLE IF NOT EXISTS snapshots (
  coin_id     TEXT NOT NULL,
  ts          TIMESTAMPTZ NOT NULL,
  market_cap  DOUBLE PRECISION,
  volume      DOUBLE PRECISION,
  price       DOUBLE PRECISION,
  change_24h  DOUBLE PRECISION,
  source      TEXT NOT NULL DEFAULT 'refresh',
  PRIMARY KEY (coin_id, ts)
);
CREATE INDEX IF NOT EXISTS snapshots_coin_ts_idx ON snapshots (coin_id, ts DESC);
CREATE INDEX IF NOT EXISTS snapshots_ts_idx ON snapshots (ts);

CREATE TABLE IF NOT EXISTS district_daily (
  district  TEXT NOT NULL,
  date      DATE NOT NULL,
  share     DOUBLE PRECISION NOT NULL,
  shift     DOUBLE PRECISION NOT NULL,
  headline  TEXT NOT NULL,
  PRIMARY KEY (district, date)
);

CREATE TABLE IF NOT EXISTS calls (
  wallet     TEXT NOT NULL,
  date       DATE NOT NULL,
  district   TEXT NOT NULL,
  signature  TEXT NOT NULL,
  method     TEXT NOT NULL DEFAULT 'memo',
  result     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet, date)
);

CREATE TABLE IF NOT EXISTS players (
  wallet          TEXT PRIMARY KEY,
  current_streak  INT NOT NULL DEFAULT 0,
  best_streak     INT NOT NULL DEFAULT 0,
  correct         INT NOT NULL DEFAULT 0,
  total           INT NOT NULL DEFAULT 0,
  home_district   TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Landmarks (top 8 per district) define shares and history; long-tail buildings are display only.
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'landmark';
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS pool_address TEXT;
CREATE INDEX IF NOT EXISTS tokens_pool_idx ON tokens (pool_address);

-- DEX trades on tracked pools, from the CoinGecko trade stream (or its REST equivalent).
CREATE TABLE IF NOT EXISTS trades (
  id        TEXT PRIMARY KEY,
  ts        TIMESTAMPTZ NOT NULL,
  coin_id   TEXT NOT NULL,
  district  TEXT NOT NULL,
  pool      TEXT NOT NULL,
  wallet    TEXT,
  side      TEXT NOT NULL,
  usd       DOUBLE PRECISION NOT NULL,
  tx        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS trades_ts_idx ON trades (ts);
CREATE INDEX IF NOT EXISTS trades_wallet_idx ON trades (wallet, ts);

-- A wallet that sold in one district and bought in another (same transaction, Helius-confirmed or within 10 minutes).
CREATE TABLE IF NOT EXISTS rotations (
  id            TEXT PRIMARY KEY,
  ts            TIMESTAMPTZ NOT NULL,
  wallet        TEXT NOT NULL,
  from_coin     TEXT NOT NULL,
  to_coin       TEXT NOT NULL,
  from_district TEXT NOT NULL,
  to_district   TEXT NOT NULL,
  usd           DOUBLE PRECISION NOT NULL,
  method        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rotations_ts_idx ON rotations (ts);

-- Stablecoin supply on Solana: money entering or leaving the city.
CREATE TABLE IF NOT EXISTS gate_snapshots (
  ts     TIMESTAMPTZ PRIMARY KEY,
  usdc   DOUBLE PRECISION NOT NULL,
  usdt   DOUBLE PRECISION NOT NULL
);

-- The Slum: Solana projects that collapsed (90%+ below their high) or went quiet (no liquidity,
-- no trades), from CoinGecko. Rules are fixed and published in lib/slum.ts.
CREATE TABLE IF NOT EXISTS slum (
  coin_id      TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  symbol       TEXT NOT NULL,
  image        TEXT,
  mint         TEXT,
  kind         TEXT NOT NULL,
  market_cap   DOUBLE PRECISION,
  ath          DOUBLE PRECISION,
  ath_change   DOUBLE PRECISION,
  ath_date     TIMESTAMPTZ,
  change_30d   DOUBLE PRECISION,
  change_1y    DOUBLE PRECISION,
  volume_24h   DOUBLE PRECISION,
  liquidity    DOUBLE PRECISION,
  buys_24h     INT,
  sells_24h    INT,
  gt_score     DOUBLE PRECISION,
  holders      INT,
  top_holders  JSONB,
  city_district TEXT,
  since        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Toll-gate crossings: a project moving into the slum or recovering out of it.
CREATE TABLE IF NOT EXISTS slum_events (
  id        SERIAL PRIMARY KEY,
  ts        TIMESTAMPTZ NOT NULL DEFAULT now(),
  coin_id   TEXT NOT NULL,
  name      TEXT NOT NULL,
  symbol    TEXT NOT NULL,
  direction TEXT NOT NULL,
  reason    TEXT NOT NULL,
  city_district TEXT
);
CREATE INDEX IF NOT EXISTS slum_events_ts_idx ON slum_events (ts);

-- Delisted Solana coins (CoinGecko status=inactive): names for the graveyard.
CREATE TABLE IF NOT EXISTS slum_graves (
  coin_id TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  symbol  TEXT NOT NULL,
  mint    TEXT
);

-- Home district of wallets seen trading, cached for an hour.
CREATE TABLE IF NOT EXISTS wallet_home (
  wallet     TEXT PRIMARY KEY,
  district   TEXT NOT NULL,
  method     TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export async function migrate(): Promise<void> {
  await pool().query(SCHEMA);
}

export async function setMeta(key: string, value: string): Promise<void> {
  await q(
    `INSERT INTO meta (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
}

export async function getMeta(key: string): Promise<string | null> {
  const rows = await q<{ value: string }>(`SELECT value FROM meta WHERE key = $1`, [key]);
  return rows[0]?.value ?? null;
}
