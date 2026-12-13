// npm run setup: migrate, seed, backfill. If a chosen token has no history on CoinGecko,
// seed again so the next candidate takes its slot, then backfill only what is missing.
import "./env";
import { migrate, pool } from "../lib/db";
import { backfill, findPools, seed } from "../lib/coingecko/pipeline";
import { settleDaily } from "../lib/data";

(async () => {
  await migrate();
  let missingOnly = false;
  for (let round = 1; round <= 3; round++) {
    const r = await seed();
    console.log(`\nSeed round ${round}: ${r.districts.map((d) => `${d.name} ${d.members.length}`).join(", ")}`);
    const b = await backfill(30, console.log, { missingOnly });
    if (!b.noHistory.length) break;
    console.log(`No history for ${b.noHistory.join(", ")}; re-seeding to replace them.`);
    missingOnly = true;
  }
  const p = await findPools();
  console.log(`\nMain pools found for ${p.found}/${p.looked} landmarks.`);
  const s = await settleDaily(console.log, new Date(), { rebuild: true });
  console.log(`\nSetup done. district_daily rows for ${s.days} days.`);
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
