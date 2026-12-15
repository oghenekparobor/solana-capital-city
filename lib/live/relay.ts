// The real-time relay: one long-running process that holds the only upstream connection,
// stores trades, links rotations, and fans events out to browsers through Postgres NOTIFY
// (the /api/stream route LISTENs and forwards them as Server-Sent Events).
//
// Keyed (CoinGecko paid plan): WebSocket channels C1, G2, G5 and G4.
// Keyless: GeckoTerminal's REST trade endpoint, polled within its public rate limit.
import { randomUUID } from "node:crypto";
import { cg, cgMode, keyInfo } from "../coingecko/client";
import { refresh } from "../coingecko/pipeline";
import { newPools, poolTrades } from "../coingecko/onchain";
import { getMeta, pool, q, setMeta } from "../db";
import { rpc, walletHoldings } from "../solana";
import { CREDITS_PER_MESSAGE, dailyAllowance, streamStep, type StreamStep } from "./budget";
import { LIVE_CHANNEL } from "./channel";
import { holdLease, releaseLease } from "./lease";
import { batchTrades, RotationLinker, rotationFromTransfers, type Rotation, type Side, type Trade } from "./logic";

const log = (...a: unknown[]) => console.log(`[relay ${new Date().toISOString().slice(11, 19)}]`, ...a);

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** Trades older than this when first seen are stored but not animated. */
const LIVE_AGE_MS = 4 * 60_000;

interface Tok {
  coinId: string;
  symbol: string;
  district: string;
  mint: string | null;
  pool: string | null;
  landmark: boolean;
  rank: number;
  price: number;
}

export async function notify(event: Record<string, unknown>) {
  // NOTIFY payloads are capped at 8000 bytes: split arrays when needed.
  const s = JSON.stringify(event);
  if (s.length < 7500 || !Array.isArray(event.d)) {
    await q(`SELECT pg_notify($1, $2)`, [LIVE_CHANNEL, s]);
    return;
  }
  const d = event.d as unknown[];
  const half = Math.ceil(d.length / 2);
  await notify({ ...event, d: d.slice(0, half) });
  await notify({ ...event, d: d.slice(half) });
}

export class Relay {
  tokens: Tok[] = [];
  byPool = new Map<string, Tok>();
  byMint = new Map<string, Tok>();
  byCoin = new Map<string, Tok>();
  linker = new RotationLinker();
  liveQueue: Trade[] = [];
  homes = new Map<string, { district: string; at: number }>();
  homeQueue: string[] = [];
  heliusQueue: { tx: string; usd: number }[] = [];
  recent: Trade[] = []; // last hour, for pulses in poll mode
  mode: "ws" | "poll" = "poll";
  wsMessages = 0;
  wsDay = "";
  stepDown: StreamStep = 0;
  dailyBudget = Number(process.env.STREAM_DAILY_CREDITS) || Infinity;
  stopped = false;
  private ws: WebSocket | null = null;
  /** Watchdog clocks: last stream message of any kind, last trade, and reconnects since a trade. */
  private lastMessageAt = Date.now();
  private lastTradeAt = Date.now();
  /** Real times of the last message and trade; the watchdog resets its own clocks above. */
  private streamAt = Date.now();
  private tradeAt = 0;
  private silentReconnects = 0;
  /** Applies the current credit step to the open socket's subscriptions. */
  private applyStep: (() => void) | null = null;
  private readonly startedAt = Date.now();
  private readonly owner = process.env.RELAY_ID ?? randomUUID();
  private timers: NodeJS.Timeout[] = [];

