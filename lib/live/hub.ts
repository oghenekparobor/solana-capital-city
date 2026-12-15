// One Postgres LISTEN connection per web server, shared by every open /api/stream.
import { Client } from "pg";
import { LIVE_CHANNEL } from "./channel";

type Sub = (payload: string) => void;

interface Hub {
  subs: Set<Sub>;
  client: Client | null;
  connecting: Promise<void> | null;
}

declare global {
  var __ccHub: Hub | undefined;
}

function hub(): Hub {
  globalThis.__ccHub ??= { subs: new Set(), client: null, connecting: null };
  return globalThis.__ccHub;
}

async function ensure() {
  const h = hub();
  if (h.client) return;
  if (h.connecting) return h.connecting;
  h.connecting = (async () => {
    const cs = process.env.DATABASE_URL;
    if (!cs) throw new Error("DATABASE_URL is not set");
    const client = new Client({
      // LISTEN gets nothing through a transaction pooler, so use Neon's direct host.
      connectionString: cs.replace(/-pooler(?=\.[^/]*neon\.tech)/, ""),
      ssl: /sslmode=require|railway|neon|supabase/.test(cs) ? { rejectUnauthorized: false } : undefined,
    });
    await client.connect();
    await client.query(`LISTEN ${LIVE_CHANNEL}`);
    client.on("notification", (n) => {
      if (n.payload) for (const s of h.subs) s(n.payload);
    });
    const reset = () => {
      if (h.client === client) h.client = null;
      client.end().catch(() => {});
      // Reconnect if browsers are still listening.
      if (h.subs.size) setTimeout(() => void ensure().catch(() => {}), 2000);
    };
    client.on("error", reset);
    client.on("end", reset);
    h.client = client;
  })().finally(() => {
    h.connecting = null;
  });
  return h.connecting;
}

export async function subscribe(fn: Sub): Promise<() => void> {
  await ensure();
  const h = hub();
  h.subs.add(fn);
  return () => {
    h.subs.delete(fn);
  };
}
