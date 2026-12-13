// How a slum building looks, from a published band of how far its project fell. Pure: shared by
// the scene, the panels and the tests.
import type { SlumPayload, SlumResident } from "./slum";

export type Condition = "cracked" | "derelict" | "ruin" | "ghost";

export function conditionOf(r: Pick<SlumResident, "kind" | "athChange">): Condition {
  if (r.kind === "ghost") return "ghost";
  const a = r.athChange ?? -90;
  return a > -97 ? "cracked" : a > -99.5 ? "derelict" : "ruin";
}

export const CONDITION_LABEL: Record<Condition, string> = {
  cracked: "Cracked · 90–97% down",
  derelict: "Derelict · 97–99.5% down",
  ruin: "Ruin · over 99.5% down",
  ghost: "Ghost · no trades, no liquidity",
};

export type Crossing = SlumPayload["events"][number];

/** Toll-gate crossings waiting to drive across the causeway. */
export const crossingQueue: Crossing[] = [];
export function playCrossing(e: Crossing) {
  crossingQueue.push(e);
}
