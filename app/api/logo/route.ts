// Same-origin copies of project logos for the 3D scene. WebGL needs CORS-clean images, and the
// browser's cached copies of CoinGecko logos (from plain <img> tags) are not, so the scene asks here.
// Only CoinGecko's image hosts are fetched; nothing secret is involved.
export const dynamic = "force-dynamic";

const HOSTS = new Set(["coin-images.coingecko.com", "assets.coingecko.com"]);
const TYPES = /^image\/(png|jpe?g|webp|gif)$/;
const MAX_BYTES = 2_000_000;

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("u") ?? "";
  let src: URL;
  try {
    src = new URL(raw);
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (src.protocol !== "https:" || !HOSTS.has(src.hostname)) return new Response("host not allowed", { status: 400 });
  try {
    const res = await fetch(src, { redirect: "error", signal: AbortSignal.timeout(8000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!res.ok || !TYPES.test(type)) return new Response("not an image", { status: 502 });
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return new Response("too large", { status: 502 });
    return new Response(body, {
      headers: { "content-type": type, "cache-control": "public, max-age=86400, immutable" },
    });
  } catch {
    return new Response("fetch failed", { status: 502 });
  }
}
