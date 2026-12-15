// Only one relay may stream at a time: a second one would spend the CoinGecko credits twice.
// The running relay renews a lease in the meta table; any other waits until it goes stale.
// Ages use the database clock, so hosts with skewed clocks still agree.
import { q } from "../db";

const KEY = "relay_lease";
const STALE_SECONDS = 60;

/** Take or renew the lease. False when another relay holds it. */
export async function holdLease(owner: string): Promise<boolean> {
  const rows = await q(
    `INSERT INTO meta (key, value) VALUES ($1, jsonb_build_object('owner', $2::text, 'at', extract(epoch FROM now()))::text)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
       WHERE meta.value::jsonb->>'owner' = $2::text
          OR (meta.value::jsonb->>'at')::float8 < extract(epoch FROM now()) - $3::float8
     RETURNING key`,
    [KEY, owner, STALE_SECONDS],
  );
  return rows.length > 0;
}

export async function releaseLease(owner: string) {
  await q(`DELETE FROM meta WHERE key = $1 AND value::jsonb->>'owner' = $2::text`, [KEY, owner]);
}
