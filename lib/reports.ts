import type { Pool, PoolClient } from 'pg';
import type { WeeklyStats } from './report';

/** Last 7 days of events for every approved listing. */
export async function weeklyStats(db: Pool | PoolClient): Promise<WeeklyStats[]> {
  const res = await db.query(`
    SELECT l.id, l.name, l.owner_token, coalesce(l.whatsapp, l.phone) AS phone,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'view') AS views,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'tap') AS taps,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'call') AS calls,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'whatsapp') AS whatsapp,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'directions') AS directions,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'instagram') AS instagram,
           count(DISTINCT e.session_id) FILTER (WHERE e.type = 'save') AS saves,
           pl.format AS plan, pl.ends_at AS plan_ends
      FROM listings l
      LEFT JOIN events e ON e.listing_id = l.id AND e.created_at > now() - interval '7 days'
      LEFT JOIN LATERAL (
        SELECT p.format, p.ends_at FROM placements p
         WHERE p.listing_id = l.id AND p.status = 'active' ORDER BY p.ends_at LIMIT 1
      ) pl ON true
     WHERE l.status = 'approved'
     GROUP BY l.id, pl.format, pl.ends_at
     ORDER BY l.name`);
  return res.rows.map((r) => ({
    listingId: r.id, name: r.name, phone: r.phone,
    views: Number(r.views), taps: Number(r.taps), calls: Number(r.calls), whatsapp: Number(r.whatsapp),
    directions: Number(r.directions), instagram: Number(r.instagram),
    saves: Number(r.saves), ownerToken: r.owner_token,
    activePlan: r.plan, planEndsAt: r.plan_ends,
  }));
}

/** Free "click to chat" link with the report pre-filled; the admin taps Send in WhatsApp. */
export const waLink = (phone: string, text: string) =>
  `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
