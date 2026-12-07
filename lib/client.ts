'use client';

/**
 * Visitor id for this tab. The server issues and signs it (it returns one with
 * every feed); we only keep the latest. No personal data in it.
 */
const SESSION_KEY = 'mb_session';
export const sessionId = (): string => sessionStorage.getItem(SESSION_KEY) ?? '';
export function setSession(sid: string | undefined) {
  if (sid && sid !== sessionId()) sessionStorage.setItem(SESSION_KEY, sid);
}

/**
 * "Shown" receipts from the server, per shop, with the visitor id each was
 * signed for. Events without one are not counted.
 */
const receipts = new Map<string, { receipt: string; sid: string }>();
export function rememberReceipts(items: Iterable<{ listing: { id: string }; receipt?: string } | null>, sid: string | undefined) {
  if (!sid) return;
  for (const i of items) if (i?.receipt) receipts.set(i.listing.id, { receipt: i.receipt, sid });
}

type EventType = 'view' | 'tap' | 'call' | 'whatsapp' | 'directions' | 'instagram' | 'save' | 'report';
interface QueuedEvent { listingId: string; placementId?: string | null; type: EventType }
interface SignedEvent extends QueuedEvent { receipt: string; sid: string }

let queue: SignedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const viewedOnce = new Set<string>();

function send(body: string, useBeacon: boolean) {
  if (useBeacon && navigator.sendBeacon) {
    navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' }));
  } else {
    fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
}

function flush(useBeacon = false) {
  if (!queue.length) return;
  const batch = queue.splice(0, queue.length);
  // One request per visitor id (normally just one).
  const bySid = new Map<string, SignedEvent[]>();
  for (const e of batch) bySid.set(e.sid, [...(bySid.get(e.sid) ?? []), e]);
  for (const [sid, evs] of bySid) {
    for (let i = 0; i < evs.length; i += 100) {
      const events = evs.slice(i, i + 100).map(({ sid: _sid, ...e }) => e);
      send(JSON.stringify({ sessionId: sid, events }), useBeacon);
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flush(true));
}

export function track(e: QueuedEvent, { flushNow = false } = {}) {
  const r = receipts.get(e.listingId);
  if (!r) return; // the server never showed this shop: nothing to count
  queue.push({ ...e, ...r });
  if (flushNow) return flush();
  if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 3000);
}

/** Pin views count once per listing per session; billboard views count each time (for the cap). */
export function trackViewOnce(listingId: string, placementId: string | null) {
  const k = `${listingId}:${placementId ?? ''}`;
  if (viewedOnce.has(k)) return;
  viewedOnce.add(k);
  track({ listingId, placementId, type: 'view' });
}

const SAVED = 'mb_saved';
export const savedIds = (): string[] => JSON.parse(localStorage.getItem(SAVED) ?? '[]');
/** Saving a shop counts as "liked your deal" in the owner's stats (once per shop per session). */
export function toggleSaved(id: string, placementId: string | null = null): string[] {
  const cur = new Set(savedIds());
  if (cur.has(id)) cur.delete(id);
  else {
    cur.add(id);
    const k = `save:${id}`;
    if (!viewedOnce.has(k)) {
      viewedOnce.add(k);
      track({ listingId: id, placementId, type: 'save' }, { flushNow: true });
    }
  }
  const next = [...cur];
  localStorage.setItem(SAVED, JSON.stringify(next));
  return next;
}
