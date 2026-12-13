"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import bs58 from "bs58";
import { Buffer } from "buffer";
import { useEffect, useState } from "react";
import { usd } from "@/lib/format";
import { download, residencyCard } from "@/lib/share";
import { Btn, Modal } from "./Overlays";

const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export interface ResidencyData {
  wallet: string;
  home: string | null;
  homePct: number;
  split: { district: string; name: string; tint: string; value: number; pct: number }[];
  outskirts: { tokens: number; value: number | null };
  trackedValue: number;
  holdings: { coinId: string; symbol: string; district: string; amount: number; value: number }[];
  label: string;
}

export interface PlayerData {
  player: { current_streak: number; best_streak: number; correct: number; total: number; home_district: string | null };
  targetDate: string;
  currentCall: { district: string; method: string } | null;
}

function useCountdown(): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const next = Math.floor(now / 86400_000) * 86400_000 + 86400_000;
  const s = Math.max(0, Math.floor((next - now) / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function CallModal({
  districts,
  initial,
  targetDate,
  currentCall,
  onClose,
  onDone,
}: {
  districts: { id: string; name: string; tint: string; shift: number }[];
  initial: string | null;
  targetDate: string;
  currentCall: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { publicKey, sendTransaction, signMessage } = useWallet();
  const { connection } = useConnection();
  const [pick, setPick] = useState<string | null>(initial ?? currentCall);
  const [method, setMethod] = useState<"memo" | "message">("memo");
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text?: string }>({ kind: "idle" });
  const countdown = useCountdown();

  async function submit() {
    if (!publicKey || !pick) return;
    const memo = `capital-city:call:${targetDate}:${pick}`;
    try {
      let signature: string;
      if (method === "memo") {
        setStatus({ kind: "busy", text: "Approve the memo transaction in your wallet…" });
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: publicKey, blockhash, lastValidBlockHeight }).add(
          new TransactionInstruction({
            programId: MEMO_PROGRAM_ID,
            keys: [{ pubkey: publicKey, isSigner: true, isWritable: false }],
            data: Buffer.from(memo, "utf8"),
          }),
        );
        signature = await sendTransaction(tx, connection);
        setStatus({ kind: "busy", text: "Waiting for the transaction to confirm and verifying it…" });
      } else {
        if (!signMessage) throw new Error("This wallet cannot sign messages.");
        setStatus({ kind: "busy", text: "Sign the message in your wallet…" });
        const sig = await signMessage(new TextEncoder().encode(memo));
        signature = bs58.encode(sig);
      }
      const res = await fetch("/api/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: publicKey.toBase58(), district: pick, date: targetDate, signature, method }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The call could not be verified.");
      setStatus({ kind: "ok", text: method === "memo" ? `Signed onchain: ${signature.slice(0, 10)}…` : "Signed message verified." });
      onDone();
    } catch (e) {
      const msg = (e as Error).message || "Something went wrong.";
      setStatus({ kind: "error", text: msg });
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-extrabold">Tomorrow&apos;s call</h2>
          <p className="mt-1 text-sm text-slate-500">
            Which district gains the most share on <b className="text-slate-700">{targetDate}</b> (00:00 to 00:00 UTC)?
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Closes in</div>
          <div className="font-mono text-lg font-bold">{countdown}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {districts.map((d) => (
          <button
            key={d.id}
            onClick={() => setPick(d.id)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold transition ${
              pick === d.id ? "border-white bg-white/15" : "border-[#e3ddd0] hover:bg-[#f3f0e8]"
            }`}
          >
            <span className="h-3 w-3 rounded-full" style={{ background: d.tint }} />
            <span className="flex-1">{d.name}</span>
            {currentCall === d.id && <span className="text-[10px] uppercase text-emerald-700">current</span>}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-1 text-xs text-slate-500">
        <label className="flex items-center gap-2">
          <input type="radio" checked={method === "memo"} onChange={() => setMethod("memo")} /> Memo transaction on Solana (needs a little SOL
          for the network fee)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={method === "message"} onChange={() => setMethod("message")} /> Free signed message (fallback)
        </label>
        <p className="pt-1 text-slate-500">One call per wallet per day. A new call replaces the earlier one until the cut-off.</p>
      </div>
      {status.text && (
        <div
          className={`mt-4 rounded-lg px-3 py-2 text-sm ${
            status.kind === "error" ? "bg-rose-500/15 text-rose-700" : status.kind === "ok" ? "bg-emerald-500/15 text-emerald-200" : "bg-[#f3f0e8] text-slate-600"
          }`}
        >
          {status.text}
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Btn onClick={onClose}>{status.kind === "ok" ? "Done" : "Cancel"}</Btn>
        {status.kind !== "ok" && (
          <Btn variant="primary" onClick={submit} disabled={!pick || !publicKey || status.kind === "busy"}>
            {status.kind === "busy" ? "Working…" : "Sign and submit"}
          </Btn>
        )}
      </div>
    </Modal>
  );
}

export function ResidencyCard({
  data,
  player,
  onClose,
  onCall,
  getCanvas,
}: {
  data: ResidencyData;
  player: PlayerData | null;
  onClose: () => void;
  onCall: () => void;
  getCanvas: () => HTMLCanvasElement | null;
}) {
  const [saving, setSaving] = useState(false);
  const short = `${data.wallet.slice(0, 4)}…${data.wallet.slice(-4)}`;
  const outskirtsText =
    data.outskirts.tokens === 0
      ? "Outskirts: none"
      : `Outskirts: ${data.outskirts.tokens} other token${data.outskirts.tokens === 1 ? "" : "s"}${
          data.outskirts.value != null ? `, ${usd(data.outskirts.value)}` : ""
        }`;
  async function share() {
    setSaving(true);
    try {
      const blob = await residencyCard({
        label: data.label,
        wallet: short,
        split: data.split.map((s) => ({ name: s.name, tint: s.tint, pct: s.pct })),
        outskirts: outskirtsText,
        city: getCanvas() ?? undefined,
      });
      download(blob, `capital-city-residency-${short}.png`);
    } finally {
      setSaving(false);
    }
  }
  const p = player?.player;
  return (
    <div className="w-[320px] p-4">
      <div className="flex items-start justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Residency · {short}</div>
        <button onClick={onClose} className="-mt-1 text-lg leading-none text-slate-500 hover:text-black" aria-label="Close">
          ×
        </button>
      </div>
      <div className="mt-1 text-lg font-extrabold leading-tight">{data.label}</div>
      <div className="mt-3 space-y-1.5">
        {data.split.map((s) => (
          <div key={s.district} className="flex items-center gap-2 text-xs">
            <span className="w-28 truncate text-slate-600">{s.name}</span>
            <div className="h-2 flex-1 overflow-hidden rounded bg-[#ece8dd]">
              <div className="h-full rounded" style={{ width: `${Math.max(0, s.pct)}%`, background: s.tint }} />
            </div>
            <span className="w-9 text-right font-mono">{s.pct.toFixed(0)}%</span>
          </div>
        ))}
      </div>
      <div className="mt-2 text-xs text-slate-500">{outskirtsText}</div>
      {p && (
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[#f3f0e8] p-2 text-center text-xs">
          <div>
            <div className="font-mono text-base font-bold">{p.current_streak}</div>
            <div className="text-slate-500">streak</div>
          </div>
          <div>
            <div className="font-mono text-base font-bold">{p.total ? Math.round((p.correct / p.total) * 100) + "%" : "–"}</div>
            <div className="text-slate-500">accuracy</div>
          </div>
          <div>
            <div className="truncate font-mono text-base font-bold">{player?.currentCall ? "✓" : "–"}</div>
            <div className="text-slate-500">call set</div>
          </div>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <Btn variant="primary" className="flex-1" onClick={onCall}>
          {player?.currentCall ? "Change call" : "Make tomorrow's call"}
        </Btn>
        <Btn onClick={share} disabled={saving}>
          {saving ? "…" : "Share"}
        </Btn>
      </div>
    </div>
  );
}
