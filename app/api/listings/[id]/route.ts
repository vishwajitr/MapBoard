import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { bad } from '@/lib/http';
import { rowToListing } from '@/lib/queries';
import { isOpenAt } from '@/lib/ruleEngine';
import type { FeedItem } from '@/lib/types';
import { ensureSession, receipt } from '@/lib/signing';

export const dynamic = 'force-dynamic';

/**
 * GET /api/listings/<id>?sessionId=…: one approved listing, for shared links and QR standees
 * (/?shop=<id>). Opening a shared link counts as being shown the shop, so it carries a receipt.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return bad('Not found', 404);
  const res = await pool().query(
    `SELECT l.id, l.kind, l.name, l.category, l.phone, l.whatsapp, l.instagram, l.photo_url, l.reel_url,
            l.offer, l.address, ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
            to_char(l.hours_open, 'HH24:MI') AS hours_open, to_char(l.hours_close, 'HH24:MI') AS hours_close,
            p.id AS placement_id, p.format
       FROM listings l
       LEFT JOIN LATERAL (
         SELECT id, format FROM placements
          WHERE listing_id = l.id AND status = 'active' AND format IN ('boost', 'creator')
            AND now() >= starts_at AND now() < ends_at
          ORDER BY CASE format WHEN 'boost' THEN 0 ELSE 1 END LIMIT 1
       ) p ON true
      WHERE l.id = $1 AND l.status = 'approved'`,
    [id],
  );
  if (!res.rowCount) return bad('Not found', 404);
  const r = res.rows[0];
  const listing = rowToListing(r);
  const item: FeedItem = {
    listing, format: r.format ?? 'basic', placementId: r.placement_id ?? null,
    distanceM: -1, // unknown: the visitor's location is not sent
    rank: 0, openNow: isOpenAt(listing.hoursOpen, listing.hoursClose, new Date()),
  };
  const session = ensureSession(new URL(req.url).searchParams.get('sessionId'));
  item.receipt = receipt(session, listing.id);
  return NextResponse.json({ item, session }, { headers: { 'Cache-Control': 'no-store' } });
}
