'use client';

import { useCallback, useEffect, useState } from 'react';
import { safeUrl } from '@/lib/safeUrl';

interface Placement { id: string; format: string; zone: string | null; price: number; days: number; status: string; paid: boolean }
interface Row {
  id: string; kind: string; name: string; category: string; phone: string; wa: string; instagram: string | null;
  photo_url: string | null; reel_url: string | null; offer: string | null; address: string | null; owner_token: string;
  location_source: string; gps_accuracy_m: number | null; reports_count: number; created_at: string;
  lat: number; lng: number; placements: Placement[];
}
interface Payment { id: string; format: string; price_inr: number; upi_utr_claimed: string | null; name: string; phone: string }
interface Report { listingId: string; name: string; phone: string; text: string; sendUrl: string }
interface OfferChange { id: string; name: string; offer: string | null; pending_offer: string }
interface Check { listingId: string; name: string; views24h: number; baselineDaily: number; top3Share: number; openRate: number }
interface Deals { text: string; telegramUrl: string; whatsappUrl: string }

const TABS = ['pending', 'offers', 'checks', 'suspended', 'approved', 'rejected', 'payments', 'reports', 'deals'] as const;
type Tab = (typeof TABS)[number];

const wa = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

export default function AdminPage() {
  const [token, setToken] = useState('');
  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null);
  const [deals, setDeals] = useState<Deals | null>(null);
  const [offers, setOffers] = useState<OfferChange[] | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [msg, setMsg] = useState('');
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  useEffect(() => setToken(localStorage.getItem('mb_admin') ?? ''), []);

  const get = useCallback(async (url: string) => {
    const res = await fetch(url, { headers: { 'x-admin-token': token } });
    if (res.status === 401) { setMsg('Wrong admin token'); return null; }
    setMsg('');
    return res.json();
  }, [token]);

  const load = useCallback(async () => {
    if (!token) return;
    if (tab === 'payments') setPayments(await get('/api/admin/payments'));
    else if (tab === 'reports') setReports(await get('/api/admin/reports'));
    else if (tab === 'deals') setDeals(await get('/api/admin/deals'));
    else if (tab === 'offers') setOffers(await get('/api/admin/offers'));
    else if (tab === 'checks') setChecks((await get('/api/admin/checks'))?.flags ?? null);
    else setRows(await get(`/api/admin/listings?status=${tab}`));
  }, [token, tab, get]);
  useEffect(() => { load(); }, [load]);

  async function post(url: string, body: object) {
    const res = await fetch(url, {
      method: 'POST', headers: { 'x-admin-token': token, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json();
    setMsg(res.ok ? `Done · ${data.activated ?? 0} plan(s) went live` : data.error);
    load();
  }

  const act = (id: string, action: 'approve' | 'reject' | 'suspend') => {
    const note = action === 'approve' ? undefined : prompt('Reason (you can send it to the shop):') ?? undefined;
    post('/api/admin/listings', { id, action, note });
  };

  const welcome = (r: Row) => {
    const pay = r.placements.find((p) => p.price > 0 && !p.paid && p.status === 'pending');
    return wa(r.wa, [
      `Your shop ${r.name.replace(/^\[Demo\]\s*/, '')} is live on sweetspots.tech!`,
      `See how many people saw, opened and saved your deal, and change your offer, here: ${origin}/my/${r.owner_token}`,
      pay ? `Pay ₹${pay.price} by UPI to start your plan: ${origin}/pay/${pay.id}` : '',
      'Keep this link private.',
    ].filter(Boolean).join('\n\n'));
  };

  return (
    <main className="page">
      <h1>sweetspots.tech admin</h1>
      <label className="field">Admin token
        <input className="input" type="password" value={token}
          onChange={(e) => { setToken(e.target.value); localStorage.setItem('mb_admin', e.target.value); }} /></label>
      <div className="tabs">
        {TABS.map((s) => <button key={s} className={`chip ${tab === s ? 'on' : ''}`} onClick={() => setTab(s)}>{s}</button>)}
      </div>
      {msg && <p className="muted" role="status">{msg}</p>}

      {tab === 'payments' && (
        <>
          <p className="muted">Approved shops with an unpaid plan. Check the UTR against your bank or UPI app, then mark it paid.</p>
          {payments?.length === 0 && <p className="muted">Nothing to collect.</p>}
          {payments?.map((p) => (
            <div key={p.id} className="admin-item">
              <b>{p.name}</b>
              <span className="muted">{p.format} · ₹{p.price_inr} · {p.phone}</span>
              <span>{p.upi_utr_claimed ? `Shop says paid · UTR ${p.upi_utr_claimed}` : 'Not paid yet'}</span>
              <div className="row">
                <button className="btn primary" onClick={() => confirm(`Mark ₹${p.price_inr} from ${p.name} as received?`) && post('/api/admin/payments', { placementId: p.id })}>
                  Mark paid
                </button>
                <a className="btn wa" target="_blank" rel="noreferrer"
                  href={wa(p.phone, `Your sweetspots.tech ${p.format} is ready. Pay ₹${p.price_inr} by UPI here: ${origin}/pay/${p.id}`)}>
                  Send pay link
                </a>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === 'reports' && (
        <>
          <p className="muted">Monday reports. Tap Send: WhatsApp opens with the message ready (free, no API needed).</p>
          {reports?.map((r) => (
            <div key={r.listingId} className="admin-item">
              <b>{r.name}</b>
              <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: '0.8125rem' }}>{r.text}</pre>
              <div className="row"><a className="btn wa" href={r.sendUrl} target="_blank" rel="noreferrer">Send on WhatsApp</a></div>
            </div>
          ))}
        </>
      )}

      {tab === 'deals' && deals && (
        <div className="admin-item">
          <p className="muted">Today&apos;s round-up for your Telegram channel and society WhatsApp groups.</p>
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontSize: '0.8125rem' }}>{deals.text}</pre>
          <div className="row">
            <button className="btn primary" onClick={() => navigator.clipboard.writeText(deals.text).then(() => setMsg('Copied'))}>Copy</button>
            <a className="btn" href={deals.telegramUrl} target="_blank" rel="noreferrer">Share on Telegram</a>
            <a className="btn wa" href={deals.whatsappUrl} target="_blank" rel="noreferrer">Share on WhatsApp</a>
          </div>
        </div>
      )}

      {tab === 'offers' && (
        <>
          <p className="muted">Offer changes from shop owners. The old offer stays live until you approve. (You also get each one by email.)</p>
          {offers?.length === 0 && <p className="muted">Nothing waiting.</p>}
          {offers?.map((o) => (
            <div key={o.id} className="admin-item">
              <b>{o.name}</b>
              <span className="muted">Now: {o.offer || 'no offer'}</span>
              <span>New: <b>{o.pending_offer || 'remove the offer'}</b></span>
              <div className="row">
                <button className="btn primary" onClick={() => post('/api/admin/offers', { id: o.id, action: 'approve', expected: o.pending_offer })}>Approve</button>
                <button className="btn" onClick={() => post('/api/admin/offers', { id: o.id, action: 'reject', expected: o.pending_offer })}>Reject</button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === 'checks' && (
        <>
          <p className="muted">
            Shops whose views jumped far above normal in the last 24 hours, mostly from a few networks or with almost
            no card opens. The owner sees &ldquo;Checking&rdquo; instead of the views number until the jump passes.
          </p>
          {checks?.length === 0 && <p className="muted">Nothing unusual.</p>}
          {checks?.map((c) => (
            <div key={c.listingId} className="admin-item">
              <b>{c.name}</b>
              <span>{c.views24h} people saw it in 24 h · usual day {c.baselineDaily.toFixed(1)}</span>
              <span className="muted">
                Top 3 networks: {Math.round(c.top3Share * 100)}% of views · opened the card: {Math.round(c.openRate * 100)}%
              </span>
              <span className="muted">If the shop is behind it, suspend it from the approved tab.</span>
            </div>
          ))}
        </>
      )}

      {!['payments', 'reports', 'deals', 'offers', 'checks'].includes(tab) && (
        <>
          {rows?.length === 0 && <p className="muted">Nothing here.</p>}
          {rows?.map((r) => (
            <div key={r.id} className="admin-item">
              <b>{r.name}</b>
              <span className="muted">{r.kind} · {r.category} · {r.phone}{r.instagram && ` · @${r.instagram}`}</span>
              {r.reports_count > 0 && <span className="error">{r.reports_count} people reported this listing</span>}
              {r.offer && <span>Offer: {r.offer}</span>}
              {r.address && <span className="muted">{r.address}</span>}
              <span className="muted">
                Location from {r.location_source}{r.gps_accuracy_m != null && ` (±${Math.round(r.gps_accuracy_m)} m)`} ·{' '}
                <a href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=18/${r.lat}/${r.lng}`} target="_blank" rel="noreferrer">check on map</a>
                {safeUrl(r.photo_url) && <> · <a href={safeUrl(r.photo_url)!} target="_blank" rel="noopener noreferrer">photo</a></>}
                {safeUrl(r.reel_url) && <> · <a href={safeUrl(r.reel_url)!} target="_blank" rel="noopener noreferrer">reel</a></>}
                {(r.photo_url && !safeUrl(r.photo_url)) || (r.reel_url && !safeUrl(r.reel_url)) ? <b className="error"> · unsafe link blocked</b> : null}
              </span>
              {r.placements.map((p) => (
                <span key={p.id} className="muted">
                  Plan: {p.format}{p.zone && ` @ ${p.zone}`} · ₹{p.price} · {p.days} days · {p.status}{p.price > 0 && (p.paid ? ' · paid' : ' · unpaid')}
                </span>
              ))}
              <div className="row">
                {tab !== 'approved' && <button className="btn primary" onClick={() => act(r.id, 'approve')}>Approve</button>}
                {tab === 'pending' && <button className="btn" onClick={() => act(r.id, 'reject')}>Reject</button>}
                {tab === 'approved' && (
                  <>
                    <a className="btn wa" href={welcome(r)} target="_blank" rel="noreferrer">Send owner link</a>
                    <a className="btn" href={`/my/${r.owner_token}`} target="_blank" rel="noreferrer">Owner stats</a>
                    <a className="btn" href={`/standee/${r.id}`} target="_blank" rel="noreferrer">Print QR standee</a>
                    <button className="btn" onClick={() => act(r.id, 'suspend')}>Suspend</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </>
      )}
    </main>
  );
}
