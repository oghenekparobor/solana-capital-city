// How the relay spends its daily WebSocket credits (0.1 per message). Trades are what the city
// is built on, so prices and pool stats, which are most of the messages, are dropped first.

export const CREDITS_PER_MESSAGE = 0.1;

/** 0 everything, 1 trades only, 2 trades on the top pools only, 3 stream off until midnight UTC. */
export type StreamStep = 0 | 1 | 2 | 3;

export function streamStep(creditsUsed: number, dailyBudget: number): StreamStep {
  const used = creditsUsed / dailyBudget;
  return used > 0.95 ? 3 : used > 0.8 ? 2 : used > 0.15 ? 1 : 0;
}

/**
 * Today's allowance. `remaining` already excludes what the stream used today, so add it back
 * and divide by the days left counted from the start of today; otherwise it is counted twice.
 */
export function dailyAllowance(remaining: number, usedToday: number, now: Date): number {
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const monthEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return Math.max(1000, (remaining + usedToday) / Math.max(1, (monthEnd - dayStart) / 86_400_000));
}
