import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { bad, isAdmin } from '@/lib/http';
import { roundupText } from '@/lib/roundup';

export const dynamic = 'force-dynamic';

/** GET: today's round-up, ready to paste. Paid plans first, then newest offers; at most 10. */
export async function GET(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const publicUrl = process.env.PUBLIC_URL ?? new URL(req.url).origin;
  const res = await pool().query(`
    SELECT l.id, l.name, l.offer,
           EXISTS (SELECT 1 FROM placements p WHERE p.listing_id = l.id AND p.status = 'active'
                     AND now() >= p.starts_at AND now() < p.ends_at) AS paid
      FROM listings l
     WHERE l.status = 'approved' AND coalesce(l.offer, '') <> ''
     ORDER BY paid DESC, l.created_at DESC
     LIMIT 10`);
  const text = roundupText(res.rows, publicUrl, new Date());
  return NextResponse.json({
    text,
    telegramUrl: `https://t.me/share/url?url=${encodeURIComponent(publicUrl)}&text=${encodeURIComponent(text)}`,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
  });
}
