// npm run worker: a long-running scheduler for hosts without cron.
// Refresh every 15 minutes; settle a few minutes after 00:00 UTC (and on start).
import "./env";
import { refresh } from "../lib/coingecko/pipeline";
import { settleDaily } from "../lib/data";
import { buildSlum } from "../lib/slum";

const FIFTEEN_MIN = 15 * 60_000;

async function tickRefresh() {
  try {
    await refresh();
  } catch (e) {
    // A failed call writes nothing; the last good snapshot keeps serving.
    console.error(`[worker] refresh failed: ${(e as Error).message}`);
  }
}

async function tickSettle() {
  try {
    const r = await settleDaily();
    console.log(`[worker] settle: ${r.days} days, ${r.settled} calls`);
  } catch (e) {
    console.error(`[worker] settle failed: ${(e as Error).message}`);
  }
}

// The Slum moves slowly: rebuild it every six hours.
let lastSlum = 0;
async function tickSlum() {
  if (Date.now() - lastSlum < 6 * 3600_000) return;
  lastSlum = Date.now();
  try {
    await buildSlum();
  } catch (e) {
    console.error(`[worker] slum failed: ${(e as Error).message}`);
  }
}

let lastSettleDay = "";
async function loop() {
  await tickRefresh();
  await tickSlum();
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  if (day !== lastSettleDay && now.getUTCMinutes() >= 2) {
    await tickSettle();
    lastSettleDay = day;
  }
}

console.log("[worker] started: refresh every 15 minutes, slum every 6 hours, settle daily after 00:00 UTC");
loop();
setInterval(loop, FIFTEEN_MIN);
