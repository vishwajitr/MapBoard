import { describe, expect, it } from 'vitest';
import { isOpenAt, istMinutes, selectFeed, LIMITS, type RuleContext } from '../lib/ruleEngine';
import type { Candidate, Category, Format, Listing } from '../lib/types';

// 2026-12-07 12:00 IST = 06:30 UTC
const NOON_IST = new Date('2026-12-07T06:30:00Z');

function listing(id: string, over: Partial<Listing> = {}): Listing {
  return {
    id, kind: 'shop', name: `Shop ${id}`, category: 'food', phone: '+910000000000',
    whatsapp: null, instagram: null, photoUrl: null, reelUrl: null, offer: null, address: null,
    lat: 19.28, lng: 72.86, hoursOpen: '09:00', hoursClose: '21:00', ...over,
  };
}

function cand(id: string, format: Format, distanceM: number, extra: Partial<Candidate> = {}, l: Partial<Listing> = {}): Candidate {
  return { listing: listing(id, l), format, placementId: format === 'basic' ? null : `p-${id}-${format}`, distanceM, ...extra };
}

const ctx = (over: Partial<RuleContext> = {}): RuleContext => ({ now: NOON_IST, sessionId: 's1', radiusM: 3000, ...over });

describe('time helpers', () => {
  it('converts to IST', () => {
    expect(istMinutes(NOON_IST)).toBe(12 * 60);
  });
  it('handles normal and overnight hours', () => {
    expect(isOpenAt('09:00', '21:00', NOON_IST)).toBe(true);
    expect(isOpenAt('18:00', '02:00', NOON_IST)).toBe(false);
    expect(isOpenAt('18:00', '02:00', new Date('2026-12-07T19:30:00Z'))).toBe(true); // 01:00 IST
    expect(isOpenAt(null, '21:00', NOON_IST)).toBeNull();
  });
});

describe('pins', () => {
  it('keeps one pin per listing using the best format', () => {
    const feed = selectFeed([cand('a', 'basic', 100), cand('a', 'boost', 100)], ctx());
    expect(feed.pins).toHaveLength(1);
    expect(feed.pins[0].format).toBe('boost');
  });

  it('ranks boost > creator > basic, then nearest first', () => {
    const feed = selectFeed(
      [
        cand('near-basic', 'basic', 50),
        cand('far-basic', 'basic', 900),
        cand('creator', 'creator', 800, {}, { kind: 'creator', category: 'creator' }),
        cand('boost', 'boost', 1500),
      ],
      ctx(),
    );
    expect(feed.pins.map((p) => p.listing.id)).toEqual(['boost', 'creator', 'near-basic', 'far-basic']);
    expect(feed.pins.map((p) => p.rank)).toEqual([1, 2, 3, 4]);
  });

  it('applies radius, category and open-now filters', () => {
    const all = [
      cand('in', 'basic', 900),
      cand('out', 'basic', 1100),
      cand('salon', 'basic', 100, {}, { category: 'beauty' }),
      cand('closed', 'basic', 100, {}, { hoursOpen: '18:00', hoursClose: '23:00' }),
      cand('unknown-hours', 'basic', 100, {}, { hoursOpen: null, hoursClose: null }),
    ];
    const ids = (c: Partial<RuleContext>) => selectFeed(all, ctx(c)).pins.map((p) => p.listing.id).sort();
    expect(ids({ radiusM: 1000 })).not.toContain('out');
    expect(ids({ categories: ['beauty' as Category] })).toEqual(['salon']);
    // Unknown hours are not hidden by "open now"; known-closed shops are.
    expect(ids({ openNow: true })).not.toContain('closed');
    expect(ids({ openNow: true })).toContain('unknown-hours');
  });

  it('rotates tied boosts between sessions', () => {
    const boosts = Array.from({ length: 6 }, (_, i) => cand(`b${i}`, 'boost', 100));
    const tops = new Set(
      Array.from({ length: 40 }, (_, i) => selectFeed(boosts, ctx({ sessionId: `s${i}` })).pins[0].listing.id),
    );
    expect(tops.size).toBeGreaterThan(1);
  });
});

describe('billboards', () => {
  const bb = (id: string, zone: string) => cand(id, 'billboard', 5000, { zoneId: zone, roadName: 'Station Rd' });

  it('ignores category filters and radius', () => {
    const feed = selectFeed([bb('x', 'z1')], ctx({ categories: ['beauty'], radiusM: 500 }));
    expect(feed.billboards).toHaveLength(1);
  });

  it('caps slots per zone', () => {
    const many = Array.from({ length: 8 }, (_, i) => bb(`b${i}`, 'z1'));
    expect(selectFeed(many, ctx()).billboards).toHaveLength(LIMITS.maxSlotsPerZone);
  });

  it('drops placements past the session view cap', () => {
    const feed = selectFeed([bb('x', 'z1')], ctx({ seenPlacements: { 'p-x-billboard': LIMITS.billboardViewCapPerSession } }));
    expect(feed.billboards).toHaveLength(0);
  });

  it('billboards do not create map pins', () => {
    expect(selectFeed([bb('x', 'z1')], ctx()).pins).toHaveLength(0);
  });
});

describe('spotlight', () => {
  const sp = (id: string, d = 500) => cand(id, 'spotlight', d, { headline: 'Grand opening' });

  it('shows one spotlight per session', () => {
    expect(selectFeed([sp('a'), sp('b')], ctx()).spotlight).not.toBeNull();
    expect(selectFeed([sp('a'), sp('b')], ctx({ spotlightSeen: true })).spotlight).toBeNull();
  });

  it('only within the 2 km spotlight radius', () => {
    expect(selectFeed([sp('far', 2500)], ctx()).spotlight).toBeNull();
  });
});

describe('deal of the day', () => {
  it('prefers paid placements with an offer and is stable within a day', () => {
    const all = [
      cand('basic-offer', 'basic', 100, {}, { offer: '10% off' }),
      cand('boost-offer', 'boost', 200, {}, { offer: 'Buy 1 get 1' }),
      cand('boost-no-offer', 'boost', 200),
    ];
    const a = selectFeed(all, ctx()).dealOfTheDay;
    const b = selectFeed(all, ctx({ sessionId: 'other', now: new Date('2026-12-07T15:00:00Z') })).dealOfTheDay;
    expect(a?.listing.id).toBe('boost-offer');
    expect(b?.listing.id).toBe(a?.listing.id);
  });
});
