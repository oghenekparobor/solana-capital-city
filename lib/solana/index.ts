// Server-side Solana helpers: Helius RPC (or the public RPC), wallet holdings, call verification.
import bs58 from "bs58";
import nacl from "tweetnacl";
import { MEMO_APP_TAG } from "../districts";

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function rpcUrl(): string {
  const key = process.env.HELIUS_API_KEY?.trim();
  return key ? `https://mainnet.helius-rpc.com/?api-key=${key}` : "https://api.mainnet-beta.solana.com";
}

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpcUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Solana RPC ${method} failed with HTTP ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`Solana RPC ${method}: ${body.error.message}`);
  return body.result as T;
}

export function isAddress(s: string): boolean {
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
}

export interface Holding {
  mint: string;
  amount: number;
}

/** Every fungible SPL and Token-2022 balance the wallet holds, summed by mint. */
export async function walletHoldings(owner: string): Promise<Holding[]> {
  type Resp = {
    value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmount: number | null; decimals: number } } } } } }[];
  };
  const results = await Promise.all(
    [TOKEN_PROGRAM, TOKEN_2022_PROGRAM].map((programId) =>
      rpc<Resp>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    ),
  );
  const byMint = new Map<string, number>();
  for (const r of results) {
    for (const a of r.value) {
      const info = a.account.data.parsed.info;
      const amt = info.tokenAmount.uiAmount ?? 0;
      if (amt > 0 && info.tokenAmount.decimals > 0) byMint.set(info.mint, (byMint.get(info.mint) ?? 0) + amt);
    }
  }
  return [...byMint.entries()].map(([mint, amount]) => ({ mint, amount }));
}

// ---- Daily call verification ----

/** The exact memo / message text for a call. */
export function callMemo(date: string, district: string): string {
  return `${MEMO_APP_TAG}:call:${date}:${district}`;
}

/** Calls are made for tomorrow (UTC) and close at 00:00 UTC. */
export function callTargetDate(now = new Date()): string {
  return new Date(Math.floor(now.getTime() / 86400_000) * 86400_000 + 86400_000).toISOString().slice(0, 10);
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

interface ParsedTx {
  blockTime: number | null;
  meta: { err: unknown } | null;
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean }[];
      instructions: { programId: string; parsed?: unknown; data?: string }[];
    };
  };
}

/** Fetch a transaction, retrying while it propagates. */
async function getParsedTx(signature: string, tries = 12): Promise<ParsedTx | null> {
  for (let i = 0; i < tries; i++) {
    const tx = await rpc<ParsedTx | null>("getTransaction", [
      signature,
      { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 1 },
    ]);
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, 2500));
  }
  return null;
}

export async function verifyMemoCall(opts: { signature: string; wallet: string; date: string; district: string }): Promise<VerifyResult> {
  const tx = await getParsedTx(opts.signature);
  if (!tx) return { ok: false, reason: "Transaction not found or not yet confirmed." };
  if (tx.meta?.err) return { ok: false, reason: "Transaction failed onchain." };
  const keys = tx.transaction.message.accountKeys;
  const signer = keys.find((k) => k.pubkey === opts.wallet && k.signer);
  if (!signer) return { ok: false, reason: "Transaction was not signed by this wallet." };
  const expected = callMemo(opts.date, opts.district);
  const memo = tx.transaction.message.instructions.find((ix) => ix.programId === MEMO_PROGRAM_ID);
  if (!memo) return { ok: false, reason: "No memo instruction in the transaction." };
  const text = typeof memo.parsed === "string" ? memo.parsed : memo.data ? Buffer.from(bs58.decode(memo.data)).toString("utf8") : "";
  if (text !== expected) return { ok: false, reason: `Memo does not match. Expected "${expected}".` };
  const cutoff = Date.parse(`${opts.date}T00:00:00Z`) / 1000;
  if (tx.blockTime && tx.blockTime >= cutoff) return { ok: false, reason: "Call landed after the 00:00 UTC cut-off." };
  return { ok: true };
}

/** Fallback: a free signed message carrying the same text. */
export function verifySignedMessage(opts: { signature: string; wallet: string; date: string; district: string }): VerifyResult {
  try {
    const msg = new TextEncoder().encode(callMemo(opts.date, opts.district));
    const sig = bs58.decode(opts.signature);
    const pub = bs58.decode(opts.wallet);
    return nacl.sign.detached.verify(msg, sig, pub) ? { ok: true } : { ok: false, reason: "Signature does not verify." };
  } catch {
    return { ok: false, reason: "Malformed signature." };
  }
}
