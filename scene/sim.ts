// Live movers, pulses and floating amounts. Plain objects mutated every frame, outside React,
// so a busy stream never re-renders the scene. Small external stores tell the UI what changed.
import { useSyncExternalStore } from "react";
import { capMovers, moverKind } from "@/lib/live/logic";
import { CARS_BY_THEME, GATE_TRUCK, pick, RESIDENTS, TAXI, TRUCKS } from "./assets";
import { deckY, lanePath, lightState, locate, polyline, route, sample, signalStops, SQUARE, type Placement, type Polyline, type Signal, type Theme } from "./layout";

export const MAX_MOVERS = 120;

export interface MoverEvent {
  kind: "buy" | "sell" | "rot" | "in" | "out";
  coin?: string;
  toCoin?: string;
  district: string;
  toDistrict?: string;
  usd: number;
  wallet: string | null;
  home: string;
  n?: number;
  tx?: string;
}

export interface Mover {
  id: number;
  ev: MoverEvent;
  usd: number;
  pl: Polyline;
  s: number;
  speed: number;
  model: string;
  vehicle: boolean;
  big: boolean;
  color: string;
  side: number;
  x: number;
  z: number;
  y: number;
  angle: number;
  born: number;
  /** Current speed; vehicles slow for red lights and the car in front. */
  v: number;
  /** Body length, for keeping a gap in queues. */
  len: number;
  /** Red-light stop lines along the path, and the next one ahead. */
  stops: { s: number; axis: "x" | "z"; sig: Signal }[];
  nextStop: number;
  /** Why it is standing still, if it is. */
  wait: "" | "signal" | "traffic";
}

export interface Fx {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  age: number;
}

export interface Spot extends Placement {
  coinId: string;
  symbol: string;
  district: string;
  theme: Theme;
  /** Roof height, for floating amounts and signs. */
  top: number;
}

const COLOR = { buy: "#22c55e", sell: "#ef4444", rot: "#facc15", in: "#ffffff", out: "#ffffff" };

function listeners() {
  const set = new Set<() => void>();
  return {
    sub: (l: () => void) => {
      set.add(l);
      return () => set.delete(l);
    },
    emit: () => set.forEach((l) => l()),
  };
}

class Sim {
  movers: Mover[] = [];
  fx: Fx[] = [];
  queue: { at: number; ev: MoverEvent }[] = [];
  spots = new Map<string, Spot>();
  themeOf: (district: string) => Theme = () => "defi";
  pulses = new Map<string, { v: number; color: string }>();
  overflow: Record<string, number> = {};
  selected: number | null = null;
  enabled = { trades: true, rotation: true, gates: true };
  paused = false;
  /** Seconds of simulated time; the traffic lights run on it. */
  clock = 0;
  private nextId = 1;
  private sel = listeners();
  private ovf = listeners();
  private ovfVersion = 0;
  private selVersion = 0;

  configure(spots: Spot[], themeOf: (district: string) => Theme) {
    this.spots = new Map(spots.map((s) => [s.coinId, s]));
    this.themeOf = themeOf;
  }

  /** Queue events, spread over `spreadMs` so a batch from the relay does not arrive as a wave. */
  push(events: MoverEvent[], spreadMs = 2000) {
    const now = performance.now();
    for (const ev of events) this.queue.push({ at: now + Math.random() * spreadMs, ev });
    if (this.queue.length > 600) this.queue.splice(0, this.queue.length - 600);
  }

  clear() {
    this.movers = [];
    this.queue = [];
    this.fx = [];
    this.setSelected(null);
  }

