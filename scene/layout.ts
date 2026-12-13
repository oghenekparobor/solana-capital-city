// City layout in world units, after the "Wallet City" design: a 6 x 6 street grid on an island
// split by a river, blocks of 14 units between road centre lines, two-lane roads 2.4 wide with
// raised kerbs, a lake and a pond. World X runs left to right, world Z back to front.
//
//            x: -35   -21    -7  river  7     21    35
//   z -35  houses · houses |~~~| shops       · shops
//     -21  pond   · LAUNCHPAD  |~~~| DEFI DOCKS  · STAKE HILL
//      -7  shops  · MEME TOWN  |~~~| EXCHANGE SQ · AI ROW        (arched bridge at z -7)
//       7  houses · DEPIN      |~~~| lake ~~~~~~~~~~~~~~         (arched bridge at z 21)
//      21  houses · houses     |~~~| houses      · houses
//
// Each district is one block of 3 x 3 lots: its eight largest tokens stand on the outer lots,
// facing the street, around a small plaza. Smaller tokens trade at the block's kerb.

export type Theme = "ai" | "stake" | "defi" | "depin" | "meme" | "lp";

export interface DistrictSlot {
  /** Block column and row in the grid. */
  i: number;
  j: number;
  /** Kerb edges of the block. */
  X: number;
  Y: number;
  X1: number;
  Y1: number;
  theme: Theme;
}

// ---------- the grid ----------

/** Road centre lines: vertical roads at x = LX, horizontal roads at z = LZ. */
export const LX = [-35, -21, -7, 7, 21, 35];
export const LZ = LX;
export const HW = 1.2;
export const RW = HW * 2;
/** Lane centre offset from the road centre line. */
export const LANE = 0.6;
/** Height of kerbs, pavements and everything built on a block. */
export const CURB = 0.14;
/** Water surface height in the river, lake and sea. */
export const WATER = -0.55;
/** Where a vehicle waits for a red light, from the intersection centre. */
export const STOP = 2.9;
export const ISLAND = { x0: -42, x1: 42, z0: -42, z1: 42, r: 5 };
/** The river runs north-south through the middle block column. */
export const RIVER = { x0: -5, x1: 5 };
/** The two arched bridges over the river are the city gates. */
export const GATE_Z = [-7, 21];
export const GATES: [number, number] = [0, 7];
/** Only the arched gate bridges cross the river; the other east-west roads end at its banks, so ships pass freely. */
export const crossesRiver = (z: number) => GATE_Z.includes(z);
/** AI Row's industrial peninsula off the east coast, reached by the roads at LZ[2] and LZ[3]. */
export const ANNEX = { x0: 42, x1: 64, z0: -14, z1: 14, r: 4, roadX: 58 };
/** DePIN Yards' logistics peninsula off the west coast, reached by the roads at LZ[3] and LZ[4]. */
export const DEPOT = { x0: -64, x1: -42, z0: 0, z1: 28, r: 4, roadX: -58 };
/** Meme Town's seaside town off the west coast, reached by the roads at LZ[1] and LZ[2]; a canal separates it from the DePIN peninsula. */
export const TOWN = { x0: -64, x1: -42, z0: -32, z1: -2.6, r: 4, roadX: -60, high: -49 };
/** Launchpad Alley's spaceport: land filling the north-west corner of the sea, joined to Meme Town's peninsula. */
export const SPACEPORT = { x0: -64, x1: -25.5, z0: -54, r: 4, runwayZ: -51 };
export const LAKE = { x0: 9.6, x1: 32.4, z0: 9.6, z1: 18.4, r: 3.2 };
export const POND = { x: -28, z: -14, r: 3.4 };
/** Lot inset from the kerb, and lot size, inside a 3 x 3 block. */
export const LOT_INSET = 1.15;

const block = (i: number, j: number) => ({ X: LX[i] + HW, Y: LZ[j] + HW, X1: LX[i + 1] - HW, Y1: LZ[j + 1] - HW });

/** Preferred slot per district id; a fallback district takes the slot of the one it replaced. */
const SLOT_BY_ID: Record<string, number> = {
  "ai-row": 0,
  "stake-hill": 1,
  "defi-docks": 2,
  "depin-yards": 3,
  "meme-town": 4,
  "launchpad-alley": 5,
};

