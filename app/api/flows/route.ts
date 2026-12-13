import { flows, type FlowWindow } from "@/lib/live/flows";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const w = new URL(req.url).searchParams.get("window") ?? "now";
  if (!["now", "day", "week"].includes(w)) return json({ error: "window must be now, day or week" }, { status: 400 });
  try {
    return json(await flows(w as FlowWindow), { maxAge: 10 });
  } catch (e) {
    return fail(e);
  }
}