  async load() {
    const rows = await q<{ coin_id: string; symbol: string; district: string; solana_mint: string | null; pool_address: string | null; tier: string; price: number | null }>(
      `SELECT t.coin_id, t.symbol, t.district, t.solana_mint, t.pool_address, t.tier,
              (SELECT price FROM snapshots s WHERE s.coin_id = t.coin_id AND s.price > 0 ORDER BY ts DESC LIMIT 1) AS price
         FROM tokens t ORDER BY district, rank_in_district`,
    );
    const rankIn = new Map<string, number>();
    this.tokens = rows.map((r) => {
      const rank = rankIn.get(r.district) ?? 0;
      rankIn.set(r.district, rank + 1);
      return { coinId: r.coin_id, symbol: r.symbol, district: r.district, mint: r.solana_mint, pool: r.pool_address, landmark: r.tier === "landmark", rank, price: Number(r.price ?? 0) };
    });
    this.byPool = new Map(this.tokens.filter((t) => t.pool).map((t) => [t.pool!, t]));
    this.byMint = new Map(this.tokens.filter((t) => t.mint).map((t) => [t.mint!, t]));
    this.byCoin = new Map(this.tokens.map((t) => [t.coinId, t]));
    const cached = await q<{ wallet: string; district: string; updated_at: Date }>(
      `SELECT wallet, district, updated_at FROM wallet_home WHERE updated_at > now() - interval '1 hour'`,
    );
    for (const c of cached) this.homes.set(c.wallet, { district: c.district, at: new Date(c.updated_at).getTime() });
  }

  async start() {
    for (let waiting = false; !(await holdLease(this.owner)); waiting = true) {
      if (this.stopped) return;
      if (!waiting) log("another relay is running; standing by to take over if it stops");
      await new Promise((r) => setTimeout(r, 15_000));
    }
    if (this.stopped) return releaseLease(this.owner);
    this.every(15_000, () => this.heartbeat(), true);
    await this.load();
    const pools = this.tokens.filter((t) => t.pool).length;
    if (!pools) throw new Error("No landmark pools. Run `npm run pools` (part of `npm run setup`) first.");
    this.mode = cgMode() === "pro" && process.env.RELAY_MODE !== "poll" ? "ws" : "poll";
    log(`starting in ${this.mode} mode with ${pools} pools`);
    await setMeta("relay_mode", this.mode);

    if (this.mode === "ws") {
      await this.restoreUsage();
      await this.readBudget();
      this.connect();
      this.every(30_000, () => this.updateStep());
      this.every(60 * 60_000, () => this.readBudget());
      this.every(60_000, () => this.watchdog());
    } else {
      void this.pollLoop();
      this.every(5 * 60_000, () => this.refreshMarkets(), true);
    }
    this.every(2000, () => this.flushLive());
    this.every(10_000, () => this.emitPulses());
    this.every(5 * 60_000, () => this.gates(), true);
    this.every(10 * 60_000, () => this.cityExtras(), true);
    this.every(5 * 60_000, () => this.launchCounter(), true);
    this.every(process.env.HELIUS_API_KEY ? 1500 : 4000, () => this.resolveHome());
    this.every(1000, () => this.parseWithHelius());
    this.every(60_000, () => this.linker.prune(Date.now()));
  }

  async stop() {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    this.ws?.close();
    if (this.mode === "ws" && this.wsDay) await this.saveUsage();
    await releaseLease(this.owner);
  }

  /** Every 15 s: renew the lease, report state for /api/relay/ensure, and obey its restart requests. */
  private async heartbeat() {
    if (!(await holdLease(this.owner))) {
      log("another relay took over; exiting");
      process.exit(1);
    }
    const iso = (ms: number) => new Date(ms).toISOString();
    await setMeta("relay_heartbeat", iso(Date.now()));
    const ws = this.mode === "ws";
    await setMeta("relay_state", JSON.stringify({ lastMessageAt: ws ? iso(this.streamAt) : null, lastTradeAt: this.tradeAt ? iso(this.tradeAt) : null, step: this.stepDown }));
    const asked = await getMeta("relay_restart");
    if (asked && Date.parse(asked) > this.startedAt) {
      log("restart requested; exiting for a clean restart");
      process.exit(1);
    }
  }

  private every(ms: number, fn: () => unknown, now = false) {
    const run = async () => {
      try {
        await fn();
      } catch (e) {
        log(`task failed: ${(e as Error).message}`);
      }
    };
    if (now) void run();
    this.timers.push(setInterval(run, ms));
  }