export const SLOTS: DistrictSlot[] = [
  { i: 4, j: 2, theme: "ai", ...block(4, 2) },
  { i: 4, j: 1, theme: "stake", ...block(4, 1) },
  { i: 3, j: 1, theme: "defi", ...block(3, 1) },
  { i: 1, j: 3, theme: "depin", ...block(1, 3) },
  { i: 1, j: 2, theme: "meme", ...block(1, 2) },
  { i: 1, j: 1, theme: "lp", ...block(1, 1) },
];
const SQUARE_BLOCK = { i: 3, j: 2 };
/** DeFi Docks' shipyard: the block north of the container terminal, and the coast beyond it. */
export const SHIPYARD_BLOCK = { i: 3, j: 0 };
export const SHIPYARD = {
  /** The dry dock dug into the block, with its gate at the north end. */
  basin: { x0: 9.4, x1: 14.6, z0: -33.2, z1: -23.0 },
  /** The launch slipway running from the yard road down into the sea. */
  slip: { x: 14, z0: -36.4, z1: -46 },
};
export const SQUARE: [number, number] = [(LX[3] + LX[4]) / 2, (LZ[2] + LZ[3]) / 2];
/** Radius where movers stop at Exchange Square. */
export const PLAZA_R = 2.6;

const FALLBACK_THEME: Record<string, Theme> = { "game-garden": "meme", "rwa-row": "defi" };

/** Assign each district id to a slot index. */
export function assignSlots(ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const used = new Set<number>();
  for (const id of ids) {
    const s = SLOT_BY_ID[id];
    if (s != null && !used.has(s)) {
      out[id] = s;
      used.add(s);
    }
  }
  const free = [0, 1, 2, 3, 4, 5].filter((s) => !used.has(s));
  for (const id of ids) if (out[id] == null && free.length) out[id] = free.shift()!;
  return out;
}

export function themeFor(id: string, slot: number): Theme {
  return SLOT_BY_ID[id] != null ? SLOTS[slot].theme : (FALLBACK_THEME[id] ?? SLOTS[slot].theme);
}

export type BlockKind = "district" | "square" | "lake" | "pond" | "commercial" | "residential" | "river" | "shipyard" | "hills";

/** What fills block (i, j), the block between LX[i]..LX[i+1] and LZ[j]..LZ[j+1]. */
export function blockKind(i: number, j: number): BlockKind {
  if (i === 2) return "river";
  if (i === SHIPYARD_BLOCK.i && j === SHIPYARD_BLOCK.j) return "shipyard";
  if (i === HILLS_BLOCK.i && j === HILLS_BLOCK.j) return "hills";
  if (SLOTS.some((s) => s.i === i && s.j === j)) return "district";
  if (i === SQUARE_BLOCK.i && j === SQUARE_BLOCK.j) return "square";
  if (j === 3 && (i === 3 || i === 4)) return "lake";
  if (i === 0 && j === 1) return "pond";
  if ((j === 0 && i >= 3) || (i === 0 && j === 2)) return "commercial";
  return "residential";
}

export interface GridBlock {
  i: number;
  j: number;
  kind: BlockKind;
  /** Kerb edges. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export function gridBlocks(): GridBlock[] {
  const out: GridBlock[] = [];
  for (let i = 0; i < LX.length - 1; i++)
    for (let j = 0; j < LZ.length - 1; j++) {
      const b = block(i, j);
      out.push({ i, j, kind: blockKind(i, j), x0: b.X, z0: b.Y, x1: b.X1, z1: b.Y1 });
    }
  return out;
}

export const inLake = (x: number, z: number, pad = 0) => x > LAKE.x0 - pad && x < LAKE.x1 + pad && z > LAKE.z0 - pad && z < LAKE.z1 + pad;
export const inPond = (x: number, z: number, pad = 0) => Math.hypot(x - POND.x, z - POND.z) < POND.r + pad;
export const inRiver = (x: number, pad = 0) => x > RIVER.x0 - pad && x < RIVER.x1 + pad;

/** On a main road or bridge (not the plaza). */
export function onMainRoad(x: number, z: number) {
  const inX = x > LX[0] - HW && x < LX[LX.length - 1] + HW;
  const inZ = z > LZ[0] - HW && z < LZ[LZ.length - 1] + HW;
  const gap = (c: number) => !crossesRiver(c) && x > LX[2] + HW && x < LX[3] - HW;
  return (inZ && LX.some((c) => Math.abs(x - c) < HW)) || (inX && LZ.some((c) => Math.abs(z - c) < HW && !gap(c)));
}

/** Height of the surface a mover stands on: roads sit low, blocks at kerb height, Stake Hill climbs. */
export function deckY(x: number, z: number): number {
  if (onMainRoad(x, z)) return 0.04;
  return hillY(x, z) ?? CURB;
}

// ---------- Stake Hill's terrain ----------
// The district block is a stepped hill (towers on a terrace round a summit), the block north of it
// rolling hills, and the coast east of both low grassy mounds.

/** Stake Hill's extra block: rolling hills north of the district. */
export const HILLS_BLOCK = { i: 4, j: 0 };
/** Peaks of the rolling hills: centre, height above the kerb, radius. */
export const HILL_PEAKS: [number, number, number, number][] = [
  [25.8, -30.0, 5.6, 3.3],
  [31.0, -26.0, 3.8, 2.8],
  [31.2, -31.8, 2.6, 2.1],
  [24.6, -24.6, 1.8, 1.9],
];
/** Level ground on the hills (the pub and the truck park): centre and radius, eased in around it. */
export const HILL_FLATS: [number, number, number][] = [
  [24.2, -24.0, 1.6],
  [31.9, -24.4, 1.8],
];

/** Mounds along the east coast beside Stake Hill. */
const COAST_MOUNDS: [number, number, number, number][] = [
  [39.2, -32, 2.8, 2.5],
  [39.0, -22, 3.6, 2.7],
  [39.4, -12, 2.4, 2.3],
];
export const STAKE_TERRACE = 1.5;
/** Distance in from the kerb to Stake Hill's retaining wall. */
export const STAKE_WALL = 0.95;
export const STAKE_SUMMIT = 3.0;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bumps = (x: number, z: number, list: [number, number, number, number][]) =>
  list.reduce((h, [cx, cz, top, r]) => h + top * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r)), 0);

