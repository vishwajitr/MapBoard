'use client';

import { useState } from 'react';

/** Owner proposes a new offer. It goes live after sweetspots.tech approves it (usually within a few hours). */
export default function OfferForm({ token, live, pending: initialPending }: { token: string; live: string | null; pending: string | null }) {
  const [offer, setOffer] = useState(initialPending ?? live ?? '');
  const [pending, setPending] = useState(initialPending);
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('saving');
    const res = await fetch(`/api/my/${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offer }),
    }).catch(() => null);
    if (res?.ok) { setPending((await res.json()).pendingOffer ?? offer); setState('idle'); }
    else setState('error');
  }

  const unchanged = offer.trim() === (pending ?? live ?? '');

  return (
    <form className="offer-form" onSubmit={save}>
      <label className="field">
        Your offer on the map
        <input className="input" value={offer} maxLength={120} placeholder="e.g. Kaju katli ₹50 off per kg"
          onChange={(e) => { setOffer(e.target.value); setState('idle'); }} />
      </label>
      {pending !== null && pending !== undefined && (
        <p className="pending-note">
          <b>Waiting for approval:</b> &ldquo;{pending || 'remove offer'}&rdquo;. Until then people see
          {live ? <> &ldquo;{live}&rdquo;.</> : ' no offer.'}
        </p>
      )}
      <button className="btn gold" disabled={state === 'saving' || unchanged}>
        {state === 'saving' ? 'Sending…' : 'Send new offer for approval'}
      </button>
      {state === 'error' && <span className="error">Could not send. Try again.</span>}
      <small className="muted">We check every offer so people can trust sweetspots.tech. Usually approved within a few hours.</small>
    </form>
  );
}
