// npm run seed: pick the six districts and their top eight Solana tokens, store mints and a first snapshot.
import "./env";
import { pool } from "../lib/db";
import { seed } from "../lib/coingecko/pipeline";

seed()
  .then((r) => {
    console.log(`\nSeed done in ${r.calls} CoinGecko calls (mode: ${r.mode}). Solana set: ${r.solanaSetSize} coins.`);
    for (const d of r.districts) {
      console.log(`\n${d.name}${d.replaced ? ` (replaces ${d.replaced})` : ""}: ${d.candidates} Solana tokens, using ${d.members.length}`);
      for (const m of d.members) console.log(`  ${m.id.padEnd(40)} $${(m.cap / 1e6).toFixed(1)}M`);
    }
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool().end());
