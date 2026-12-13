import { describe, expect, it } from "vitest";
import { conditionOf } from "@/lib/slumCondition";
import { GRAVEYARD, SLUM, slumLots } from "./layout";

describe("the slum", () => {
  it("bands a building by how far its project fell", () => {
    expect(conditionOf({ kind: "faller", athChange: -91 })).toBe("cracked");
    expect(conditionOf({ kind: "faller", athChange: -98 })).toBe("derelict");
    expect(conditionOf({ kind: "faller", athChange: -99.8 })).toBe("ruin");
    expect(conditionOf({ kind: "ghost", athChange: -40 })).toBe("ghost");
  });

  it("has 36 lots off the streets and out of the graveyard", () => {
    const lots = slumLots();
    expect(lots).toHaveLength(36);
    for (const l of lots) {
      expect(Math.abs(l.x - SLUM.x)).toBeGreaterThan(2);
      expect(Math.abs(l.z - SLUM.cross)).toBeGreaterThan(2);
      expect(l.x > SLUM.x0 && l.x < SLUM.x1 && l.z > SLUM.z0 && l.z < SLUM.z1).toBe(true);
      const inGraveyard = l.x > GRAVEYARD.x0 && l.x < GRAVEYARD.x1 && l.z > GRAVEYARD.z0 && l.z < GRAVEYARD.z1;
      expect(inGraveyard).toBe(false);
    }
    // The biggest collapse stands nearest the toll gate road.
    expect(lots[0].z).toBeGreaterThan(SLUM.cross);
  });
});
