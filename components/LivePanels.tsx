"use client";
// HUD for the live layer: window switch and headline, flow board, wallet card, project card,
// district card, legend with layer toggles, zoom buttons and search.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { FlowsPayload } from "@/lib/live/flows";
import { pct, usd } from "@/lib/format";
import { CITY_CENTRE } from "@/scene/layout";
import { camera, followStore, sim, useFollow, useLevel, useSelectedMover, type Level } from "@/scene/sim";
import { Btn, Panel, Sparkline } from "./Overlays";

export type Win = "now" | "day" | "week";

export interface FeedItem {
  key: string;
  kind: "buy" | "sell" | "rot";
  coin: string;
  toCoin?: string;
  district: string;
  toDistrict?: string;
  usd: number;
  wallet: string | null;
  ts: number;
  home?: string;
  tx?: string;
}

const short = (w: string | null | undefined) => (w ? `${w.slice(0, 4)}…${w.slice(-4)}` : "a wallet");
const signed = (v: number) => (v >= 0 ? "+" : "−") + usd(Math.abs(v), 1);
const ago = (ts: number) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
};

// ---------- top left ----------

export function WindowHeader({
  win,
  onWin,
  headline,
  sub,
  live,
  replay,
  onShare,
  sharing,
}: {
  win: Win;
  onWin: (w: Win) => void;
  headline: string;
  sub: ReactNode;
  live: boolean | null;
  replay: boolean;
  onShare: () => void;
  sharing: boolean;
}) {
  return (
    <Panel className="max-w-xl px-4 py-3">
      <div className="flex items-center gap-2">
        {!replay && (
          <div className="flex rounded-lg bg-[#ece8dd] p-0.5 text-xs font-semibold">
            {(
              [
                ["now", "Now"],
                ["day", "Today"],
                ["week", "This week"],
              ] as [Win, string][]
            ).map(([k, l]) => (
              <button key={k} onClick={() => onWin(k)} className={`rounded-md px-2.5 py-1 transition ${win === k ? "bg-slate-900 text-white" : "text-slate-600 hover:text-black"}`}>
                {l}
              </button>
            ))}
          </div>
        )}
        {replay ? (
          <span className="rounded bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-600">Replay</span>
        ) : (
          <span className={`flex items-center gap-1 text-[11px] font-semibold ${live ? "text-emerald-600" : "text-slate-500"}`}>
            <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-slate-500"}`} />
            {live ? "Live" : live === false ? "Stream paused" : "Connecting"}
          </span>
        )}
        <button onClick={onShare} disabled={sharing} className="ml-auto rounded-md border border-[#e3ddd0] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-[#ece8dd] disabled:opacity-50">
          {sharing ? "Saving…" : "Share"}
        </button>
      </div>
      <h1 className="mt-2 text-lg font-extrabold leading-snug text-slate-900">{headline}</h1>
      <div className="mt-1 text-xs text-slate-500">{sub}</div>
    </Panel>
  );
}

// ---------- top right: flow board ----------

