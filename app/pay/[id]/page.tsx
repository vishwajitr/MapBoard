import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { pool } from '@/lib/db';
import { upiConfigured, upiLink } from '@/lib/upi';
import UtrForm from './UtrForm';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pay for your sweetspots.tech plan', robots: { index: false } };

const PLAN_NAME: Record<string, string> = { boost: 'Boost', creator: 'Creator pin', spotlight: 'Spotlight', billboard: 'Road billboard' };

export default async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const res = await pool().query(
    `SELECT p.id, p.format, p.price_inr, p.duration_days, p.status, p.paid_at, p.upi_utr_claimed,
            l.name, l.status AS listing_status
       FROM placements p JOIN listings l ON l.id = p.listing_id WHERE p.id = $1`,
    [id],
  );
  const p = res.rows[0];
  if (!p) notFound();
  const name = p.name.replace(/^\[Demo\]\s*/, '');
  const ref = p.id.slice(0, 8);

  let body: React.ReactNode;
  if (p.paid_at || p.status === 'active') {
    body = <div className="success"><h2>Paid. Thank you!</h2><p>Your {PLAN_NAME[p.format]} is live.</p></div>;
  } else if (p.status !== 'pending' || p.price_inr <= 0) {
    body = <p className="notice">There is nothing to pay for this plan.</p>;
  } else if (p.listing_status !== 'approved') {
    body = <p className="notice">We are still checking your listing. You pay only after it is approved.</p>;
  } else if (!upiConfigured()) {
    body = <p className="notice">Online payment is not set up yet. We will message you on WhatsApp.</p>;
  } else {
    const link = upiLink(p.price_inr, ref);
    const qr = await QRCode.toDataURL(link, { margin: 1, width: 400 });
    body = (
      <div className="form">
        <a className="btn primary" href={link}>Pay ₹{p.price_inr} with any UPI app</a>
        <p className="muted">On a computer? Scan this with your phone&apos;s UPI app.</p>
        <img className="qr" src={qr} alt={`UPI QR code to pay ₹${p.price_inr}`} />
        <UtrForm id={p.id} claimed={p.upi_utr_claimed} />
      </div>
    );
  }

  return (
    <main className="page">
      <span className="muted">sweetspots.tech · {name}</span>
      <h1>{PLAN_NAME[p.format] ?? p.format} · ₹{p.price_inr}</h1>
      <p>{p.duration_days} days, starting when payment is confirmed. No auto-debit: you pay again only if you want to.</p>
      {body}
    </main>
  );
}
