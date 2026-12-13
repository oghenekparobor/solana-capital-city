"use client";

import type { ReplayDays } from "@/lib/timelapse";

import { useEffect, type ReactNode } from "react";
import { usd, pct, pts, utcStamp } from "@/lib/format";
import type { Headline } from "@/lib/rotation";
import { useHover } from "@/scene/hover";

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`pointer-events-auto rounded-xl border border-[#e6e1d5] bg-[#fcfbf7]/95 text-slate-800 shadow-[0_2px_12px_rgba(60,50,30,0.08)] backdrop-blur-md ${className}`}>
      {children}
    </div>
  );
}

export function Btn({
  children,
  onClick,
  variant = "ghost",
  disabled,
  title,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "ghost" | "primary" | "solid";
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  const styles = {
    ghost: "border border-[#e3ddd0] bg-[#f3f0e8] text-slate-800 hover:bg-white/15",
    solid: "bg-slate-900 text-white hover:bg-slate-700",
    primary: "bg-orange-600 text-white hover:bg-orange-500",
  }[variant];
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function HeadlineBar({
  headline,
  time,
  replay,
  refreshedAt,
  onShare,
  sharing,
}: {
  headline: Headline;
  time: string | null;
  replay: boolean;
  refreshedAt: string | null;
  onShare: () => void;
  sharing: boolean;
}) {
  return (
    <Panel className="px-5 py-3">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span className={`rounded px-1.5 py-0.5 ${replay ? "bg-amber-400 text-slate-900" : "bg-emerald-500/20 text-emerald-700"}`}>
              {replay ? "Replay" : "Live"}
            </span>
            <span>{replay ? utcStamp(time) : `24h to ${utcStamp(time)}`}</span>
            <span className="normal-case tracking-normal text-slate-500">· share of Solana narrative market cap moved</span>
          </div>
          <h1 className="mt-1 text-xl font-extrabold leading-tight text-slate-900 md:text-2xl">{headline.text}</h1>
          {!replay && refreshedAt && <div className="mt-1 text-[11px] text-slate-500">Last data refresh {utcStamp(refreshedAt)}</div>}
        </div>
        <Btn onClick={onShare} disabled={sharing} title="Download a PNG share card">
          {sharing ? "Saving…" : "Share"}
        </Btn>
      </div>
    </Panel>
  );
}

export function Tooltip({ districtName }: { districtName: (id: string) => string }) {
  const h = useHover();
  if (!h) return null;
  return (
    <div
      className="pointer-events-none fixed z-50 rounded-lg border border-[#e3ddd0] bg-white px-3 py-2 text-xs text-slate-800 shadow-xl"
      style={{ left: h.x + 14, top: h.y + 14 }}
    >
      <div className="font-bold">
        {h.name} <span className="font-mono text-slate-500">{h.symbol}</span>
      </div>
      <div className="text-slate-500">{districtName(h.district)}</div>
      <div className="mt-1 grid grid-cols-2 gap-x-3 font-mono">
        <span className="text-slate-500">Mkt cap</span>
        <span>{usd(h.marketCap)}</span>
        <span className="text-slate-500">24h</span>
        <span className={h.change24h == null ? "" : h.change24h >= 0 ? "text-emerald-600" : "text-rose-600"}>{pct(h.change24h)}</span>
        <span className="text-slate-500">Volume</span>
        <span>{usd(h.volume)}</span>
      </div>
    </div>
  );
}

export function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-12 text-xs text-slate-500">Loading history…</div>;
  const W = 280, H = 48;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = values
    .map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * W).toFixed(1)},${(H - 4 - ((v - min) / span) * (H - 8)).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-12 w-full" preserveAspectRatio="none">
      <path d={d} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface PanelToken {
  coinId: string;
  name: string;
  symbol: string;
  marketCap: number;
  change24h: number | null;
  volume: number;
}

export function DistrictPanel({
  name,
  narrative,
  tint,
  share,
  shift,
  tokens,
  series,
  seriesMin,
  seriesMax,
  onClose,
  onCall,
  callDisabledReason,
}: {
  name: string;
  narrative: string;
  tint: string;
  share: number;
  shift: number;
  tokens: PanelToken[];
  series: number[];
  seriesMin?: number;
  seriesMax?: number;
  onClose: () => void;
  onCall: () => void;
  callDisabledReason: string | null;
}) {
  return (
    <Panel className="flex max-h-full w-[360px] flex-col overflow-hidden">
      <div className="border-b border-[#e3ddd0] px-5 py-4" style={{ boxShadow: `inset 4px 0 0 ${tint}` }}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-extrabold">{name}</h2>
            <div className="text-xs text-slate-500">{narrative}</div>
          </div>
          <button onClick={onClose} className="rounded px-2 text-xl leading-none text-slate-500 hover:text-black" aria-label="Close">
            ×
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500">Share of city</div>
            <div className="font-mono text-2xl font-bold">{share.toFixed(2)}%</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500">24h shift</div>
            <div className={`font-mono text-2xl font-bold ${shift > 0 ? "text-emerald-600" : shift < 0 ? "text-rose-600" : ""}`}>{pts(shift)}</div>
          </div>
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-[11px] uppercase tracking-wider text-slate-500">
            <span>30-day share</span>
            {seriesMin != null && seriesMax != null && (
              <span className="font-mono normal-case">
                {seriesMin.toFixed(1)}–{seriesMax.toFixed(1)}%
              </span>
            )}
          </div>
          <Sparkline values={series} color={tint} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-[#fcfbf7] text-left text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-2">Token</th>
              <th className="px-2 py-2 text-right">Mkt cap</th>
              <th className="px-2 py-2 text-right">24h</th>
              <th className="py-2 pl-2 pr-5 text-right">Volume</th>
            </tr>
          </thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.coinId} className="border-t border-white/5">
                <td className="px-5 py-2">
                  <div className="font-semibold">{t.symbol}</div>
                  <div className="max-w-[120px] truncate text-slate-500">{t.name}</div>
                </td>
                <td className="px-2 py-2 text-right font-mono">{usd(t.marketCap)}</td>
                <td className={`px-2 py-2 text-right font-mono ${t.change24h == null ? "" : t.change24h >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                  {pct(t.change24h)}
                </td>
                <td className="py-2 pl-2 pr-5 text-right font-mono">{usd(t.volume)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-[#e3ddd0] p-4">
        <Btn variant="primary" className="w-full py-2" onClick={onCall} disabled={!!callDisabledReason} title={callDisabledReason ?? undefined}>
          Call this district for tomorrow
        </Btn>
        {callDisabledReason && <div className="mt-2 text-center text-[11px] text-slate-500">{callDisabledReason}</div>}
      </div>
    </Panel>
  );
}

export function TimelapseBar({
  active,
  playing,
  days,
  progress,
  time,
  loading,
  recording,
  onToggleDays,
  onPlay,
  onPause,
  onScrub,
  onLive,
  onRecord,
}: {
  active: boolean;
  playing: boolean;
  days: ReplayDays;
  progress: number;
  time: string | null;
  loading: boolean;
  recording: boolean;
  onToggleDays: (d: ReplayDays) => void;
  onPlay: () => void;
  onPause: () => void;
  onScrub: (p: number) => void;
  onLive: () => void;
  onRecord: () => void;
}) {
  return (
    <Panel className="flex items-center gap-3 px-4 py-3">
      <div className="flex overflow-hidden rounded-lg border border-[#e3ddd0] text-xs font-bold">
        {([7, 30] as const).map((d) => (
          <button
            key={d}
            onClick={() => onToggleDays(d)}
            className={`px-2.5 py-1.5 ${days === d ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-[#ece8dd]"}`}
          >
            {d}D
          </button>
        ))}
      </div>
      <Btn variant="solid" onClick={playing ? onPause : onPlay} disabled={loading} className="w-24">
        {loading ? "Loading…" : playing ? "❚❚ Pause" : "▶ Replay"}
      </Btn>
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(progress * 1000)}
        onChange={(e) => onScrub(Number(e.target.value) / 1000)}
        className="min-w-[120px] flex-1 accent-violet-400"
        aria-label="Timelapse position"
      />
      <div className="w-40 text-right font-mono text-xs text-slate-600">{active ? utcStamp(time) : "Live"}</div>
      <Btn onClick={onLive} disabled={!active}>
        Live
      </Btn>
      <Btn onClick={onRecord} disabled={loading || recording} title="Record the replay to a video clip">
        {recording ? "● Recording" : "Export clip"}
      </Btn>
    </Panel>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-xl overflow-y-auto">
        <Panel className="p-6">{children}</Panel>
      </div>
    </div>
  );
}

