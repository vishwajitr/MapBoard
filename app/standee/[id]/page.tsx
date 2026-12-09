import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { pool } from '@/lib/db';
import PrintButton from './PrintButton';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'sweetspots.tech QR standee', robots: { index: false } };

/** A printable A6 card for the shop counter: "Find our offers on sweetspots.tech" + QR to the shop's card. */
export default async function Standee({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const res = await pool().query(`SELECT id, name, offer FROM listings WHERE id = $1 AND status = 'approved'`, [id]);
  const l = res.rows[0];
  if (!l) notFound();

  const h = await headers();
  const origin = process.env.PUBLIC_URL ?? `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
  const url = `${origin}/?shop=${l.id}`;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 0, color: { dark: '#16301f', light: '#ffffff' } });
  const name = l.name.replace(/^\[Demo\]\s*/, '');

  return (
    <main className="standee-page">
      <PrintButton />
      <article className="standee">
        <span className="standee-brand">sweetspots.tech · India</span>
        <h1>Find our offers on sweetspots.tech</h1>
        <p className="standee-shop">{name}</p>
        {/* QR markup comes from the qrcode library, not from user input. */}
        <div className="standee-qr" role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="standee-scan">Scan with your phone camera</p>
        <p className="standee-more">See today&apos;s deals from shops near you, all on one map.</p>
      </article>
    </main>
  );
}
