"use client";

import type { ReplayDays } from "@/lib/timelapse";
// The operations-console shell around the city: top bar with tabs and search, map tool rail,
// timeline, loading screen and each tab's panels. Light, warm "chart paper" styling.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FlowsPayload, HourlyPayload } from "@/lib/live/flows";
import { pct, usd, utcStamp } from "@/lib/format";
import type { SceneBuilding, SceneDistrict } from "@/scene/CityScene";
import { camera, followStore, sim, useFollow, useSelectedMover, type Mover } from "@/scene/sim";
import type { FeedItem, Win } from "./LivePanels";

export type Tab = "overview" | "districts" | "projects" | "wallets" | "gates" | "slum";

const short = (w: string | null | undefined) => (w ? `${w.slice(0, 4)}…${w.slice(-4)}` : "–");
const signed = (v: number) => (v >= 0 ? "+" : "−") + usd(Math.abs(v), 1);
const ago = (ts: number) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`;
};

// ---------- primitives ----------

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`pointer-events-auto rounded-xl border border-[#e6e1d5] bg-[#fcfbf7]/95 text-slate-800 shadow-[0_2px_12px_rgba(60,50,30,0.08)] backdrop-blur ${className}`}>
      {children}
    </div>
  );
}

function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500 ${className}`}>{children}</span>;
}

function Pill({ tone, children }: { tone: "buy" | "sell" | "rot" | "quiet" | "info"; children: ReactNode }) {
  const c = {
    buy: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    sell: "bg-orange-50 text-orange-700 ring-orange-200",
    rot: "bg-amber-50 text-amber-700 ring-amber-200",
    quiet: "bg-slate-50 text-slate-500 ring-slate-200",
    info: "bg-sky-50 text-sky-700 ring-sky-200",
  }[tone];
  const dot = { buy: "bg-emerald-500", sell: "bg-orange-500", rot: "bg-amber-500", quiet: "bg-slate-400", info: "bg-sky-500" }[tone];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${c}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

const toneOf = (v: number, eps = 1): "buy" | "sell" | "quiet" => (v > eps ? "buy" : v < -eps ? "sell" : "quiet");

function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={d} />
    </svg>
  );
}
const I = {
  overview: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  districts: "M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6",
  projects: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5",
  wallets: "M3 7h15a3 3 0 013 3v7a3 3 0 01-3 3H3zM3 7l2-3h11l2 3M17 14h.01",
  gates: "M6 3v18M18 3v18M6 8h12M6 16h12M3 21h18",
  slum: "M12 3a7 7 0 00-7 7v3l2 2v3h3v-2h4v2h3v-3l2-2v-3a7 7 0 00-7-7zM9.5 12a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6zM14.5 12a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6z",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.3-4.3",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
  eyeOff: "M3 3l18 18M10.6 10.6a3 3 0 004.2 4.2M9.9 5.2A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6",
  moon: "M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z",
  sun: "M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  walker: "M13 4a2 2 0 11-4 0 2 2 0 014 0zM10 22l1-7-3-3 1-5 4 2 3 3M8 12l-2 3",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  share: "M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  rotate: "M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5",
  home: "M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z",
  close: "M6 6l12 12M18 6L6 18",
  play: "M7 4l13 8-13 8z",
  pause: "M7 4h4v16H7zM13 4h4v16h-4z",
  back: "M19 20L9 12l10-8zM5 4v16",
  rew: "M11 19l-9-7 9-7zM22 19l-9-7 9-7z",
  fwd: "M13 19l9-7-9-7zM2 19l9-7-9-7z",
  end: "M5 4l10 8-10 8zM19 4v16",
  chevron: "M9 6l6 6-6 6",
  pin: "M12 21s-7-6.2-7-11a7 7 0 1114 0c0 4.8-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4z",
};

// ---------- top bar ----------

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: I.overview },
  { id: "districts", label: "Districts", icon: I.districts },
  { id: "projects", label: "Projects", icon: I.projects },
  { id: "wallets", label: "Wallets", icon: I.wallets },
  { id: "gates", label: "Gates", icon: I.gates },
  { id: "slum", label: "Slum", icon: I.slum },
];

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export interface SearchOption {
  id: string;
  kind: "project" | "district";
  label: string;
  sub: string;
  image?: string | null;
}

export function Search({ options, onPick, wide = false }: { options: SearchOption[]; onPick: (o: SearchOption) => void; wide?: boolean }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return options.filter((o) => o.label.toLowerCase().includes(s) || o.sub.toLowerCase().includes(s)).slice(0, 8);
  }, [q, options]);
  return (
    <div className={`relative ${wide ? "w-full" : "w-[min(26rem,20vw)] min-w-[9rem]"}`}>
      <div className="flex items-center gap-2 rounded-lg border border-[#e6e1d5] bg-[#f4f1ea] px-3 py-1.5 text-sm text-slate-500">
        <Icon d={I.search} className="h-4 w-4 shrink-0" />
        <input
          ref={ref}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) {
              onPick(hits[0]);
              setQ("");
              setOpen(false);
              ref.current?.blur();
            }
            if (e.key === "Escape") ref.current?.blur();
          }}
          placeholder="Search projects, districts, tickers…"
          className="w-full bg-transparent text-slate-800 outline-none placeholder:text-slate-400"
        />
        <kbd className="rounded border border-[#e0dacb] bg-white px-1 font-mono text-[10px] text-slate-500">⌘K</kbd>
      </div>
      {open && hits.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-[#e6e1d5] bg-white text-sm shadow-lg">
          {hits.map((o) => (
            <li key={`${o.kind}-${o.id}`}>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(o);
                  setQ("");
                  setOpen(false);
                  ref.current?.blur();
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-[#f4f1ea]"
              >
                {o.image ? <img src={o.image} alt="" className="h-5 w-5 rounded-full" /> : <Icon d={o.kind === "district" ? I.districts : I.projects} className="h-4 w-4 text-slate-400" />}
                <span className="font-medium text-slate-800">{o.label}</span>
                <span className="ml-auto truncate text-xs text-slate-500">{o.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TopBar({
  tab,
  onTab,
  live,
  replayTime,
  search,
  onSearch,
  right,
}: {
  tab: Tab;
  onTab: (t: Tab) => void;
  live: boolean | null;
  replayTime: string | null;
  search: SearchOption[];
  onSearch: (o: SearchOption) => void;
  right: ReactNode;
}) {
  const now = useClock();
  const clock = now ? now.toISOString().slice(11, 19) : "--:--:--";
  return (
    <header className="pointer-events-auto absolute inset-x-0 top-0 z-20 flex h-14 items-center gap-2 border-b border-[#e6e1d5] bg-[#fcfbf7]/95 px-3 backdrop-blur md:gap-3 md:px-4">
      <div className="flex shrink-0 items-center gap-2 pr-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-[#f5c451]">
          <Icon d="M3 21h18M5 21V10l4-3v14M13 21V5l6 3v13M9 12h.01M16 10h.01M16 14h.01" className="h-5 w-5" />
        </div>
        <span className="whitespace-nowrap text-base font-extrabold tracking-tight text-slate-900 md:text-lg">Capital City</span>
      </div>
      <nav className="hidden min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] md:flex">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => onTab(t.id)}
            title={t.label}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium transition xl:px-3 ${
              tab === t.id ? "bg-orange-50 text-orange-600" : "text-slate-600 hover:bg-[#f1ede4] hover:text-slate-900"
            }`}
          >
            <Icon d={t.icon} className="h-4 w-4" />
            <span className="max-xl:hidden">{t.label}</span>
          </button>
        ))}
      </nav>
      <div className="mx-auto hidden min-w-0 shrink md:block">
        <Search options={search} onPick={onSearch} />
      </div>
      <div className="ml-auto md:hidden" />
      <div className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#e6e1d5] bg-white px-2.5 py-1.5 text-sm text-slate-700 2xl:flex">
        <Icon d={I.pin} className="h-4 w-4 text-orange-500" />
        Solana · Capital City
      </div>
      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#e6e1d5] bg-white px-2 py-1.5 font-mono text-xs text-slate-700 md:px-2.5">
        {replayTime ? (
          <>
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            <span className="font-sans text-sm font-semibold text-amber-700">Replay</span> <span className="max-md:hidden">{utcStamp(replayTime)}</span>
          </>
        ) : (
          <>
            <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-slate-400"}`} />
            <span className={`font-sans text-sm font-semibold ${live ? "text-emerald-700" : "text-slate-500"}`}>{live ? "Live" : live === false ? "Paused" : "Connecting"}</span>
            <span className="max-xl:hidden">{clock} UTC</span>
          </>
        )}
      </div>
      <div className="shrink-0">{right}</div>
    </header>
  );
}

