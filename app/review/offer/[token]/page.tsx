import type { Metadata } from 'next';
import { pool } from '@/lib/db';
import { REVIEW_TOKEN } from '@/lib/offers';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Review offer change', robots: { index: false } };

const DONE: Record<string, string> = {
  approved: 'Approved. The new offer is live on the map.',
  rejected: 'Rejected. The old offer stays on the map.',
  invalid: 'This link has already been used or has expired.',
  changed: 'Nothing changed: the shop edited the offer again, or it was already decided. The latest text is below if still waiting.',
};

export default async function ReviewOffer({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token } = await params;
  const { done } = await searchParams;
  const row = REVIEW_TOKEN.test(token)
    ? (await pool().query(
        `SELECT name, offer, pending_offer, pending_offer_at FROM listings WHERE offer_review_token = $1`, [token],
      )).rows[0]
    : null;

  return (
    <main className="page review">
      <span className="muted">sweetspots.tech admin</span>
      <h1>Offer change</h1>
      {done && DONE[done] && <p className={done === 'invalid' || done === 'changed' ? 'notice bad' : 'success'}>{DONE[done]}</p>}
      {!row && !done && <p className="notice bad">{DONE.invalid}</p>}
      {row && (
        <>
          <p><b>{row.name.replace(/^\[Demo\]\s*/, '')}</b> · sent {new Date(row.pending_offer_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
          <div className="offer-compare">
            <div><span>Now on the map</span><p>{row.offer || 'No offer'}</p></div>
            <div className="new"><span>Wants to change to</span><p>{row.pending_offer || 'Remove the offer'}</p></div>
          </div>
          <p className="muted">Reject anything misleading: fake discounts, banned items (alcohol, tobacco, gambling, adult), or contact details meant to bypass the map.</p>
          <form method="post" action={`/api/review/offer/${token}`} className="row-actions">
            <input type="hidden" name="expected" value={row.pending_offer} />
            <button className="btn primary" name="action" value="approve">Approve</button>
            <button className="btn" name="action" value="reject">Reject</button>
          </form>
        </>
      )}
    </main>
  );
}
