import { NextResponse } from 'next/server';
import { z } from 'zod';
import { pool } from '@/lib/db';
import { bad } from '@/lib/http';
import { createOrder, razorpayConfigured } from '@/lib/razorpay';

/**
 * POST /api/payments/order { placementId }: create (or reuse) a Razorpay
 * order for an approved listing's pending paid placement. Payment is only
 * taken after approval, so nobody pays for a listing that gets rejected.
 */
export async function POST(req: Request) {
  const parsed = z.object({ placementId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  if (!razorpayConfigured()) return bad('Payments are not set up yet', 503);

  const db = pool();
  const res = await db.query(
    `SELECT p.id, p.price_inr, p.status, p.paid_at, p.razorpay_order_id, p.format, l.name, l.phone, l.status AS listing_status
       FROM placements p JOIN listings l ON l.id = p.listing_id WHERE p.id = $1`,
    [parsed.data.placementId],
  );
  const p = res.rows[0];
  if (!p) return bad('Not found', 404);
  if (p.status !== 'pending' || p.paid_at || p.price_inr <= 0) return bad('Nothing to pay for this placement', 409);
  if (p.listing_status !== 'approved') return bad('Your listing is still being reviewed', 409);

  let orderId: string = p.razorpay_order_id;
  if (!orderId) {
    const order = await createOrder(p.price_inr, p.id);
    orderId = order.id;
    await db.query(`UPDATE placements SET razorpay_order_id = $2 WHERE id = $1 AND razorpay_order_id IS NULL`, [p.id, orderId]);
  }
  return NextResponse.json({
    keyId: process.env.RAZORPAY_KEY_ID,
    orderId,
    amount: p.price_inr * 100,
    name: 'sweetspots.tech',
    description: `${p.format} for ${p.name}`,
    prefill: { contact: p.phone },
  });
}
