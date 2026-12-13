import { q } from "@/lib/db";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await q<{ wallet: string; current_streak: number; best_streak: number; correct: number; total: number; home_district: string | null }>(
      `SELECT wallet, current_streak, best_streak, correct, total, home_district FROM players
        WHERE total > 0 OR EXISTS (SELECT 1 FROM calls c WHERE c.wallet = players.wallet)
        ORDER BY current_streak DESC, correct DESC, total ASC, wallet LIMIT 100`,
    );
    return json(
      rows.map((r, i) => ({
        rank: i + 1,
        wallet: r.wallet,
        short: `${r.wallet.slice(0, 4)}…${r.wallet.slice(-4)}`,
        homeDistrict: r.home_district,
        streak: r.current_streak,
        bestStreak: r.best_streak,
        correct: r.correct,
        total: r.total,
        accuracy: r.total > 0 ? r.correct / r.total : null,
      })),
      { maxAge: 30 },
    );
  } catch (e) {
    return fail(e);
  }
}
