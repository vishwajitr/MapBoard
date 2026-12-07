import type { PoolClient } from 'pg';

/**
 * Activate every pending placement of a listing that can go live now:
 * the listing is approved and the placement is free or paid. The run starts
 * at activation, so a shop never loses days waiting for review.
 */
export async function activateReady(c: PoolClient, listingId: string): Promise<number> {
  const res = await c.query(
    `UPDATE placements p
        SET status = 'active', starts_at = now(), ends_at = now() + make_interval(days => p.duration_days)
       FROM listings l
      WHERE p.listing_id = l.id AND l.id = $1 AND l.status = 'approved'
        AND p.status = 'pending' AND (p.price_inr = 0 OR p.paid_at IS NOT NULL)`,
    [listingId],
  );
  return res.rowCount ?? 0;
}

/**
 * Housekeeping, safe to run often: expire finished placements and release
 * billboard slots held by bookings left unpaid for a week.
 */
export async function expireFinished(c: PoolClient): Promise<{ expired: number; released: number }> {
  const expired = await c.query(`UPDATE placements SET status = 'expired' WHERE status = 'active' AND ends_at <= now()`);
  const released = await c.query(
    `UPDATE placements SET status = 'cancelled'
      WHERE status = 'pending' AND price_inr > 0 AND paid_at IS NULL AND created_at < now() - interval '7 days'`,
  );
  return { expired: expired.rowCount ?? 0, released: released.rowCount ?? 0 };
}

/** Billboard slots still free in a zone. Call inside a transaction after locking the zone row. */
export async function freeSlots(c: PoolClient, zoneId: string): Promise<{ free: number; priceWeek: number } | null> {
  const z = await c.query(`SELECT max_slots, price_week FROM billboard_zones WHERE id = $1 FOR UPDATE`, [zoneId]);
  if (!z.rowCount) return null;
  const used = await c.query(
    `SELECT count(*)::int AS n FROM placements
      WHERE zone_id = $1 AND status IN ('active', 'pending') AND ends_at > now()`,
    [zoneId],
  );
  return { free: z.rows[0].max_slots - used.rows[0].n, priceWeek: z.rows[0].price_week };
}
