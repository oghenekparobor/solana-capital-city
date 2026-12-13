// npm run settle: the daily job after 00:00 UTC. Writes district_daily and settles calls.
import "./env";
import { pool } from "../lib/db";
import { settleDaily } from "../lib/data";

settleDaily()
  .then((r) => console.log(`settle: ${r.days} new days, ${r.settled} calls settled`))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
