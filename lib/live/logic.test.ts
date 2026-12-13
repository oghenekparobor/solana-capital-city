import { describe, expect, it } from "vitest";
import {
  batchTrades,
  capMovers,
  flowHeadline,
  moverKind,
  netByDistrict,
  RotationLinker,
  rotationFromTransfers,
  topRotations,
  type Trade,
} from "./logic";

const T = (o: Partial<Trade>): Trade => ({
  id: Math.random().toString(36).slice(2),
  ts: 0,
  coinId: "bonk",
  district: "meme-town",
  pool: "P1",
  wallet: "W1",
  side: "buy",
  usd: 100,
  tx: Math.random().toString(36).slice(2),
  ...o,
});

describe("moverKind", () => {
  it("walks under $1,000, drives to $25,000, trucks above", () => {
    expect(moverKind(999)).toBe("walker");
    expect(moverKind(1000)).toBe("car");
    expect(moverKind(25_000)).toBe("car");
    expect(moverKind(25_001)).toBe("truck");
  });
});

describe("batchTrades", () => {
  it("merges same pool and side within 2 seconds, keeping the largest wallet", () => {
    const b = batchTrades([
      T({ ts: 0, usd: 100, wallet: "A" }),
      T({ ts: 1500, usd: 900, wallet: "B" }),
      T({ ts: 1800, side: "sell", usd: 50 }),
      T({ ts: 2500, usd: 10, wallet: "C" }),
    ]);
    expect(b).toHaveLength(3);
    expect(b[0]).toMatchObject({ usd: 1000, count: 2, wallet: "B", side: "buy" });
    expect(b[2]).toMatchObject({ usd: 10, wallet: "C" });
  });
});

describe("capMovers", () => {
  it("drops the smallest first and counts them", () => {
    const r = capMovers([{ usd: 5 }, { usd: 50 }, { usd: 1 }, { usd: 20 }], 2);
    expect(r.kept.map((x) => x.usd)).toEqual([50, 20]);
    expect(r.dropped).toBe(2);
  });
});

describe("RotationLinker", () => {
  it("links a sell then a buy in another district within 10 minutes", () => {
    const l = new RotationLinker();
    expect(l.add(T({ ts: 0, side: "sell", district: "meme-town", coinId: "bonk", usd: 500 }))).toBeNull();
    const r = l.add(T({ ts: 5 * 60_000, side: "buy", district: "defi-docks", coinId: "jup", usd: 400 }));
    expect(r).toMatchObject({ fromDistrict: "meme-town", toDistrict: "defi-docks", usd: 400, method: "linked" });
  });
  it("handles a buy that arrives before its earlier sell", () => {
    const l = new RotationLinker();
    l.add(T({ ts: 60_000, side: "buy", district: "defi-docks" }));
    const r = l.add(T({ ts: 0, side: "sell", district: "ai-row" }));
    expect(r).toMatchObject({ fromDistrict: "ai-row", toDistrict: "defi-docks" });
  });
  it("prefers the same transaction and uses each trade once", () => {
    const l = new RotationLinker();
    l.add(T({ ts: 0, side: "sell", district: "ai-row", tx: "X" }));
    l.add(T({ ts: 100, side: "sell", district: "meme-town", tx: "Y" }));
    const r = l.add(T({ ts: 200, side: "buy", district: "defi-docks", tx: "Y" }));
    expect(r).toMatchObject({ fromDistrict: "meme-town", method: "same_tx" });
    expect(l.add(T({ ts: 300, side: "buy", district: "stake-hill" }))).toMatchObject({ fromDistrict: "ai-row" });
    expect(l.add(T({ ts: 400, side: "buy", district: "stake-hill" }))).toBeNull();
  });
  it("ignores buys after 10 minutes, the same district, and unknown wallets", () => {
    const l = new RotationLinker();
    l.add(T({ ts: 0, side: "sell", district: "ai-row" }));
    expect(l.add(T({ ts: 11 * 60_000, side: "buy", district: "defi-docks" }))).toBeNull();
    expect(l.add(T({ ts: 1000, side: "buy", district: "ai-row" }))).toBeNull();
    expect(l.add(T({ wallet: null, side: "buy" }))).toBeNull();
  });
});

describe("rotationFromTransfers", () => {
  const byMint = new Map([
    ["BONK", { coinId: "bonk", district: "meme-town", price: 0.00002 }],
    ["JUP", { coinId: "jup", district: "defi-docks", price: 0.5 }],
  ]);
  it("finds a fee payer giving one district's token for another's", () => {
    const r = rotationFromTransfers(
      {
        signature: "S",
        feePayer: "W",
        timestamp: 10,
        tokenTransfers: [
          { fromUserAccount: "W", toUserAccount: "pool", mint: "BONK", tokenAmount: 50_000_000 },
          { fromUserAccount: "pool", toUserAccount: "W", mint: "JUP", tokenAmount: 1900 },
        ],
      },
      byMint,
    );
    expect(r).toMatchObject({ wallet: "W", fromDistrict: "meme-town", toDistrict: "defi-docks", usd: 950, ts: 10_000 });
  });
  it("returns null for a plain buy", () => {
    expect(
      rotationFromTransfers({ signature: "S", feePayer: "W", tokenTransfers: [{ fromUserAccount: "pool", toUserAccount: "W", mint: "JUP", tokenAmount: 1 }] }, byMint),
    ).toBeNull();
  });
});

describe("flows", () => {
  it("nets buys against sells per district", () => {
    const n = netByDistrict(
      [
        { district: "a", side: "buy", usd: 10 },
        { district: "a", side: "sell", usd: 4 },
        { district: "b", side: "sell", usd: 3 },
        { district: "zz", side: "buy", usd: 99 },
      ],
      ["a", "b"],
    );
    expect(n).toEqual({ a: 6, b: -3 });
  });
  it("nets opposite rotations and ranks them", () => {
    const r = topRotations([
      { fromDistrict: "a", toDistrict: "b", usd: 10 },
      { fromDistrict: "b", toDistrict: "a", usd: 4 },
      { fromDistrict: "c", toDistrict: "a", usd: 20 },
    ]);
    expect(r).toEqual([
      { from: "c", to: "a", usd: 20 },
      { from: "a", to: "b", usd: 6 },
    ]);
  });
  it("words the headline as net buying and selling", () => {
    const name = (id: string) => id.toUpperCase();
    expect(flowHeadline({ a: 5, b: -3 }, name, "day")).toBe("Today, net selling in B and net buying in A.");
    expect(flowHeadline({ a: 0, b: 0 }, name, "now")).toBe("Right now: no DEX flow recorded yet.");
  });
});
