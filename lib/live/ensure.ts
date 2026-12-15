// Used by /api/relay/ensure: check the relay, start it when it is down, restart it when it is stuck.
import { spawn, type ChildProcess } from "node:child_process";
import { getMeta, setMeta } from "../db";

const DOWN_AFTER_S = 90;
/** Longer than the relay's own watchdog needs to reconnect, so this only steps in after it. */
const STUCK_AFTER_S = 15 * 60;

export interface RelayHealth {
  heartbeatAge: number | null;
  /** Seconds since the last stream message; null when polling or unknown. */
  quietFor: number | null;
  step: number;
}

export type EnsureAction = "running" | "paused" | "start" | "restart";

export function decide(h: RelayHealth): EnsureAction {
  if (h.heartbeatAge == null || h.heartbeatAge > DOWN_AFTER_S) return "start";
  if (h.step >= 3) return "paused"; // the day's credits are spent: a restart would not help
  if (h.quietFor != null && h.quietFor > STUCK_AFTER_S) return "restart";
  return "running";
}

const age = (iso: string | null | undefined) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)) : null);

declare global {
  var __ccRelayChild: ChildProcess | undefined;
}

export async function ensureRelay() {
  const [heartbeat, rawState] = await Promise.all([getMeta("relay_heartbeat"), getMeta("relay_state")]);
  const state = JSON.parse(rawState ?? "{}") as { lastMessageAt?: string | null; lastTradeAt?: string | null; step?: number };
  const health: RelayHealth = { heartbeatAge: age(heartbeat), quietFor: age(state.lastMessageAt), step: state.step ?? 0 };
  const action = decide(health);
  let status: string = action;
  if (action === "start") status = startRelay() ? "started" : "starting";
  if (action === "restart") {
    await setMeta("relay_restart", new Date().toISOString());
    status = "restarting";
  }
  return { status, ...health, lastTradeAge: age(state.lastTradeAt) };
}

/** Start the self-supervising relay beside the web server. False when this server already started one. */
function startRelay(): boolean {
  const running = globalThis.__ccRelayChild;
  if (running && running.exitCode === null && running.signalCode === null) return false;
  const child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/relay.ts"], { stdio: "inherit" });
  child.on("error", (e) => {
    console.error(`[ensure] could not start the relay: ${e.message}`);
    if (globalThis.__ccRelayChild === child) globalThis.__ccRelayChild = undefined;
  });
  globalThis.__ccRelayChild = child;
  return true;
}
