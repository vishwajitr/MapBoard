import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { decideOffer, REVIEW_TOKEN } from '@/lib/offers';
import { publicUrl } from '@/lib/mail';

const form = z.object({
  action: z.enum(['approve', 'reject']),
  expected: z.string().max(120), // the offer text the reviewer saw
});

/**
 * POST (form) from the review page reached through the emailed link.
 * Only a POST decides: email scanners that open links (GET) change nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const fd = await req.formData().catch(() => null);
  const parsed = form.safeParse(fd ? Object.fromEntries(fd.entries()) : null);
  const back = new URL(`/review/offer/${encodeURIComponent(token)}`, publicUrl(req)); // public address behind nginx
  if (!REVIEW_TOKEN.test(token) || !parsed.success) {
    back.searchParams.set('done', 'invalid');
    return NextResponse.redirect(back, 303);
  }
  const { action, expected } = parsed.data;
  const out = await decideOffer(pool(), { token }, action === 'approve', expected);
  // No match = link used already, or the shop edited the offer after the page was opened.
  back.searchParams.set('done', out ? (action === 'approve' ? 'approved' : 'rejected') : 'changed');
  return NextResponse.redirect(back, 303);
}
