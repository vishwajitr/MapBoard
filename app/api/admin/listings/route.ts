import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool, tx } from '@/lib/db';
import { bad, isAdmin } from '@/lib/http';
import { activateReady } from '@/lib/placements';

export const dynamic = 'force-dynamic';

/** GET /api/admin/listings?status=pending: the moderation queue. Header x-admin-token. */
export async function GET(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const status = new URL(req.url).searchParams.get('status') ?? 'pending';
  if (!['pending', 'approved', 'rejected', 'suspended'].includes(status)) return bad('Bad status');
  const res = await pool().query(
    `SELECT l.id, l.kind, l.name, l.category, l.phone, l.whatsapp, l.instagram, l.photo_url, l.reel_url,
            l.offer, l.address, l.owner_token, coalesce(l.whatsapp, l.phone) AS wa, l.location_source, l.gps_accuracy_m, l.reports_count, l.created_at, l.review_note,
            ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
            coalesce(json_agg(json_build_object('id', p.id, 'format', p.format, 'zone', p.zone_id,
                     'price', p.price_inr, 'days', p.duration_days, 'status', p.status, 'paid', p.paid_at IS NOT NULL))
                     FILTER (WHERE p.id IS NOT NULL), '[]') AS placements
       FROM listings l LEFT JOIN placements p ON p.listing_id = l.id
      WHERE l.status = $1
      GROUP BY l.id ORDER BY l.reports_count DESC, l.created_at LIMIT 200`,
    [status],
  );
  return NextResponse.json(res.rows);
}

const action = z.object({
  id: z.string().uuid(),
  action: z.enum(['approve', 'reject', 'suspend']),
  note: z.string().max(300).optional(),
});

/** POST /api/admin/listings { id, action, note? } */
export async function POST(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const parsed = action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const { id, action: act, note } = parsed.data;
  const status = { approve: 'approved', reject: 'rejected', suspend: 'suspended' }[act];

  const out = await tx(async (c) => {
    const res = await c.query(
      `UPDATE listings SET status = $2, review_note = $3,
              approved_at = CASE WHEN $2 = 'approved' THEN now() ELSE approved_at END,
              reports_count = CASE WHEN $2 = 'approved' THEN 0 ELSE reports_count END
        WHERE id = $1 RETURNING id`,
      [id, status, note ?? null],
    );
    if (!res.rowCount) return null;
    if (act === 'reject') {
      await c.query(`UPDATE placements SET status = 'cancelled' WHERE listing_id = $1 AND status = 'pending'`, [id]);
    }
    const activated = act === 'approve' ? await activateReady(c, id) : 0;
    return { id, status, activated };
  });
  return out ? NextResponse.json(out) : bad('Not found', 404);
}
