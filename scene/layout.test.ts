import { describe, expect, it } from "vitest";
import { GATE_Z, lanePath, LX, placeToken, PLAZA_R, route, signalStops, SLOTS, SQUARE } from "./layout";

const atSquare = (p: [number, number]) => Math.abs(Math.hypot(p[0] - SQUARE[0], p[1] - SQUARE[1]) - PLAZA_R) < 1e-6;
const axisAligned = (pts: [number, number][]) => pts.every((p, i) => i === 0 || p[0] === pts[i - 1][0] || p[1] === pts[i - 1][1]);

describe("street routing", () => {
  it("routes every token from its door to Exchange Square along the streets", () => {
    for (const s of SLOTS)
      for (let rank = 0; rank < 32; rank++) {
        const p = placeToken(s, rank)!;
        const sell = route("sell", p);
        expect(sell[0]).toEqual(p.ed);
        expect(atSquare(sell[sell.length - 1])).toBe(true);
        expect(axisAligned(sell)).toBe(true);
        // Buys run the same streets the other way.
        expect(route("buy", p)).toEqual([...sell].reverse());
      }
  });

  it("sends gate traffic over the gate bridges", () => {
    const inn = route("in");
    expect(inn[0]).toEqual([LX[0], GATE_Z[0]]);
    expect(atSquare(inn[inn.length - 1])).toBe(true);
    const out = route("out");
    expect(out[out.length - 1]).toEqual([LX[0], GATE_Z[1]]);
  });

  it("finds red-light stop lines on main-road crossings", () => {
    const a = placeToken(SLOTS[0], 0)!, b = placeToken(SLOTS[5], 12)!;
    const stops = signalStops(route("rot", a, b));
    expect(stops.length).toBeGreaterThan(1);
    for (const s of stops) expect(s.axis === "x" || s.axis === "z").toBe(true);
  });

  it("keeps vehicles in the right-hand lane", () => {
    // Heading +x along the road at z = 7, the lane is 0.6 to the right (+z).
    const lane = lanePath([[-35, 7], [-21, 7]], 0.5);
    expect(lane).toEqual([[-35, 7.6], [-21, 7.6]]);
  });
});