  private spawn(ev: MoverEvent, now: number): Mover | null {
    // Dust trades (under $1) would only add "$0" labels.
    if (ev.usd < 1) return null;
    if ((ev.kind === "buy" || ev.kind === "sell") && !this.enabled.trades) return null;
    if (ev.kind === "rot" && !this.enabled.rotation) return null;
    if ((ev.kind === "in" || ev.kind === "out") && !this.enabled.gates) return null;
    const a = ev.coin ? this.spots.get(ev.coin) : undefined;
    const b = ev.toCoin ? this.spots.get(ev.toCoin) : undefined;
    if ((ev.kind === "buy" || ev.kind === "sell") && !a) return null;
    if (ev.kind === "rot" && (!a || !b)) return null;
    const centre = route(ev.kind, a, b);
    const homeTheme = this.themeOf(ev.home);
    const size = moverKind(ev.usd);
    let model: string;
    let vehicle = true;
    if (ev.kind === "rot") model = TAXI;
    else if (ev.kind === "in" || ev.kind === "out") model = GATE_TRUCK;
    else if (size === "truck") model = pick(TRUCKS, ev.tx ?? String(ev.usd));
    else if (size === "car") model = pick(CARS_BY_THEME[homeTheme], ev.wallet ?? String(ev.usd));
    else {
      model = pick(RESIDENTS[homeTheme], ev.wallet ?? String(ev.usd));
      vehicle = false;
    }
    // Vehicles keep to the right-hand lane, residents to the pavement.
    const pl = polyline(lanePath(centre, vehicle ? 0.5 : 1.2 + Math.random() * 0.1, vehicle ? 1.1 : 0.6));
    const stops: Mover["stops"] = [];
    if (vehicle) {
      let from = 0;
      for (const st of signalStops(centre)) {
        const at = locate(pl, st.x, st.z, from);
        if (at == null || at < 0.5) continue;
        stops.push({ s: at, axis: st.axis, sig: st.sig });
        from = at;
      }
    }
    const big = ev.usd > 5_000;
    const start = sample(pl, 0);
    const m: Mover = {
      id: this.nextId++,
      ev,
      usd: ev.usd,
      pl,
      s: 0,
      speed: vehicle ? 3 + Math.random() * 0.8 : 1.3 + Math.random() * 0.3,
      model,
      vehicle,
      big,
      color: COLOR[ev.kind],
      side: 0,
      x: start.x,
      z: start.z,
      y: deckY(start.x, start.z),
      angle: start.angle,
      born: now,
      v: vehicle ? 0.8 : 0,
      len: TRUCKS.includes(model) || model === GATE_TRUCK ? 1.4 : 1.0,
      stops,
      nextStop: 0,
      wait: "",
    };
    this.departPulse(m);
    const all = [...this.movers, m];
    if (all.length > MAX_MOVERS) {
      const { kept, dropped } = capMovers(
        all.filter((x) => x.id !== this.selected),
        MAX_MOVERS - (this.selected != null ? 1 : 0),
      );
      const keptSet = new Set(kept);
      for (const x of all) {
        if (x.id === this.selected || keptSet.has(x)) continue;
        this.overflow[x.ev.district] = (this.overflow[x.ev.district] ?? 0) + 1;
      }
      this.movers = all.filter((x) => x.id === this.selected || keptSet.has(x));
      if (dropped) this.bumpOverflow();
    } else this.movers = all;
    return this.movers.includes(m) ? m : null;
  }

  /** Start one trip now (a trade picked from a list, whose walker already finished) and select it. */
  spawnNow(ev: MoverEvent): Mover | null {
    const m = this.spawn(ev, performance.now());
    if (m) this.setSelected(m.id);
    return m;
  }

  step(dt: number) {
    if (this.paused) return;
    this.clock += dt;
    const now = performance.now();
    if (this.queue.length) {
      const due = this.queue.filter((q) => q.at <= now);
      if (due.length) {
        this.queue = this.queue.filter((q) => q.at > now);
        for (const q of due) this.spawn(q.ev, now);
      }
    }
    const alive: Mover[] = [];
    const cars = this.movers.filter((m) => m.vehicle);
    const ky = 1 - Math.exp(-dt * 12);
    for (const m of this.movers) {
      if (m.vehicle) this.drive(m, cars, dt);
      else m.s += m.speed * dt;
      if (m.s >= m.pl.length) {
        this.arrive(m);
        continue;
      }
      const p = sample(m.pl, m.s, m.side);
      m.x = p.x;
      m.z = p.z;
      // Ease between road and kerb heights instead of popping.
      m.y += (deckY(p.x, p.z) - m.y) * ky;
      m.angle = p.angle;
      alive.push(m);
    }
    if (this.selected != null && !alive.some((m) => m.id === this.selected)) this.setSelected(null);
    this.movers = alive;
    for (const f of this.fx) {
      f.age += dt;
      f.y += dt * 0.6;
    }
    this.fx = this.fx.filter((f) => f.age < 2.2);
    for (const [k, p] of this.pulses) {
      p.v -= dt * 0.7;
      if (p.v <= 0) this.pulses.delete(k);
    }
  }

