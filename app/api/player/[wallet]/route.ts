import type { NextRequest } from "next/server";
import { q } from "@/lib/db";
import { fail, json } from "@/lib/http";
import { callTargetDate, isAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/player/[wallet]">) {
  const { wallet } = await ctx.params;
  if (!isAddress(wallet)) return json({ error: "Not a Solana address" }, { status: 400 });
  try {
    const [player] = await q(`SELECT current_streak, best_streak, correct, total, home_district FROM players WHERE wallet = $1`, [wallet]);
    const calls = await q(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, district, result, method, signature FROM calls WHERE wallet = $1 ORDER BY date DESC LIMIT 10`,
      [wallet],
    );
    const target = callTargetDate();
    return json({
      player: player ?? { current_streak: 0, best_streak: 0, correct: 0, total: 0, home_district: null },
      targetDate: target,
      currentCall: calls.find((c) => c.date === target) ?? null,
      calls,
    });
  } catch (e) {
    return fail(e);
  }
}
