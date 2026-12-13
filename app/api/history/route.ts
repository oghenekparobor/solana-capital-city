import type { NextRequest } from "next/server";
import { history } from "@/lib/data";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const days = Number(req.nextUrl.searchParams.get("days") ?? 30);
  if (![1, 7, 30].includes(days)) return json({ error: "days must be 1, 7 or 30" }, { status: 400 });
  try {
    return json(await history(days), { maxAge: 60 });
  } catch (e) {
    return fail(e);
  }
}
