import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { bad, isAdmin } from '@/lib/http';
import { decideOffer } from '@/lib/offers';

export const dynamic = 'force-dynamic';

/** GET: offer changes waiting for approval (same list the emails point to). */
export async function GET(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const res = await pool().query(
    `SELECT id, name, offer, pending_offer, pending_offer_at FROM listings
      WHERE pending_offer IS NOT NULL ORDER BY pending_offer_at`,
  );
  return NextResponse.json(res.rows);
}

/** POST { id, action: 'approve' | 'reject' } */
export async function POST(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const parsed = z.object({ id: z.string().uuid(), action: z.enum(['approve', 'reject']), expected: z.string().max(120) })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const out = await decideOffer(pool(), { listingId: parsed.data.id }, parsed.data.action === 'approve', parsed.data.expected);
  return out ? NextResponse.json({ ok: true, offer: out.offer }) : bad('The shop changed this offer again. Reload to see the latest.', 409);
}
