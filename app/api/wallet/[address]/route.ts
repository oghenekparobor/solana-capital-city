import type { NextRequest } from "next/server";
import { fail, json } from "@/lib/http";
import { residency } from "@/lib/residency";
import { isAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/wallet/[address]">) {
  const { address } = await ctx.params;
  if (!isAddress(address)) return json({ error: "Not a Solana address" }, { status: 400 });
  try {
    return json(await residency(address));
  } catch (e) {
    return fail(e, 502);
  }
}
