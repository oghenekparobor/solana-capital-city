"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { districtById } from "@/lib/districts";

interface Row {
  rank: number;
  wallet: string;
  short: string;
  homeDistrict: string | null;
  streak: number;
  bestStreak: number;
  correct: number;
  total: number;
  accuracy: number | null;
}

export default function LeaderboardView() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/leaderboard")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
        setRows(body);
      })
      .catch((e) => setError(e.message));
  }, []);
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm text-slate-400 hover:text-white">
          ← Back to the city
        </Link>
        <h1 className="mt-3 text-3xl font-extrabold">Leaderboard</h1>
        <p className="mt-1 text-sm text-slate-400">
          One call a day: which district gains the most share tomorrow. Ranked by current streak, then total correct calls.
        </p>
        <div className="mt-6 overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Wallet</th>
                <th className="px-4 py-3">Home district</th>
                <th className="px-4 py-3 text-right">Streak</th>
                <th className="px-4 py-3 text-right">Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {rows?.map((r) => {
                const d = r.homeDistrict ? districtById(r.homeDistrict) : null;
                return (
                  <tr key={r.wallet} className="border-t border-white/5">
                    <td className="px-4 py-3 font-mono">{r.rank}</td>
                    <td className="px-4 py-3 font-mono">{r.short}</td>
                    <td className="px-4 py-3">
                      {d ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.tint }} />
                          {d.name}
                        </span>
                      ) : (
                        <span className="text-slate-500">Outskirts</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{r.streak}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {r.accuracy == null ? "–" : `${Math.round(r.accuracy * 100)}%`}{" "}
                      <span className="text-slate-500">
                        ({r.correct}/{r.total})
                      </span>
                    </td>
                  </tr>
                );
              })}
              {rows && rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No calls yet. Connect a wallet in the city and make tomorrow&apos;s call.
                  </td>
                </tr>
              )}
              {!rows && !error && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    Loading…
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-rose-300">
                    {error}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-6 text-xs text-slate-500">
          <a href="https://www.coingecko.com/en/api" className="underline" target="_blank" rel="noreferrer">
            Data provided by CoinGecko
          </a>
        </p>
      </div>
    </main>
  );
}