/** Terrain height on Stake Hill's ground, or null off it. */
export function hillY(x: number, z: number): number | null {
  const stake = SLOTS.find((s) => s.theme === "stake");
  if (stake && x >= stake.X && x <= stake.X1 && z >= stake.Y && z <= stake.Y1) {
    // Chebyshev distance from the centre: summit, terrace for the towers, then down to the kerb.
    const [cx, cz] = [(stake.X + stake.X1) / 2, (stake.Y + stake.Y1) / 2];
    const half = (stake.X1 - stake.X) / 2;
    const d = Math.max(Math.abs(x - cx), Math.abs(z - cz));
    const summit = (STAKE_SUMMIT - STAKE_TERRACE) * (1 - smooth(1.2, 2.1, d));
    // A stone retaining wall at the terrace edge: the pavement outside stays at kerb height.
    return d > half - STAKE_WALL ? CURB : STAKE_TERRACE + summit;
  }
  const hb = block(HILLS_BLOCK.i, HILLS_BLOCK.j);
  if (x >= hb.X && x <= hb.X1 && z >= hb.Y && z <= hb.Y1) {
    // Rolling hills, easing down to kerb height at the block edge.
    const edge = Math.min(x - hb.X, hb.X1 - x, z - hb.Y, hb.Y1 - z);
    const flat = HILL_FLATS.reduce((f, [fx, fz, r]) => f * smooth(r, r + 1.4, Math.hypot(x - fx, z - fz)), 1);
    return CURB + bumps(x, z, HILL_PEAKS) * smooth(0.3, 1.8, edge) * flat;
  }
  const strip = x > LX[LX.length - 1] + HW && x < ISLAND.x1 && z > ISLAND.z0 + ISLAND.r + 0.5 && z < LZ[2] - 1.6;
  if (strip) {
    const edge = Math.min(x - (LX[LX.length - 1] + HW), ISLAND.x1 - x);
    return bumps(x, z, COAST_MOUNDS) * smooth(0.2, 1.6, edge);
  }
  return null;
}

/** Intersections with traffic lights: every grid crossing except the island's four corners. */
export interface Signal {
  x: number;
  z: number;
  /** Phase offset in seconds, so neighbouring lights do not change together. */
  off: number;
}
export const SIGNALS: Signal[] = [];
for (let i = 0; i < LX.length; i++)
  for (let j = 0; j < LZ.length; j++) {
    const corner = (i === 0 || i === LX.length - 1) && (j === 0 || j === LZ.length - 1);
    if (!corner) SIGNALS.push({ x: LX[i], z: LZ[j], off: (i * 3 + j * 5) % 14 });
  }
