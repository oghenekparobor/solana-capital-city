// Models after the "Wallet City" design: Kenney City Kit (Commercial) shops and skyscrapers for
// token buildings, Kenney Car Kit vehicles and Mini Characters residents, all CC0.
import type { Theme } from "./layout";

const C = (n: string) => `/models/commercial/${n}.glb`;
const V = (n: string) => `/models/cars/${n}.glb`;
/** Rgsdev low-poly vehicles (CC0), converted from FBX by scripts/fbx2glb.mjs. */
const R = (n: string) => `/models/rgs/${n}.glb`;
const M = (n: string) => `/models/characters/character-${n}.glb`;

/** Token buildings in five height tiers, low to high. Height itself is set from market cap. */
export const LANDMARK_TIERS: string[][] = [
  ["a", "b", "c", "d"].map((k) => C(`building-${k}`)),
  ["e", "f", "g", "h"].map((k) => C(`building-${k}`)),
  ["k", "l"].map((k) => C(`building-${k}`)),
  ["a", "c", "e"].map((k) => C(`building-skyscraper-${k}`)),
  ["b", "d"].map((k) => C(`building-skyscraper-${k}`)),
];

export const CHARS = ["female-a", "female-b", "female-c", "female-d", "male-a", "male-b", "male-c", "male-e"].map(M);
/** City cars; the police car stays last (the slum keeps it out of its traffic pool). */
export const CARS = ["sedan", "hatchback", "sports", "suv", "muscle", "roadster", "van", "pickup", "police-sedan"].map(R);
const THEMES: Theme[] = ["ai", "stake", "defi", "depin", "meme", "lp"];

/** Residents (trades under $1,000): the design's townspeople, whatever their home district. */
export const RESIDENTS: Record<Theme, string[]> = Object.fromEntries(THEMES.map((t) => [t, CHARS])) as Record<Theme, string[]>;
/** Cars for $1,000 to $25,000 trades. */
export const CARS_BY_THEME: Record<Theme, string[]> = Object.fromEntries(THEMES.map((t) => [t, CARS])) as Record<Theme, string[]>;
/** Whales ($25,000 and up) drive trucks. */
export const TRUCKS = ["truck", "monster-truck", "limousine"].map(R);
export const TAXI = R("taxi");
export const GATE_TRUCK = V("delivery-flat");
/** Every vehicle model shares one unit (centimetres in the source), so one factor keeps them in proportion. */
export const RGS_SCALE = 0.95 / 523;
export const isRgs = (url: string) => url.startsWith("/models/rgs/");

/** Shops and trees on the ground (Ground.tsx). */
const GROUND = [..."abcdefghkl"].map((k) => C(`building-${k}`)).concat(["/models/suburban/tree_large.glb", "/models/suburban/tree_small.glb"]);

/** Deterministic pick so the same token keeps the same model across renders. */
export function pick<T>(list: T[], key: string): T {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

export const ALL_MODEL_URLS = (): string[] => [...new Set([...LANDMARK_TIERS.flat(), ...CHARS, ...CARS, ...TRUCKS, TAXI, GATE_TRUCK, ...GROUND])];
