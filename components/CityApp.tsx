"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CityPayload, HistoryPayload } from "@/lib/data";
import { usd as usdFmt, utcStamp } from "@/lib/format";
import { routeCrowd, buildHeadline, type Headline, type Route } from "@/lib/rotation";
import { cityCard, download, startClipRecorder } from "@/lib/share";
import { frameAt, replayFlowLayer, shareSeries, type ReplayDays } from "@/lib/timelapse";
import type { FlowsPayload } from "@/lib/live/flows";
import type { SceneBuilding, SceneDistrict } from "@/scene/CityScene";
import type { HourlyPayload, ReplayTrades as ReplayTradesPayload } from "@/lib/live/flows";
import { assignSlots, districtCentre, GATE_Z, GATES, RIVER, placeToken, pois, SLOTS, SLUM, slumLots, SQUARE, themeFor } from "@/scene/layout";
import type { SlumPayload } from "@/lib/slum";
import { playCrossing } from "@/lib/slumCondition";
import { SlumCard, SlumList } from "./SlumPanels";
import { camera, followStore, sim, type MoverEvent } from "@/scene/sim";
import { DistrictCard, ProjectCard, Toast, WalletCard, type FeedItem, type Win } from "./LivePanels";
import { AboutOverlay, Btn, Panel, Tooltip } from "./Overlays";
import {
  Alerts,
  CityShares,
  DistrictList,
  FlowPlan,
  Journey,
  Kpis,
  Loader,
  MarketMovers,
  MobileSheet,
  MobileTabs,
  MoneyFlows,
  ProjectList,
  Search,
  SiteList,
  Timeline,
  ToolRail,
  TopBar,
  TradeTable,
  WindowSwitch,
  type Alert,
  type SearchOption,
  type Site,
  type Tab,
} from "./Shell";

// The wallet button reads the browser's wallets, so render it on the client only (no hydration mismatch).
const WalletMultiButton = dynamic(() => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton), { ssr: false });
import { CallModal, ResidencyCard, type PlayerData, type ResidencyData } from "./WalletFeatures";

const CityScene = dynamic(() => import("@/scene/CityScene"), { ssr: false });

/** Playback length: the last day plays slowly enough to follow each recorded trade (about 3 s an hour). */
const PLAY_SECONDS: Record<ReplayDays, number> = { 1: 72, 7: 20, 30: 30 };

interface Timelapse {
  active: boolean;
  playing: boolean;
  days: ReplayDays;
  idx: number;
}

const TAB_TITLE: Record<Tab, string> = { overview: "Overview", districts: "Districts", projects: "Projects", wallets: "Wallets", gates: "Gates", slum: "The Slum" };

/** Phone-sized screens (under Tailwind's md breakpoint). */
function useIsMobile() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 767px)");
    const on = () => setM(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return m;
}