const SIGNAL_AT = new Map(SIGNALS.map((s) => [`${s.x},${s.z}`, s]));
export const SIGNAL_CYCLE = 14;
export type Light = "g" | "y" | "r";
/** Light shown to traffic travelling along `axis` at time t (seconds). */
export function lightState(s: Signal, axis: "x" | "z", t: number): Light {
  const ph = (((t + s.off) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  if (axis === "z") return ph < 6 ? "g" : ph < 7.5 ? "y" : "r";
  return ph >= 7.5 && ph < 13.5 ? "g" : ph >= 13.5 ? "y" : "r";
}

/** Numbered places on the map: the districts and the city's sights. */
export interface Poi {
  n: number;
  name: string;
  /** District id it belongs to, if any. */
  district?: string;
  x: number;
  z: number;
}
const DISTRICT_NAME: Record<Theme, string> = {
  ai: "AI Row",
  stake: "Stake Hill",
  defi: "DeFi Docks",
  depin: "DePIN Yards",
  meme: "Meme Town",
  lp: "Launchpad Alley",
};
export function pois(districts: { id: string; slot: number; theme: Theme }[]): Poi[] {
  const out: Poi[] = [];
  const order = [...districts].sort((a, b) => a.slot - b.slot);
  for (const d of order) {
    const [x, z] = districtCentre(SLOTS[d.slot]);
    out.push({ n: 0, name: DISTRICT_NAME[d.theme], district: d.id, x, z });
  }
  out.push(
    { n: 0, name: "Exchange Square", x: SQUARE[0], z: SQUARE[1] },
    { n: 0, name: "Pond Park", x: POND.x, z: POND.z },
    { n: 0, name: "Mirror Lake", x: (LAKE.x0 + LAKE.x1) / 2, z: (LAKE.z0 + LAKE.z1) / 2 },
    { n: 0, name: "City Gates (bridges)", x: GATES[0], z: GATES[1] },
  );
  return out.map((p, i) => ({ ...p, n: i + 1 }));
}

/** Where the overview looks: a little south-east of the island centre, so the bottom panels hide less. */
export const CITY_CENTRE: [number, number] = [7, 7];
export const BOUNDS = { minX: -66, maxX: 64, minZ: -104, maxZ: 42 };

// ---------- the Slum ----------
// Behind the city, across the water to the north-west, at the end of a long straight causeway
// that leaves the grid at x = LX[1] and passes a toll gate just off the island.

export const SLUM = {
  /** The causeway runs along this road line. */
  x: LX[1],
  /** Island edge (the causeway starts), toll gate, slum shore, cross street, far edge. */
  shore: ISLAND.z0,
  toll: ISLAND.z0 - 6,
  z1: -66,
  cross: -85,
  z0: -104,
  x0: -44,
  x1: 2,
  centre: [LX[1], -85] as [number, number],
  /** The drawbridge: a lifting span in the causeway where the shipping lane crosses it. */
  bridge: ISLAND.z0 - 15,
  /** Half the opening along the causeway (each of the two leaves is this long). */
  bridgeHalf: 3,
};

export interface SlumLot {
  x: number;
  z: number;
  /** Rotation that turns the front to the nearest street. */
  rot: number;
}

/**
 * Lots for slum buildings, nearest the toll gate first: the two southern quarters, then the
 * north-east. The north-west quarter is the graveyard for delisted coins.
 */
export function slumLots(): SlumLot[] {
  const out: SlumLot[] = [];
  const quarter = (x0: number, x1: number, z0: number, z1: number) => {
    const cols = 4, rows = 3;
    const w = (x1 - x0) / cols, d = (z1 - z0) / rows;
    const cells: SlumLot[] = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x = x0 + w * (c + 0.5), z = z0 + d * (r + 0.5);
        // Face the main road or the cross street, whichever is nearer.
        const toRoad = SLUM.x - x, toCross = SLUM.cross - z;
        const rot = Math.abs(toRoad) < Math.abs(toCross) ? Math.atan2(Math.sign(toRoad), 0) : Math.atan2(0, Math.sign(toCross));
        cells.push({ x, z, rot });
      }
    // Nearest the gate road first.
    return cells.sort((a, b) => Math.hypot(a.x - SLUM.x, a.z - SLUM.z1) - Math.hypot(b.x - SLUM.x, b.z - SLUM.z1));
  };
  const m = 1.2, e = 0.6;
  out.push(...quarter(SLUM.x0 + e, SLUM.x - m, SLUM.cross + m, SLUM.z1 - e));
  out.push(...quarter(SLUM.x + m, SLUM.x1 - e, SLUM.cross + m, SLUM.z1 - e));
  out.push(...quarter(SLUM.x + m, SLUM.x1 - e, SLUM.z0 + e, SLUM.cross - m));
  return out;
}

/** The graveyard quarter, north-west. */
export const GRAVEYARD = { x0: SLUM.x0 + 1.5, x1: SLUM.x - 2, z0: SLUM.z0 + 1.5, z1: SLUM.cross - 2 };

// ---------- districts ----------

export function districtCentre(s: DistrictSlot): [number, number] {
  return [(s.X + s.X1) / 2, (s.Y + s.Y1) / 2];
}

export interface Lot {
  x: number;
  z: number;
  c: number;
  r: number;
}

/** The eight outer lots of a district block, back row first so the tallest towers stand behind. */
export function lotsOf(s: DistrictSlot): Lot[] {
  const ls = (s.X1 - s.X - 2 * LOT_INSET) / 3;
  const out: Lot[] = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      if (c === 1 && r === 1) continue;
      // Rounded so routes cached by position match exactly.
      const q = (v: number) => Math.round(v * 1000) / 1000;
      out.push({ x: q(s.X + LOT_INSET + ls * (c + 0.5)), z: q(s.Y + LOT_INSET + ls * (r + 0.5)), c, r });
    }
  return out.sort((a, b) => a.c + a.r - (b.c + b.r) || a.r - b.r);
}

