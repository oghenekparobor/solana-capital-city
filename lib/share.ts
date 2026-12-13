// Share card PNGs and the timelapse clip, all drawn in the browser.

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const SITE_LABEL = SITE_URL.replace(/^https?:\/\//, "");

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, W: number, H: number) {
  const s = Math.max(W / src.width, H / src.height);
  const w = src.width * s;
  const h = src.height * s;
  ctx.drawImage(src, (W - w) / 2, (H - h) / 2, w, h);
}

function brand(ctx: CanvasRenderingContext2D, W: number, H: number, scale = 1) {
  ctx.fillStyle = "rgba(15,23,42,0.82)";
  ctx.fillRect(0, H - 56 * scale, W, 56 * scale);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${22 * scale}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText("Capital City · Watch Solana's capital move", 32 * scale, H - 28 * scale);
  ctx.font = `500 ${16 * scale}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = "right";
  ctx.fillStyle = "#cbd5e1";
  ctx.fillText(`${SITE_LABEL} · Data provided by CoinGecko`, W - 32 * scale, H - 28 * scale);
  ctx.textAlign = "left";
}

function headlineBlock(ctx: CanvasRenderingContext2D, W: number, headline: string, sub: string, scale = 1) {
  const grad = ctx.createLinearGradient(0, 0, 0, 220 * scale);
  grad.addColorStop(0, "rgba(15,23,42,0.92)");
  grad.addColorStop(1, "rgba(15,23,42,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, 220 * scale);
  ctx.textBaseline = "top";
  ctx.fillStyle = "#94a3b8";
  ctx.font = `600 ${16 * scale}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(sub.toUpperCase(), 32 * scale, 26 * scale);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${40 * scale}px ui-sans-serif, system-ui, sans-serif`;
  wrap(ctx, headline, W - 64 * scale).slice(0, 2).forEach((l, i) => ctx.fillText(l, 32 * scale, (54 + i * 46) * scale));
}

export function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not export image"))), "image/png"));
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** 1200 x 630 PNG of the city with the day's headline. */
export async function cityCard(city: HTMLCanvasElement, headline: string, sub: string): Promise<Blob> {
  const W = 1200, H = 630;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#cfe6f5";
  ctx.fillRect(0, 0, W, H);
  drawCover(ctx, city, W, H);
  headlineBlock(ctx, W, headline, sub);
  brand(ctx, W, H);
  return toBlob(c);
}

export interface CardSplit {
  name: string;
  tint: string;
  pct: number;
}

/** 1200 x 630 PNG of a wallet's residency. */
export async function residencyCard(opts: { label: string; wallet: string; split: CardSplit[]; outskirts: string; city?: HTMLCanvasElement }): Promise<Blob> {
  const W = 1200, H = 630;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, W, H);
  if (opts.city) {
    ctx.globalAlpha = 0.35;
    drawCover(ctx, opts.city, W, H);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = "rgba(15,23,42,0.7)";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 18px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`RESIDENCY CARD · ${opts.wallet}`, 48, 44);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 52px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(opts.label, 48, 78);

  const top = 180, rowH = 56, barX = 300, barW = 720;
  opts.split.forEach((s, i) => {
    const y = top + i * rowH;
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 24px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(s.name, 48, y + 8);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(barX, y + 6, barW, 30);
    ctx.fillStyle = s.tint;
    ctx.fillRect(barX, y + 6, Math.max(2, (barW * s.pct) / 100), 30);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 22px ui-monospace, monospace";
    ctx.fillText(`${s.pct.toFixed(0)}%`, barX + barW + 20, y + 10);
  });
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 20px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(opts.outskirts, 48, top + opts.split.length * rowH + 6);
  brand(ctx, W, H);
  return toBlob(c);
}

/** Record the canvas (plus an overlay) to a WebM/MP4 clip. */
export function startClipRecorder(src: HTMLCanvasElement, overlay: () => { headline: string; sub: string }) {
  const W = 1280, H = 720;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  let raf = 0;
  const draw = () => {
    ctx.fillStyle = "#cfe6f5";
    ctx.fillRect(0, 0, W, H);
    drawCover(ctx, src, W, H);
    const o = overlay();
    headlineBlock(ctx, W, o.headline, o.sub, 0.95);
    brand(ctx, W, H, 1);
    raf = requestAnimationFrame(draw);
  };
  draw();
  const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  const mimeType = types.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
  if (!mimeType) throw new Error("This browser cannot record video");
  const stream = c.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(250);
  return {
    ext: mimeType.includes("mp4") ? "mp4" : "webm",
    stop(): Promise<Blob> {
      return new Promise((res) => {
        rec.onstop = () => {
          cancelAnimationFrame(raf);
          stream.getTracks().forEach((t) => t.stop());
          res(new Blob(chunks, { type: mimeType.split(";")[0] }));
        };
        rec.stop();
      });
    },
  };
}
