import type { Pool } from 'pg';

/**
 * Flags a shop whose views jump far above its normal level, so inflated
 * numbers are checked before the owner relies on them.
 *
 * Suspicious when, in the last 24 hours:
 *   - at least MIN_VIEWS people saw it, and
 *   - that is more than SPIKE_FACTOR × its usual day (average of the 14 days before; at least BASELINE_FLOOR), and
 *   - it is concentrated: the top 3 networks bring at least CONCENTRATION of those people,
 *     or almost nobody opened the card (real visitors tap; scripted views don't).
 */
export const RULES = { MIN_VIEWS: 30, SPIKE_FACTOR: 5, BASELINE_FLOOR: 4, CONCENTRATION: 0.5, MIN_OPEN_RATE: 0.02 };

export interface Signal { views24h: number; baselineDaily: number; top3Share: number; openRate: number }

export function isSuspicious(s: Signal, r = RULES): boolean {
  if (s.views24h < r.MIN_VIEWS) return false;
  if (s.views24h <= r.SPIKE_FACTOR * Math.max(s.baselineDaily, r.BASELINE_FLOOR)) return false;
  return s.top3Share >= r.CONCENTRATION || s.openRate < r.MIN_OPEN_RATE;
}

export interface Flag extends Signal { listingId: string; name: string }

/** Signals for one shop, or for every shop with at least MIN_VIEWS in the last 24 hours. */
export async function viewSignals(db: Pool, listingId?: string): Promise<Flag[]> {
  const res = await db.query(
    `WITH recent AS (
       SELECT listing_id, session_id, net_key, type FROM events
        WHERE created_at > now() - interval '24 hours' AND type IN ('view', 'tap')
          AND ($1::uuid IS NULL OR listing_id = $1)
     ), views AS (
       SELECT listing_id, count(DISTINCT session_id) AS n FROM recent WHERE type = 'view' GROUP BY listing_id
     ), opens AS (
       SELECT listing_id, count(DISTINCT session_id) AS n FROM recent WHERE type = 'tap' GROUP BY listing_id
     ), per_net AS (
       SELECT listing_id, net_key, count(DISTINCT session_id) AS n,
              row_number() OVER (PARTITION BY listing_id ORDER BY count(DISTINCT session_id) DESC) AS rk
         FROM recent WHERE type = 'view' GROUP BY listing_id, net_key
     ), base AS (
       SELECT listing_id, count(DISTINCT (session_id, day))::float / 14 AS daily FROM events
        WHERE type = 'view' AND created_at <= now() - interval '24 hours' AND created_at > now() - interval '15 days'
          AND ($1::uuid IS NULL OR listing_id = $1)
        GROUP BY listing_id
     )
     SELECT v.listing_id, l.name, v.n AS views,
            coalesce(b.daily, 0) AS baseline,
            coalesce((SELECT sum(n) FROM per_net p WHERE p.listing_id = v.listing_id AND p.rk <= 3), 0)::float / v.n AS top3,
            coalesce(o.n, 0)::float / v.n AS open_rate
       FROM views v JOIN listings l ON l.id = v.listing_id
       LEFT JOIN base b ON b.listing_id = v.listing_id
       LEFT JOIN opens o ON o.listing_id = v.listing_id
      WHERE ($1::uuid IS NOT NULL OR v.n >= $2)`,
    [listingId ?? null, RULES.MIN_VIEWS],
  );
  return res.rows.map((r) => ({
    listingId: r.listing_id, name: r.name, views24h: Number(r.views), baselineDaily: Number(r.baseline),
    top3Share: Number(r.top3), openRate: Number(r.open_rate),
  }));
}

export async function suspiciousListings(db: Pool): Promise<Flag[]> {
  return (await viewSignals(db)).filter((f) => isSuspicious(f));
}