export interface Placement {
  x: number;
  z: number;
  /** Ground height: kerb level. */
  y: number;
  /** Rotation that turns the building's front to its street. */
  rot: number;
  landmark: boolean;
  /** Street point in front of the door, and the door itself. */
  st: [number, number];
  ed: [number, number];
}

/** The street side a lot faces: north (0, -1), south, west or east. */
function facing(l: Lot): [number, number] {
  if (l.r === 0) return [0, -1];
  if (l.r === 2) return [0, 1];
  return l.c === 0 ? [-1, 0] : [1, 0];
}

/**
 * Where a district's n-th token stands. Ranks 0-7 are the landmarks on the outer lots; smaller
 * tokens have no building and trade at the kerb midway along one of the block's four sides.
 */
export function placeToken(s: DistrictSlot, rank: number): Placement | null {
  const [cx, cz] = districtCentre(s);
  const half = (s.X1 - s.X) / 2;
  if (rank < 8) {
    const l = lotsOf(s)[rank];
    const [fx, fz] = facing(l);
    // The road centre on the side the lot faces.
    const st: [number, number] = fx ? [fx < 0 ? LX[s.i] : LX[s.i + 1], l.z] : [l.x, fz < 0 ? LZ[s.j] : LZ[s.j + 1]];
    const ed: [number, number] = fx ? [l.x + fx * 1.5, l.z] : [l.x, l.z + fz * 1.5];
    return { x: l.x, z: l.z, y: hillY(l.x, l.z) ?? CURB, rot: Math.atan2(fx, fz), landmark: true, st, ed };
  }
  const side = rank % 4;
  const [fx, fz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side];
  // Kerb points between the corner lots and the middle lot, so walkers do not stack up.
  const along = (rank % 8 < 4 ? -1 : 1) * 1.6;
  const q = (v: number) => Math.round(v * 1000) / 1000;
  const x = q(fx ? cx + fx * (half - 0.35) : cx + along);
  const z = q(fz ? cz + fz * (half - 0.35) : cz + along);
  const st: [number, number] = fx ? [fx < 0 ? LX[s.i] : LX[s.i + 1], z] : [x, fz < 0 ? LZ[s.j] : LZ[s.j + 1]];
  return { x, z, y: hillY(x, z) ?? CURB, rot: Math.atan2(fx, fz), landmark: false, st, ed: [x, z] };
}

// ---------- the street network ----------

type Pt = [number, number];
interface Seg {
  a: Pt;
  b: Pt;
  /** Half width: main roads 1.2, the plaza spokes 0.9. */
  hw: number;
}

const PLAZA_ENDS: Pt[] = [
  [SQUARE[0], SQUARE[1] - PLAZA_R],
  [SQUARE[0], SQUARE[1] + PLAZA_R],
  [SQUARE[0] - PLAZA_R, SQUARE[1]],
  [SQUARE[0] + PLAZA_R, SQUARE[1]],
];

function networkSegments(): Seg[] {
  const segs: Seg[] = [];
  for (const z of LZ) {
    if (crossesRiver(z)) segs.push({ a: [LX[0], z], b: [LX[LX.length - 1], z], hw: HW });
    else segs.push({ a: [LX[0], z], b: [LX[2], z], hw: HW }, { a: [LX[3], z], b: [LX[LX.length - 1], z], hw: HW });
  }
  for (const x of LX) segs.push({ a: [x, LZ[0]], b: [x, LZ[LZ.length - 1]], hw: HW });
  const { i, j } = SQUARE_BLOCK;
  segs.push({ a: [SQUARE[0], LZ[j]], b: PLAZA_ENDS[0], hw: 0.9 });
  segs.push({ a: [SQUARE[0], LZ[j + 1]], b: PLAZA_ENDS[1], hw: 0.9 });
  segs.push({ a: [LX[i], SQUARE[1]], b: PLAZA_ENDS[2], hw: 0.9 });
  segs.push({ a: [LX[i + 1], SQUARE[1]], b: PLAZA_ENDS[3], hw: 0.9 });
  return segs;
}

const key = (p: Pt) => `${Math.round(p[0] * 100) / 100},${Math.round(p[1] * 100) / 100}`;
const horiz = (s: Seg) => s.a[1] === s.b[1];
const between = (v: number, a: number, b: number) => v >= Math.min(a, b) - 1e-6 && v <= Math.max(a, b) + 1e-6;
const onSeg = (p: Pt, s: Seg) =>
  horiz(s) ? Math.abs(p[1] - s.a[1]) < 1e-6 && between(p[0], s.a[0], s.b[0]) : Math.abs(p[0] - s.a[0]) < 1e-6 && between(p[1], s.a[1], s.b[1]);

