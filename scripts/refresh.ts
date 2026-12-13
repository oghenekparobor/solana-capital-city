// npm run refresh: the 15-minute job. One /coins/markets call with all tracked IDs.
import "./env";
import { pool } from "../lib/db";
import { refresh } from "../lib/coingecko/pipeline";

refresh()
  .catch((e) => {
    console.error("refresh failed, no data written:", e.message);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
