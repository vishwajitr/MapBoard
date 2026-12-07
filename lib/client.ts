'use client';

/** Random per-tab id; no personal data. Used only for frequency caps and unique-view counts. */
export function sessionId(): string {
  const key = 'mb_session';
  let id = sessionStorage.getItem(key);
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(key, id);
  }
  return id;
}

type EventType = 'view' | 'tap' | 'call' | 'whatsapp' | 'directions' | 'instagram' | 'save' | 'report';
interface QueuedEvent { listingId: string; placementId?: string | null; type: EventType }

let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const viewedOnce = new Set<string>();

function flush(useBeacon = false) {
  if (!queue.length) return;
  const body = JSON.stringify({ sessionId: sessionId(), events: queue.splice(0, 100) });
  if (useBeacon && navigator.sendBeacon) {
    navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' }));
  } else {
    fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
  if (queue.length) flush(useBeacon);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flush(true));
}

export function track(e: QueuedEvent, { flushNow = false } = {}) {
  queue.push(e);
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