interface Edge {
  to: string;
  len: number;
  hw: number;
}
interface Graph {
  pts: Map<string, Pt>;
  adj: Map<string, Edge[]>;
  /** Consecutive node pairs along each segment, for inserting arbitrary points. */
  links: { a: string; b: string; hw: number }[];
}

let GRAPH: Graph | null = null;
function graph(): Graph {
  if (GRAPH) return GRAPH;
  const segs = networkSegments();
  const pts = new Map<string, Pt>();
  const add = (p: Pt) => pts.set(key(p), p);
  for (const s of segs) {
    add(s.a);
    add(s.b);
  }
  for (const s of segs)
    for (const t of segs) {
      if (horiz(s) === horiz(t)) continue;
      const p: Pt = horiz(s) ? [t.a[0], s.a[1]] : [s.a[0], t.a[1]];
      if (onSeg(p, s) && onSeg(p, t)) add(p);
    }
  const adj = new Map<string, Edge[]>();
  const links: Graph["links"] = [];
  for (const s of segs) {
    const on = [...pts.values()].filter((p) => onSeg(p, s)).sort((p, q) => (horiz(s) ? p[0] - q[0] : p[1] - q[1]));
    for (let k = 1; k < on.length; k++) {
      const a = key(on[k - 1]), b = key(on[k]);
      const len = Math.hypot(on[k][0] - on[k - 1][0], on[k][1] - on[k - 1][1]);
      if (len < 1e-6) continue;
      (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, len, hw: s.hw });
      (adj.get(b) ?? adj.set(b, []).get(b)!).push({ to: a, len, hw: s.hw });
      links.push({ a, b, hw: s.hw });
    }
  }
  GRAPH = { pts, adj, links };
  return GRAPH;
}

/** Edges from a point on the network to the nodes either side of it. */
function attach(g: Graph, p: Pt): Edge[] {
  const k = key(p);
  if (g.adj.has(k)) return [{ to: k, len: 0, hw: 0 }];
  let best: Edge[] = [];
  let bestD = Infinity;
  for (const l of g.links) {
    const A = g.pts.get(l.a)!, B = g.pts.get(l.b)!;
    const h = A[1] === B[1];
    const off = h ? Math.abs(p[1] - A[1]) : Math.abs(p[0] - A[0]);
    const inside = h ? between(p[0], A[0], B[0]) : between(p[1], A[1], B[1]);
    if (!inside || off >= bestD) continue;
    bestD = off;
    best = [
      { to: l.a, len: Math.hypot(p[0] - A[0], p[1] - A[1]), hw: l.hw },
      { to: l.b, len: Math.hypot(p[0] - B[0], p[1] - B[1]), hw: l.hw },
    ];
  }
  return best;
}

const TURN = 4;
/** Narrow ways (kerb stubs) cost more, so traffic keeps to the main roads. */
const LANE_COST = 1.8;
const PATHS = new Map<string, Pt[]>();

/**
 * Shortest street path from a to the nearest of `targets` (all points on the network),
 * preferring main roads and few turns. Returns centre-line points, a first.
 */
export function streetPath(a: Pt, targets: Pt[]): Pt[] {
  const ck = key(a) + ">" + targets.map(key).join("|");
  const hit = PATHS.get(ck);
  if (hit) return hit;
  const g = graph();
  const START = "@start";
  // Edges from network nodes into each target (virtual nodes named "@<key>").
  const goal = new Map<string, Edge[]>();
  const goalPt = new Map<string, Pt>();
  for (const t of targets) {
    const tk = "@" + key(t);
    goalPt.set(tk, t);
    for (const e of attach(g, t)) (goal.get(e.to) ?? goal.set(e.to, []).get(e.to)!).push({ to: tk, len: e.len, hw: e.hw });
  }
  const ptOf = (k: string): Pt => (k === START ? a : (goalPt.get(k) ?? g.pts.get(k)!));
  const dirOf = (p: Pt, q: Pt) => (Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? (q[0] > p[0] ? 0 : 1) : q[1] > p[1] ? 2 : 3);
  // Dijkstra over (node, heading) so turns can be charged and U-turns refused.
  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const open = new Map<string, number>();
  const sk = START + "#4";
  dist.set(sk, 0);
  open.set(sk, 0);
  let found: string | null = null;
  const startEdges = attach(g, a);
  // A start that is itself a target.
  if (targets.some((t) => key(t) === key(a))) return [a];
  while (open.size) {
    let cur = "";
    let cd = Infinity;
    for (const [k, d] of open) if (d < cd) [cur, cd] = [k, d];
    open.delete(cur);
    const [node, hs] = cur.split("#");
    if (goalPt.has(node)) {
      found = cur;
      break;
    }
    const h = Number(hs);
    const here = ptOf(node);
    const edges = node === START ? startEdges : [...(g.adj.get(node) ?? []), ...(goal.get(node) ?? [])];
    for (const e of edges) {
      const there = ptOf(e.to);
      const nh = e.len < 1e-6 ? h : dirOf(here, there);
      if (h < 4 && e.len > 1e-6 && (nh ^ 1) === h) continue; // no U-turns
      const cost = cd + e.len * (e.hw > 0 && e.hw < 0.6 ? LANE_COST : 1) + (h < 4 && nh !== h ? TURN : 0);
      const nk = `${e.to}#${nh}`;
      if (cost < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, cost);
        prev.set(nk, cur);
        open.set(nk, cost);
      }
    }
  }
  if (!found) return [a, targets[0]];
  const out: Pt[] = [];
  for (let k: string | undefined = found; k; k = prev.get(k)) out.push(ptOf(k.split("#")[0]));
  out.reverse();
  const clean = out.filter((p, i) => i === 0 || p[0] !== out[i - 1][0] || p[1] !== out[i - 1][1]);
  PATHS.set(ck, clean);
  return clean;
}

