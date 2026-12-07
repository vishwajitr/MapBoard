'use client';

import { useState } from 'react';

export default function OfferForm({ token, initial }: { token: string; initial: string | null }) {
  const [offer, setOffer] = useState(initial ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState('saving');
    const res = await fetch(`/api/my/${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offer }),
    }).catch(() => null);
    setState(res?.ok ? 'saved' : 'error');
  }

  return (
    <form className="offer-form" onSubmit={save}>
      <label className="field">
        Your offer on the map
        <input className="input" value={offer} maxLength={120} placeholder="e.g. Kaju katli ₹50 off per kg"
          onChange={(e) => { setOffer(e.target.value); setState('idle'); }} />
      </label>
      <button className="btn gold" disabled={state === 'saving'}>
        {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved. It is live now.' : 'Update offer'}
      </button>
      {state === 'error' && <span className="error">Could not save. Try again.</span>}
    </form>
  );
}
