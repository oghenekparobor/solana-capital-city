import { cityState } from "@/lib/data";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json(await cityState(), { maxAge: 60 });
  } catch (e) {
    return fail(e);
  }
}
