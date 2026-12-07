/**
 * The ad rule engine: given every candidate near the user (already filtered
 * to approved listings and live placements by the database), decide what this
 * session sees. Pure and deterministic so it can be unit tested.
 *
 * Rules
 *  - Pins: one pin per listing, using its best live format
 *    (boost > creator > basic). Filtered by radius, category and "open now".
 *    Boosted pins go to the top of the list, then creators, then basic pins;
 *    within a tier, nearest first. Ties among boosts rotate per session so no
 *    single paying shop always wins.
 *  - Billboards: fixed slots, shown regardless of category filters (they are
 *    hoardings). At most `maxSlotsPerZone` per zone; a placement that has hit
 *    its per-session view cap is dropped.
 *  - Spotlight: at most one per session (frequency cap), only within
 *    `spotlightRadiusM`. Rotates by session so every buyer gets exposure.
 *  - Deal of the day: one listing with an offer, rotated daily; paid
 *    placements first.
 */
import type { Candidate, Category, Feed, FeedItem, Format } from './types';

export interface RuleContext {
  now: Date;
  sessionId: string;
  radiusM: number;
  categories?: Category[]; // empty or undefined = all
  openNow?: boolean;
  /** Views already logged this session, keyed by placementId. */
  seenPlacements?: Record<string, number>;
  /** Whether a spotlight was already shown this session (any placement). */
  spotlightSeen?: boolean;
}

export const LIMITS = {
  maxPins: 200,
  maxSlotsPerZone: 5,
  billboardViewCapPerSession: 30,
  spotlightRadiusM: 2000,
} as const;

const PIN_TIER: Record<Format, number> = { boost: 3, creator: 2, basic: 1, spotlight: 0, billboard: 0 };

/** Minutes since midnight in India Standard Time (UTC+5:30, no DST). */
export function istMinutes(d: Date): number {
  return (d.getUTCHours() * 60 + d.getUTCMinutes() + 330) % 1440;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** null when hours are unknown. Handles shops that close after midnight. */
export function isOpenAt(open: string | null, close: string | null, now: Date): boolean | null {
  if (!open || !close) return null;
  const t = istMinutes(now);
  const o = toMinutes(open);
  const c = toMinutes(close);
  if (o === c) return true; // 24 hours
  return o < c ? t >= o && t < c : t >= o || t < c;
}

/** Small stable string hash (FNV-1a) for deterministic rotation. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function istDateKey(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function withMeta(c: Candidate, now: Date, rank: number): FeedItem {
  return { ...c, rank, openNow: isOpenAt(c.listing.hoursOpen, c.listing.hoursClose, now) };
}

export function selectFeed(candidates: Candidate[], ctx: RuleContext): Feed {
  const seen = ctx.seenPlacements ?? {};
  const cats = ctx.categories?.length ? new Set(ctx.categories) : null;

  const passesFilters = (c: Candidate) => {
    if (c.distanceM > ctx.radiusM) return false;
    if (cats && !cats.has(c.listing.category)) return false;
    if (ctx.openNow && isOpenAt(c.listing.hoursOpen, c.listing.hoursClose, ctx.now) === false) return false;
    return true;
  };

  // ---- Pins: best pin format per listing ---------------------------------
  const bestPin = new Map<string, Candidate>();
  for (const c of candidates) {
    if (PIN_TIER[c.format] === 0 || !passesFilters(c)) continue;
    const cur = bestPin.get(c.listing.id);
    if (!cur || PIN_TIER[c.format] > PIN_TIER[cur.format]) bestPin.set(c.listing.id, c);
  }
  const sessionSalt = hash(ctx.sessionId);
  const pins = [...bestPin.values()]
    .sort((a, b) => {
      const tier = PIN_TIER[b.format] - PIN_TIER[a.format];
      if (tier) return tier;
      if (a.format === 'boost') {
        // Rotate boosted shops within ~300 m bands so nearby boosts share the top spot.
        const band = Math.floor(a.distanceM / 300) - Math.floor(b.distanceM / 300);
        if (band) return band;
        return (hash(a.listing.id) ^ sessionSalt) - (hash(b.listing.id) ^ sessionSalt);
      }
      return a.distanceM - b.distanceM;
    })
    .slice(0, LIMITS.maxPins)
    .map((c, i) => withMeta(c, ctx.now, i + 1));

  // ---- Billboards: cap per zone and per-session views ----------------------
  const byZone = new Map<string, Candidate[]>();
  for (const c of candidates) {
    if (c.format !== 'billboard' || !c.zoneId) continue;
    if (c.placementId && (seen[c.placementId] ?? 0) >= LIMITS.billboardViewCapPerSession) continue;
    const list = byZone.get(c.zoneId) ?? [];
    list.push(c);
    byZone.set(c.zoneId, list);
  }
  const billboards: FeedItem[] = [];
  for (const list of byZone.values()) {
    list
      .sort((a, b) => (a.placementId ?? '').localeCompare(b.placementId ?? ''))
      .slice(0, LIMITS.maxSlotsPerZone)
      .forEach((c) => billboards.push(withMeta(c, ctx.now, billboards.length + 1)));
  }

  // ---- Spotlight: once per session --------------------------------------
  let spotlight: FeedItem | null = null;
  if (!ctx.spotlightSeen) {
    const pool = candidates
      .filter((c) => c.format === 'spotlight' && c.distanceM <= LIMITS.spotlightRadiusM)
      .filter((c) => !c.placementId || !seen[c.placementId])
      .sort((a, b) => (a.placementId ?? '').localeCompare(b.placementId ?? ''));
    if (pool.length) spotlight = withMeta(pool[sessionSalt % pool.length], ctx.now, 1);
  }

  // ---- Deal of the day: rotate daily, paid first --------------------------
  const withOffer = pins.filter((p) => p.listing.offer);
  const paid = withOffer.filter((p) => p.format !== 'basic');
  const dealPool = (paid.length ? paid : withOffer).slice().sort((a, b) => a.listing.id.localeCompare(b.listing.id));
  const dealOfTheDay = dealPool.length ? dealPool[hash(istDateKey(ctx.now)) % dealPool.length] : null;

  return { pins, billboards, spotlight, dealOfTheDay };
}