export function FlowBoard({
  flows,
  districts,
  onDistrict,
}: {
  flows: FlowsPayload | null;
  districts: { id: string; name: string; tint: string }[];
  onDistrict: (id: string) => void;
}) {
  const name = (id: string) => districts.find((d) => d.id === id)?.name ?? id;
  const max = Math.max(1, ...districts.map((d) => Math.abs(flows?.net[d.id] ?? 0)));
  const rows = [...districts].sort((a, b) => (flows?.net[b.id] ?? 0) - (flows?.net[a.id] ?? 0));
  return (
    <Panel className="w-72 px-4 py-3 text-xs">
      <div className="flex items-baseline justify-between">
        <span className="font-bold text-slate-900">Flow board</span>
        <span className="text-slate-500">{flows ? `${flows.label} · ${flows.trades.toLocaleString()} trades` : "loading…"}</span>
      </div>
      <div className="mt-2 space-y-1">
        {rows.map((d) => {
          const v = flows?.net[d.id] ?? 0;
          const w = (Math.abs(v) / max) * 50;
          return (
            <button key={d.id} onClick={() => onDistrict(d.id)} className="grid w-full grid-cols-[86px_1fr_62px] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-[#f3f0e8]">
              <span className="truncate text-slate-700">{d.name}</span>
              <span className="relative h-2.5 rounded bg-[#f3f0e8]">
                <span className="absolute inset-y-0 left-1/2 w-px bg-slate-300" />
                <span className={`absolute inset-y-0 rounded ${v >= 0 ? "bg-emerald-500" : "bg-rose-500"}`} style={v >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
              </span>
              <span className={`text-right font-mono ${v >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{signed(v)}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 font-semibold text-slate-600">Wallets rotating between districts</div>
      {flows && flows.rotations.length ? (
        <ol className="mt-1 space-y-0.5">
          {flows.rotations.map((r) => (
            <li key={`${r.from}-${r.to}`} className="flex justify-between">
              <span className="text-slate-700">
                {name(r.from)} <span className="text-amber-600">→</span> {name(r.to)}
              </span>
              <span className="font-mono text-amber-600">{usd(r.usd, 1)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="mt-1 text-slate-500">None linked in this window yet.</div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-[#f3f0e8] px-2 py-1.5">
          <div className="text-slate-500">City gates</div>
          {flows?.gate.net === 0 ? (
            <div className="font-mono font-bold text-slate-600">No change yet</div>
          ) : flows?.gate.net != null ? (
            <div className={`font-mono font-bold ${flows.gate.net >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
              {flows.gate.net >= 0 ? "Entering " : "Leaving "}
              {usd(Math.abs(flows.gate.net), 1)}
            </div>
          ) : (
            <div className="text-slate-500">No reading yet</div>
          )}
        </div>
        <div className="rounded-lg bg-[#f3f0e8] px-2 py-1.5">
          <div className="text-slate-500">Held at Exchange Square</div>
          <div className="font-mono font-bold text-amber-600">{flows?.reserve.stables != null ? usd(flows.reserve.stables, 2) : "–"}</div>
        </div>
      </div>
      {flows && (flows.extras.launchesPerHour != null || flows.extras.globalChange24h != null) && (
        <div className="mt-2 flex justify-between text-[11px] text-slate-500">
          {flows.extras.launchesPerHour != null && <span>New Solana pools: ~{Math.round(flows.extras.launchesPerHour)}/h</span>}
          {flows.extras.globalChange24h != null && <span>Crypto 24h: {pct(flows.extras.globalChange24h)}</span>}
        </div>
      )}
      {flows?.coverageFrom && Date.parse(flows.coverageFrom) > Date.parse(flows.from) + 60_000 && (
        <div className="mt-2 text-[11px] text-slate-500">Recording since {new Date(flows.coverageFrom).toLocaleString()}; this window is partial.</div>
      )}
    </Panel>
  );
}

// ---------- wallet card ----------

export function WalletCard({ nameOf, symbolOf }: { nameOf: (id: string) => string; symbolOf: (coin: string) => string }) {
  const m = useSelectedMover();
  const follow = useFollow();
  if (!m) return null;
  const e = m.ev;
  const amount = usd(e.usd, 1);
  const action =
    e.kind === "buy"
      ? `Bought ${amount} of $${symbolOf(e.coin!)} in ${nameOf(e.district)}`
      : e.kind === "sell"
        ? `Sold ${amount} of $${symbolOf(e.coin!)} in ${nameOf(e.district)}`
        : e.kind === "rot"
          ? `Moved ${amount} from $${symbolOf(e.coin!)} (${nameOf(e.district)}) to $${symbolOf(e.toCoin!)} (${nameOf(e.toDistrict ?? "")})`
          : e.kind === "in"
            ? `${amount} of stablecoins entered the city`
            : `${amount} of stablecoins left the city`;
  return (
    <Panel className="w-72 px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ background: m.color }} />
        <span className="font-mono font-bold text-slate-900">{e.wallet ? short(e.wallet) : e.kind === "in" || e.kind === "out" ? "City gates" : "Unknown wallet"}</span>
        <button onClick={() => sim.setSelected(null)} className="ml-auto text-slate-500 hover:text-black" aria-label="Close">
          ✕
        </button>
      </div>
      <p className="mt-2 text-slate-800">{action}</p>
      {e.n && e.n > 1 ? <p className="mt-1 text-xs text-slate-500">{e.n} trades within 2 seconds, shown as one.</p> : null}
      {e.wallet && <p className="mt-1 text-xs text-slate-500">Lives in {nameOf(e.home)} (largest holdings)</p>}
      <div className="mt-3 flex gap-2">
        <Btn variant={follow ? "solid" : "ghost"} onClick={() => followStore.set(!follow)}>
          {follow ? "Following" : "Follow"}
        </Btn>
        {e.tx && (
          <a href={`https://solscan.io/tx/${e.tx}`} target="_blank" rel="noreferrer" className="rounded-lg border border-[#e3ddd0] px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-[#ece8dd]">
            Tx ↗
          </a>
        )}
        {e.wallet && (
          <a href={`https://solscan.io/account/${e.wallet}`} target="_blank" rel="noreferrer" className="rounded-lg border border-[#e3ddd0] px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-[#ece8dd]">
            Wallet ↗
          </a>
        )}
      </div>
    </Panel>
  );
}

// ---------- project card ----------

interface TokenCard {
  coinId: string;
  name: string;
  symbol: string;
  district: string;
  districtName: string;
  image: string | null;
  landmark: boolean;
  rankInTier: number;
  marketCap: number | null;
  volume: number | null;
  price: number | null;
  change24h: number | null;
  netFlow5m: number;
  netFlow1h: number;
  recent: { ts: string; side: string; usd: number; wallet: string | null }[];
  detail: { description: string | null; homepage: string | null; twitter: string | null; categories: string[] } | null;
}

export function ProjectCard({ coinId, tierCounts, onClose }: { coinId: string; tierCounts: (district: string) => { landmarks: number; longTail: number }; onClose: () => void }) {
  const [card, setCard] = useState<TokenCard | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    const load = () =>
      fetch(`/api/token/${coinId}`)
        .then(async (r) => {
          const b = await r.json();
          if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`);
          if (!off) setCard(b);
        })
        .catch((e) => !off && setErr((e as Error).message));
    load();
    const t = setInterval(load, 15_000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, [coinId]);
  const counts = card ? tierCounts(card.district) : null;
  return (
    <Panel className="w-80 px-4 py-3 text-sm">
      <div className="flex items-center gap-3">
        {card?.image ? <img src={card.image} alt="" className="h-9 w-9 rounded-full bg-white" /> : <div className="h-9 w-9 rounded-full bg-[#ece8dd]" />}
        <div className="min-w-0">
          <div className="truncate font-bold text-slate-900">{card?.name ?? "Loading…"}</div>
          {card && (
            <div className="text-xs text-slate-500">
              ${card.symbol} · {card.landmark ? `Landmark ${card.rankInTier} of ${counts?.landmarks ?? 8}` : `Long tail ${card.rankInTier} of ${counts?.longTail ?? 24}`} in {card.districtName}
            </div>
          )}
        </div>
        <button onClick={onClose} className="ml-auto self-start text-slate-500 hover:text-black" aria-label="Close">
          ✕
        </button>
      </div>
      {err && <p className="mt-2 text-xs text-rose-600">{err}</p>}
      {card && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-xs">
            <span className="text-slate-500">Market cap</span>
            <span className="text-right">{usd(card.marketCap)}</span>
            <span className="text-slate-500">24h</span>
            <span className={`text-right ${card.change24h == null ? "" : card.change24h >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{pct(card.change24h)}</span>
            <span className="text-slate-500">Volume 24h</span>
            <span className="text-right">{usd(card.volume)}</span>
            <span className="text-slate-500">Net flow 5 min</span>
            <span className={`text-right ${card.netFlow5m >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{signed(card.netFlow5m)}</span>
            <span className="text-slate-500">Net flow 1 h</span>
            <span className={`text-right ${card.netFlow1h >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{signed(card.netFlow1h)}</span>
          </div>
          {card.detail?.description && <p className="mt-3 line-clamp-3 text-xs text-slate-600">{card.detail.description}</p>}
          {card.recent.length > 0 && (
            <ul className="mt-3 space-y-0.5 text-xs">
              {card.recent.slice(0, 4).map((t, i) => (
                <li key={i} className="flex justify-between">
                  <span className={t.side === "buy" ? "text-emerald-600" : "text-rose-600"}>
                    {t.side === "buy" ? "Buy" : "Sell"} · <span className="font-mono text-slate-600">{short(t.wallet)}</span>
                  </span>
                  <span className="font-mono">
                    {usd(t.usd, 1)} <span className="text-slate-500">{ago(Date.parse(t.ts))}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <a
            href={`https://www.coingecko.com/en/coins/${card.coinId}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block rounded-lg bg-white py-1.5 text-center text-sm font-semibold text-slate-900 hover:bg-slate-700"
          >
            Open on CoinGecko ↗
          </a>
        </>
      )}
    </Panel>
  );
}

// ---------- district card ----------

export function DistrictCard({
  d,
  narrative,
  net,
  windowLabel,
  counts,
  more,
  series,
  tokens,
  feed,
  nameOf,
  symbolOf,
  onProject,
  onClose,
  onCall,
  callDisabledReason,
}: {
  d: { id: string; name: string; tint: string; share: number; shift: number };
  narrative: string;
  net: number;
  windowLabel: string;
  counts: { landmarks: number; longTail: number };
  more: number;
  series: number[];
  tokens: { coinId: string; symbol: string; name: string; marketCap: number; change24h: number | null }[];
  feed: FeedItem[];
  nameOf: (id: string) => string;
  symbolOf: (coin: string) => string;
  onProject: (id: string) => void;
  onClose: () => void;
  onCall: () => void;
  callDisabledReason: string | null;
}) {
  const live = feed.filter((f) => f.district === d.id || f.toDistrict === d.id).slice(0, 6);
  return (
    <Panel className="flex max-h-full w-80 flex-col px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ background: d.tint }} />
        <span className="text-base font-extrabold text-slate-900">{d.name}</span>
        <button onClick={onClose} className="ml-auto text-slate-500 hover:text-black" aria-label="Close">
          ✕
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500">{narrative}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <Stat label="Share of city" value={`${d.share.toFixed(1)}%`} />
        <Stat label="24h shift" value={`${d.shift >= 0 ? "+" : "−"}${Math.abs(d.shift).toFixed(2)} pts`} tone={d.shift >= 0 ? "up" : "down"} />
        <Stat label={`Net flow · ${windowLabel}`} value={signed(net)} tone={net >= 0 ? "up" : "down"} />
        <Stat label="Projects" value={`${counts.landmarks} + ${counts.longTail}${more ? ` (+${more})` : ""}`} />
      </div>
      <div className="mt-3">
        <Sparkline values={series} color={d.tint} />
        <div className="text-[11px] text-slate-500">Share of city, last 30 days</div>
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
        <div className="text-xs font-semibold text-slate-600">Landmarks</div>
        <ul className="mt-1 space-y-0.5 text-xs">
          {tokens.slice(0, 8).map((t, i) => (
            <li key={t.coinId}>
              <button onClick={() => onProject(t.coinId)} className="grid w-full grid-cols-[16px_1fr_64px_52px] gap-1 rounded px-1 py-0.5 text-left hover:bg-[#f3f0e8]">
                <span className="text-slate-500">{i + 1}</span>
                <span className="truncate">
                  {t.name} <span className="text-slate-500">${t.symbol}</span>
                </span>
                <span className="text-right font-mono">{usd(t.marketCap)}</span>
                <span className={`text-right font-mono ${t.change24h == null ? "" : t.change24h >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{pct(t.change24h)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 text-xs font-semibold text-slate-600">Live trades</div>
        {live.length ? (
          <ul className="mt-1 space-y-0.5 text-xs">
            {live.map((f) => (
              <li key={f.key} className="flex justify-between gap-2">
                <span className={f.kind === "buy" ? "text-emerald-600" : f.kind === "sell" ? "text-rose-600" : "text-amber-600"}>
                  {f.kind === "rot" ? `$${symbolOf(f.coin)} → $${symbolOf(f.toCoin!)}` : `${f.kind === "buy" ? "Buy" : "Sell"} $${symbolOf(f.coin)}`}
                  {f.kind === "rot" && f.toDistrict !== d.id ? ` (${nameOf(f.toDistrict!)})` : ""}
                </span>
                <span className="font-mono">
                  {usd(f.usd, 1)} <span className="text-slate-500">{ago(f.ts)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-1 text-xs text-slate-500">Waiting for trades…</div>
        )}
      </div>
      <Btn variant="primary" className="mt-3" onClick={onCall} disabled={!!callDisabledReason} title={callDisabledReason ?? undefined}>
        Make tomorrow&apos;s call
      </Btn>
    </Panel>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-lg bg-[#f3f0e8] px-2 py-1.5">
      <div className="text-slate-500">{label}</div>
      <div className={`font-mono font-bold ${tone === "up" ? "text-emerald-600" : tone === "down" ? "text-rose-600" : "text-slate-900"}`}>{value}</div>
    </div>
  );
}

// ---------- bottom left: legend and layers ----------

export function Legend({ layers, onLayer }: { layers: Record<"trades" | "rotation" | "gates", boolean>; onLayer: (k: "trades" | "rotation" | "gates") => void }) {
  return (
    <Panel className="px-3 py-2.5 text-[11px]">
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600">
        <Key c="#22c55e">Buying</Key>
        <Key c="#ef4444">Selling</Key>
        <Key c="#facc15">Rotating</Key>
        <Key c="#ffffff">City gates</Key>
      </div>
      <div className="mt-1.5 text-slate-500">Walker under $1k · car to $25k · truck above</div>
      <div className="mt-2 flex gap-1">
        {(
          [
            ["trades", "Trades"],
            ["rotation", "Rotation"],
            ["gates", "City gates"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => onLayer(k)}
            className={`rounded-md px-2 py-1 font-semibold transition ${layers[k] ? "bg-slate-900 text-white" : "bg-[#ece8dd] text-slate-500 hover:text-black"}`}
          >
            {l}
          </button>
        ))}
      </div>
    </Panel>
  );
}

function Key({ c, children }: { c: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full ring-1 ring-white/30" style={{ background: c }} />
      {children}
    </span>
  );
}

// ---------- map index ----------

export function MapIndex({ items }: { items: { n: number; name: string; sub?: string; x: number; z: number }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Panel className="w-60 px-3 py-2 text-[11px]">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between font-bold uppercase tracking-wide text-slate-700">
        Map index <span className="text-slate-500">{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <ol className="mt-1.5 max-h-56 space-y-0.5 overflow-y-auto">
          {items.map((p) => (
            <li key={p.n}>
              <button onClick={() => camera.flyTo(p.x, p.z, 1)} className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-[#ece8dd]">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-600 text-[9px] font-black text-slate-900">{p.n}</span>
                <span className="truncate text-slate-800">{p.name}</span>
                {p.sub && <span className="ml-auto truncate text-slate-500">{p.sub}</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

// ---------- bottom centre: zoom and search ----------

export function ZoomBar({ focus, onSearch, options }: { focus: () => [number, number]; onSearch: (coinId: string) => void; options: { coinId: string; label: string }[] }) {
  const level = useLevel();
  const [q, setQ] = useState("");
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return options.filter((o) => o.label.toLowerCase().includes(s)).slice(0, 6);
  }, [q, options]);
  const go = (l: Level) => {
    const [x, z] = focus();
    camera.flyTo(l === 0 ? CITY_CENTRE[0] : x, l === 0 ? CITY_CENTRE[1] : z, l);
  };
  return (
    <div className="pointer-events-auto relative flex items-center gap-2">
      <div className="flex rounded-xl border border-[#e3ddd0] bg-white/90 p-1 text-xs font-semibold shadow-xl backdrop-blur">
        {(["City", "District", "Street"] as const).map((l, i) => (
          <button key={l} onClick={() => go(i as Level)} className={`rounded-lg px-3 py-1.5 transition ${level === i ? "bg-slate-900 text-white" : "text-slate-600 hover:text-black"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex rounded-xl border border-[#e3ddd0] bg-white/90 p-1 text-xs font-semibold text-slate-700 shadow-xl backdrop-blur">
        <button onClick={() => camera.rotate(Math.PI / 4)} title="Rotate left (Q)" className="rounded-lg px-2 py-1.5 hover:bg-[#ece8dd]">
          ⟲
        </button>
        <button onClick={() => camera.reset()} title="Reset view" className="rounded-lg px-2 py-1.5 hover:bg-[#ece8dd]">
          ⌂
        </button>
        <button onClick={() => camera.rotate(-Math.PI / 4)} title="Rotate right (E)" className="rounded-lg px-2 py-1.5 hover:bg-[#ece8dd]">
          ⟳
        </button>
      </div>
      <div className="relative">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0]) {
              onSearch(matches[0].coinId);
              setQ("");
            }
          }}
          placeholder="Find a project…"
          className="w-44 rounded-xl border border-[#e3ddd0] bg-white/90 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 shadow-xl outline-none backdrop-blur focus:border-slate-400"
        />
        {matches.length > 0 && (
          <ul className="absolute bottom-full mb-1 w-56 overflow-hidden rounded-xl border border-[#e3ddd0] bg-white text-xs text-slate-800 shadow-xl">
            {matches.map((m) => (
              <li key={m.coinId}>
                <button
                  onClick={() => {
                    onSearch(m.coinId);
                    setQ("");
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#ece8dd]"
                >
                  {m.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function Toast({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none rounded-xl bg-pink-500 px-4 py-2 text-sm font-bold text-slate-900 shadow-xl">{children}</div>;
}
