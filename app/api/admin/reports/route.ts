import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { bad, isAdmin } from '@/lib/http';
import { reportText } from '@/lib/report';
import { waLink, weeklyStats } from '@/lib/reports';

export const dynamic = 'force-dynamic';

/** GET: this week's report per shop with a free wa.me link that opens WhatsApp ready to send. */
export async function GET(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  const publicUrl = process.env.PUBLIC_URL ?? new URL(req.url).origin;
  const rows = await weeklyStats(pool());
  return NextResponse.json(rows.map((s) => {
    const text = reportText(s, publicUrl);
    return { listingId: s.listingId, name: s.name, phone: s.phone, text, sendUrl: waLink(s.phone, text) };
  }));
}
