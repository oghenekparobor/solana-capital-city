import { q } from "@/lib/db";
import { activeDistricts } from "@/lib/data";
import { fail, json } from "@/lib/http";
import { callTargetDate, isAddress, verifyMemoCall, verifySignedMessage } from "@/lib/solana";

export const dynamic = "force-dynamic";

interface Body {
  wallet?: string;
  district?: string;
  date?: string;
  signature?: string;
  method?: "memo" | "message";
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { wallet = "", district = "", date = "", signature = "", method = "memo" } = body;
  if (!isAddress(wallet)) return json({ error: "Not a Solana address" }, { status: 400 });
  if (!signature || signature.length > 120) return json({ error: "Missing signature" }, { status: 400 });
  try {
    const districts: string[] = (await activeDistricts()).map((d) => d.id);
    if (!districts.includes(district)) return json({ error: "Unknown district" }, { status: 400 });
    const target = callTargetDate();
    if (date !== target) return json({ error: `Calls are open for ${target} only` }, { status: 400 });

    const used = await q(`SELECT 1 FROM calls WHERE signature = $1 AND NOT (wallet = $2 AND date = $3)`, [signature, wallet, date]);
    if (used.length) return json({ error: "Signature already used" }, { status: 409 });

    const v =
      method === "message"
        ? verifySignedMessage({ signature, wallet, date, district })
        : await verifyMemoCall({ signature, wallet, date, district });
    if (!v.ok) return json({ error: v.reason }, { status: 422 });

    // One call per wallet per day; a later call replaces the earlier one until the cut-off.
    await q(
      `INSERT INTO calls (wallet, date, district, signature, method) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (wallet, date) DO UPDATE SET district = EXCLUDED.district, signature = EXCLUDED.signature,
         method = EXCLUDED.method, created_at = now(), result = NULL`,
      [wallet, date, district, signature, method],
    );
    await q(`INSERT INTO players (wallet) VALUES ($1) ON CONFLICT (wallet) DO NOTHING`, [wallet]);
    return json({ ok: true, wallet, date, district, method });
  } catch (e) {
    return fail(e);
  }
}