  /** Advance a vehicle: stop for red lights at its stop lines and queue behind the car in front. */
  private drive(m: Mover, cars: Mover[], dt: number) {
    while (m.nextStop < m.stops.length && m.s > m.stops[m.nextStop].s + 0.05) m.nextStop++;
    let limit = Infinity;
    m.wait = "";
    const st = m.stops[m.nextStop];
    if (st) {
      const to = st.s - m.s;
      if (to < 7) {
        const light = lightState(st.sig, st.axis, this.clock);
        // Amber: carry on if too close to stop.
        const go = light === "g" || (to < 0.4 && m.v > 1.2);
        if (!go) {
          limit = to;
          m.wait = "signal";
        }
      }
    }
    const hx = Math.sin(m.angle), hz = Math.cos(m.angle);
    for (const o of cars) {
      if (o === m) continue;
      const rx = o.x - m.x, rz = o.z - m.z;
      const along = rx * hx + rz * hz;
      if (along <= 0 || along > 4) continue;
      if (Math.abs(rx * hz - rz * hx) > 0.4) continue;
      if (Math.cos(o.angle - m.angle) < 0.3) continue;
      const gap = along - (m.len + o.len) / 2 - 0.35;
      if (gap < limit) {
        limit = gap;
        if (gap < 1.2) m.wait = "traffic";
      }
    }
    let target = m.speed;
    if (limit < Infinity) target = Math.min(target, Math.max(0, limit) * 2.2);
    m.v = target < m.v ? Math.max(target, m.v - 9 * dt) : Math.min(target, m.v + 2.4 * dt);
    let ds = m.v * dt;
    if (limit < Infinity) ds = Math.min(ds, Math.max(0, limit));
    m.s += ds;
  }

  private arrive(m: Mover) {
    const ev = m.ev;
    const amount = usdShort(ev.usd);
    const target = ev.kind === "buy" ? ev.coin : ev.kind === "rot" ? ev.toCoin : null;
    if (target) {
      const s = this.spots.get(target);
      if (s) {
        this.pulses.set(target, { v: 1, color: "#22c55e" });
        this.fx.push({ id: this.nextId++, x: s.x, y: s.y + s.top + 0.3, z: s.z, text: `+${amount}`, color: "#4ade80", age: 0 });
      }
    }
    if (ev.kind === "sell" || ev.kind === "in") {
      this.fx.push({ id: this.nextId++, x: SQUARE[0], y: 3.2, z: SQUARE[1], text: (ev.kind === "in" ? "in " : "+") + amount, color: "#fde68a", age: 0 });
    }
  }

  /** Sells start at the building: pulse red as they leave. */
  departPulse(m: Mover) {
    if (m.ev.kind === "sell" && m.ev.coin) this.pulses.set(m.ev.coin, { v: 1, color: "#ef4444" });
  }

  setSelected(id: number | null) {
    if (this.selected === id) return;
    this.selected = id;
    this.selVersion++;
    this.sel.emit();
  }
  get selectedMover() {
    return this.movers.find((m) => m.id === this.selected) ?? null;
  }
  subscribeSelected = (l: () => void) => this.sel.sub(l);
  selectedVersion = () => this.selVersion;

  private bumpOverflow() {
    this.ovfVersion++;
    this.ovf.emit();
  }
  subscribeOverflow = (l: () => void) => this.ovf.sub(l);
  overflowVersion = () => this.ovfVersion;
}

export const sim = new Sim();

export function useSelectedMover() {
  useSyncExternalStore(sim.subscribeSelected, sim.selectedVersion, () => 0);
  return sim.selectedMover;
}

export function useOverflow() {
  useSyncExternalStore(sim.subscribeOverflow, sim.overflowVersion, () => 0);
  return sim.overflow;
}

export function usdShort(a: number) {
  const v = Math.abs(a);
  return "$" + (v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + "k" : Math.round(v));
}

// ---------- zoom level and camera requests ----------

export type Level = 0 | 1 | 2;

function valueStore<T>(initial: T) {
  let v = initial;
  const l = listeners();
  return {
    get: () => v,
    set: (n: T) => {
      if (n === v) return;
      v = n;
      l.emit();
    },
    sub: l.sub,
  };
}

export const levelStore = valueStore<Level>(0);
export const followStore = valueStore<boolean>(false);

export function useLevel() {
  return useSyncExternalStore(levelStore.sub, levelStore.get, () => 0 as Level);
}
export function useFollow() {
  return useSyncExternalStore(followStore.sub, followStore.get, () => false);
}

/** Filled in by the camera rig. */
export const camera: {
  flyTo: (x: number, z: number, level: Level) => void;
  rotate: (radians: number) => void;
  reset: () => void;
  /** Zoom by a factor around the current view centre (2 = twice as close). */
  zoomBy: (factor: number) => void;
  project: (x: number, y: number, z: number) => [number, number] | null;
} = {
  flyTo: () => {},
  rotate: () => {},
  reset: () => {},
  zoomBy: () => {},
  project: () => null,
};

// Development only: lets the browser console inspect the live movers.
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { __sim: Sim }).__sim = sim;
