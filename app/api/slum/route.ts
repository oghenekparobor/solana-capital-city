import { slumPayload } from "@/lib/slum";
import { fail, json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json(await slumPayload(), { maxAge: 60 });
  } catch (e) {
    return fail(e);
  }
}
