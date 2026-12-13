"use client";

// The Slum's panels: the list of residents and toll-gate crossings, and a card for one project.
// Every claim quotes its number and the published rule behind it.
import { useState, type ReactNode } from "react";
import type { SlumPayload, SlumResident } from "@/lib/slum";
import { pct, usd, utcStamp } from "@/lib/format";
import { conditionOf, CONDITION_LABEL } from "@/lib/slumCondition";
import { Card, SideList } from "./Shell";

const SKULL = "M12 3a7 7 0 00-7 7v3l2 2v3h3v-2h4v2h3v-3l2-2v-3a7 7 0 00-7-7zM9.5 12a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6zM14.5 12a1.3 1.3 0 110-2.6 1.3 1.3 0 010 2.6z";
export const SLUM_ICON = SKULL;

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const COND_TONE: Record<string, string> = { cracked: "bg-amber-100 text-amber-800", derelict: "bg-orange-100 text-orange-800", ruin: "bg-rose-100 text-rose-800", ghost: "bg-slate-200 text-slate-700" };

function Tag({ cls, children }: { cls: string; children: ReactNode }) {
  return <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${cls}`}>{children}</span>;
}

function headlineNumber(r: SlumResident) {
  return r.kind === "ghost" ? `${usd(r.volume24h ?? 0)} traded in 24h` : `${pct(r.athChange)} from its high`;
}

export function SlumRules({ slum }: { slum: SlumPayload }) {
  const R = slum.rules;
  return (
    <div className="space-y-1 text-[11px] leading-snug text-slate-500">
      <p>
        <b className="text-slate-700">Fallen:</b> price {Math.abs(R.fallIn)}% or more below its all-time high; it leaves above {R.fallOut}%.
      </p>
      <p>
        <b className="text-slate-700">Ghost:</b> under {usd(R.ghostVolume)} traded in 24h and under {usd(R.ghostLiquidity)} of liquidity.
      </p>
      <p>
        <b className="text-slate-700">Patrol car:</b> GeckoTerminal trust score under {R.lowTrust}. City landmarks keep their towers.
      </p>
      <p>Solana-native coins on CoinGecko{slum.builtAt ? ` · checked ${utcStamp(slum.builtAt)}` : ""}.</p>
    </div>
  );
}

export function SlumList({
  slum,
  selected,
  onPick,
  onCrossing,
}: {
  slum: SlumPayload | null;
  selected: string | null;
  onPick: (coinId: string) => void;
  onCrossing: (e: SlumPayload["events"][number]) => void;
}) {
  const [f, setF] = useState<"residents" | "crossings" | "rules">("residents");
  if (!slum)
    return (
      <SideList title="The Slum" icon={SKULL}>
        <div className="px-2 py-4 text-center text-sm text-slate-500">Reading the slum…</div>
      </SideList>
    );
  const total = slum.counts.fallers + slum.counts.ghosts;
  return (
    <SideList
      title="The Slum"
      icon={SKULL}
      count={`${total} fallen`}
      toolbar={
        <div className="flex rounded-lg bg-[#f1ede4] p-0.5 text-xs font-semibold">
          {(
            [
              ["residents", `Shown · ${slum.residents.length}`],
              ["crossings", `Toll gate · ${slum.events.length}`],
              ["rules", "Rules"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setF(k)} className={`flex-1 rounded-md px-2 py-1 transition ${f === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
              {l}
            </button>
          ))}
        </div>
      }
    >
      {f === "residents" && (
        <>
          <p className="px-2 pb-2 text-[11px] text-slate-500">
            The {slum.residents.length} biggest collapses by former peak value, of {slum.counts.fallers} fallen and {slum.counts.ghosts} quiet Solana projects. {slum.counts.dead.toLocaleString("en-US")} more were delisted.
          </p>
          {slum.residents.map((r) => {
            const c = conditionOf(r);
            return (
              <button
                key={r.coinId}
                onClick={() => onPick(r.coinId)}
                className={`flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition ${selected === r.coinId ? "bg-orange-50 ring-1 ring-orange-200" : "hover:bg-[#f4f1ea]"}`}
              >
                {r.image ? <img src={r.image} alt="" className="h-8 w-8 shrink-0 rounded-lg bg-white opacity-80 grayscale ring-1 ring-[#e6e1d5]" /> : <div className="h-8 w-8 shrink-0 rounded-lg bg-[#ebe6da]" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">{r.name}</div>
                  <div className="truncate text-[11px] text-slate-500">
                    ${r.symbol.replace(/^\$/, "")} · cap {r.marketCap != null ? usd(r.marketCap) : "–"}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <Tag cls={COND_TONE[c]}>{headlineNumber(r)}</Tag>
                    {r.gtScore != null && r.gtScore < slum.rules.lowTrust && <Tag cls="bg-blue-100 text-blue-800">Trust {r.gtScore.toFixed(0)}</Tag>}
                  </div>
                </div>
              </button>
            );
          })}
        </>
      )}
      {f === "crossings" && (
        <>
          <p className="px-2 pb-2 text-[11px] text-slate-500">Projects crossing the threshold, in either direction, over the last 7 days. Click one to watch it pass the toll gate.</p>
          {slum.events.map((e) => (
            <button key={e.id} onClick={() => onCrossing(e)} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-[#f4f1ea]">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${e.direction === "in" ? "bg-rose-600" : "bg-emerald-600"}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900">
                  {e.name} <span className="font-mono text-[11px] text-slate-500">${e.symbol.replace(/^\$/, "")}</span>
                </span>
                <span className="block text-[11px] text-slate-500">
                  {e.direction === "in" ? "Into the slum" : "Back to the city"}: {e.reason}
                </span>
                <span className="block font-mono text-[10px] text-slate-400">{utcStamp(e.ts)}</span>
              </span>
            </button>
          ))}
          {!slum.events.length && <div className="px-2 py-4 text-center text-sm text-slate-500">No project has crossed the line since the slum was first built. The check runs every six hours.</div>}
        </>
      )}
      {f === "rules" && (
        <div className="px-2 pb-2">
          <SlumRules slum={slum} />
          <div className="mt-3 space-y-1 text-[11px] text-slate-500">
            {(["cracked", "derelict", "ruin", "ghost"] as const).map((c) => (
              <div key={c} className="flex items-center gap-1.5">
                <Tag cls={COND_TONE[c]}>{CONDITION_LABEL[c].split(" · ")[0]}</Tag>
                {CONDITION_LABEL[c].split(" · ")[1]}
              </div>
            ))}
          </div>
        </div>
      )}
    </SideList>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="font-mono text-sm font-semibold text-slate-900">{value}</div>
    </div>
  );
}

