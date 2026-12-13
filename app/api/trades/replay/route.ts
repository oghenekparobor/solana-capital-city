import type { NextRequest } from "next/server";
import { replayTrades } from "@/lib/live/flows";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Recorded trades between `from` and `to` (ISO), sampled per hour, for the replay. */
export async function GET(req: NextRequest) {
  const from = new Date(req.nextUrl.searchParams.get("from") ?? "");
  const to = new Date(req.nextUrl.searchParams.get("to") ?? "");
  if (isNaN(+from) || isNaN(+to) || to <= from || +to - +from > 31 * 86400_000) return json({ error: "from and to must be ISO times at most 31 days apart" }, { status: 400 });
  try {
    return json(await replayTrades(from, to), { maxAge: 60 });
  } catch (e) {
    return fail(e);
  }
}