export function AboutOverlay({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose}>
      <div className="flex items-start justify-between">
        <h2 className="text-xl font-extrabold">How Capital City works</h2>
        <button onClick={onClose} className="text-xl text-slate-500 hover:text-black" aria-label="Close">
          ×
        </button>
      </div>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600">
        <p>
          Each district is a Solana narrative. Its eight landmarks are its largest Solana tokens by market cap; up to 24 smaller buildings are
          the long tail. Building height is market cap on a log scale; window glow is 24-hour volume divided by market cap. Shares and the
          headline use landmarks only.
        </p>
        <p>
          <b className="text-slate-900">The streets are live.</b> Every DEX trade on a landmark&apos;s main pool walks between Exchange Square and
          the building: green for net buying, red for selling, a resident under $1k, a car up to $25k, a truck above. Yellow taxis are
          wallets that sold in one district and bought in another within 10 minutes. Residents dress for their home district, where the wallet
          holds the most value. The flow board and tints show net buying and selling for Now, Today or This week. This is a sample of DEX flow
          on the watched pools, not all trading.
        </p>
        <p>
          <b className="text-slate-900">Rotation is measured as share shift.</b> A district&apos;s share is its tokens&apos; combined market cap
          divided by the whole city&apos;s. The shift is that share now minus its share 24 hours earlier, in percentage points. On a day when
          every token rises together, shares stay flat and the crowd stays home.
        </p>
        <p>
          Walkers go from districts that lost share to districts that gained it, largest first: one walker per 0.1 points, up to 80. If no
          district moves more than 0.3 points, the headline reads &quot;No rotation today.&quot;
        </p>
        <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-amber-100">
          Share shift is a proxy. It shows that share of market cap moved between narratives; it does not trace funds from one token to
          another.
        </p>
        <p>
          SOL, stablecoins, wrapped and bridged assets are left out: they would dwarf every district. A token belongs to one district; liquid
          staking tokens always live on Stake Hill. Tokens count as Solana tokens when CoinGecko lists Solana as their primary platform.
        </p>
        <p>
          <b className="text-slate-900">The daily call:</b> pick the district you think gains the most share tomorrow (00:00 to 00:00 UTC) and sign
          it on Solana with a memo transaction. Correct calls build a streak.
        </p>
        <p className="border-t border-[#e3ddd0] pt-3">
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="font-semibold text-emerald-700 underline">
            Data provided by CoinGecko
          </a>
          . Wallet holdings and transaction parsing via Helius. 3D models by{" "}
          <a href="https://kenney.nl" target="_blank" rel="noreferrer" className="underline">
            Kenney
          </a>{" "}
          (CC0).
        </p>
      </div>
    </Modal>
  );
}
