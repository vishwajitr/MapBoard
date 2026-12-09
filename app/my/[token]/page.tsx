import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pool } from '@/lib/db';
import { changeText, ownerStats, type Counts } from '@/lib/ownerStats';
import OfferForm from './OfferForm';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your shop on sweetspots.tech', robots: { index: false } };

const fmt = (n: number) => n.toLocaleString('en-IN');
const PLAN_NAME: Record<string, string> = { boost: 'Boost', creator: 'Creator pin', spotlight: 'Spotlight', billboard: 'Road billboard' };

const TILES: { key: keyof Counts; label: string; hint: string }[] = [
  { key: 'saw', label: 'Saw your shop', hint: 'Your pin was on their screen' },
  { key: 'opened', label: 'Opened your card', hint: 'Tapped to see your offer' },
  { key: 'saved', label: 'Saved your deal', hint: 'Tapped the heart' },
  { key: 'directions', label: 'Asked for directions', hint: 'Started coming to you' },
];

export default async function MyShop({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { token } = await params;
  const days = (await searchParams).days === '30' ? 30 : 7;
  const s = await ownerStats(pool(), token, days);
  if (!s) notFound();

  const contactsNow = s.now.calls + s.now.whatsapp;
  const contactsChange = changeText(contactsNow, s.before.calls + s.before.whatsapp);
  const daysLeft = s.plan ? Math.max(0, Math.ceil((new Date(s.plan.endsAt).getTime() - Date.now()) / 86_400_000)) : 0;
  const name = s.listing.name.replace(/^\[Demo\]\s*/, '');

  return (
    <main className="page owner">
      <span className="muted">Your shop on sweetspots.tech</span>
      <h1>{name}</h1>
      {s.listing.status === 'pending' && <p className="notice">Your listing is being checked. It usually goes live within a few hours.</p>}
      {s.listing.status === 'suspended' && <p className="notice bad">Your listing is paused for review. Message us on WhatsApp.</p>}

      <nav className="period" aria-label="Period">
        <a href={`?days=7`} aria-current={days === 7 ? 'page' : undefined}>Last 7 days</a>
        <a href={`?days=30`} aria-current={days === 30 ? 'page' : undefined}>Last 30 days</a>
      </nav>

      <section className="hero-stat">
        <span>Customers who contacted you</span>
        <strong>{fmt(contactsNow)}</strong>
        <span>{fmt(s.now.calls)} {s.now.calls === 1 ? 'call' : 'calls'} · {fmt(s.now.whatsapp)} WhatsApp {s.now.whatsapp === 1 ? 'chat' : 'chats'}</span>
        <em className={`change ${contactsChange.tone}`}>{contactsChange.text}</em>
      </section>

      <section className="stat-grid">
        {TILES.map((t) => {
          const c = changeText(s.now[t.key], s.before[t.key]);
          if (t.key === 'saw' && s.underReview) {
            return (
              <div key={t.key} className="stat">
                <strong>Checking</strong>
                <span className="stat-label">{t.label}</span>
                <span className="muted">Views jumped unusually today. We are checking them so your numbers stay real.</span>
              </div>
            );
          }
          return (
            <div key={t.key} className="stat">
              <strong>{fmt(s.now[t.key])}</strong>
              <span className="stat-label">{t.label}</span>
              <span className="muted">{t.hint}</span>
              <em className={`change ${c.tone}`}>{c.text}</em>
            </div>
          );
        })}
      </section>
      <p className="muted">All numbers are people, not clicks: someone who taps three times counts once. &ldquo;Before&rdquo; means the {days} days before that.</p>

      <OfferForm token={token} live={s.listing.offer} pending={s.listing.pending_offer} />

      <section className="tip">
        <span>Tip</span>
        <p>{s.listing.offer
          ? 'Offers with a price ("₹50 off") get more taps. Change yours every week.'
          : 'Add an offer line. Shops with an offer get far more taps than shops without.'}</p>
      </section>

      <section className="owner-actions">
        {s.plan && (
          <p className="muted">
            {s.plan.isTrial ? 'Free ' : ''}{PLAN_NAME[s.plan.format] ?? s.plan.format} ends in {daysLeft} day{daysLeft === 1 ? '' : 's'}
          </p>
        )}
        {s.pendingPayment
          ? <a className="btn primary" href={`/pay/${s.pendingPayment.id}`}>Pay ₹{s.pendingPayment.priceInr} by UPI</a>
          : <a className="btn primary" href="/">See your shop on the map</a>}
        <p className="muted">Keep this link private. Anyone with it can change your offer.</p>
      </section>
    </main>
  );
}
