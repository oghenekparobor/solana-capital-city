import { describe, expect, it } from "vitest";
import {
  buildHeadline,
  districtCaps,
  formatPts,
  glowLevel,
  heightTier,
  routeCrowd,
  shares,
  shifts,
  topGainer,
  walkerCount,
} from "./index";

describe("shares", () => {
  it("divides each district cap by the city cap", () => {
    // Hand-worked: 50 + 30 + 20 = 100, so shares are 50%, 30%, 20%.
    expect(shares({ a: 50, b: 30, c: 20 })).toEqual({ a: 50, b: 30, c: 20 });
    const s = shares({ a: 1, b: 3 });
    expect(s.a).toBeCloseTo(25);
    expect(s.b).toBeCloseTo(75);
  });

  it("returns zeros for an empty city", () => {
    expect(shares({ a: 0, b: 0 })).toEqual({ a: 0, b: 0 });
  });
});

describe("districtCaps", () => {
  it("sums token caps per district and skips missing caps", () => {
    const tokens = [
      { coinId: "x", district: "a" },
      { coinId: "y", district: "a" },
      { coinId: "z", district: "b" },
      { coinId: "w", district: "c" },
    ];
    expect(districtCaps(tokens, { x: 10, y: 5, z: 7, w: null })).toEqual({ a: 15, b: 7, c: 0 });
  });
});

describe("shifts", () => {
  it("is share now minus share 24h earlier, in points", () => {
    // Before: a 50%, b 50%. Now: a 40 / 100 = 40%, b 60%. Shift a -10, b +10.
    const s = shifts({ a: 40, b: 60 }, { a: 50, b: 50 });
    expect(s.a).toBeCloseTo(-10);
    expect(s.b).toBeCloseTo(10);
  });

  it("is zero for every district when every token rises by the same percentage", () => {
    const before = { a: 120, b: 30, c: 50 };
    const now = { a: 120 * 1.17, b: 30 * 1.17, c: 50 * 1.17 };
    const s = shifts(now, before);
    for (const v of Object.values(s)) expect(v).toBeCloseTo(0, 10);
    expect(routeCrowd(s)).toEqual([]);
    expect(buildHeadline(s).quiet).toBe(true);
  });

  it("is zero when every token falls together too", () => {
    const s = shifts({ a: 60, b: 20 }, { a: 120, b: 40 });
    expect(s.a).toBeCloseTo(0, 10);
    expect(s.b).toBeCloseTo(0, 10);
  });
});

describe("walkerCount", () => {
  it("gives one walker per 0.1 points", () => {
    expect(walkerCount(1.8)).toBe(18);
    expect(walkerCount(-0.25)).toBe(2);
    expect(walkerCount(0.09)).toBe(0);
  });
});

describe("routeCrowd", () => {
  it("routes the largest source to the largest destination first", () => {
    // Sources: meme -1.8, defi -0.4. Destinations: ai +1.5, stake +0.7.
    // meme -> ai carries 1.5 (15 walkers), meme -> stake 0.3 (3), defi -> stake 0.4 (4).
    const r = routeCrowd({ meme: -1.8, defi: -0.4, ai: 1.5, stake: 0.7 });
    expect(r.map((x) => [x.from, x.to, x.walkers])).toEqual([
      ["meme", "ai", 15],
      ["meme", "stake", 3],
      ["defi", "stake", 4],
    ]);
    expect(r[0].points).toBeCloseTo(1.5);
  });

  it("caps the crowd at 80 walkers and keeps proportions", () => {
    const r = routeCrowd({ a: -12, b: 6, c: 6 });
    const total = r.reduce((s, x) => s + x.walkers, 0);
    expect(total).toBe(80);
    expect(r.find((x) => x.to === "b")!.walkers).toBe(40);
    expect(r.find((x) => x.to === "c")!.walkers).toBe(40);
  });

  it("is empty when nothing moved", () => {
    expect(routeCrowd({ a: 0, b: 0 })).toEqual([]);
  });
});

describe("buildHeadline", () => {
  const names: Record<string, string> = { meme: "Meme Town", ai: "AI Row", defi: "DeFi Docks" };
  it("names the largest source and destination", () => {
    const h = buildHeadline({ meme: -1.8, ai: 1.5, defi: 0.3 }, (d) => names[d]);
    expect(h.text).toBe("Money left Meme Town for AI Row: -1.8 pts, +1.5 pts.");
    expect(h.source?.district).toBe("meme");
    expect(h.destination?.district).toBe("ai");
  });

  it("reads 'No rotation today.' when no district moves more than 0.3 points", () => {
    expect(buildHeadline({ meme: -0.3, ai: 0.2, defi: 0.1 }).text).toBe("No rotation today.");
    expect(buildHeadline({ meme: -0.31, ai: 0.31 }).quiet).toBe(false);
  });
});

describe("helpers", () => {
  it("formats points with a sign", () => {
    expect(formatPts(1.54)).toBe("+1.5");
    expect(formatPts(-1.75)).toBe("-1.8");
    expect(formatPts(0.01)).toBe("0.0");
  });

  it("picks the top gainer for settling calls", () => {
    expect(topGainer({ a: -1, b: 0.4, c: 0.6 })).toBe("c");
  });

  it("buckets market cap into five log tiers", () => {
    expect(heightTier(1e6, 1e6, 1e11)).toBe(0);
    expect(heightTier(1e11, 1e6, 1e11)).toBe(4);
    expect(heightTier(1e8, 1e6, 1e11)).toBe(2);
  });

  it("maps turnover to glow", () => {
    expect(glowLevel(0, 100)).toBe(0);
    expect(glowLevel(100, 100)).toBe(1);
    expect(glowLevel(10, 100)).toBeCloseTo(0.6);
  });
});