export default function CityApp() {
  const [city, setCity] = useState<CityPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [histories, setHistories] = useState<Partial<Record<ReplayDays, HistoryPayload>>>({});
  const [histLoading, setHistLoading] = useState(false);
  const [replayTrades, setReplayTrades] = useState<Partial<Record<ReplayDays, ReplayTradesPayload>>>({});
  const replayingRef = useRef(false);
  const [tl, setTl] = useState<Timelapse>({ active: false, playing: false, days: 30, idx: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const [about, setAbout] = useState(false);
  const [night, setNight] = useState(false);
  const [callOpen, setCallOpen] = useState<{ initial: string | null } | null>(null);
  const [residency, setResidency] = useState<ResidencyData | null>(null);
  const [residencyOpen, setResidencyOpen] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [sharing, setSharing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [win, setWin] = useState<Win>("now");
  const [flows, setFlows] = useState<FlowsPayload | null>(null);
  const [live, setLive] = useState<boolean | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [net5m, setNet5m] = useState<Record<string, number>>({});
  const [prices, setPrices] = useState<Record<string, [number, number, number | null]>>({});
  const [layers, setLayers] = useState({ trades: true, rotation: true, gates: true });
  const [project, setProject] = useState<string | null>(null);
  const [graduation, setGraduation] = useState<{ at: number; name: string } | null>(null);
  const mobile = useIsMobile();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const gradSeq = useRef(0);
  // ---- the Slum: fallen and quiet projects behind the city ----
  const [slum, setSlum] = useState<SlumPayload | null>(null);
  const [slumPick, setSlumPick] = useState<string | null>(null);
  const slumRef = useRef<SlumPayload | null>(null);
  // Phones: picking something on the map opens its card in the sheet.
  const picked = project ?? selected ?? slumPick;
  const [lastPicked, setLastPicked] = useState<string | null>(null);
  if (picked !== lastPicked) {
    setLastPicked(picked);
    if (picked) setSheetOpen(true);
  }
  useEffect(() => {
    slumRef.current = slum;
  }, [slum]);
  const seenCrossing = useRef<number | null>(null);
  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/slum", { cache: "no-store" });
        if (!res.ok) return;
        const body: SlumPayload = await res.json();
        setSlum(body);
        const newest = body.events[0]?.id ?? 0;
        if (seenCrossing.current == null) {
          // First load: drive the last day's crossings across the causeway, oldest first.
          const day = Date.now() - 86400_000;
          body.events.filter((e) => Date.parse(e.ts) > day).reverse().forEach(playCrossing);
        } else {
          const fresh = body.events.filter((e) => e.id > seenCrossing.current!).reverse();
          fresh.forEach(playCrossing);
          const e = fresh[fresh.length - 1];
          if (e) {
            setToast(`Toll gate: ${e.name} ${e.direction === "in" ? "moved to the slum" : "drove back to the city"} (${e.reason})`);
            setTimeout(() => setToast(null), 7000);
          }
        }
        seenCrossing.current = newest;
      } catch {
        /* the slum keeps its last state */
      }
    };
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  const [tab, setTab] = useState<Tab>("overview");
  const [hideLabels, setHideLabels] = useState(false);
  const [hourly, setHourly] = useState<HourlyPayload | null>(null);
  const [grads, setGrads] = useState<Alert[]>([]);
  const [sceneReady, setSceneReady] = useState(false);
  const [models, setModels] = useState<{ p: number; done: boolean }>({ p: 0, done: false });
  const onModels = useCallback((p: number, done: boolean) => setModels((m) => (m.done ? m : { p, done })), []);
  const [loaded, setLoaded] = useState(false);
  const [site, setSite] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<ReturnType<typeof startClipRecorder> | null>(null);
  const { publicKey } = useWallet();
  const wallet = publicKey?.toBase58() ?? null;

  // ---- live data ----
  const loadCity = useCallback(async () => {
    try {
      const res = await fetch("/api/city", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setCity(body);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    loadCity();
    const t = setInterval(loadCity, 5 * 60_000);
    return () => clearInterval(t);
  }, [loadCity]);

  // ---- flow windows ----
  const loadFlows = useCallback(async () => {
    try {
      const res = await fetch(`/api/flows?window=${win}`, { cache: "no-store" });
      if (res.ok) {
        const body: FlowsPayload = await res.json();
        setFlows(body);
        setLive((l) => (l === null ? body.status.live : l));
      }
    } catch {
      /* keep the last board */
    }
  }, [win]);
  useEffect(() => {
    loadFlows();
    const t = setInterval(loadFlows, win === "now" ? 15_000 : 60_000);
    return () => clearInterval(t);
  }, [loadFlows, win]);

  // ---- hour-by-hour board ----
  const loadHourly = useCallback(async () => {
    try {
      const res = await fetch("/api/flows/hourly", { cache: "no-store" });
      if (res.ok) setHourly(await res.json());
    } catch {
      /* keep the last board */
    }
  }, []);
  useEffect(() => {
    loadHourly();
    const t = setInterval(loadHourly, 60_000);
    return () => clearInterval(t);
  }, [loadHourly]);

  // ---- live stream: movers, pulses, prices, launches ----
  // The recent-trades load and the stream can deliver the same rotation: keep one copy per key.
  const pushFeed = useCallback(
    (items: FeedItem[]) =>
      setFeed((f) => {
        const seen = new Set<string>();
        return [...items.filter((i) => i.usd >= 1), ...f].filter((i) => (seen.has(i.key) ? false : (seen.add(i.key), true))).slice(0, 60);
      }),
    [],
  );
  useEffect(() => {
    type T = { coin: string; d: string; side: "buy" | "sell"; usd: number; n?: number; wallet: string | null; home: string; tx?: string; ts: number };
    type R = { wallet: string; from: string; to: string; fromD: string; toD: string; usd: number; ts: number; home: string };
    const trades = (list: T[], spread: number) => {
      if (!replayingRef.current)
        sim.push(
        list.map((t): MoverEvent => ({ kind: t.side, coin: t.coin, district: t.d, usd: t.usd, wallet: t.wallet, home: t.home || t.d, n: t.n, tx: t.tx })),
        spread,
      );
      pushFeed(list.map((t, i) => ({ key: `${t.tx ?? t.ts}-${i}-${t.side}`, kind: t.side, coin: t.coin, district: t.d, usd: t.usd, wallet: t.wallet, ts: t.ts, home: t.home || t.d, tx: t.tx })));
    };
    const rotations = (list: R[], spread: number) => {
      if (!replayingRef.current)
        sim.push(
        list.map((r): MoverEvent => ({ kind: "rot", coin: r.from, toCoin: r.to, district: r.fromD, toDistrict: r.toD, usd: r.usd, wallet: r.wallet, home: r.home || r.fromD })),
        spread,
      );
      pushFeed(list.map((r) => ({ key: `rot-${r.wallet}-${r.ts}`, kind: "rot", coin: r.from, toCoin: r.to, district: r.fromD, toDistrict: r.toD, usd: r.usd, wallet: r.wallet, ts: r.ts, home: r.home || r.fromD })));
    };
    // Recent trades first, so the streets are not empty while the stream warms up.
    fetch("/api/trades/recent")
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { trades: T[]; rotations: R[] } | null) => {
        if (!b) return;
        trades(b.trades.slice(0, 60).reverse(), 8000);
        rotations(b.rotations.slice(0, 6), 8000);
      })
      .catch(() => {});
    const es = new EventSource("/api/stream");
    es.onmessage = (m) => {
      let ev: { type: string; d?: unknown; live?: boolean };
      try {
        ev = JSON.parse(m.data);
      } catch {
        return;
      }
      if (ev.type === "status") setLive(!!ev.live);
      else if (ev.type === "trade") {
        setLive(true);
        trades(ev.d as T[], 2000);
      } else if (ev.type === "rotation") rotations(ev.d as R[], 1500);
      else if (ev.type === "pulse") setNet5m(Object.fromEntries(Object.entries(ev.d as Record<string, [number, number]>).map(([k, v]) => [k, v[0]])));
      else if (ev.type === "price") setPrices((p) => ({ ...p, ...(ev.d as Record<string, [number, number, number | null]>) }));
      else if (ev.type === "graduated") {
        const g = ev.d as { name: string | null; symbol: string | null };
        // Unique keys (several can land in one millisecond), and one line per token per 10 minutes.
        // Names arrive HTML-escaped ("Alice &amp; Bob").
        const name = (g.name ?? g.symbol ?? "A token").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        setGraduation({ at: performance.now(), name: g.symbol ? `$${g.symbol}` : name });
        const text = `${name} graduated from a launchpad`;
        setGrads((l) =>
          l.some((x) => x.text === text && Date.now() - x.ts < 600_000)
            ? l
            : [{ key: `grad-${Date.now()}-${++gradSeq.current}`, ts: Date.now(), tone: "info" as const, text }, ...l].slice(0, 30),
        );
        setToast(`Launch! ${name} graduated from a launchpad`);
        setTimeout(() => setToast(null), 6000);
      } else if (ev.type === "gates") loadFlows();
      else if (ev.type === "refresh") loadCity();
    };
    es.onerror = () => setLive(false);
    return () => es.close();
  }, [pushFeed, loadCity, loadFlows]);

  // City gates: a truck crosses the bridge now and then while stablecoin supply is moving.
  const gateNet = flows?.gate.net ?? null;
  useEffect(() => {
    if (!gateNet) return;
    const spawn = () => !replayingRef.current && sim.push([{ kind: gateNet > 0 ? "in" : "out", district: "", usd: Math.abs(gateNet), wallet: null, home: "" }], 500);
    spawn();
    const t = setInterval(spawn, 20_000);
    return () => clearInterval(t);
  }, [gateNet]);

  useEffect(() => {
    sim.enabled = layers;
  }, [layers]);

  const loadHistory = useCallback(
    async (days: ReplayDays) => {
      if (histories[days]) return histories[days]!;
      setHistLoading(true);
      try {
        const res = await fetch(`/api/history?days=${days}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setHistories((h) => ({ ...h, [days]: body }));
        // The recorded trades inside the replayed window, for the movers on the streets.
        const h = body as HistoryPayload;
        const from = new Date(Date.parse(h.start) + h.playFrom * 3600_000).toISOString();
        const to = new Date(Date.parse(h.start) + h.hours * 3600_000).toISOString();
        fetch(`/api/trades/replay?from=${from}&to=${to}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((t: ReplayTradesPayload | null) => t && setReplayTrades((m) => ({ ...m, [days]: t })))
          .catch(() => {});
        return h;
      } catch (e) {
        setError((e as Error).message);
        return null;
      } finally {
        setHistLoading(false);
      }
    },
    [histories],
  );

  // ---- wallet ----
  const loadPlayer = useCallback(async (w: string) => {
    try {
      const res = await fetch(`/api/player/${w}`);
      if (res.ok) setPlayer(await res.json());
    } catch {
      /* the card still works without streak data */
    }
  }, []);
  useEffect(() => {
    if (!wallet) {
      setResidency(null);
      setPlayer(null);
      return;
    }
    let cancelled = false;
    setWalletError(null);
    setResidencyOpen(false);
    fetch(`/api/wallet/${wallet}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
        if (!cancelled) setResidency(body);
      })
      .catch((e) => !cancelled && setWalletError((e as Error).message));
    loadPlayer(wallet);
    return () => {
      cancelled = true;
    };
  }, [wallet, loadPlayer]);

  // ---- timelapse clock ----
  const hist = histories[tl.days];
  useEffect(() => {
    if (!tl.playing || !hist) return;
    const total = hist.hours - 1 - hist.playFrom;
    const perMs = total / (PLAY_SECONDS[tl.days] * 1000);
    let last = performance.now();
    let raf = 0;
    let acc = 0;
    const step = (now: number) => {
      const dt = now - last;
      last = now;
      acc += dt;
      if (acc >= 50) {
        const inc = acc * perMs;
        acc = 0;
        setTl((s) => {
          const idx = s.idx + inc;
          if (idx >= hist.hours - 1) return { ...s, idx: hist.hours - 1, playing: false };
          return { ...s, idx };
        });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [tl.playing, tl.days, hist]);

  // Playback ended: stop a recording, then return to live.
  useEffect(() => {
    if (!tl.active || tl.playing || !hist || tl.idx < hist.hours - 1) return;
    const t = setTimeout(async () => {
      if (recorderRef.current) {
        const rec = recorderRef.current;
        recorderRef.current = null;
        const blob = await rec.stop();
        download(blob, `capital-city-${tl.days}d-replay.${rec.ext}`);
        setRecording(false);
      }
      setTl((s) => ({ ...s, active: false }));
    }, 900);
    return () => clearTimeout(t);
  }, [tl.active, tl.playing, tl.idx, tl.days, hist]);

  // Replay: clear the live streets, then put each replayed hour's recorded trades on them.
  useEffect(() => {
    replayingRef.current = tl.active;
    sim.clear();
  }, [tl.active, tl.days]);
  const replayHour = tl.active && hist ? Math.floor(tl.idx) : -1;
  const lastHourRef = useRef(-1);
  const replayByHour = useMemo(() => {
    const t = replayTrades[tl.days];
    return new Map((t?.hours ?? []).map((h) => [Date.parse(h.h), h]));
  }, [replayTrades, tl.days]);
  useEffect(() => {
    const last = lastHourRef.current;
    lastHourRef.current = replayHour;
    if (replayHour >= 0 && !tl.playing && Math.abs(replayHour - last) > 1) sim.clear();
    if (replayHour < 0 || !hist || !tl.playing) return;
    // Jumped (scrub) or went back: start fresh from this hour.
    const from = replayHour > last && replayHour - last <= 48 ? last + 1 : replayHour;
    if (from !== last + 1) sim.clear();
    const msPerHour = (PLAY_SECONDS[tl.days] * 1000) / Math.max(1, hist.hours - 1 - hist.playFrom);
    // Hours pass in tens of milliseconds at 7D/30D: keep fewer trades per hour there.
    const keep = tl.days === 1 ? 1 : tl.days === 7 ? 0.35 : 0.2;
    for (let i = from; i <= replayHour; i++) {
      const rec = replayByHour.get(Date.parse(hist.start) + i * 3600_000);
      if (!rec) continue;
      const trades = rec.trades.filter((_, k) => k % Math.round(1 / keep) === 0);
      const spread = Math.max(1200, msPerHour);
      sim.push(
        trades.map((t): MoverEvent => ({ kind: t.side, coin: t.coin, district: t.d, usd: t.usd, wallet: t.wallet, home: t.home || t.d, n: 1, tx: t.tx })),
        spread,
      );
      sim.push(
        rec.rotations
          .slice(0, Math.max(1, Math.round(rec.rotations.length * keep)))
          .map((r): MoverEvent => ({ kind: "rot", coin: r.from, toCoin: r.to, district: r.fromD, toDistrict: r.toD, usd: r.usd, wallet: r.wallet, home: r.home || r.fromD })),
        spread,
      );
    }
  }, [replayHour, hist, tl.playing, tl.days, replayByHour]);
  /** Recorded trades in the replayed hour: the street crowd from market-cap shifts fills hours without any. */
  const replayRecorded = replayHour >= 0 && !!hist && replayByHour.has(Date.parse(hist.start) + replayHour * 3600_000);

  const play = async (days = tl.days) => {
    const h = await loadHistory(days);
    if (!h || h.hours < 2) return;
    setTl((s) => {
      const restart = !s.active || s.days !== days || s.idx >= h.hours - 1;
      return { active: true, playing: true, days, idx: restart ? h.playFrom : s.idx };
    });
  };

  // ---- the view: live or replayed ----
  const nameOf = useMemo(() => {
    const m = Object.fromEntries((city?.districts ?? []).map((d) => [d.id, d.name]));
    return (id: string) => m[id] ?? id;
  }, [city]);

  const replayFrame = useMemo(() => (tl.active && hist ? frameAt(hist, tl.idx) : null), [tl.active, tl.idx, hist]);
  // Money moving during a replay: net buying and rotations over the trailing 24 replayed hours,
  // or the share shifts where nothing was recorded yet. Recomputed once per replayed hour.
  const replayFlow = useMemo(() => {
    if (replayHour < 0 || !hist) return null;
    const recs = [];
    for (let i = Math.max(0, replayHour - 23); i <= replayHour; i++) {
      const rec = replayByHour.get(Date.parse(hist.start) + i * 3600_000);
      if (rec) recs.push(rec);
    }
    return replayFlowLayer(frameAt(hist, replayHour).shifts, recs);
  }, [replayHour, hist, replayByHour]);
  // Crowd routes change every six replayed hours so walkers are not reset every frame.
  const routeIdx = tl.active && hist ? Math.floor(tl.idx / 6) * 6 : -1;
  const replayRoutes = useMemo<Route[] | null>(
    () => (routeIdx >= 0 && hist ? routeCrowd(frameAt(hist, routeIdx).shifts) : null),
    [routeIdx, hist],
  );

  const view = useMemo(() => {
    if (!city) return null;
    const live = !replayFrame;
    const slots = assignSlots(city.districts.map((d) => d.id));
    const districts: SceneDistrict[] = city.districts
      .filter((d) => slots[d.id] != null)
      .map((d) => ({
        id: d.id,
        name: d.name,
        tint: d.tint,
        slot: slots[d.id],
        theme: themeFor(d.id, slots[d.id]),
        more: d.more,
        share: live ? d.share : (replayFrame!.shares[d.id] ?? 0),
        shift: live ? d.shift : (replayFrame!.shifts[d.id] ?? 0),
      }));
    const buildings: SceneBuilding[] = city.buildings.map((b) => {
      const p = live ? prices[b.coinId] : undefined;
      return {
        coinId: b.coinId,
        name: b.name,
        symbol: b.symbol,
        district: b.district,
        image: b.image,
        landmark: b.landmark,
        rank: b.rank,
        tierCap: b.marketCap,
        marketCap: live ? (p?.[1] || b.marketCap) : (replayFrame!.capByCoin[b.coinId] ?? b.marketCap),
        volume: live ? b.volume : (replayFrame!.volByCoin[b.coinId] ?? b.volume),
        change24h: p?.[2] ?? b.change24h,
      };
    });
    const headline: Headline = live
      ? city.headline
      : buildHeadline(replayFrame!.shifts, nameOf);
    return { districts, buildings, routes: live ? city.routes : (replayRoutes ?? []), headline, time: live ? city.asOf : replayFrame!.time };
  }, [city, replayFrame, replayRoutes, nameOf, prices]);

  // Height scales come from the seeded caps so a live price tick never rescales the whole city.
  const range = (caps: number[]) => (caps.length ? { min: Math.min(...caps) * 0.8, max: Math.max(...caps) * 1.1 } : { min: 1, max: 10 });
  const capRange = useMemo(() => range((city?.buildings ?? []).filter((b) => b.landmark && b.marketCap > 0).map((b) => b.marketCap)), [city]);
  const ltRange = useMemo(() => range((city?.buildings ?? []).filter((b) => !b.landmark && b.marketCap > 0).map((b) => b.marketCap)), [city]);

  const symbolOf = useMemo(() => {
    const m = new Map((city?.buildings ?? []).map((b) => [b.coinId, b.symbol]));
    return (c: string) => m.get(c) ?? c;
  }, [city]);
  const tierCounts = useCallback(
    (district: string) => {
      const bs = (city?.buildings ?? []).filter((b) => b.district === district);
      return { landmarks: bs.filter((b) => b.landmark).length, longTail: bs.filter((b) => !b.landmark).length };
    },
    [city],
  );
  const spotOf = useCallback(
    (coinId: string): [number, number] | null => {
      const b = view?.buildings.find((x) => x.coinId === coinId);
      const d = b && view?.districts.find((x) => x.id === b.district);
      const p = b && d ? placeToken(SLOTS[d.slot], b.rank) : null;
      return p ? [p.x, p.z] : null;
    },
    [view],
  );
  const selectDistrict = useCallback(
    (id: string) => {
      setSelected(id);
      setProject(null);
      const d = view?.districts.find((x) => x.id === id);
      if (d) {
        const [x, z] = districtCentre(SLOTS[d.slot]);
        camera.flyTo(x, z, 1);
      }
    },
    [view],
  );
  const openProject = useCallback((coinId: string) => {
    setProject(coinId);
    sim.setSelected(null);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setProject(null);
      setSelected(null);
      sim.setSelected(null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // ---- district panel ----
  const sel = view?.districts.find((d) => d.id === selected) ?? null;
  const selDef = city?.districts.find((d) => d.id === selected) ?? null;
  useEffect(() => {
    if (selected) loadHistory(30);
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => (selected && histories[30] ? shareSeries(histories[30], selected) : []), [selected, histories]);

  // ---- sharing ----
  const shareCity = async () => {
    if (!canvasRef.current || !view) return;
    setSharing(true);
    try {
      const liveText = flows?.headline;
      const sub = tl.active
        ? `Replay · ${utcStamp(view.time)} · share of market cap moved`
        : liveText
          ? `${flows!.label} · DEX net flow on Solana · ${utcStamp(new Date().toISOString())}`
          : `Last 24h · ${utcStamp(view.time, false)} · share of market cap moved`;
      download(await cityCard(canvasRef.current, tl.active || !liveText ? view.headline.text : liveText, sub), "capital-city-headline.png");
    } finally {
      setSharing(false);
    }
  };
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const record = async () => {
    const h = await loadHistory(tl.days);
    if (!h || !canvasRef.current) return;
    try {
      recorderRef.current = startClipRecorder(canvasRef.current, () => ({
        headline: viewRef.current?.headline.text ?? "",
        sub: `${tl.days === 1 ? "24-hour" : `${tl.days}-day`} replay · ${utcStamp(viewRef.current?.time ?? null)}`,
      }));
      setRecording(true);
      setTl({ active: true, playing: true, days: tl.days, idx: h.playFrom });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const callDisabledReason = !wallet ? "Connect a wallet to make a call." : null;
  const openCall = (initial: string | null) => setCallOpen({ initial });

  const progress = hist && tl.active ? (tl.idx - hist.playFrom) / Math.max(1, hist.hours - 1 - hist.playFrom) : 0;
  const windowLabel = flows?.label ?? (win === "now" ? "Now" : win === "day" ? "Today" : "This week");
  const headline = tl.active || !flows ? (view?.headline.text ?? "") : flows.headline;

  // ---- shell wiring ----
  const goTab = (t: Tab) => {
    setTab(t);
    setSite(null);
    if (t !== "districts") setSelected(null);
    if (t === "overview") camera.reset();
    else if (t === "districts") camera.flyTo(SQUARE[0], SQUARE[1], 0);
    else if (t === "projects") camera.flyTo(SQUARE[0], SQUARE[1], 1);
    else if (t === "wallets") camera.flyTo(SQUARE[0], SQUARE[1] - 2, 2);
    else if (t === "gates") camera.flyTo(RIVER.x1, GATE_Z[0] + 4, 1);
    else if (t === "slum") {
      setSlumPick(null);
      camera.flyTo(SLUM.centre[0] + 2, SLUM.centre[1] + 8, 1);
    }
  };
  // Stable, so the scene's labels are not rebuilt on every render.
  const pickSlum = useCallback((coinId: string) => {
    setTab("slum");
    setProject(null);
    setSlumPick(coinId);
    const i = slumRef.current?.residents.findIndex((r) => r.coinId === coinId) ?? -1;
    const lot = i >= 0 ? slumLots()[i] : null;
    if (lot) camera.flyTo(lot.x, lot.z, 2);
  }, []);
  const openSlum = useCallback(() => {
    setTab("slum");
    setProject(null);
    setSlumPick(null);
    camera.flyTo(SLUM.centre[0] + 2, SLUM.centre[1] + 8, 1);
  }, []);
  const crossSlum = (e: NonNullable<typeof slum>["events"][number]) => {
    playCrossing(e);
    camera.flyTo(SLUM.x, SLUM.toll - 4, 2);
  };
  const pickDistrict = (id: string) => {
    if (tab !== "districts") setTab("districts");
    selectDistrict(id);
  };
  const pickProject = (coinId: string) => {
    const p = spotOf(coinId);
    if (p) camera.flyTo(p[0], p[1], 2);
    openProject(coinId);
  };
  const pickWallet = (f: FeedItem) => {
    // Follow the walker already on the map if it has most of its trip ahead of it.
    const live = sim.movers.find((x) => x.ev.wallet === f.wallet && x.ev.coin === f.coin && x.ev.kind === f.kind && x.s < x.pl.length * 0.5);
    // Its walker may have finished already: start the same trip again so it can be followed.
    const m =
      live ??
      sim.spawnNow({ kind: f.kind, coin: f.coin, toCoin: f.toCoin, district: f.district, toDistrict: f.toDistrict, usd: f.usd, wallet: f.wallet, home: f.home ?? f.district, tx: f.tx });
    if (live) sim.setSelected(live.id);
    if (m) followStore.set(true);
    else {
      setToast("That trip can't be shown on the map (its token has no building)");
      setTimeout(() => setToast(null), 3000);
    }
  };
  const setAllMovers = (on: boolean) => setLayers({ trades: on, rotation: on, gates: on });
  const moversOn = layers.trades || layers.rotation || layers.gates;

  const alerts = useMemo<Alert[]>(() => {
    const big = feed
      .filter((f) => f.kind === "rot" || f.usd >= 2500)
      .map<Alert>((f) => ({
        key: f.key,
        ts: f.ts,
        tone: f.kind === "rot" ? "rot" : f.kind,
        wallet: f.wallet,
        text:
          f.kind === "rot"
            ? `Rotation ${nameOf(f.district)} → ${nameOf(f.toDistrict ?? "")} · ${usdFmt(f.usd)}`
            : `${f.kind === "buy" ? "Whale buy" : "Whale sell"} ${usdFmt(f.usd)} of $${symbolOf(f.coin)} · ${nameOf(f.district)}`,
      }));
    return [...grads, ...big].sort((a, b) => b.ts - a.ts).slice(0, 40);
  }, [feed, grads, nameOf, symbolOf]);

  const sites = useMemo<Site[]>(() => {
    if (!view) return [];
    const out: Site[] = [];
    const g = flows?.gate.net;
    out.push({
      key: "gates",
      group: "Entry",
      icon: "M6 3v18M18 3v18M6 8h12M6 16h12",
      title: "City gates",
      sub: g == null ? "No supply reading yet" : g === 0 ? "Stablecoin supply flat" : `${g > 0 ? "Entering" : "Leaving"} ${usdFmt(Math.abs(g))} of stables`,
      tone: g ? (g > 0 ? "buy" : "sell") : "quiet",
      dist: "bridges",
      x: GATES[0],
      z: GATES[1],
    });
    out.push({
      key: "square",
      group: "Entry",
      icon: "M4 10h16M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18M12 3l9 5H3z",
      title: "Exchange Square",
      sub: flows?.reserve.stables != null ? `${usdFmt(flows.reserve.stables)} parked in stables` : "Reading reserves…",
      tone: "info",
      dist: "centre",
      x: SQUARE[0],
      z: SQUARE[1],
    });
    for (const r of flows?.rotations ?? []) {
      const d = view.districts.find((x) => x.id === r.from);
      if (!d) continue;
      const [x, z] = districtCentre(SLOTS[d.slot]);
      out.push({ key: `rot-${r.from}-${r.to}`, group: "Rotation corridors", icon: "M4 12h13M13 6l6 6-6 6", title: `${nameOf(r.from)} → ${nameOf(r.to)}`, sub: `${usdFmt(r.usd)} rotated`, tone: "rot", x, z });
    }
    const lp = view.districts.find((d) => d.theme === "lp");
    if (lp) {
      const [x, z] = districtCentre(SLOTS[lp.slot]);
      out.push({
        key: "launch",
        group: "Launchpads",
        icon: "M12 2c3 3 4 7 4 10l-4 4-4-4c0-3 1-7 4-10zM8 16l-3 3M16 16l3 3",
        title: "Rocket Pad",
        sub: `${grads.length} graduation${grads.length === 1 ? "" : "s"} this session · ~${flows?.extras.launchesPerHour != null ? Math.round(flows.extras.launchesPerHour) : "–"} new pools/h`,
        tone: grads.length ? "info" : "quiet",
        dist: lp.name,
        x,
        z,
      });
    }
    for (const p of pois(view.districts)) {
      out.push({ key: `poi-${p.n}`, group: "Sights", icon: "M12 21s-7-6.2-7-11a7 7 0 1114 0c0 4.8-7 11-7 11z", title: `${p.n}. ${p.name}`, sub: p.district ? nameOf(p.district) : "Landmark", x: p.x, z: p.z });
    }
    return out;
  }, [view, flows, grads, nameOf]);

  const searchOptions = useMemo<SearchOption[]>(
    () => [
      ...(view?.districts ?? []).map((d) => ({ id: d.id, kind: "district" as const, label: d.name, sub: city?.districts.find((x) => x.id === d.id)?.narrative ?? "District" })),
      ...(view?.buildings ?? []).map((b) => ({ id: b.coinId, kind: "project" as const, label: `${b.name} ($${b.symbol})`, sub: nameOf(b.district), image: b.image })),
    ],
    [view, city, nameOf],
  );

  // Loading screen: real steps, then the city.
  const steps = [
    { label: "City data from CoinGecko", done: !!city },
    { label: "3D engine", done: sceneReady },
    { label: `Districts, buildings & streets${models.done ? "" : ` · ${Math.round(models.p)}%`}`, done: models.done },
    { label: "Live DEX stream", done: live !== null },
    { label: "Flow history", done: !!flows && !!hourly },
  ];
  const allDone = steps.every((s) => s.done);
  useEffect(() => {
    if (loaded) return;
    if (allDone) {
      const t = setTimeout(() => setLoaded(true), 600);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setLoaded(true), 20_000);
    return () => clearTimeout(t);
  }, [allDone, loaded]);

  // Right-hand card: a picked project or wallet first, then the tab's own card.
  const rightCard = (() => {
    if (project) return <ProjectCard key={project} coinId={project} tierCounts={tierCounts} onClose={() => setProject(null)} />;
    if (tab === "overview") return <Alerts headline={headline} alerts={alerts} onAlert={(a) => a.wallet && pickWallet(feed.find((f) => f.key === a.key)!)} />;
    if (tab === "districts") {
      if (sel && selDef && view)
        return (
          <DistrictCard
            d={sel}
            narrative={selDef.narrative}
            net={flows?.net[sel.id] ?? 0}
            windowLabel={windowLabel}
            counts={tierCounts(sel.id)}
            more={selDef.more}
            series={series}
            tokens={view.buildings.filter((b) => b.district === sel.id && b.landmark).sort((a, b) => b.marketCap - a.marketCap)}
            feed={feed}
            nameOf={nameOf}
            symbolOf={symbolOf}
            onProject={pickProject}
            onClose={() => setSelected(null)}
            onCall={() => openCall(sel.id)}
            callDisabledReason={callDisabledReason}
          />
        );
      return <CityShares districts={view?.districts ?? []} flows={flows} />;
    }
    if (tab === "slum") {
      const r = slum?.residents.find((x) => x.coinId === slumPick);
      return r && slum ? <SlumCard key={r.coinId} r={r} slum={slum} onClose={() => setSlumPick(null)} /> : null;
    }
    if (tab === "projects") return <MarketMovers buildings={view?.buildings ?? []} onPick={pickProject} />;
    if (tab === "wallets") return <TradeTable feed={feed} nameOf={nameOf} symbolOf={symbolOf} onPick={pickWallet} />;
    return <MoneyFlows flows={flows} nameOf={nameOf} />;
  })();

  if (error && !city) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 p-8 text-slate-200">
        <Panel className="max-w-lg p-6">
          <h1 className="text-lg font-bold">The city could not load</h1>
          <p className="mt-2 text-sm text-slate-400">{error}</p>
          <p className="mt-2 text-sm text-slate-400">
            If this is a fresh install, run <code className="rounded bg-white/10 px-1">npm run setup</code> to seed the database.
          </p>
          <Btn className="mt-4" onClick={loadCity}>
            Retry
          </Btn>
        </Panel>
      </div>
    );
  }

  if (city && city.districts.length === 0) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 p-8 text-slate-200">
        <Panel className="max-w-lg p-6">
          <h1 className="text-lg font-bold">The city has not been built yet</h1>
          <p className="mt-2 text-sm text-slate-400">
            The database is empty. Run <code className="rounded bg-white/10 px-1">npm run setup</code> to seed districts and backfill 30 days
            of history from CoinGecko, then reload.
          </p>
          <Btn className="mt-4" onClick={loadCity}>
            Reload
          </Btn>
        </Panel>
      </div>
    );
  }

  const leftPanel = (
    <>
        {tab === "overview" && (
          <div className="flex w-56 flex-col gap-2">
            <WindowSwitch win={win} onWin={setWin} />
            <Kpis flows={flows} nameOf={nameOf} />
          </div>
        )}
        {tab === "districts" && view && (
          <DistrictList
            districts={view.districts}
            buildings={view.buildings}
            flows={flows}
            narrative={(id) => city?.districts.find((d) => d.id === id)?.narrative ?? ""}
            selected={selected}
            onPick={pickDistrict}
          />
        )}
        {tab === "projects" && view && <ProjectList buildings={view.buildings} flows={flows} nameOf={nameOf} selected={project} onPick={pickProject} />}
        {tab === "slum" && <SlumList slum={slum} selected={slumPick} onPick={pickSlum} onCrossing={crossSlum} />}
        {tab === "gates" && (
          <SiteList
            sites={sites}
            active={site}
            onPick={(s) => {
              setSite(s.key);
              camera.flyTo(s.x, s.z, s.group === "Sights" ? 2 : 1);
            }}
          />
        )}
        {tab === "wallets" && (
          <div className="flex w-56 flex-col gap-2">
            <WindowSwitch win={win} onWin={setWin} />
            <Kpis flows={flows} nameOf={nameOf} />
          </div>
        )}
    </>
  );
  const rightPanel = (
    <>
        {wallet && residency && residencyOpen && (
          <Panel>
            <ResidencyCard data={residency} player={player} onClose={() => setResidencyOpen(false)} onCall={() => openCall(null)} getCanvas={() => canvasRef.current} />
          </Panel>
        )}
        {wallet && !residency && !walletError && <Panel className="px-4 py-3 text-sm text-slate-600">Reading your wallet…</Panel>}
        {walletError && <Panel className="max-w-xs px-4 py-3 text-sm text-rose-700">Could not read wallet: {walletError}</Panel>}
        {tab !== "wallets" && <WalletCard nameOf={nameOf} symbolOf={symbolOf} />}
        <div className="flex min-h-0 flex-col">{rightCard}</div>
    </>
  );
  const widePanel =
    tab === "overview" && view ? <FlowPlan hourly={hourly} districts={view.districts} onDistrict={pickDistrict} /> : tab === "wallets" ? <Journey nameOf={nameOf} symbolOf={symbolOf} /> : null;

  const top = "top-[4.25rem]";
  const bottomOf = tab === "overview" || tab === "wallets" ? "bottom-[19rem]" : "bottom-[5.25rem]";

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#efeae0]">
      <div className="absolute inset-x-0 bottom-0 top-14">
        {view && (
          <CityScene
            districts={view.districts}
            buildings={view.buildings}
            routes={view.routes}
            replay={tl.active}
            replayCrowd={tl.active && !replayRecorded}
            slum={slum}
            onSlumPick={pickSlum}
            onSlum={openSlum}
            capRange={capRange}
            ltRange={ltRange}
            avatarDistrict={residency?.home ?? null}
            selected={selected}
            night={night}
            flow={
              replayFlow
                ? { net: replayFlow.net, rotations: replayFlow.rotations, gateNet: null, reservePct: flows?.reserve.pctOfCity ?? null }
                : flows
                  ? { net: flows.net, rotations: flows.rotations, gateNet: flows.gate.net, reservePct: flows.reserve.pctOfCity }
                  : null
            }
            layers={layers}
            gates={flows ? { usdc: flows.gate.usdc, usdt: flows.gate.usdt, net: flows.gate.net } : null}
            onGates={() => goTab("gates")}
            net5m={net5m}
            trending={flows?.extras.trending ?? []}
            graduation={graduation}
            hideLabels={hideLabels}
            onDistrict={pickDistrict}
            onProject={(id) => {
              openProject(id);
            }}
            onModels={onModels}
            onCanvas={(c) => {
              canvasRef.current = c;
              if (c) setSceneReady(true);
            }}
          />
        )}
      </div>

      <Tooltip districtName={nameOf} />

      <MobileTabs tab={tab} onTab={goTab}>
        {wallet && residency && (
          <button
            onClick={() => {
              setResidencyOpen((o) => !o);
              setSheetOpen(true);
            }}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[13px] font-semibold ${residencyOpen ? "bg-slate-900 text-white" : "text-slate-700"}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
            Home
          </button>
        )}
        <Link href="/leaderboard" className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[13px] font-medium text-slate-600">
          Leaderboard
        </Link>
        <button onClick={() => setAbout(true)} className="shrink-0 rounded-lg px-2.5 py-1 text-[13px] font-medium text-slate-600">
          About
        </button>
      </MobileTabs>

      <TopBar
        tab={tab}
        onTab={goTab}
        live={live}
        replayTime={tl.active ? (view?.time ?? null) : null}
        search={searchOptions}
        onSearch={(o) => (o.kind === "district" ? pickDistrict(o.id) : pickProject(o.id))}
        right={
          <div className="flex items-center gap-1.5">
            <Link href="/leaderboard" className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-[#f1ede4] hover:text-slate-900 max-md:hidden">
              Leaderboard
            </Link>
            <button onClick={() => setAbout(true)} className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-[#f1ede4] hover:text-slate-900 max-md:hidden">
              About
            </button>
            {wallet && residency && (
              <button
                onClick={() => setResidencyOpen((o) => !o)}
                title={`Your residency in the city · ${residency.home ? nameOf(residency.home) : "Outskirts"}`}
                className={`flex items-center gap-1.5 max-md:hidden whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-sm font-semibold ${residencyOpen ? "border-slate-900 bg-slate-900 text-white" : "border-[#e6e1d5] bg-white text-slate-800 hover:bg-[#f4f1ea]"}`}
              >
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                <span className="min-[1700px]:hidden">Home</span>
                <span className="max-[1699px]:hidden">Home · {residency.home ? nameOf(residency.home) : "Outskirts"}</span>
              </button>
            )}
            <div className="cc-wallet">
              <WalletMultiButton />
            </div>
          </div>
        }
      />

      {!mobile && (
        <>
          {/* left column */}
          <div className={`pointer-events-none absolute left-3 ${top} ${bottomOf} flex flex-col gap-2`}>{leftPanel}</div>
          {/* right column: residency, wallet, the tab's card */}
          <div className={`pointer-events-none absolute right-16 ${top} ${bottomOf} flex flex-col items-end gap-2 overflow-hidden`}>{rightPanel}</div>
        </>
      )}

      {/* map tool rail */}
      <div className="absolute right-2 top-[6.5rem] md:right-3 md:top-1/2 md:-translate-y-1/2">
        <ToolRail
          hideLabels={hideLabels}
          onLabels={() => setHideLabels((h) => !h)}
          night={night}
          onNight={() => setNight((n) => !n)}
          movers={moversOn}
          onMovers={() => setAllMovers(!moversOn)}
          onShare={shareCity}
        />
      </div>

      {toast && <div className="absolute left-1/2 top-[6.75rem] z-30 w-max max-w-[92vw] -translate-x-1/2 md:top-[4.5rem]">{<Toast>{toast}</Toast>}</div>}
      {sharing && <div className="absolute left-1/2 top-[6.75rem] z-30 -translate-x-1/2 md:top-[4.5rem]"><Toast>Saving the headline card…</Toast></div>}

      {/* bottom: the tab's wide panel, then the timeline */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col gap-2">
        {!mobile && widePanel && <div className="pointer-events-auto mr-[3.25rem]">{widePanel}</div>}
        {mobile && (
          <div className="pointer-events-auto">
            <MobileSheet title={TAB_TITLE[tab]} open={sheetOpen} onToggle={() => setSheetOpen((o) => !o)} resetKey={`${tab}-${picked ?? ""}`}>
              <Search options={searchOptions} onPick={(o) => (o.kind === "district" ? pickDistrict(o.id) : pickProject(o.id))} wide />
              {/* A picked district, project or resident: its card first. */}
              {picked ? rightPanel : leftPanel}
              {picked ? leftPanel : rightPanel}
              {widePanel}
            </MobileSheet>
          </div>
        )}
        <div className="pointer-events-auto">
          <Timeline
            hourly={hourly}
            active={tl.active}
            playing={tl.playing}
            days={tl.days}
            progress={progress}
            time={view?.time ?? null}
            loading={histLoading}
            recording={recording}
            onDays={(d) => {
              setTl((s) => ({ ...s, days: d, playing: false, active: false }));
              loadHistory(d);
            }}
            onPlay={() => play()}
            onPause={() => setTl((s) => ({ ...s, playing: false }))}
            onScrub={async (p) => {
              const h = await loadHistory(tl.days);
              if (!h) return;
              setTl((s) => ({ ...s, active: true, playing: false, idx: h.playFrom + p * (h.hours - 1 - h.playFrom) }));
            }}
            onLive={() => setTl((s) => ({ ...s, active: false, playing: false }))}
            onRecord={record}
            onEvent={(e) => {
              if (e.kind === "whale" && e.coin) pickProject(e.coin);
              else if (e.from) pickDistrict(e.from);
            }}
          />
        </div>
        <div className="pointer-events-auto flex justify-between px-1 text-[10px] text-slate-500">
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="font-semibold underline">
            Data provided by CoinGecko
          </a>
          <span className="max-md:hidden">Live: DEX trades on Solana via CoinGecko · Daily: share of market cap moved</span>
        </div>
      </div>

      {!loaded && <Loader steps={steps} />}

      {about && <AboutOverlay onClose={() => setAbout(false)} />}
      {callOpen && city && player && (
        <CallModal
          districts={city.districts}
          initial={callOpen.initial}
          targetDate={player.targetDate}
          currentCall={player.currentCall?.district ?? null}
          onClose={() => setCallOpen(null)}
          onDone={() => wallet && loadPlayer(wallet)}
        />
      )}
      {callOpen && city && !player && wallet && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 text-white" onClick={() => setCallOpen(null)}>
          Loading your player record…
        </div>
      )}
    </main>
  );
}
