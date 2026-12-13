import { tokenCard } from "@/lib/live/flows";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: RouteContext<"/api/token/[id]">) {
  const { id } = await ctx.params;
  if (!/^[a-z0-9-]{1,100}$/.test(id)) return json({ error: "bad id" }, { status: 400 });
  try {
    const card = await tokenCard(id);
    return card ? json(card, { maxAge: 15 }) : json({ error: "not a tracked token" }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}
