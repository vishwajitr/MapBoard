import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { bad } from '@/lib/http';
import { UTR_PATTERN } from '@/lib/upi';

/** POST /api/pay/<placement id> { utr }: the shop reports the UPI reference after paying. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = z.object({ utr: z.string().trim().regex(UTR_PATTERN, 'The UTR is the 12-digit number in your UPI app') })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  if (!z.string().uuid().safeParse(id).success) return bad('Not found', 404);
  const res = await pool().query(
    `UPDATE placements SET upi_utr_claimed = $2
      WHERE id = $1 AND status = 'pending' AND price_inr > 0 AND paid_at IS NULL RETURNING id`,
    [id, parsed.data.utr],
  );
  return res.rowCount ? NextResponse.json({ ok: true }) : bad('Nothing to pay for this placement', 409);
}
