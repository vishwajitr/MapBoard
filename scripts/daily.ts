/**
 * Daily job (cron: `15 21 * * *` UTC = 2:45 am IST):
 *  - wipe network keys older than 2 days (privacy: they are only needed for today's caps)
 *  - expire finished plans and release unpaid billboard holds
 */
import { pool, tx } from '../lib/db';
import { expireFinished } from '../lib/placements';

async function main() {
  const wiped = await pool().query(
    `UPDATE events SET net_key = NULL WHERE net_key IS NOT NULL AND created_at < now() - interval '2 days'`,
  );
  const h = await tx(expireFinished);
  console.log(`Wiped ${wiped.rowCount} network keys; expired ${h.expired} plans; released ${h.released} unpaid holds.`);
}

main().finally(() => pool().end());
