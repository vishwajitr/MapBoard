import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { sendAdminMail } from './mail';

export const REVIEW_TOKEN = /^[a-f0-9]{48}$/;
const clean = (n: string) => n.replace(/^\[Demo\]\s*/, '');

/**
 * The owner proposes a new offer line. It does NOT go live: it is stored as
 * pending, and the admin is emailed a one-time review link.
 */
export const OFFER_MAIL_GAP_MIN = 15;

export async function proposeOffer(db: Pool, ownerToken: string, offer: string, baseUrl: string) {
  // A newer change replaces the pending one but keeps its review link, and the admin is
  // emailed at most once per OFFER_MAIL_GAP_MIN minutes per shop (no inbox flooding).
  const res = await db.query(
    `UPDATE listings
        SET pending_offer = $2, pending_offer_at = now(),
            offer_review_token = coalesce(offer_review_token, $3),
            offer_mail_at = CASE WHEN offer_mail_at IS NULL OR offer_mail_at < now() - make_interval(mins => $4)
                                 THEN now() ELSE offer_mail_at END
      WHERE owner_token = $1 AND status <> 'rejected'
      RETURNING id, name, offer AS live_offer, pending_offer, offer_review_token,
                offer_mail_at = now() AS send_mail`,
    [ownerToken, offer, randomBytes(24).toString('hex'), OFFER_MAIL_GAP_MIN],
  );
  if (!res.rowCount) return null;
  const l = res.rows[0];
  if (l.send_mail) {
    await sendAdminMail(
      `sweetspots.tech: offer change from ${clean(l.name)}`,
      [
        `${clean(l.name)} wants to change their offer.`,
        '',
        `Now:  ${l.live_offer || '(no offer)'}`,
        `New:  ${l.pending_offer || '(remove the offer)'}`,
        '',
        `Review it (Approve / Reject): ${baseUrl}/review/offer/${l.offer_review_token}`,
        '',
        'The current offer stays live until you approve. If the shop edits again, the same link shows the latest text.',
      ].join('\n'),
    );
  }
  return { liveOffer: l.live_offer as string | null, pendingOffer: l.pending_offer as string };
}

type Db = Pool | PoolClient;

/**
 * Approve or reject the pending offer. `by` is the review token or a listing id (admin page).
 * `expected` is the text the reviewer saw: if the shop changed it since, nothing happens.
 */
export async function decideOffer(db: Db, by: { token: string } | { listingId: string }, approve: boolean, expected: string) {
  const where = 'token' in by ? 'offer_review_token = $1' : 'id = $1';
  const key = 'token' in by ? by.token : by.listingId;
  const res = await db.query(
    `UPDATE listings
        SET offer = CASE WHEN $2 THEN nullif(pending_offer, '') ELSE offer END,
            pending_offer = NULL, pending_offer_at = NULL, offer_review_token = NULL, offer_mail_at = NULL
      WHERE ${where} AND pending_offer = $3
      RETURNING id, name, offer`,
    [key, approve, expected],
  );
  return res.rows[0] ?? null;
}