export function SlumCard({ r, slum, onClose }: { r: SlumResident; slum: SlumPayload; onClose: () => void }) {
  const c = conditionOf(r);
  return (
    <Card className="w-[20rem] px-4 py-3">
      <div className="flex items-start gap-2.5">
        {r.image ? <img src={r.image} alt="" className="h-9 w-9 rounded-lg bg-white grayscale ring-1 ring-[#e6e1d5]" /> : null}
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold text-slate-900">{r.name}</div>
          <div className="text-[11px] text-slate-500">
            ${r.symbol.replace(/^\$/, "")} · <Tag cls={COND_TONE[c]}>{CONDITION_LABEL[c]}</Tag>
          </div>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2">
        <Stat label="From high" value={pct(r.athChange)} />
        <Stat label="1 year" value={pct(r.change1y)} />
        <Stat label="30 days" value={pct(r.change30d)} />
        <Stat label="Market cap" value={r.marketCap != null ? usd(r.marketCap) : "–"} />
        <Stat label="Liquidity" value={r.liquidity != null ? usd(r.liquidity) : "–"} />
        <Stat label="Vol 24h" value={r.volume24h != null ? usd(r.volume24h) : "–"} />
        <Stat label="Buys 24h" value={r.buys24h?.toLocaleString("en-US") ?? "–"} />
        <Stat label="Sells 24h" value={r.sells24h?.toLocaleString("en-US") ?? "–"} />
        <Stat label="Trust score" value={r.gtScore != null ? r.gtScore.toFixed(0) : "–"} />
      </div>
      {r.athDate && <p className="mt-2 text-[11px] text-slate-500">All-time high on {r.athDate.slice(0, 10)}.{r.cityDistrict ? " Tracked in the city's long tail." : ""}</p>}
      {r.topHolders.length > 0 && (
        <div className="mt-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Still holding {r.holders != null ? `· ${r.holders.toLocaleString("en-US")} wallets` : ""}
          </div>
          {r.topHolders.slice(0, 5).map((h) => (
            <a key={h.address} href={`https://solscan.io/account/${h.address}`} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded px-1 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-[#f4f1ea]">
              <span>{short(h.address)}</span>
              <span className="text-slate-500">
                {h.pct.toFixed(2)}%{h.usd != null ? ` · ${usd(h.usd)}` : ""}
              </span>
            </a>
          ))}
        </div>
      )}
      <div className="mt-3 border-t border-[#ebe6da] pt-2">
        <SlumRules slum={slum} />
      </div>
    </Card>
  );
}
