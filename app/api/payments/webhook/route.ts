import { NextResponse } from 'next/server';
import { tx } from '@/lib/db';
import { bad } from '@/lib/http';
import { verifyWebhook } from '@/lib/razorpay';
import { activateReady } from '@/lib/placements';

/** Razorpay webhook. Subscribe to `order.paid` in the Razorpay dashboard. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get('x-razorpay-signature'))) return bad('Bad signature', 401);

  const body = JSON.parse(raw);
  if (body.event !== 'order.paid') return NextResponse.json({ ignored: body.event });

  const order = body.payload?.order?.entity;
  const payment = body.payload?.payment?.entity;
  if (!order?.id) return bad('No order');

  await tx(async (c) => {
    // Idempotent: Razorpay retries webhooks.
    const res = await c.query(
      `UPDATE placements SET paid_at = coalesce(paid_at, now()), payment_ref = coalesce(payment_ref, $2)
        WHERE razorpay_order_id = $1 AND price_inr * 100 = $3
        RETURNING listing_id`,
      [order.id, payment?.id ?? null, order.amount_paid ?? order.amount],
    );
    if (res.rowCount) await activateReady(c, res.rows[0].listing_id);
  });
  return NextResponse.json({ ok: true });
}