export type RouteKind = "buy" | "sell" | "rot" | "in" | "out";

/** Path for a mover: buy (square to door), sell (door to square), rotation (door to door), gates (bridge to square). */
export function route(kind: RouteKind, a?: Placement, b?: Placement): Pt[] {
  if ((kind === "buy" || kind === "sell") && a) {
    const p: Pt[] = [a.ed, ...streetPath(a.st, PLAZA_ENDS)];
    return kind === "sell" ? p : p.reverse();
  }
  if (kind === "rot" && a && b) return [a.ed, ...streetPath(a.st, [b.st]), b.ed];
  // City gates: stablecoins arrive from the west over the north arched bridge and leave over the south one.
  const west = LX[0], east = LX[3];
  if (kind === "in") return [[west, GATE_Z[0]], [east, GATE_Z[0]], ...streetPath([east, GATE_Z[0]], PLAZA_ENDS)];
  return [...[...streetPath([east, GATE_Z[1]], PLAZA_ENDS)].reverse(), [west, GATE_Z[1]]];
}

/** The road point on a district's side that faces Exchange Square. */
function frontOf(s: DistrictSlot): Pt {
  const [cx, cz] = districtCentre(s);
  const dx = SQUARE[0] - cx, dz = SQUARE[1] - cz;
  if (Math.abs(dx) > Math.abs(dz)) return [dx > 0 ? LX[s.i + 1] : LX[s.i], cz];
  return [cx, dz > 0 ? LZ[s.j + 1] : LZ[s.j]];
}

/** Replay crowd: from one district to another along the streets. */
export function hubRoute(a: DistrictSlot, b: DistrictSlot): Pt[] {
  return streetPath(frontOf(a), [frontOf(b)]);
}

/** Ribbon from a district to Exchange Square along the streets. */
export function ribbonPath(s: DistrictSlot): Pt[] {
  return streetPath(frontOf(s), PLAZA_ENDS);
}

/** Half width of the street a centre-line segment runs along. */
function halfWidthAt(p: Pt, q: Pt): number {
  const vertical = Math.abs(p[0] - q[0]) < 1e-6;
  if (vertical ? LX.some((c) => Math.abs(p[0] - c) < 0.01) : LZ.some((c) => Math.abs(p[1] - c) < 0.01)) return HW;
  const inSquare = (v: number) => v > SQUARE[0] - 7 && v < SQUARE[0] + 7;
  if (vertical ? Math.abs(p[0] - SQUARE[0]) < 0.01 : Math.abs(p[1] - SQUARE[1]) < 0.01 && inSquare(p[0]) && inSquare(q[0])) return 0.9;
  return 0.5;
}

/**
 * A centre-line path moved sideways to the right of travel by `f` times each street's half
 * width (0.5 = the lane centre on a road, about 1.2 = the pavement), with rounded corners.
 */
