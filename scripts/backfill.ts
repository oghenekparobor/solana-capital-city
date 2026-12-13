// npm run backfill [-- --days 30]: one market_chart call per tracked token, hourly points.
import "./env";
import { pool } from "../lib/db";
import { backfill } from "../lib/coingecko/pipeline";
import { settleDaily } from "../lib/data";

const i = process.argv.indexOf("--days");
const days = i > 0 ? Number(process.argv[i + 1]) : 30;

backfill(days, console.log, { missingOnly: process.argv.includes("--missing") })
  .then(async (r) => {
    console.log(`\nBackfilled ${r.tokens} tokens over ${days} days.`);
    if (r.gaps.length) {
      console.log("Tokens with gaps (fewer than 90% of hourly points):");
      for (const g of r.gaps) console.log(`  ${g.coinId}: ${g.hours}/${g.expected}`);
    } else console.log("Every token has a full history.");
    const s = await settleDaily(console.log, new Date(), { rebuild: true });
    console.log(`Wrote district_daily for ${s.days} days.`);
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