/** Phones: the tabs in a scrolling strip under the header, with extra links at the end. */
export function MobileTabs({ tab, onTab, children }: { tab: Tab; onTab: (t: Tab) => void; children?: ReactNode }) {
  return (
    <nav className="pointer-events-auto absolute inset-x-0 top-14 z-20 flex gap-1 overflow-x-auto border-b border-[#e6e1d5] bg-[#fcfbf7]/95 px-2 py-1.5 backdrop-blur [scrollbar-width:none] md:hidden">
      {TABS.map((t) => (
        <button
          key={t.id}
          onClick={() => onTab(t.id)}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-[13px] font-medium ${tab === t.id ? "bg-orange-50 text-orange-600" : "text-slate-600"}`}
        >
          <Icon d={t.icon} className="h-3.5 w-3.5" />
          {t.label}
        </button>
      ))}
      {children}
    </nav>
  );
}

/** Phones: the tab's panels in a sheet above the timeline, folded down to its title bar. */
export function MobileSheet({ title, open, onToggle, resetKey, children }: { title: string; open: boolean; onToggle: () => void; resetKey?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col overflow-hidden">
      <button onClick={onToggle} aria-expanded={open} className="flex flex-col px-4 pb-2 pt-1.5 text-left">
        <span className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-slate-300" />
        <span className="flex w-full items-center">
          <span className="text-sm font-bold text-slate-900">{title}</span>
          <span className="ml-auto text-xs font-semibold text-slate-500">{open ? "Hide" : "Show"}</span>
        </span>
      </button>
      {open && (
        <div key={resetKey} className="cc-sheet flex max-h-[42vh] flex-col gap-2 overflow-y-auto overscroll-contain px-2 pb-2 [&_*]:max-w-full [&_.max-h-full]:!max-h-none [&_.rounded-xl]:!w-full [&>*]:w-full [&>*]:shrink-0">{children}</div>
      )}
    </Card>
  );
}

// ---------- map tool rail ----------

function RailBtn({ icon, title, onClick, active, className = "" }: { icon: string; title: string; onClick: () => void; active?: boolean; className?: string }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border border-[#e6e1d5] shadow-sm transition md:h-9 md:w-9 ${className} ${
        active ? "bg-slate-900 text-white" : "bg-[#fcfbf7] text-slate-600 hover:bg-white hover:text-slate-900"
      }`}
    >
      <Icon d={icon} />
    </button>
  );
}

export function ToolRail({
  hideLabels,
  onLabels,
  night,
  onNight,
  movers,
  onMovers,
  onShare,
}: {
  hideLabels: boolean;
  onLabels: () => void;
  night: boolean;
  onNight: () => void;
  movers: boolean;
  onMovers: () => void;
  onShare: () => void;
}) {
  return (
    <div className="pointer-events-auto flex flex-col gap-1.5">
      <RailBtn icon={hideLabels ? I.eyeOff : I.eye} title={hideLabels ? "Show labels" : "Hide labels"} onClick={onLabels} active={hideLabels} />
      <RailBtn icon={night ? I.sun : I.moon} title={night ? "Day" : "Night"} onClick={onNight} active={night} />
      <RailBtn icon={I.walker} title={movers ? "Hide wallets and vehicles" : "Show wallets and vehicles"} onClick={onMovers} active={!movers} />
      <RailBtn
        icon={I.full}
        title="Full screen"
        className="max-md:hidden"
        onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
      />
      <RailBtn icon={I.share} title="Save a headline card" onClick={onShare} />
      <div className="h-1" />
      <RailBtn icon={I.plus} title="Zoom in" onClick={() => camera.zoomBy(1.5)} className="max-md:hidden" />
      <RailBtn icon={I.minus} title="Zoom out" onClick={() => camera.zoomBy(1 / 1.5)} className="max-md:hidden" />
      <RailBtn icon={I.rotate} title="Rotate (Q / E)" onClick={() => camera.rotate(-Math.PI / 4)} />
      <RailBtn icon={I.home} title="Whole city" onClick={() => camera.reset()} />
    </div>
  );
}

// ---------- overview ----------

const WINS: [Win, string][] = [
  ["now", "Now"],
  ["day", "Today"],
  ["week", "Week"],
];

export function WindowSwitch({ win, onWin }: { win: Win; onWin: (w: Win) => void }) {
  return (
    <div className="pointer-events-auto flex rounded-lg border border-[#e6e1d5] bg-[#fcfbf7] p-0.5 text-xs font-semibold shadow-sm">
      {WINS.map(([k, l]) => (
        <button key={k} onClick={() => onWin(k)} className={`flex-1 rounded-md px-2.5 py-1 transition ${win === k ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Kpi({ icon, label, value, sub, tone }: { icon: string; label: string; value: ReactNode; sub?: ReactNode; tone?: "buy" | "sell" }) {
  return (
    <Card className="flex items-center gap-3 px-3.5 py-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f1ede4] text-slate-600">
        <Icon d={icon} className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs text-slate-500">{label}</div>
        <div className="text-2xl font-bold leading-tight tracking-tight text-slate-900">{value}</div>
        {sub && <div className={`truncate text-[11px] ${tone === "buy" ? "text-emerald-600" : tone === "sell" ? "text-orange-600" : "text-slate-500"}`}>{sub}</div>}
      </div>
    </Card>
  );
}

export function Kpis({ flows, nameOf }: { flows: FlowsPayload | null; nameOf: (id: string) => string }) {
  const ranked = flows ? Object.entries(flows.net).sort((a, b) => b[1] - a[1]) : [];
  const top = ranked[0];
  const bottom = ranked[ranked.length - 1];
  const rot = flows?.rotations[0];
  return (
    <div className="flex flex-col gap-2">
      <Kpi icon={I.projects} label={`DEX volume · ${flows?.label.replace("net, ", "") ?? "…"}`} value={usd(flows?.volume ?? null)} sub={flows ? `${flows.trades.toLocaleString()} trades on Solana` : undefined} />
      <Kpi
        icon={I.districts}
        label="Net buying leader"
        value={<span className="text-xl">{top && top[1] > 0 ? nameOf(top[0]) : "–"}</span>}
        sub={top && top[1] > 0 ? `${signed(top[1])}${bottom && bottom[1] < 0 ? ` · ${nameOf(bottom[0])} ${signed(bottom[1])}` : ""}` : "No net buying yet"}
        tone="buy"
      />
      <Kpi icon={I.wallets} label="Wallets rotating" value={flows?.rotationCount ?? "–"} sub={rot ? `${nameOf(rot.from)} → ${nameOf(rot.to)} · ${usd(rot.usd)}` : "None linked yet"} />
      <Kpi
        icon={I.gates}
        label="Stablecoins at Exchange Square"
        value={usd(flows?.reserve.stables ?? null)}
        sub={flows?.reserve.pctOfCity != null ? `${flows.reserve.pctOfCity.toFixed(1)}% of the city's value` : undefined}
      />
    </div>
  );
}

export interface Alert {
  key: string;
  ts: number;
  tone: "buy" | "sell" | "rot" | "info";
  text: string;
  wallet?: string | null;
}

export function Alerts({ headline, alerts, onAlert }: { headline: string; alerts: Alert[]; onAlert: (a: Alert) => void }) {
  const [all, setAll] = useState(false);
  useClock(); // keeps the "ago" times current
  const list = all ? alerts : alerts.slice(0, 3);
  return (
    <Card className="flex max-h-full w-[22rem] flex-col overflow-hidden px-4 py-3">
      <div className="flex shrink-0 items-center justify-between">
        <span className="font-bold text-slate-900">Alerts</span>
        <button onClick={() => setAll((a) => !a)} className="text-xs font-semibold text-sky-700 hover:underline">
          {all ? "Show fewer" : `View all (${alerts.length})`}
        </button>
      </div>
      <p className="mt-2 shrink-0 text-sm font-semibold leading-snug text-slate-800">{headline}</p>
      {/* The full list scrolls inside the card, so it never runs under the panels below. */}
      <ul className={`mt-2 min-h-0 space-y-1 ${all ? "max-h-[18rem] overflow-y-auto overscroll-contain pr-1" : ""}`}>
        {list.map((a) => (
          <li key={a.key}>
            <button onClick={() => onAlert(a)} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-[#f4f1ea]">
              <span className={`h-2 w-2 shrink-0 rounded-full ${a.tone === "buy" ? "bg-emerald-500" : a.tone === "sell" ? "bg-orange-500" : a.tone === "rot" ? "bg-amber-500" : "bg-sky-500"}`} />
              <span className="min-w-0 flex-1 truncate text-slate-700">{a.text}</span>
              <span className="shrink-0 font-mono text-[11px] text-slate-400">{ago(a.ts)}</span>
            </button>
          </li>
        ))}
        {!list.length && <li className="text-sm text-slate-500">Waiting for the first big trade…</li>}
      </ul>
    </Card>
  );
}

/** Districts × the last 24 hours, like a berth plan: green bars for net buying, orange for net selling. */
export function FlowPlan({ hourly, districts, onDistrict }: { hourly: HourlyPayload | null; districts: SceneDistrict[]; onDistrict: (id: string) => void }) {
  const now = useClock();
  const rows = [...districts].sort((a, b) => b.share - a.share);
  const max = Math.max(1, ...Object.values(hourly?.net ?? {}).flat().map((v) => Math.abs(v)));
  const start = hourly ? Date.parse(hourly.hours[0]) : 0;
  const nowPos = hourly && now ? Math.min(1, (now.getTime() - start) / (24 * 3600_000)) : 1;
  const firstData = hourly ? hourly.trades.findIndex((n) => n > 0) : -1; // -1: nothing recorded yet
  const hourLabel = (i: number) => (hourly ? new Date(hourly.hours[i]).toISOString().slice(11, 16) : "");
  return (
    <Card className="px-4 pb-3 pt-3">
      <div className="flex items-center gap-3">
        <span className="font-bold text-slate-900">Flow plan · last 24 hours</span>
        <span className="text-xs text-slate-500">{now ? now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : ""} · UTC</span>
        <div className="ml-auto flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            Net buying
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-orange-500" />
            Net selling
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-[repeating-linear-gradient(135deg,#e7e2d6_0_3px,transparent_3px_6px)]" />
            Not recorded
          </span>
        </div>
      </div>
      <div className="relative mt-2 grid grid-cols-[7.5rem_1fr] gap-x-2 text-[11px]">
        <div />
        <div className="relative h-4 font-mono text-[10px] text-slate-400">
          {hourly &&
            hourly.hours.map((_, i) =>
              i % 3 === 0 ? (
                <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i / 24) * 100}%` }}>
                  {hourLabel(i)}
                </span>
              ) : null,
            )}
        </div>
        {rows.map((d) => {
          const vals = hourly?.net[d.id] ?? [];
          // Merge neighbouring hours of the same sign into one bar.
          const segs: { a: number; b: number; sum: number }[] = [];
          vals.forEach((v, i) => {
            if (Math.abs(v) < 1) return;
            const last = segs[segs.length - 1];
            if (last && last.b === i && Math.sign(last.sum) === Math.sign(v)) {
              last.b = i + 1;
              last.sum += v;
            } else segs.push({ a: i, b: i + 1, sum: v });
          });
          return (
            <div key={d.id} className="contents">
              <button onClick={() => onDistrict(d.id)} className="flex h-[18px] items-center gap-1.5 truncate text-left font-semibold text-slate-700 hover:text-slate-950">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: d.tint }} />
                {d.name}
              </button>
              <div className="relative my-[1px] h-4 border-b border-[#efebe2]">
                {hourly?.trades.map((n, i) =>
                  n === 0 && (i < 23 || firstData < 0) ? (
                    <div key={`gap${i}`} className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,#ebe6da_0_3px,transparent_3px_6px)]" style={{ left: `${(i / 24) * 100}%`, width: `${100 / 24}%` }} />
                  ) : null,
                )}
                {segs.map((s) => {
                  const mag = Math.min(1, Math.abs(s.sum) / max);
                  // The current hour only runs up to now.
                  const end = s.b === 24 ? Math.min(24, 23 + Math.max(0.15, nowPos * 24 - 23)) : s.b;
                  const w = ((end - s.a) / 24) * 100;
                  return (
                    <div
                      key={s.a}
                      title={`${hourLabel(s.a)}–${s.b < 24 ? hourLabel(s.b) : "now"} · ${signed(s.sum)}`}
                      className={`absolute inset-y-0 flex items-center overflow-hidden rounded-sm px-1 font-mono text-[10px] font-semibold text-white ${s.sum >= 0 ? "bg-emerald-600" : "bg-orange-500"}`}
                      style={{ left: `${(s.a / 24) * 100}%`, width: `calc(${w}% - 1px)`, opacity: 0.45 + 0.55 * mag }}
                    >
                      {w > 6 && <span className="truncate">{signed(s.sum)}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {hourly && (
          <div className="pointer-events-none absolute bottom-0 top-0" style={{ left: `calc(7.5rem + 0.5rem + (100% - 8rem) * ${nowPos})` }}>
            <div className="absolute -top-1 -translate-x-1/2 rounded-full bg-orange-500 px-1.5 font-mono text-[10px] font-bold text-white">{now ? now.toISOString().slice(11, 16) : ""}</div>
            <div className="absolute bottom-0 top-4 w-px bg-orange-500" />
          </div>
        )}
      </div>
      {!hourly && <div className="py-6 text-center text-sm text-slate-500">Loading the last 24 hours…</div>}
    </Card>
  );
}

// ---------- side list frame ----------

export function SideList({ title, icon, count, children, toolbar }: { title: string; icon: string; count?: ReactNode; children: ReactNode; toolbar?: ReactNode }) {
  return (
    <Card className="flex max-h-full w-[17rem] flex-col overflow-hidden">
      <div className="px-4 pb-2 pt-3">
        <div className="flex items-center gap-2">
          <Icon d={icon} className="h-4 w-4 text-slate-500" />
          <span className="font-bold text-slate-900">{title}</span>
          {count != null && <Mono className="ml-auto">{count}</Mono>}
        </div>
        {toolbar && <div className="mt-2">{toolbar}</div>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">{children}</div>
    </Card>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-[#f1ede4] p-0.5 text-xs font-semibold">
      {options.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} className={`flex-1 rounded-md px-2 py-1 transition ${value === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Row({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg border px-2 py-2 text-left transition ${active ? "border-orange-300 bg-orange-50/60" : "border-transparent hover:bg-[#f4f1ea]"}`}
    >
      {children}
      <Icon d={I.chevron} className="h-4 w-4 shrink-0 text-slate-400" />
    </button>
  );
}

// ---------- districts ----------

export function DistrictList({
  districts,
  buildings,
  flows,
  narrative,
  selected,
  onPick,
}: {
  districts: SceneDistrict[];
  buildings: SceneBuilding[];
  flows: FlowsPayload | null;
  narrative: (id: string) => string;
  selected: string | null;
  onPick: (id: string) => void;
}) {
  const [f, setF] = useState<"all" | "buy" | "sell">("all");
  const rows = [...districts]
    .sort((a, b) => b.share - a.share)
    .filter((d) => f === "all" || (f === "buy" ? (flows?.net[d.id] ?? 0) > 0 : (flows?.net[d.id] ?? 0) < 0));
  return (
    <SideList
      title="Districts"
      icon={I.districts}
      count={`${districts.length} narratives`}
      toolbar={
        <Segmented
          value={f}
          onChange={setF}
          options={[
            ["all", "All"],
            ["buy", "Buying"],
            ["sell", "Selling"],
          ]}
        />
      }
    >
      {rows.map((d) => {
        const net = flows?.net[d.id] ?? 0;
        const logos = buildings.filter((b) => b.district === d.id && b.landmark).sort((a, b) => b.marketCap - a.marketCap).slice(0, 6);
        return (
          <Row key={d.id} active={selected === d.id} onClick={() => onPick(d.id)}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.tint }} />
                <span className="truncate text-sm font-semibold text-slate-900">{d.name}</span>
                <span className="ml-auto font-mono text-xs text-slate-700">{d.share.toFixed(1)}%</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-500">{narrative(d.id)}</div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="grid shrink-0 grid-cols-3 gap-0.5">
                  {logos.map((b) => (b.image ? <img key={b.coinId} src={b.image} alt="" className="h-3 w-3 rounded-sm bg-white" /> : <span key={b.coinId} className="h-3 w-3 rounded-sm" style={{ background: d.tint }} />))}
                </div>
                <div className="flex-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#ebe6da]">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, d.share)}%`, background: d.tint }} />
                  </div>
                  <div className={`mt-0.5 text-right font-mono text-[10px] ${net > 1 ? "text-emerald-600" : net < -1 ? "text-orange-600" : "text-slate-400"}`}>{flows ? `${signed(net)} ${flows.label.replace("net, ", "")}` : ""}</div>
                </div>
              </div>
            </div>
          </Row>
        );
      })}
      {!rows.length && <div className="px-2 py-4 text-center text-sm text-slate-500">No district matches.</div>}
    </SideList>
  );
}

export function CityShares({ districts, flows }: { districts: SceneDistrict[]; flows: FlowsPayload | null }) {
  const buys = districts.filter((d) => (flows?.net[d.id] ?? 0) > 1).length;
  const sells = districts.filter((d) => (flows?.net[d.id] ?? 0) < -1).length;
  const up = [...districts].sort((a, b) => b.shift - a.shift);
  return (
    <Card className="w-[20rem] px-4 py-3">
      <div className="flex items-baseline justify-between">
        <span className="font-bold text-slate-900">City shares</span>
        <Mono>last 24h</Mono>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Tile label="Buying" value={buys} tone="buy" />
        <Tile label="Selling" value={sells} tone="sell" />
        <Tile label="Districts" value={districts.length} />
      </div>
      <div className="mt-3 space-y-1 text-sm">
        {up.map((d) => (
          <div key={d.id} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: d.tint }} />
            <span className="flex-1 truncate text-slate-700">{d.name}</span>
            <span className={`font-mono text-xs ${d.shift >= 0 ? "text-emerald-600" : "text-orange-600"}`}>
              {d.shift >= 0 ? "▲" : "▼"} {Math.abs(d.shift).toFixed(2)} pts
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Points of the city&apos;s market cap gained or lost by each district over the last day.</p>
    </Card>
  );
}

function Tile({ label, value, tone }: { label: string; value: ReactNode; tone?: "buy" | "sell" | "rot" }) {
  return (
    <div className="rounded-lg bg-[#f1ede4] px-2.5 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`text-lg font-bold ${tone === "buy" ? "text-emerald-600" : tone === "sell" ? "text-orange-600" : tone === "rot" ? "text-amber-600" : "text-slate-900"}`}>{value}</div>
    </div>
  );
}

// ---------- projects ----------

export function ProjectList({
  buildings,
  flows,
  nameOf,
  selected,
  onPick,
}: {
  buildings: SceneBuilding[];
  flows: FlowsPayload | null;
  nameOf: (id: string) => string;
  selected: string | null;
  onPick: (coinId: string) => void;
}) {
  const [f, setF] = useState<"moving" | "landmarks" | "all">("moving");
  const net = (b: SceneBuilding) => flows?.byToken[b.coinId] ?? 0;
  const moving = buildings.filter((b) => Math.abs(net(b)) >= 1).sort((a, b) => Math.abs(net(b)) - Math.abs(net(a)));
  const list = f === "moving" ? moving : f === "landmarks" ? buildings.filter((b) => b.landmark).sort((a, b) => b.marketCap - a.marketCap) : [...buildings].sort((a, b) => b.marketCap - a.marketCap);
  return (
    <SideList
      title="Projects"
      icon={I.projects}
      count={`${buildings.length} tokens`}
      toolbar={
        <Segmented
          value={f}
          onChange={setF}
          options={[
            ["moving", `Moving · ${moving.length}`],
            ["landmarks", "Landmarks"],
            ["all", "All"],
          ]}
        />
      }
    >
      {list.slice(0, 60).map((b) => {
        const v = net(b);
        const t = toneOf(v);
        return (
          <Row key={b.coinId} active={selected === b.coinId} onClick={() => onPick(b.coinId)}>
            {b.image ? <img src={b.image} alt="" className="h-8 w-8 shrink-0 rounded-lg bg-white ring-1 ring-[#e6e1d5]" /> : <div className="h-8 w-8 shrink-0 rounded-lg bg-[#ebe6da]" />}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-1.5">
                <span className="truncate text-sm font-semibold text-slate-900">{b.name}</span>
                {b.landmark && <Mono>L{b.rank + 1}</Mono>}
              </div>
              <div className="truncate text-[11px] text-slate-500">
                ${b.symbol} · {nameOf(b.district)} · {usd(b.marketCap)}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <Pill tone={t}>{t === "buy" ? `Buying ${signed(v)}` : t === "sell" ? `Selling ${signed(v)}` : "Quiet"}</Pill>
                {b.change24h != null && <span className={`font-mono text-[10px] ${b.change24h >= 0 ? "text-emerald-600" : "text-orange-600"}`}>{pct(b.change24h)}</span>}
              </div>
            </div>
          </Row>
        );
      })}
      {!list.length && <div className="px-2 py-4 text-center text-sm text-slate-500">No trades in this window yet.</div>}
    </SideList>
  );
}

export function MarketMovers({ buildings, onPick }: { buildings: SceneBuilding[]; onPick: (coinId: string) => void }) {
  const withCh = buildings.filter((b) => b.change24h != null);
  const up = [...withCh].sort((a, b) => b.change24h! - a.change24h!).slice(0, 4);
  const down = [...withCh].sort((a, b) => a.change24h! - b.change24h!).slice(0, 4);
  const line = (b: SceneBuilding) => (
    <button key={b.coinId} onClick={() => onPick(b.coinId)} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-[#f4f1ea]">
      {b.image ? <img src={b.image} alt="" className="h-5 w-5 rounded-full" /> : <span className="h-5 w-5 rounded-full bg-[#ebe6da]" />}
      <span className="flex-1 truncate text-slate-700">${b.symbol}</span>
      <span className={`font-mono text-xs ${b.change24h! >= 0 ? "text-emerald-600" : "text-orange-600"}`}>{pct(b.change24h)}</span>
    </button>
  );
  return (
    <Card className="w-[20rem] px-4 py-3">
      <div className="flex items-baseline justify-between">
        <span className="font-bold text-slate-900">Market movers</span>
        <Mono>24h · CoinGecko</Mono>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div>
          <Mono>Rising</Mono>
          {up.map(line)}
        </div>
        <div>
          <Mono>Falling</Mono>
          {down.map(line)}
        </div>
      </div>
    </Card>
  );
}

// ---------- wallets ----------

export function TradeTable({ feed: liveFeed, nameOf, symbolOf, onPick }: { feed: FeedItem[]; nameOf: (id: string) => string; symbolOf: (c: string) => string; onPick: (f: FeedItem) => void }) {
  const [, tick] = useState(0);
  // Hold the rows still while the pointer is over the table, so a click lands on the row it aimed at.
  const [held, setHeld] = useState<FeedItem[] | null>(null);
  const feed = held ?? liveFeed;
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);
  return (
    <Card className="flex max-h-full w-[32rem] flex-col overflow-hidden">
      <div className="flex items-center justify-between px-4 pb-1 pt-3" onMouseEnter={() => setHeld(null)}>
        <span className="font-bold text-slate-900">Live trades</span>
        {held ? (
          <span className="text-[11px] font-semibold text-amber-700">Paused while you pick · {Math.max(0, liveFeed.findIndex((f) => f.key === held[0]?.key))} new</span>
        ) : (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            Solana DEXs
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" onMouseEnter={() => setHeld(liveFeed)} onMouseLeave={() => setHeld(null)}>
        <table className="w-full table-fixed whitespace-nowrap text-[12px]">
          <colgroup>
            <col className="w-[6.2rem]" />
            <col className="w-[7.4rem]" />
            <col />
            <col className="w-[5.6rem]" />
            <col className="w-[4.6rem]" />
            <col className="w-[2.6rem]" />
          </colgroup>
          <thead className="sticky top-0 bg-[#fcfbf7]">
            <tr className="text-left">
              {["Wallet", "Token", "District", "Status", "Size", "Age"].map((h) => (
                <th key={h} className="px-2 py-1.5">
                  <Mono>{h}</Mono>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {feed.slice(0, 40).map((f) => (
              <tr key={f.key} onClick={() => onPick(f)} className="cursor-pointer border-t border-[#efebe2] hover:bg-[#f4f1ea]">
                <td className="px-2 py-1.5 font-mono font-semibold text-slate-800">{short(f.wallet)}</td>
                <td className="truncate px-2 py-1.5 text-slate-700">{f.kind === "rot" ? `$${symbolOf(f.coin)}→$${symbolOf(f.toCoin ?? "")}` : `$${symbolOf(f.coin)}`}</td>
                <td className="truncate px-2 py-1.5 text-slate-500">{nameOf(f.kind === "rot" ? (f.toDistrict ?? f.district) : f.district)}</td>
                <td className="px-2 py-1.5">
                  <Pill tone={f.kind === "rot" ? "rot" : f.kind}>{f.kind === "buy" ? "Bought" : f.kind === "sell" ? "Sold" : "Rotating"}</Pill>
                </td>
                <td className="px-2 py-1.5 text-right font-mono text-slate-800">{usd(f.usd, 1)}</td>
                <td className="px-2 py-1.5 text-right font-mono text-slate-400">{ago(f.ts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!feed.length && <div className="py-6 text-center text-sm text-slate-500">Waiting for trades…</div>}
      </div>
    </Card>
  );
}

/** The selected wallet's trip through the city, as a step tracker. */
export function Journey({ nameOf, symbolOf }: { nameOf: (id: string) => string; symbolOf: (c: string) => string }) {
  const m = useSelectedMover();
  const follow = useFollow();
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!m) return;
    const t = setInterval(() => setP(Math.min(1, m.s / Math.max(0.001, m.pl.length))), 200);
    return () => clearInterval(t);
  }, [m]);
  if (!m) {
    return (
      <Card className="flex items-center gap-3 px-5 py-4 text-sm text-slate-600">
        <Icon d={I.wallets} className="h-5 w-5 text-slate-400" />
        Pick a wallet in <b className="text-slate-800">Live trades</b>, or click any walker or vehicle on the map, to follow its trip through the city.
      </Card>
    );
  }
  const e = m.ev;
  const steps = journeySteps(m, nameOf, symbolOf);
  const cur = Math.min(steps.length - 1, Math.floor(p * (steps.length - 1) + 0.0001) + (p > 0.02 ? 1 : 0));
  return (
    <Card className="flex items-stretch gap-6 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="font-bold text-slate-900">Wallet journey</span>
          <span className="text-xs text-slate-500">{e.kind === "rot" ? "Rotation · selling one district to buy another" : e.kind === "in" || e.kind === "out" ? "City gates · stablecoin supply" : `${e.kind === "buy" ? "Buy" : "Sell"} · live trade on a Solana DEX`}</span>
        </div>
        <ol className="mt-4 flex items-start">
          {steps.map((s, i) => {
            const done = i < cur || p >= 0.999;
            const now = i === cur && p < 0.999;
            return (
              <li key={i} className="relative flex flex-1 flex-col items-center text-center">
                {i > 0 && <span className={`absolute right-1/2 top-3.5 h-0.5 w-full ${i <= cur ? "bg-slate-800" : "bg-[#e3ddd0]"}`} />}
                <span
                  className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold ${
                    done ? "border-slate-800 bg-slate-800 text-white" : now ? "border-orange-500 bg-white text-orange-600 ring-4 ring-orange-100" : "border-[#d8d1c1] bg-white text-slate-400"
                  }`}
                >
                  {done ? "✓" : i + 1}
                </span>
                <span className={`mt-1.5 text-[13px] font-semibold ${now ? "text-orange-600" : "text-slate-800"}`}>{s.title}</span>
                <span className="font-mono text-[11px] text-slate-500">{s.sub}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="w-64 shrink-0 border-l border-[#e6e1d5] pl-5">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: m.color }} />
          <span className="font-mono text-lg font-bold text-slate-900">{e.wallet ? short(e.wallet) : "City gates"}</span>
          <button onClick={() => sim.setSelected(null)} className="ml-auto text-slate-400 hover:text-slate-700" aria-label="Close">
            <Icon d={I.close} />
          </button>
        </div>
        {e.wallet && <div className="text-xs text-slate-500">Lives in {nameOf(e.home)} (largest holdings)</div>}
        <div className="mt-1 text-sm text-slate-700">
          {usd(e.usd, 1)} {e.n && e.n > 1 ? `· ${e.n} trades in 2s` : ""}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button onClick={() => followStore.set(!follow)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${follow ? "bg-slate-900 text-white" : "border border-[#e3ddd0] text-slate-700 hover:bg-[#f4f1ea]"}`}>
            {follow ? "Following" : "Follow"}
          </button>
          {e.tx && (
            <a href={`https://solscan.io/tx/${e.tx}`} target="_blank" rel="noreferrer" className="rounded-lg border border-[#e3ddd0] px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-[#f4f1ea]">
              Tx ↗
            </a>
          )}
          {e.wallet && (
            <a href={`https://solscan.io/account/${e.wallet}`} target="_blank" rel="noreferrer" className="rounded-lg border border-[#e3ddd0] px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-[#f4f1ea]">
              Wallet ↗
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}

function journeySteps(m: Mover, nameOf: (id: string) => string, symbolOf: (c: string) => string) {
  const e = m.ev;
  const amt = usd(e.usd, 1);
  if (e.kind === "rot")
    return [
      { title: "Home", sub: nameOf(e.home) },
      { title: `Sold $${symbolOf(e.coin!)}`, sub: nameOf(e.district) },
      { title: "Crossing town", sub: amt },
      { title: `Bought $${symbolOf(e.toCoin!)}`, sub: nameOf(e.toDistrict ?? "") },
      { title: "Settled", sub: "new holding" },
    ];
  if (e.kind === "in" || e.kind === "out")
    return [
      { title: e.kind === "in" ? "Bridge" : "Exchange Square", sub: e.kind === "in" ? "city gates" : "stablecoins" },
      { title: "On the road", sub: amt },
      { title: e.kind === "in" ? "Exchange Square" : "Left the city", sub: e.kind === "in" ? "parked as stables" : "supply fell" },
    ];
  return [
    { title: "Home", sub: nameOf(e.home) },
    { title: "Heading out", sub: amt },
    { title: e.kind === "buy" ? `Bought $${symbolOf(e.coin!)}` : `Sold $${symbolOf(e.coin!)}`, sub: nameOf(e.district) },
    { title: "Exchange Square", sub: e.kind === "buy" ? "paid in" : "cashed out" },
  ];
}

// ---------- gates ----------

export interface Site {
  key: string;
  group: string;
  icon: string;
  title: string;
  sub: string;
  tone?: "buy" | "sell" | "rot" | "info" | "quiet";
  dist?: string;
  x: number;
  z: number;
}

export function SiteList({ sites, active, onPick }: { sites: Site[]; active: string | null; onPick: (s: Site) => void }) {
  const groups = [...new Set(sites.map((s) => s.group))];
  return (
    <SideList title="Gates & corridors" icon={I.gates} count={`${sites.length} sites`}>
      <div className="px-2 pb-1 text-[11px] text-slate-500">Where money enters, waits and moves between districts.</div>
      {groups.map((g) => (
        <div key={g}>
          <Mono className="block px-2 pb-1 pt-2">{g}</Mono>
          {sites
            .filter((s) => s.group === g)
            .map((s) => (
              <Row key={s.key} active={active === s.key} onClick={() => onPick(s)}>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1ede4] text-slate-600">
                  <Icon d={s.icon} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1">
                    <span className="truncate text-sm font-semibold text-slate-900">{s.title}</span>
                    {s.dist && <Mono className="ml-auto shrink-0">{s.dist}</Mono>}
                  </div>
                  <div className="flex items-center gap-1 truncate text-[11px] text-slate-500">
                    {s.tone && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.tone === "buy" ? "bg-emerald-500" : s.tone === "sell" ? "bg-orange-500" : s.tone === "rot" ? "bg-amber-500" : s.tone === "info" ? "bg-sky-500" : "bg-slate-400"}`} />}
                    {s.sub}
                  </div>
                </div>
              </Row>
            ))}
        </div>
      ))}
    </SideList>
  );
}

export function MoneyFlows({ flows, nameOf }: { flows: FlowsPayload | null; nameOf: (id: string) => string }) {
  const nets = Object.values(flows?.net ?? {});
  const bought = nets.filter((v) => v > 0).reduce((a, b) => a + b, 0);
  const sold = -nets.filter((v) => v < 0).reduce((a, b) => a + b, 0);
  const rotated = (flows?.rotations ?? []).reduce((a, r) => a + r.usd, 0);
  const vol = Math.max(1, flows?.volume ?? 1);
  const share = (v: number) => `${Math.round((v / vol) * 100)}%`;
  return (
    <Card className="w-[22rem] px-4 py-3">
      <div className="flex items-baseline justify-between">
        <span className="font-bold text-slate-900">Money flows</span>
        <Mono>{flows?.label.replace("net, ", "") ?? ""}</Mono>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Tile label="Net bought" value={share(bought)} tone="buy" />
        <Tile label="Net sold" value={share(sold)} tone="sell" />
        <Tile label="Rotated" value={share(rotated)} tone="rot" />
      </div>
      <div className="mt-3 rounded-lg border border-[#e6e1d5] bg-white px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Icon d={I.gates} className="h-4 w-4 text-sky-600" />
          <span className="text-sm font-semibold text-slate-900">City gates</span>
          <span className="ml-auto">
            {flows?.gate.net == null ? (
              <Pill tone="quiet">No reading</Pill>
            ) : flows.gate.net === 0 ? (
              <Pill tone="quiet">No change yet</Pill>
            ) : (
              <Pill tone={flows.gate.net > 0 ? "buy" : "sell"}>
                {flows.gate.net > 0 ? "Entering" : "Leaving"} {usd(Math.abs(flows.gate.net))}
              </Pill>
            )}
          </span>
        </div>
        <div className="mt-1 text-[11px] text-slate-500">USDC + USDT supply on Solana: {usd(flows?.gate.supply ?? null, 2)}</div>
      </div>
      <div className="mt-2 rounded-lg border border-[#e6e1d5] bg-white px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Icon d={I.wallets} className="h-4 w-4 text-amber-600" />
          <span className="text-sm font-semibold text-slate-900">Busiest corridor</span>
        </div>
        {flows?.rotations[0] ? (
          <>
            <div className="mt-1 text-sm text-slate-700">
              {nameOf(flows.rotations[0].from)} → {nameOf(flows.rotations[0].to)}
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#ebe6da]">
              <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min(100, (flows.rotations[0].usd / Math.max(1, rotated)) * 100)}%` }} />
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {usd(flows.rotations[0].usd)} of {usd(rotated)} rotated · {flows.rotationCount} wallets
            </div>
          </>
        ) : (
          <div className="mt-1 text-[11px] text-slate-500">No wallet has rotated in this window yet.</div>
        )}
      </div>
      {flows && (
        <div className="mt-2 flex justify-between text-[11px] text-slate-500">
          <span>New Solana pools ~{flows.extras.launchesPerHour != null ? Math.round(flows.extras.launchesPerHour) : "–"}/h</span>
          <span>Crypto 24h {pct(flows.extras.globalChange24h)}</span>
        </div>
      )}
    </Card>
  );
}

// ---------- timeline ----------

export function Timeline({
  hourly,
  active,
  playing,
  days,
  progress,
  time,
  loading,
  recording,
  onDays,
  onPlay,
  onPause,
  onScrub,
  onLive,
  onRecord,
  onEvent,
}: {
  hourly: HourlyPayload | null;
  active: boolean;
  playing: boolean;
  days: ReplayDays;
  progress: number;
  time: string | null;
  loading: boolean;
  recording: boolean;
  onDays: (d: ReplayDays) => void;
  onPlay: () => void;
  onPause: () => void;
  onScrub: (p: number) => void;
  onLive: () => void;
  onRecord: () => void;
  onEvent: (e: HourlyPayload["events"][number]) => void;
}) {
  const now = useClock();
  const track = useRef<HTMLDivElement>(null);
  const start = hourly ? Date.parse(hourly.hours[0]) : 0;
  const span = 24 * 3600_000;
  const pos = (iso: string) => Math.min(1, Math.max(0, (Date.parse(iso) - start) / span));
  const nowP = now && hourly ? Math.min(1, (now.getTime() - start) / span) : 1;
  const scrub = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r) return;
    onScrub(Math.min(1, Math.max(0, (clientX - r.left) / r.width)));
  };
  const btn = "flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-[#f1ede4] hover:text-slate-900 disabled:opacity-30";
  return (
    <Card className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 md:flex-nowrap">
      <div className="flex items-center gap-0.5">
        <button className={`${btn} max-md:hidden`} title="Start of the replay" onClick={() => onScrub(0)}>
          <Icon d={I.back} />
        </button>
        <button className={`${btn} max-md:hidden`} title="Back" onClick={() => onScrub(Math.max(0, progress - 0.1))} disabled={!active}>
          <Icon d={I.rew} />
        </button>
        <button
          onClick={playing ? onPause : onPlay}
          disabled={loading}
          title={playing ? "Pause" : days === 1 ? "Replay the last 24 hours" : `Replay ${days} days`}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-white shadow hover:bg-slate-700 disabled:opacity-50"
        >
          <Icon d={playing ? I.pause : I.play} className="h-4 w-4 fill-current" />
        </button>
        <button className={`${btn} max-md:hidden`} title="Forward" onClick={() => onScrub(Math.min(1, progress + 0.1))} disabled={!active}>
          <Icon d={I.fwd} />
        </button>
        <button className={btn} title="Back to live" onClick={onLive} disabled={!active}>
          <Icon d={I.end} />
        </button>
      </div>
      <div className="shrink-0 leading-tight max-md:mr-auto md:w-36">
        <div className="font-mono text-sm font-bold text-slate-900 md:text-base">{active ? utcStamp(time).replace(" UTC", "") : now ? now.toISOString().slice(11, 19) : "--:--:--"}</div>
        <div className={`text-[11px] font-semibold ${active ? "text-amber-600" : "text-emerald-600"}`}>{loading ? "Loading history…" : active ? (days === 1 ? "Replay · 24 hours" : `Replay · ${days} days`) : "Live · last 24 hours"}</div>
      </div>
      <div className="relative min-w-0 flex-1 max-md:order-last max-md:basis-full">
        {active ? (
          <div ref={track} className="relative h-8 cursor-pointer" onPointerDown={(e) => scrub(e.clientX)} onPointerMove={(e) => e.buttons === 1 && scrub(e.clientX)}>
            <div className="absolute inset-x-0 top-3 h-1.5 rounded-full bg-[#ebe6da]" />
            <div className="absolute left-0 top-3 h-1.5 rounded-full bg-amber-500" style={{ width: `${progress * 100}%` }} />
            <div className="absolute top-1.5 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-amber-500 shadow" style={{ left: `${progress * 100}%` }} />
            <div className="absolute inset-x-0 top-6 flex justify-between font-mono text-[10px] text-slate-400">
              <span>{days === 1 ? "−24h" : `−${days}d`}</span>
              <span>{days === 1 ? "−12h" : `−${Math.round(days / 2)}d`}</span>
              <span>now</span>
            </div>
          </div>
        ) : (
          <div className="relative h-8">
            <div className="absolute inset-x-0 top-3 h-1.5 rounded-full bg-emerald-600/80" style={{ width: `${nowP * 100}%` }} />
            <div className="absolute right-0 top-3 h-1.5 rounded-full bg-[#ebe6da]" style={{ width: `${(1 - nowP) * 100}%` }} />
            {hourly?.events.map((e, i) => (
              <button
                key={i}
                onClick={() => onEvent(e)}
                title={e.kind === "whale" ? `${usd(e.usd)} ${e.side} · ${e.coin}` : `Rotation ${e.from} → ${e.to} · ${usd(e.usd)}`}
                className={`absolute top-2 h-3 w-3 -translate-x-1/2 rotate-45 border border-white shadow-sm ${e.kind === "whale" ? (e.side === "buy" ? "bg-emerald-600" : "bg-orange-500") : "bg-amber-500"}`}
                style={{ left: `${pos(e.ts) * 100}%` }}
              />
            ))}
            <div className="absolute top-1.5 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-emerald-600 shadow" style={{ left: `${nowP * 100}%` }} />
            <div className="absolute inset-x-0 top-6 font-mono text-[10px] text-slate-400">
              {hourly?.hours.map((h, i) =>
                i % 4 === 0 ? (
                  <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i / 24) * 100}%` }}>
                    {h.slice(11, 16)}
                  </span>
                ) : null,
              )}
            </div>
          </div>
        )}
      </div>
      <div className="flex overflow-hidden rounded-lg border border-[#e6e1d5] text-xs font-bold">
        {([1, 7, 30] as const).map((d) => (
          <button key={d} onClick={() => onDays(d)} className={`px-2.5 py-1.5 ${days === d ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-[#f1ede4]"}`}>
            {d === 1 ? "24H" : `${d}D`}
          </button>
        ))}
      </div>
      <button onClick={onRecord} disabled={loading || recording} title="Record the replay as a video clip" className="rounded-lg border border-[#e6e1d5] px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#f1ede4] disabled:opacity-50 max-md:hidden">
        {recording ? "● Recording" : "Export clip"}
      </button>
    </Card>
  );
}

// ---------- loading screen ----------

export function Loader({ steps }: { steps: { label: string; done: boolean }[] }) {
  const [t0] = useState(() => Date.now());
  const [times, setTimes] = useState<Record<number, number>>({});
  useEffect(() => {
    steps.forEach((s, i) => {
      if (s.done && times[i] == null) setTimes((t) => ({ ...t, [i]: (Date.now() - t0) / 1000 }));
    });
  }, [steps, times, t0]);
  const n = steps.filter((s) => s.done).length;
  const p = Math.round((n / steps.length) * 100);
  const cur = steps.findIndex((s) => !s.done);
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#f3efe6] [background-image:linear-gradient(#e9e4d8_1px,transparent_1px),linear-gradient(90deg,#e9e4d8_1px,transparent_1px)] [background-size:28px_28px]">
      <div className="absolute left-8 top-6 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-500">Chart 101 · Solana mainnet</div>
      <div className="absolute right-8 top-6 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-500 max-md:hidden">Capital City · Operations</div>
      <div className="absolute bottom-6 left-8 font-mono text-[11px] text-slate-500">Data provided by CoinGecko</div>
      <div className="w-[22rem]">
        <svg viewBox="0 0 300 150" className="mx-auto w-72">
          <rect x="0" y="122" width="300" height="28" fill="#bfded8" />
          <rect x="20" y="118" width="260" height="5" fill="#d8d2c3" />
          {[
            [34, 70, "#7c6cf0"],
            [62, 50, "#2f80ed"],
            [92, 86, "#f5a524"],
            [124, 34, "#16a34a"],
            [160, 60, "#e8622c"],
            [192, 78, "#ec4899"],
            [222, 46, "#0ea5e9"],
          ].map(([x, h, c], i) => (
            <g key={i}>
              <rect x={x as number} y={118 - (h as number)} width="24" height={h as number} fill={c as string} opacity={0.9}>
                <animate attributeName="height" from="0" to={h as number} dur={`${0.6 + i * 0.15}s`} fill="freeze" />
                <animate attributeName="y" from="118" to={118 - (h as number)} dur={`${0.6 + i * 0.15}s`} fill="freeze" />
              </rect>
            </g>
          ))}
          <line x1="254" y1="118" x2="254" y2="22" stroke="#e8622c" strokeWidth="4" />
          <line x1="200" y1="24" x2="290" y2="24" stroke="#e8622c" strokeWidth="4" />
          <line x1="272" y1="24" x2="272" y2="58" stroke="#1e293b" strokeWidth="1.5">
            <animate attributeName="y2" values="40;70;40" dur="2.4s" repeatCount="indefinite" />
          </line>
        </svg>
        <div className="mt-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-[#f5c451]">
            <Icon d="M3 21h18M5 21V10l4-3v14M13 21V5l6 3v13" className="h-6 w-6" />
          </div>
          <div>
            <Mono>Solana DEXs · via CoinGecko</Mono>
            <div className="text-2xl font-extrabold tracking-tight text-slate-900">Capital City</div>
          </div>
        </div>
        <div className="mt-5 flex items-baseline justify-between">
          <span className="text-sm font-semibold text-slate-800">{cur >= 0 ? `${steps[cur].label}…` : "Opening the city"}</span>
          <span className="font-mono text-xl font-bold text-slate-900">
            {p}
            <span className="text-xs">%</span>
          </span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[repeating-linear-gradient(135deg,#e6e0d2_0_4px,#efeadf_4px_8px)]">
          <div className="h-full rounded-full bg-[repeating-linear-gradient(135deg,#e8622c_0_4px,#f08a5d_4px_8px)] transition-all duration-500" style={{ width: `${p}%` }} />
        </div>
        <ul className="mt-4 space-y-2 rounded-xl border border-[#e6e1d5] bg-[#fcfbf7] px-4 py-3 text-sm shadow-sm">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2.5">
              {s.done ? (
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] text-white">✓</span>
              ) : i === cur ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-orange-200 border-t-orange-500" />
              ) : (
                <span className="h-4 w-4 rounded-full border border-slate-300" />
              )}
              <span className={s.done ? "text-slate-700" : i === cur ? "font-semibold text-slate-900" : "text-slate-400"}>{s.label}</span>
              <span className="ml-auto font-mono text-[11px] text-slate-400">{times[i] != null ? `${times[i].toFixed(1)} s` : i === cur ? "…" : ""}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
