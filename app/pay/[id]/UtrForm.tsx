'use client';

import { useState } from 'react';

export default function UtrForm({ id, claimed }: { id: string; claimed: string | null }) {
  const [utr, setUtr] = useState(claimed ?? '');
  const [done, setDone] = useState(!!claimed);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch(`/api/pay/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ utr: utr.replace(/\s/g, '') }),
    }).catch(() => null);
    if (res?.ok) setDone(true);
    else setError((await res?.json().catch(() => null))?.issues?.[0]?.message ?? 'Could not save. Try again.');
  }

  if (done) return <div className="success"><p>Got it. We will confirm your payment and switch your plan on, usually within a few hours.</p></div>;
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        Paid? Enter the 12-digit UTR / UPI reference
        <input className="input" inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="e.g. 412345678901" />
      </label>
      {error && <span className="error">{error}</span>}
      <button className="btn">I have paid</button>
    </form>
  );
}
