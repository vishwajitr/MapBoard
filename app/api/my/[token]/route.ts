import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { bad } from '@/lib/http';
import { publicUrl } from '@/lib/mail';
import { proposeOffer } from '@/lib/offers';

const body = z.object({ offer: z.string().trim().max(120) });

/**
 * POST /api/my/<owner token> { offer }: the shop proposes a new offer line.
 * It waits for admin approval; the current offer stays live meanwhile.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) return bad('Not found', 404);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const out = await proposeOffer(pool(), token, parsed.data.offer, publicUrl(req));
  return out ? NextResponse.json({ status: 'pending', ...out }) : bad('Not found', 404);
}
