// npm run relay: the long-running live process. Keep it running next to the web app.
//
// It supervises itself: the parent process only restarts a child relay whenever it exits
// (a crash, or the watchdog asking for a clean restart), so the live feed never stays down
// even when the host only restarts the whole service, or never does.
import "./env";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Relay } from "../lib/live/relay";

const log = (msg: string) => console.log(`[relay ${new Date().toISOString().slice(11, 19)}] ${msg}`);

if (process.env.RELAY_CHILD === "1") {
  const relay = new Relay();
  relay.start().catch((e) => {
    console.error(`[relay] ${(e as Error).message}`);
    process.exit(1);
  });
  process.on("unhandledRejection", (e) => log(`unhandled rejection: ${(e as Error)?.message ?? e}`));
  for (const sig of ["SIGINT", "SIGTERM"] as const)
    process.on(sig, () => {
      // Give up the lease so the next relay starts at once, but never hang on a dead database.
      setTimeout(() => process.exit(0), 3000);
      void relay.stop().catch(() => {}).finally(() => process.exit(0));
    });
} else {
  let child: ReturnType<typeof spawn> | null = null;
  let stopping = false;
  let fastFails = 0;
  const id = randomUUID(); // shared by every restart, so they keep the same lease
  const run = () => {
    const started = Date.now();
    child = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
      stdio: "inherit",
      env: { ...process.env, RELAY_CHILD: "1", RELAY_ID: id },
    });
    child.on("exit", (code, signal) => {
      if (stopping) return;
      // Back off if it keeps dying at start-up (bad config, database down), up to a minute.
      fastFails = Date.now() - started < 30_000 ? fastFails + 1 : 0;
      const delay = Math.min(60_000, 2000 * 2 ** fastFails);
      log(`relay exited (${signal ?? code}); restarting in ${delay / 1000}s`);
      setTimeout(run, delay);
    });
  };
  run();
  for (const sig of ["SIGINT", "SIGTERM"] as const)
    process.on(sig, () => {
      stopping = true;
      child?.kill(sig);
      process.exit(0);
    });
}
