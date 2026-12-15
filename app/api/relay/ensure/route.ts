// For a cron job: makes sure the live relay is running. Needs CRON_SECRET, sent as
// "Authorization: Bearer <secret>".
import { createHash, timingSafeEqual } from "node:crypto";
import { ensureRelay } from "@/lib/live/ensure";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const hash = (s: string) => createHash("sha256").update(s).digest();

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`)))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json(await ensureRelay(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error(`[ensure] ${(e as Error).message}`);
    return Response.json({ error: "could not check the relay" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
