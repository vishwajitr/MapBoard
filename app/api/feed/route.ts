import { NextResponse } from 'next/server';
import { selectFeed } from '@/lib/ruleEngine';
import { loadCandidates, loadSessionHistory } from '@/lib/queries';
import { feedQuerySchema } from '@/lib/validation';
import { bad } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** GET /api/feed?lat&lng&radius&categories=food,beauty&openNow=1&sessionId */
export async function GET(req: Request) {
  const parsed = feedQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return bad(parsed.error);
  const q = parsed.data;

  const [candidates, history] = await Promise.all([
    loadCandidates(q.lat, q.lng, q.radius),
    loadSessionHistory(q.sessionId),
  ]);
  const feed = selectFeed(candidates, {
    now: new Date(),
    sessionId: q.sessionId,
    radiusM: q.radius,
    categories: q.categories,
    openNow: q.openNow,
    ...history,
  });
  return NextResponse.json(feed, { headers: { 'Cache-Control': 'no-store' } });
}