  // ---------- ingest ----------

  /** Store trades, link rotations, queue fresh ones for animation. */
  async ingest(trades: Trade[]) {
    if (!trades.length) return;
    trades.sort((a, b) => a.ts - b.ts);
    const values: unknown[] = [];
    const tuples = trades.map((t, i) => {
      values.push(t.id, new Date(t.ts).toISOString(), t.coinId, t.district, t.pool, t.wallet, t.side, t.usd, t.tx);
      const b = i * 9;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9})`;
    });
    const inserted = new Set(
      (
        await q<{ id: string }>(
          `INSERT INTO trades (id, ts, coin_id, district, pool, wallet, side, usd, tx) VALUES ${tuples.join(",")}
           ON CONFLICT (id) DO NOTHING RETURNING id`,
          values,
        )
      ).map((r) => r.id),
    );
    const fresh = trades.filter((t) => inserted.has(t.id));
    const rots: Rotation[] = [];
    const now = Date.now();
    for (const t of fresh) {
      const r = this.linker.add(t);
      if (r) rots.push(r);
      if (now - t.ts < 60 * 60_000) this.recent.push(t);
      if (now - t.ts < LIVE_AGE_MS) this.liveQueue.push(t);
      if (t.wallet && !this.homes.has(t.wallet) && t.usd >= 250 && this.homeQueue.length < 200) this.homeQueue.push(t.wallet);
      if (process.env.HELIUS_API_KEY && t.usd >= 500 && this.heliusQueue.length < 500) this.heliusQueue.push({ tx: t.tx, usd: t.usd });
    }
    this.recent = this.recent.filter((t) => now - t.ts < 60 * 60_000);
    await this.storeRotations(rots, now);
  }

  async storeRotations(rots: Rotation[], now = Date.now()) {
    if (!rots.length) return;
    for (const r of rots) {
      await q(
        `INSERT INTO rotations (id, ts, wallet, from_coin, to_coin, from_district, to_district, usd, method)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [r.id, new Date(r.ts).toISOString(), r.wallet, r.fromCoin, r.toCoin, r.fromDistrict, r.toDistrict, r.usd, r.method],
      );
    }
    const live = rots.filter((r) => now - r.ts < LIVE_AGE_MS);
    if (live.length) {
      await notify({
        type: "rotation",
        d: live.map((r) => ({ wallet: r.wallet, from: r.fromCoin, to: r.toCoin, fromD: r.fromDistrict, toD: r.toDistrict, usd: Math.round(r.usd), ts: r.ts, method: r.method, home: this.homes.get(r.wallet)?.district ?? r.fromDistrict })),
      });
    }
  }

  /** Every 2 s: batch queued trades (same pool and side within 2 s) and send them as movers. */
  async flushLive() {
    if (!this.liveQueue.length) return;
    const batch = batchTrades(this.liveQueue.splice(0));
    await notify({
      type: "trade",
      mode: this.mode,
      d: batch.map((b) => ({
        coin: b.coinId,
        d: b.district,
        side: b.side,
        usd: Math.round(b.usd * 100) / 100,
        n: b.count,
        wallet: b.wallet,
        home: (b.wallet && this.homes.get(b.wallet)?.district) || b.district,
        tx: b.tx,
        ts: b.ts,
      })),
    });
  }

  // ---------- keyless: GeckoTerminal polling ----------

  private async pollLoop() {
    const pools = this.tokens.filter((t) => t.landmark && t.pool);
    const due = new Map(pools.map((t, i) => [t.pool!, Date.now() + i * 50]));
    const seen = new Map<string, number>(); // pool -> newest trade ms
    while (!this.stopped) {
      const [poolAddr, at] = [...due.entries()].sort((a, b) => a[1] - b[1])[0];
      const wait = at - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, 5000)));
      if (at > Date.now()) continue;
      const tok = this.byPool.get(poolAddr)!;
      try {
        const raw = await poolTrades(poolAddr);
        const newest = seen.get(poolAddr) ?? 0;
        const trades: Trade[] = raw
          .map((r) => ({
            id: r.id,
            ts: Date.parse(r.attributes.block_timestamp),
            coinId: tok.coinId,
            district: tok.district,
            pool: poolAddr,
            wallet: r.attributes.tx_from_address,
            side: r.attributes.kind as Side,
            usd: Number(r.attributes.volume_in_usd),
            tx: r.attributes.tx_hash,
          }))
          .filter((t) => t.ts >= newest - 60_000 && t.usd > 0.5 && (t.side === "buy" || t.side === "sell"));
        await this.ingest(trades);
        if (raw.length) seen.set(poolAddr, Math.max(newest, ...trades.map((t) => t.ts)));
        // Busy pools are polled sooner: aim to come back before 300 trades scroll past.
        const span = raw.length > 1 ? Date.parse(raw[0].attributes.block_timestamp) - Date.parse(raw[raw.length - 1].attributes.block_timestamp) : Infinity;
        const interval = Math.max(45_000, Math.min(10 * 60_000, Number.isFinite(span) ? span * 0.6 : 10 * 60_000));
        due.set(poolAddr, Date.now() + interval);
      } catch (e) {
        log(`poll ${tok.coinId}: ${(e as Error).message}`);
        due.set(poolAddr, Date.now() + 5 * 60_000);
      }
    }
  }

  private async refreshMarkets() {
    await refresh(() => {});
    await this.load();
    await notify({ type: "refresh" });
  }

  // ---------- keyed: CoinGecko WebSocket ----------

  private connect(attempt = 0) {
    const key = process.env.COINGECKO_API_KEY!.trim();
    const ws = new WebSocket(`wss://stream.coingecko.com/v1?x_cg_pro_api_key=${encodeURIComponent(key)}`);
    this.ws = ws;
    const send = (o: unknown) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o));
    const ident = (channel: string) => JSON.stringify({ channel });
    const message = (channel: string, data: Record<string, unknown>) => send({ command: "message", identifier: ident(channel), data: JSON.stringify(data) });
    const landmarkPools = this.tokens.filter((t) => t.landmark && t.pool);
    const channels = () =>
      this.stepDown >= 3 ? [] : this.stepDown >= 1 ? ["OnchainTrade", "OnchainNewToken"] : ["OnchainTrade", "OnchainNewToken", "CGSimplePrice", "OnchainPoolStats"];
    const tradePools = () =>
      this.stepDown >= 3 ? [] : this.stepDown === 2 ? landmarkPools.filter((t) => t.rank < 3) : landmarkPools;
    let subscribed = new Set<string>();
    let open = new Set<string>(); // channels subscribed on this socket
    // Follow the credit step both ways: drop channels and pools as the day's budget runs low,
    // and add them back when it resets at midnight UTC.
    const applyStep = () => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      const want = new Set(channels());
      for (const ch of open) if (!want.has(ch)) send({ command: "unsubscribe", identifier: ident(ch) });
      for (const ch of want) if (!open.has(ch)) send({ command: "subscribe", identifier: ident(ch) });
      const tradesKept = open.has("OnchainTrade") && want.has("OnchainTrade");
      open = want;
      const pools = new Set(tradePools().map((t) => t.pool!));
      if (tradesKept) {
        const drop = [...subscribed].filter((p) => !pools.has(p));
        const add = [...pools].filter((p) => !subscribed.has(p));
        if (drop.length) message("OnchainTrade", { "network_id:pool_addresses": drop.map((p) => `solana:${p}`), action: "unset_pools" });
        if (add.length) message("OnchainTrade", { "network_id:pool_addresses": [...pools].map((p) => `solana:${p}`), action: "set_pools" });
      }
      subscribed = pools;
    };
    this.applyStep = applyStep;

    ws.addEventListener("open", () => {
      log("websocket open");
      attempt = 0;
      applyStep();
    });
    ws.addEventListener("message", (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === "confirm_subscription") {
        const ch = JSON.parse(String(msg.identifier)).channel as string;
        if (ch === "CGSimplePrice") message(ch, { coin_id: this.tokens.filter((t) => t.landmark).map((t) => t.coinId), vs_currencies: ["usd"], action: "set_tokens" });
        if (ch === "OnchainPoolStats") message(ch, { "network_id:pool_addresses": landmarkPools.map((t) => `solana:${t.pool}`), action: "set_pools" });
        if (ch === "OnchainTrade") {
          subscribed = new Set(tradePools().map((t) => t.pool!));
          message(ch, { "network_id:pool_addresses": [...subscribed].map((p) => `solana:${p}`), action: "set_pools" });
        }
        if (ch === "OnchainNewToken") message(ch, { network_ids: ["solana"], event_types: ["launchpad_graduated"], action: "set_filter" });
        return;
      }
      if (msg.type === "welcome" || msg.type === "ping" || msg.code) return;
      const m = (msg.message ?? msg) as Record<string, unknown>;
      this.lastMessageAt = this.streamAt = Date.now();
      if (m.c === "G2") {
        this.lastTradeAt = this.tradeAt = Date.now();
        this.silentReconnects = 0;
      }
      this.countMessage();
      void this.onStream(m).catch((e) => log(`stream message: ${(e as Error).message}`));
    });
    const retry = () => {
      if (this.stopped || this.ws !== ws) return;
      this.ws = null;
      const delay = Math.min(60_000, 1000 * 2 ** attempt);
      log(`websocket closed; reconnecting in ${delay / 1000}s`);
      void notify({ type: "status", live: false });
      setTimeout(() => this.connect(attempt + 1), delay);
    };
    ws.addEventListener("close", retry);
    // Close once on error. Undici can fire "error" again from inside close() on a failed
    // connection, so guard against re-entry (that recursion crashed the relay).
    let closing = false;
    ws.addEventListener("error", () => {
      if (closing) return;
      closing = true;
      try {
        if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close();
      } catch {
        /* already closing */
      }
      retry();
    });
  }

  /**
   * Self-healing for the WebSocket feed. A socket can stay open while delivering nothing
   * (a dropped subscription, a stalled upstream), and the heartbeat alone would still say "live".
   * Reconnect when the stream goes quiet, or when trades stop while the credit budget allows them;
   * if reconnecting doesn't bring trades back, exit so the process supervisor restarts the relay.
   */
  private watchdog() {
    if (this.stopped || this.mode !== "ws") return;
    const now = Date.now();
    if (this.stepDown >= 3) {
      // Nothing is subscribed, so silence is expected: give the stream a full window when it resumes.
      this.lastMessageAt = this.lastTradeAt = this.streamAt = now;
      return;
    }
    const quietFor = (now - this.lastMessageAt) / 60_000;
    const noTradesFor = (now - this.lastTradeAt) / 60_000;
    let reason = "";
    if (quietFor >= 3) reason = `no stream messages for ${quietFor.toFixed(0)} min`;
    else if (noTradesFor >= 10) reason = `no trades for ${noTradesFor.toFixed(0)} min`;
    if (!reason) return;
    this.silentReconnects++;
    if (this.silentReconnects > 3) {
      log(`watchdog: ${reason} after ${this.silentReconnects - 1} reconnects; exiting for a clean restart`);
      process.exit(1);
    }
    log(`watchdog: ${reason}; reconnecting (${this.silentReconnects}/3)`);
    // Give the fresh connection a full window before judging it again.
    this.lastMessageAt = now;
    this.lastTradeAt = now;
    // With no socket, a reconnect is already scheduled; otherwise closing triggers one,
    // and the fresh socket resubscribes every channel.
    try {
      this.ws?.close();
    } catch {
      /* already closing */
    }
  }

  private async onStream(m: Record<string, unknown>) {
    switch (m.c) {
      case "G2": {
        const tok = this.byPool.get(String(m.pa));
        if (!tok || (m.ty !== "b" && m.ty !== "s")) return;
        const usd = Number(m.vo ?? 0);
        if (!(usd > 0)) return;
        await this.ingest([
          { id: `${m.tx}:${m.pa}:${m.ty}:${usd}`, ts: Number(m.t) || Date.now(), coinId: tok.coinId, district: tok.district, pool: tok.pool!, wallet: (m.txf as string) ?? null, side: m.ty === "b" ? "buy" : "sell", usd, tx: String(m.tx) },
        ]);
        return;
      }
      case "G5": {
        const tok = this.byPool.get(String(m.pa));
        if (!tok) return;
        const w = (k: string) => (m[k] ?? {}) as { bvo?: number; svo?: number };
        this.pulses.set(tok.coinId, { m5: [Number(w("m5").bvo ?? 0), Number(w("m5").svo ?? 0)], h1: [Number(w("h1").bvo ?? 0), Number(w("h1").svo ?? 0)] });
        return;
      }
      case "C1": {
        const tok = this.byCoin.get(String(m.i));
        if (!tok || !(Number(m.p) > 0)) return;
        tok.price = Number(m.p);
        this.prices.set(tok.coinId, { p: Number(m.p), m: Number(m.m ?? 0), pp: Number(m.pp ?? 0), v: Number(m.v ?? 0) });
        return;
      }
      case "G4": {
        if (m.ty !== "launchpad_graduated") return;
        await notify({ type: "graduated", d: { name: m.tn ?? null, symbol: m.tsy ?? null, token: m.ta ?? null, ts: Date.now() } });
        await bumpMeta("graduations_today", 1);
        return;
      }
    }
  }

  private pulses = new Map<string, { m5: [number, number]; h1: [number, number] }>();
  private prices = new Map<string, { p: number; m: number; pp: number; v: number }>();
  private lastPriceWrite = 0;

  /** Every 10 s: building pulses (5-minute net buying) and, in WebSocket mode, live prices. */
  private async emitPulses() {
    const now = Date.now();
    const extras = this.mode === "ws" && this.stepDown === 0;
    if (!extras) {
      // No pool-stats channel: work the pulses out from the trades themselves.
      this.recent = this.recent.filter((t) => now - t.ts < 60 * 60_000);
      this.pulses.clear();
      for (const t of this.recent) {
        const p = this.pulses.get(t.coinId) ?? { m5: [0, 0], h1: [0, 0] };
        const i = t.side === "buy" ? 0 : 1;
        p.h1[i] += t.usd;
        if (now - t.ts < 5 * 60_000) p.m5[i] += t.usd;
        this.pulses.set(t.coinId, p);
      }
    }
    const d = Object.fromEntries([...this.pulses].map(([k, v]) => [k, [Math.round(v.m5[0] - v.m5[1]), Math.round(v.h1[0] - v.h1[1])]]));
    await setMeta("pulses", JSON.stringify({ at: now, d }));
    await notify({ type: "pulse", d });
    if (this.mode === "ws" && !extras) await this.emitStoredPrices(now);
    if (extras && this.prices.size) {
      await notify({ type: "price", d: Object.fromEntries([...this.prices].map(([k, v]) => [k, [v.p, v.m, v.pp]])) });
      // Store a minute snapshot from the stream so shares tick between REST refreshes.
      if (now - this.lastPriceWrite > 60_000) {
        this.lastPriceWrite = now;
        const ts = new Date(Math.floor(now / 60000) * 60000).toISOString();
        for (const [coin, v] of this.prices) {
          if (!(v.m > 0)) continue;
          await q(
            `INSERT INTO snapshots (coin_id, ts, market_cap, volume, price, change_24h, source) VALUES ($1,$2,$3,$4,$5,$6,'stream')
             ON CONFLICT (coin_id, ts) DO NOTHING`,
            [coin, ts, v.m, v.v, v.p, v.pp],
          );
        }
      }
    }
  }

  /** With the price channel off, send the worker's latest REST prices once a minute so browsers don't freeze on old ones. */
  private async emitStoredPrices(now: number) {
    this.prices.clear();
    if (now - this.lastPriceWrite < 60_000) return;
    this.lastPriceWrite = now;
    const rows = await q<{ coin_id: string; price: number; market_cap: number | null; change_24h: number | null }>(
      `SELECT DISTINCT ON (coin_id) coin_id, price, market_cap, change_24h FROM snapshots
        WHERE coin_id = ANY($1) AND price > 0 AND ts > now() - interval '1 day' ORDER BY coin_id, ts DESC`,
      [this.tokens.filter((t) => t.landmark).map((t) => t.coinId)],
    );
    if (rows.length) await notify({ type: "price", d: Object.fromEntries(rows.map((r) => [r.coin_id, [Number(r.price), Number(r.market_cap ?? 0), Number(r.change_24h ?? 0)]])) });
  }

  // ---------- credits ----------

  /** Carry on from today's recorded usage, so a restart can't spend the day's budget again. */
  private async restoreUsage() {
    this.wsDay = new Date().toISOString().slice(0, 10);
    const u = JSON.parse((await getMeta("stream_usage")) ?? "{}") as { day?: string; messages?: number };
    if (u.day === this.wsDay) this.wsMessages = u.messages ?? 0;
  }

  private saveUsage() {
    return setMeta("stream_usage", JSON.stringify({ day: this.wsDay, messages: this.wsMessages, credits: this.wsMessages * CREDITS_PER_MESSAGE, stepDown: this.stepDown }));
  }

  private async readBudget() {
    try {
      const k = (await keyInfo()) as { current_remaining_monthly_calls?: number; monthly_call_credit?: number };
      const remaining = Number(k.current_remaining_monthly_calls ?? 0);
      const fixed = Number(process.env.STREAM_DAILY_CREDITS);
      this.dailyBudget = fixed > 0 ? fixed : dailyAllowance(remaining, this.wsMessages * CREDITS_PER_MESSAGE, new Date());
      this.updateStep();
      await setMeta("credit_budget", JSON.stringify({ remaining, monthly: k.monthly_call_credit ?? null, dailyBudget: Math.round(this.dailyBudget) }));
      log(`credits: ${remaining} remaining this month; daily stream budget ${Math.round(this.dailyBudget)}`);
    } catch (e) {
      log(`could not read /key: ${(e as Error).message}`);
    }
  }

  private countMessage() {
    this.wsMessages++;
    this.updateStep();
    if (this.wsMessages % 500 === 0) void this.saveUsage().catch((e) => log(`save usage: ${(e as Error).message}`));
  }

  /** Also runs on a timer: with the stream off no message arrives to notice the new day. */
  private updateStep() {
    const day = new Date().toISOString().slice(0, 10);
    if (day !== this.wsDay) {
      this.wsDay = day;
      this.wsMessages = 0;
    }
    const step = streamStep(this.wsMessages * CREDITS_PER_MESSAGE, this.dailyBudget);
    if (step === this.stepDown) return;
    this.stepDown = step;
    log(`credit step ${step}: ${["full stream", "trades only", "trades on the top pools only", "stream paused until midnight UTC"][step]}`);
    this.applyStep?.();
  }

  // ---------- Helius ----------

  /** Parse up to 100 trade transactions a second; a sell of one district's token for another's is a rotation. */
  private async parseWithHelius() {
    const key = process.env.HELIUS_API_KEY?.trim();
    if (!key || !this.heliusQueue.length) return;
    const batch = [...new Set(this.heliusQueue.splice(0, 100).map((x) => x.tx))];
    const res = await fetch(`https://mainnet.helius-rpc.com/v0/transactions?api-key=${key}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ transactions: batch }),
    });
    if (!res.ok) throw new Error(`Helius parse HTTP ${res.status}`);
    const txs = (await res.json()) as Parameters<typeof rotationFromTransfers>[0][];
    const priced = new Map([...this.byMint].map(([m, t]) => [m, { coinId: t.coinId, district: t.district, price: t.price }]));
    const rots = txs.map((tx) => rotationFromTransfers(tx, priced)).filter((r): r is Rotation => !!r);
    await this.storeRotations(rots);
  }

  /** Home district of a trading wallet: where most of its tracked-token value sits. Cached an hour. */
  private async resolveHome() {
    const wallet = this.homeQueue.shift();
    if (!wallet || this.homes.has(wallet)) return;
    let district: string | null = null;
    let method = "holdings";
    try {
      const holdings = await walletHoldings(wallet);
      const value = new Map<string, number>();
      for (const h of holdings) {
        const t = this.byMint.get(h.mint);
        if (t?.price) value.set(t.district, (value.get(t.district) ?? 0) + h.amount * t.price);
      }
      district = [...value.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    } catch {
      method = "traded";
    }
    if (!district) {
      // No tracked holdings left (or the RPC refused): the district it trades most.
      const rows = await q<{ district: string }>(
        `SELECT district FROM trades WHERE wallet = $1 GROUP BY district ORDER BY sum(usd) DESC LIMIT 1`,
        [wallet],
      );
      district = rows[0]?.district ?? null;
      method = "traded";
    }
    if (!district) return;
    this.homes.set(wallet, { district, at: Date.now() });
    await q(
      `INSERT INTO wallet_home (wallet, district, method, updated_at) VALUES ($1,$2,$3, now())
       ON CONFLICT (wallet) DO UPDATE SET district = EXCLUDED.district, method = EXCLUDED.method, updated_at = now()`,
      [wallet, district, method],
    );
    for (const [w, h] of this.homes) if (Date.now() - h.at > 60 * 60_000) this.homes.delete(w);
  }

  // ---------- city gates, trending, weather, launches ----------

  /** Stablecoin supply on Solana: rising means money entering the city. */
  private async gates() {
    const supply = async (mint: string) => {
      const r = await rpc<{ value: { uiAmount: number | null } }>("getTokenSupply", [mint]);
      return Number(r.value.uiAmount ?? 0);
    };
    const [usdc, usdt] = [await supply(USDC_MINT), await supply(USDT_MINT)];
    const ts = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
    await q(`INSERT INTO gate_snapshots (ts, usdc, usdt) VALUES ($1,$2,$3) ON CONFLICT (ts) DO NOTHING`, [ts, usdc, usdt]);
    await notify({ type: "gates" });
  }

  /** Trending coins (spotlights) and global market change (sky). */
  private async cityExtras() {
    const tr = await cg<{ coins: { item: { id: string } }[] }>("/search/trending");
    await setMeta("trending", JSON.stringify({ at: Date.now(), ids: tr.coins.map((c) => c.item.id) }));
    const g = await cg<{ data: { market_cap_change_percentage_24h_usd: number } }>("/global");
    await setMeta("global", JSON.stringify({ at: Date.now(), change24h: g.data.market_cap_change_percentage_24h_usd }));
  }

  /** Launches are too many to draw: estimate new Solana pools per hour from the newest page. */
  private async launchCounter() {
    const pools = await newPools();
    const times = pools.map((p) => Date.parse(p.attributes.pool_created_at)).filter(Number.isFinite).sort((a, b) => a - b);
    if (times.length < 2) return;
    const spanH = Math.max(1 / 60, (times[times.length - 1] - times[0]) / 3_600_000);
    await setMeta("launches", JSON.stringify({ at: Date.now(), perHour: Math.round((times.length - 1) / spanH) }));
  }
}

async function bumpMeta(key: string, by: number) {
  const day = new Date().toISOString().slice(0, 10);
  const cur = JSON.parse((await getMeta(key)) ?? "{}") as { day?: string; n?: number };
  await setMeta(key, JSON.stringify({ day, n: cur.day === day ? (cur.n ?? 0) + by : by }));
}

export async function closeRelayDb() {
  await pool().end();
}
