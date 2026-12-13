export function json(data: unknown, init: ResponseInit & { maxAge?: number } = {}) {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  if (init.maxAge) headers.set("cache-control", `public, max-age=${init.maxAge}, stale-while-revalidate=${init.maxAge * 4}`);
  else headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function fail(e: unknown, status = 500) {
  const message = e instanceof Error ? e.message : String(e);
  console.error("[api]", message);
  // Never echo upstream URLs: a Helius URL carries the key in its query string.
  return json({ error: message.replace(/api-key=[^&\s"]+/g, "api-key=***") }, { status });
}
