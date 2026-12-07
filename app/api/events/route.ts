import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { eventsSchema } from '@/lib/validation';
import { bad } from '@/lib/http';
import { clientIp, isBot, networkKey, verifyReceipt, verifySession } from '@/lib/signing';

/** At most this many different visitors per network (phone / Wi-Fi) count for one shop, action and day. */
const PEOPLE_PER_NETWORK_PER_DAY = 5;
/** Views are stored per map load (for the billboard cap); stop storing past this per visitor, shop and day. */
const MAX_VIEWS_PER_VISITOR_DAY = 40;

/**
 * POST /api/events { sessionId, events: [{ listingId, placementId?, type, receipt }] }
 *
 * Counts only real visitors who were shown the shop:
 *  1. bots and other sites' pages are ignored
 *  2. the visitor id must be one the server signed (made-up ids are ignored)
 *  3. each event needs the "shown" receipt the feed gave for that shop
 *  4. one network counts as at most PEOPLE_PER_NETWORK_PER_DAY people per shop and action a day
 *  5. a person counts once per shop, action and day (unique index)
 * Ignored events are dropped quietly (200), so there is nothing to probe.
 */
export async function POST(req: Request) {
  const ua = req.headers.get('user-agent');
  if (isBot(ua)) return NextResponse.json({ ok: true, accepted: 0 });

  // Browsers say where a request came from; refuse other websites posting into our stats.
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (origin && host && new URL(origin).host !== host) return bad('Forbidden', 403);
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return bad('Forbidden', 403);

  const parsed = eventsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const { sessionId, events } = parsed.data;
  const now = Date.now();
  if (!verifySession(sessionId, now)) return NextResponse.json({ ok: true, accepted: 0 });

  const shown = events.filter((e) => verifyReceipt(e.receipt, sessionId, e.listingId, now));
  if (!shown.length) return NextResponse.json({ ok: true, accepted: 0 });
  const netKey = networkKey(clientIp(req), ua ?? '', now);
  const db = pool();

  const res = await db.query(
    `WITH e AS (
       SELECT DISTINCT ON (r."listingId", r.type, coalesce(r."placementId"::text, ''))
              r."listingId" AS listing_id, r."placementId" AS placement_id, r.type
         FROM jsonb_to_recordset($2::jsonb) AS r("listingId" uuid, "placementId" uuid, type text)
     ), today AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d)
     INSERT INTO events (listing_id, placement_id, type, session_id, net_key, day)
     SELECT l.id, p.id, e.type, $1, $3, today.d
       FROM e
       CROSS JOIN today
       JOIN listings l ON l.id = e.listing_id
       LEFT JOIN placements p ON p.id = e.placement_id AND p.listing_id = l.id
      WHERE (
              -- already counted today: adding again changes no "people" number
              EXISTS (SELECT 1 FROM events x WHERE x.listing_id = l.id AND x.day = today.d
                         AND x.type = e.type AND x.session_id = $1)
              OR (SELECT count(DISTINCT x.session_id) FROM events x
                   WHERE x.listing_id = l.id AND x.day = today.d AND x.type = e.type AND x.net_key = $3) < $4
            )
        AND (e.type <> 'view' OR (SELECT count(*) FROM events x WHERE x.listing_id = l.id AND x.day = today.d
                                     AND x.type = 'view' AND x.session_id = $1) < $5)
     ON CONFLICT (listing_id, session_id, type, day) WHERE type <> 'view' DO NOTHING`,
    [sessionId, JSON.stringify(shown), netKey, PEOPLE_PER_NETWORK_PER_DAY, MAX_VIEWS_PER_VISITOR_DAY],
  );

  const reported = [...new Set(shown.filter((e) => e.type === 'report').map((e) => e.listingId))];
  if (reported.length) {
    // Reports only flag a listing for review (top of /admin › approved). They never hide it
    // automatically: a rival could still produce reports from several networks.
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
  return NextResponse.json({ ok: true, accepted: res.rowCount ?? 0 });
}
