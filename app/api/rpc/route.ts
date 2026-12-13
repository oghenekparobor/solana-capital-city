// A narrow Solana RPC proxy so the browser can build and send the memo transaction
// without ever seeing the Helius key.
import { fail, json } from "@/lib/http";
import { rpcUrl } from "@/lib/solana";

export const dynamic = "force-dynamic";

const ALLOWED = new Set([
  "getLatestBlockhash",
  "sendTransaction",
  "simulateTransaction",
  "getSignatureStatuses",
  "getBalance",
  "getFeeForMessage",
  "isBlockhashValid",
  "getBlockHeight",
  "getSlot",
  "getEpochInfo",
  "getGenesisHash",
  "getVersion",
]);

export async function POST(req: Request) {
  let body: { method?: string } | { method?: string }[];
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length > 5 || calls.some((c) => !c.method || !ALLOWED.has(c.method))) {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32601, message: "Method not allowed" } }, { status: 403 });
  }
  try {
    const res = await fetch(rpcUrl(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    return fail(e, 502);
  }
}
