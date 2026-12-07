import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool, tx } from '@/lib/db';
import { bad, isAdmin } from '@/lib/http';
import { activateReady } from '@/lib/placements';

export const dynamic = 'force-dynamic';

/** GET: approved listings with an unpaid plan (send them the pay link; check claimed UTRs). */
export async function GET(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const res = await pool().query(
    `SELECT p.id, p.format, p.price_inr, p.upi_utr_claimed, p.created_at, l.name, coalesce(l.whatsapp, l.phone) AS phone
       FROM placements p JOIN listings l ON l.id = p.listing_id
      WHERE l.status = 'approved' AND p.status = 'pending' AND p.price_inr > 0 AND p.paid_at IS NULL
      ORDER BY p.upi_utr_claimed IS NULL, p.created_at`,
  );
  return NextResponse.json(res.rows);
}

/** POST { placementId }: you saw the money arrive; switch the plan on. */
export async function POST(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const parsed = z.object({ placementId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const out = await tx(async (c) => {
    const res = await c.query(
      `UPDATE placements SET paid_at = now(), payment_ref = coalesce(upi_utr_claimed, 'manual')
        WHERE id = $1 AND status = 'pending' AND paid_at IS NULL RETURNING listing_id`,
      [parsed.data.placementId],
    );
    if (!res.rowCount) return null;
    return { activated: await activateReady(c, res.rows[0].listing_id) };
  });
  return out ? NextResponse.json(out) : bad('Not found or already paid', 404);
}
