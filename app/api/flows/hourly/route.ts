import { hourly } from "@/lib/live/flows";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json(await hourly(), { maxAge: 30 });
  } catch (e) {
    return fail(e);
  }
}