export function lanePath(pts: Pt[], f: number, round = 1): Pt[] {
  const P = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  if (P.length < 2) return P;
  const seg = P.slice(1).map((q, k) => {
    const p = P[k];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const d: Pt = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    // Right of travel, matching sample(): (-dz, dx).
    const n: Pt = [-d[1], d[0]];
    return { d, n, o: f * halfWidthAt(p, q), len };
  });
  const out: { p: Pt; r: number; d1?: Pt; d2?: Pt }[] = [];
  out.push({ p: [P[0][0] + seg[0].n[0] * seg[0].o, P[0][1] + seg[0].n[1] * seg[0].o], r: 0 });
  for (let k = 1; k < P.length - 1; k++) {
    const A = seg[k - 1], B = seg[k], v = P[k];
    const dot = A.d[0] * B.d[0] + A.d[1] * B.d[1];
    if (Math.abs(dot) > 0.99) {
      if (Math.abs(A.o - B.o) > 1e-3 || dot < 0) out.push({ p: [v[0] + A.n[0] * A.o, v[1] + A.n[1] * A.o], r: 0 });
      out.push({ p: [v[0] + B.n[0] * B.o, v[1] + B.n[1] * B.o], r: 0 });
    } else {
      // Mitre of the two offset lines, rounded below.
      const r = Math.max(0, Math.min(round, A.len * 0.45, B.len * 0.45));
      out.push({ p: [v[0] + A.n[0] * A.o + B.n[0] * B.o, v[1] + A.n[1] * A.o + B.n[1] * B.o], r, d1: A.d, d2: B.d });
    }
  }
  const L = seg[seg.length - 1], E = P[P.length - 1];
  out.push({ p: [E[0] + L.n[0] * L.o, E[1] + L.n[1] * L.o], r: 0 });
  const res: Pt[] = [];
  for (const c of out) {
    if (!c.d1 || c.r < 0.05) {
      res.push(c.p);
      continue;
    }
    const s: Pt = [c.p[0] - c.d1[0] * c.r, c.p[1] - c.d1[1] * c.r];
    const e: Pt = [c.p[0] + c.d2![0] * c.r, c.p[1] + c.d2![1] * c.r];
    for (let t = 0; t <= 6; t++) {
      const u = t / 6, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, d = u * u;
      res.push([a * s[0] + b * c.p[0] + d * e[0], a * s[1] + b * c.p[1] + d * e[1]]);
    }
  }
  return res;
}

/** Traffic lights a centre-line path passes through: where to wait, and along which axis. */
export function signalStops(pts: Pt[]): { x: number; z: number; axis: "x" | "z"; sig: Signal }[] {
  const out: { x: number; z: number; axis: "x" | "z"; sig: Signal }[] = [];
  for (let k = 1; k < pts.length - 1; k++) {
    const sig = SIGNAL_AT.get(key(pts[k]));
    if (!sig) continue;
    const p = pts[k - 1], v = pts[k];
    const len = Math.hypot(v[0] - p[0], v[1] - p[1]);
    if (len < STOP + 0.5) continue;
    const dx = (v[0] - p[0]) / len, dz = (v[1] - p[1]) / len;
    out.push({ x: v[0] - dx * STOP, z: v[1] - dz * STOP, axis: Math.abs(dx) > 0.5 ? "x" : "z", sig });
  }
  return out;
}

// ---------- polyline helpers ----------

export interface Polyline {
  pts: [number, number][];
  cum: number[];
  length: number;
}

export function polyline(pts: [number, number][]): Polyline {
  const clean = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  const cum = [0];
  for (let i = 1; i < clean.length; i++) cum.push(cum[i - 1] + Math.hypot(clean[i][0] - clean[i - 1][0], clean[i][1] - clean[i - 1][1]));
  return { pts: clean, cum, length: cum[cum.length - 1] };
}

/** Distance along the line of the first point within 1.5 units of (x, z), searching from `from`. */
export function locate(pl: Polyline, x: number, z: number, from = 0): number | null {
  let best = Infinity, bestS: number | null = null;
  for (let i = 1; i < pl.pts.length; i++) {
    if (pl.cum[i] < from) continue;
    const a = pl.pts[i - 1], b = pl.pts[i];
    const seg = pl.cum[i] - pl.cum[i - 1];
    if (seg < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (seg * seg)));
    const d = Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - z);
    if (d < best) {
      best = d;
      bestS = pl.cum[i - 1] + seg * t;
    } else if (best < 1.5 && d > best + 1.5) break; // left the first close stretch
  }
  return best < 1.5 ? bestS : null;
}

/** Point at distance s along the line, offset `side` units to the right of travel. */
export function sample(pl: Polyline, s: number, side = 0) {
  const { pts, cum } = pl;
  if (pts.length < 2) return { x: pts[0]?.[0] ?? 0, z: pts[0]?.[1] ?? 0, angle: 0 };
  const d = Math.max(0, Math.min(pl.length, s));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const a = pts[i - 1], b = pts[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const t = (d - cum[i - 1]) / seg;
  const dx = (b[0] - a[0]) / seg, dz = (b[1] - a[1]) / seg;
  return {
    x: a[0] + (b[0] - a[0]) * t - dz * side,
    z: a[1] + (b[1] - a[1]) * t + dx * side,
    // Rotation about Y so a model facing +Z moves along (dx, dz).
    angle: Math.atan2(dx, dz),
  };
}

/** Deterministic pseudo-random numbers so the city looks the same on every load. */
export function rng(seed = 7) {
  let s = seed;
  return () => {
    let t = (s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
