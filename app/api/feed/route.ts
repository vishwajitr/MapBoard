import { NextResponse } from 'next/server';
import { selectFeed } from '@/lib/ruleEngine';
import { loadCandidates, loadSessionHistory } from '@/lib/queries';
import { feedQuerySchema } from '@/lib/validation';
import { bad } from '@/lib/http';
import { ensureSession, receipt } from '@/lib/signing';
import type { FeedItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** GET /api/feed?lat&lng&radius&categories=food,beauty&openNow=1&sessionId */
export async function GET(req: Request) {
  const parsed = feedQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return bad(parsed.error);
  const q = parsed.data;
  const now = Date.now();
  const session = ensureSession(q.sessionId, now);

  const [candidates, history] = await Promise.all([
    loadCandidates(q.lat, q.lng, q.radius),
    loadSessionHistory(session),
  ]);
  const feed = selectFeed(candidates, {
    now: new Date(now),
    sessionId: session,
    radiusM: q.radius,
    categories: q.categories,
    openNow: q.openNow,
    ...history,
  });

  // Sign "shown" receipts: only shops in this response can collect views, taps or saves.
  const sign = (i: FeedItem | null) => i && Object.assign(i, { receipt: receipt(session, i.listing.id, now) });
  feed.pins.forEach(sign);
  feed.billboards.forEach(sign);
  sign(feed.spotlight);
  sign(feed.dealOfTheDay);

  return NextResponse.json({ ...feed, session }, { headers: { 'Cache-Control': 'no-store' } });
}
