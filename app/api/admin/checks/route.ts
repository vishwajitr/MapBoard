import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { bad, isAdmin } from '@/lib/http';
import { RULES, suspiciousListings } from '@/lib/anomaly';

export const dynamic = 'force-dynamic';

/** GET: shops whose views jumped in a way that looks automated (last 24 hours). */
export async function GET(req: Request) {
  if (!isAdmin(req)) return bad('Unauthorized', 401);
  return NextResponse.json({ rules: RULES, flags: await suspiciousListings(pool()) });
}
