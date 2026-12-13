// npm run relay: the long-running live process. Keep it running next to the web app.
import "./env";
import { Relay } from "../lib/live/relay";

const relay = new Relay();
relay.start().catch((e) => {
  console.error(`[relay] ${(e as Error).message}`);
  process.exit(1);
});
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => {
  relay.stop();
  process.exit(0);
});
