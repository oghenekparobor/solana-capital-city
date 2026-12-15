import { describe, expect, it } from "vitest";
import { dailyAllowance, streamStep } from "./budget";

describe("stream budget", () => {
  it("drops prices before trades, and trades only near the end", () => {
    expect([0, 1600, 8100, 9600].map((c) => streamStep(c, 10_000))).toEqual([0, 1, 2, 3]);
  });
  it("does not shrink the day's allowance as the day's credits are used", () => {
    const morning = dailyAllowance(170_000, 0, new Date("2026-12-15T00:00:00Z"));
    const evening = dailyAllowance(160_000, 10_000, new Date("2026-12-15T20:00:00Z"));
    expect(morning).toBe(10_000);
    expect(evening).toBe(morning);
  });
});
