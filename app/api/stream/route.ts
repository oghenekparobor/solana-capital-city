// Server-Sent Events: trades, rotations, pulses and prices pushed by the relay.
import { subscribe } from "@/lib/live/hub";
import { relayStatus } from "@/lib/live/flows";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const enc = new TextEncoder();
  let unsub: (() => void) | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  const close = () => {
    unsub?.();
    if (beat) clearInterval(beat);
  };
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => {
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          close();
        }
      };
      send(`retry: 5000\ndata: ${JSON.stringify({ type: "status", ...(await relayStatus()) })}\n\n`);
      try {
        unsub = await subscribe((payload) => send(`data: ${payload}\n\n`));
      } catch {
        send(`data: ${JSON.stringify({ type: "status", live: false })}\n\n`);
      }
      beat = setInterval(async () => send(`data: ${JSON.stringify({ type: "status", ...(await relayStatus()) })}\n\n`), 20_000);
      req.signal.addEventListener("abort", () => {
        close();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel: close,
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
