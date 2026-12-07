import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { eventsSchema } from '@/lib/validation';
import { bad } from '@/lib/http';


/** POST /api/events { sessionId, events: [{ listingId, placementId?, type }] } */
export async function POST(req: Request) {
  const parsed = eventsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const { sessionId, events } = parsed.data;
  const db = pool();

  // Unknown listing / placement ids are silently dropped by the joins.
  await db.query(
    `INSERT INTO events (listing_id, placement_id, type, session_id)
     SELECT l.id, p.id, e.type, $1
       FROM jsonb_to_recordset($2::jsonb) AS e("listingId" uuid, "placementId" uuid, type text)
       JOIN listings l ON l.id = e."listingId"
       LEFT JOIN placements p ON p.id = e."placementId" AND p.listing_id = l.id`,
    [sessionId, JSON.stringify(events)],
  );

  const reported = [...new Set(events.filter((e) => e.type === 'report').map((e) => e.listingId))];
  if (reported.length) {
    // Reports only flag a listing for review (top of /admin › approved). They never hide it
    // automatically: session ids are free to make up, so a rival could fake any number of them.
    await db.query(
      `UPDATE listings l SET reports_count = sub.n
         FROM (SELECT e.listing_id, count(DISTINCT e.session_id)::int AS n
                 FROM events e JOIN listings x ON x.id = e.listing_id
                WHERE e.type = 'report' AND e.listing_id = ANY($1::uuid[])
                  AND e.created_at > coalesce(x.approved_at, x.created_at) -- reports since last review
                GROUP BY e.listing_id) sub
        WHERE l.id = sub.listing_id`,
      [reported],
    );
  }
  return NextResponse.json({ ok: true });
}
