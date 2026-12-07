import type { Pool } from 'pg';
import { isSuspicious, viewSignals } from './anomaly';

export interface Counts {
// Every number is people (distinct visitors), not clicks: repeat taps by one person count once.
  saw: number;        // visitors whose screen showed the pin / billboard
  opened: number;     // opened the card
  saved: number;      // hearts ("liked your deal")
  calls: number;
  whatsapp: number;
  directions: number;
}
export interface OwnerStats {
  listing: { id: string; name: string; offer: string | null; pending_offer: string | null; status: string; category: string };
  days: number;
  now: Counts;
  before: Counts;     // the same length of time just before
  plan: { format: string; endsAt: Date; isTrial: boolean } | null;
  pendingPayment: { id: string; priceInr: number } | null;
  /** Views jumped in a way that looks automated; shown as "being checked". */
  underReview: boolean;
}

const COUNTS = (from: string, to: string) => `
  count(DISTINCT session_id) FILTER (WHERE type = 'view' AND ${from} AND ${to}) AS saw,
  count(DISTINCT session_id) FILTER (WHERE type = 'tap' AND ${from} AND ${to}) AS opened,
  count(DISTINCT session_id) FILTER (WHERE type = 'save' AND ${from} AND ${to}) AS saved,
  count(DISTINCT session_id) FILTER (WHERE type = 'call' AND ${from} AND ${to}) AS calls,
  count(DISTINCT session_id) FILTER (WHERE type = 'whatsapp' AND ${from} AND ${to}) AS whatsapp,
  count(DISTINCT session_id) FILTER (WHERE type = 'directions' AND ${from} AND ${to}) AS directions`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toCounts = (r: any, p: string): Counts => ({
  saw: Number(r[`${p}saw`]), opened: Number(r[`${p}opened`]), saved: Number(r[`${p}saved`]),
  calls: Number(r[`${p}calls`]), whatsapp: Number(r[`${p}whatsapp`]), directions: Number(r[`${p}directions`]),
});

export async function ownerStats(db: Pool, token: string, days: number): Promise<OwnerStats | null> {
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  const l = await db.query(`SELECT id, name, offer, pending_offer, status, category FROM listings WHERE owner_token = $1`, [token]);
  if (!l.rowCount) return null;
  const listing = l.rows[0];

  const nowFrom = `created_at > now() - make_interval(days => $2)`;
  const beforeFrom = `created_at > now() - make_interval(days => $2 * 2)`;
  const stats = await db.query(
    `SELECT ${COUNTS(nowFrom, 'true').replace(/ AS (\w+)/g, ' AS now_$1')},
            ${COUNTS(beforeFrom, `created_at <= now() - make_interval(days => $2)`).replace(/ AS (\w+)/g, ' AS before_$1')}
       FROM events WHERE listing_id = $1 AND created_at > now() - make_interval(days => $2 * 2)`,
    [listing.id, days],
  );
  const plan = await db.query(
    `SELECT format, ends_at, is_launch_trial FROM placements
      WHERE listing_id = $1 AND status = 'active' AND ends_at > now() ORDER BY ends_at DESC LIMIT 1`,
    [listing.id],
  );
  const pending = await db.query(
    `SELECT id, price_inr FROM placements
      WHERE listing_id = $1 AND status = 'pending' AND price_inr > 0 AND paid_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [listing.id],
  );
  const [signal] = await viewSignals(db, listing.id);
  return {
    underReview: !!signal && isSuspicious(signal),
    listing, days,
    now: toCounts(stats.rows[0], 'now_'),
    before: toCounts(stats.rows[0], 'before_'),
    plan: plan.rowCount ? { format: plan.rows[0].format, endsAt: plan.rows[0].ends_at, isTrial: plan.rows[0].is_launch_trial } : null,
    pendingPayment: pending.rowCount ? { id: pending.rows[0].id, priceInr: pending.rows[0].price_inr } : null,
  };
}

/** Plain-words comparison a shop owner can read at a glance. */
export function changeText(now: number, before: number): { text: string; tone: 'up' | 'down' | 'same' } {
  const diff = now - before;
  if (before === 0 && now === 0) return { text: 'No change', tone: 'same' };
  if (diff === 0) return { text: 'Same as before', tone: 'same' };
  if (before === 0) return { text: `${now} more than before`, tone: 'up' };
  const pct = Math.round((Math.abs(diff) / before) * 100);
  return diff > 0 ? { text: `${pct}% more than before`, tone: 'up' } : { text: `${pct}% less than before`, tone: 'down' };
}
