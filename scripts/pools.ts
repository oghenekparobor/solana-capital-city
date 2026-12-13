// npm run pools: find each landmark's main DEX pool for the live trade stream.
import "./env";
import { findPools } from "../lib/coingecko/pipeline";
import { pool } from "../lib/db";

findPools(console.log, { all: process.argv.includes("--all") })
  .then((r) => console.log(`\n${r.found}/${r.looked} landmark pools found.`))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
