import { describe, expect, it } from "vitest";
import { replayFlowLayer } from "./timelapse";

const shifts = { a: 0.4, b: -0.3, c: -0.1, d: 0 };

describe("replayFlowLayer", () => {
  it("uses recorded trades and rotations when there are any", () => {
    const f = replayFlowLayer(shifts, [
      { trades: [{ d: "a", side: "sell", usd: 50 }, { d: "b", side: "buy", usd: 20 }], rotations: [{ fromD: "a", toD: "b", usd: 10 }] },
      { trades: [{ d: "a", side: "buy", usd: 5 }], rotations: [{ fromD: "a", toD: "b", usd: 5 }, { fromD: "c", toD: "c", usd: 99 }] },
    ]);
    expect(f.recorded).toBe(true);
    expect(f.net).toEqual({ a: -45, b: 20, c: 0, d: 0 });
    expect(f.rotations).toEqual([{ from: "a", to: "b", usd: 15 }]);
  });

  it("falls back to share shifts, with arcs from losers to gainers", () => {
    const f = replayFlowLayer(shifts, []);
    expect(f.recorded).toBe(false);
    expect(f.net).toEqual(shifts);
    expect(f.rotations[0]).toEqual({ from: "b", to: "a", usd: 0.3 });
    expect(f.rotations.every((r) => r.from !== r.to)).toBe(true);
  });

  it("draws no arcs when nothing moved", () => {
    expect(replayFlowLayer({ a: 0, b: 0 }, []).rotations).toEqual([]);
  });
});
