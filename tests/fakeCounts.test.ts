import { describe, expect, it } from 'vitest';
import {
  clientIp, ensureSession, isBot, issueSession, networkKey, receipt, verifyReceipt, verifySession,
} from '../lib/signing';
import { isSuspicious } from '../lib/anomaly';

const T = Date.parse('2026-12-07T06:30:00Z');
const SHOP = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('visitor ids', () => {
  it('accepts ids the server issued', () => {
    expect(verifySession(issueSession(T), T)).toBe(true);
  });
  it('rejects made-up, edited and expired ids', () => {
    expect(verifySession('0123456789abcdef01234567', T)).toBe(false); // the old browser-made format
    const sid = issueSession(T);
    const edited = sid.replace(/\.(\d+)\./, (_m, t) => `.${Number(t) + 1}.`);
    expect(verifySession(edited, T)).toBe(false);
    expect(verifySession(sid.slice(0, -1) + (sid.endsWith('A') ? 'B' : 'A'), T)).toBe(false);
    expect(verifySession(sid, T + 25 * 3600 * 1000)).toBe(false);
    expect(verifySession(undefined, T)).toBe(false);
  });
  it('keeps a valid id and replaces an invalid one', () => {
    const sid = issueSession(T);
    expect(ensureSession(sid, T)).toBe(sid);
    expect(ensureSession('fake', T)).not.toBe('fake');
  });
});

describe('"shown" receipts', () => {
  const sid = issueSession(T);
  it('are valid only for the same visitor and shop', () => {
    const r = receipt(sid, SHOP, T);
    expect(verifyReceipt(r, sid, SHOP, T)).toBe(true);
    expect(verifyReceipt(r, sid, OTHER, T)).toBe(false);
    expect(verifyReceipt(r, issueSession(T), SHOP, T)).toBe(false);
    expect(verifyReceipt(undefined, sid, SHOP, T)).toBe(false);
  });
  it('expire after 2–4 hours', () => {
    const r = receipt(sid, SHOP, T);
    expect(verifyReceipt(r, sid, SHOP, T + 2 * 3600 * 1000)).toBe(true);
    expect(verifyReceipt(r, sid, SHOP, T + 5 * 3600 * 1000)).toBe(false);
  });
});

describe('network keys', () => {
  it('are stable within a day, change across days, and hide the IP', () => {
    const a = networkKey('49.36.1.2', 'Mozilla/5.0 Android', T);
    expect(networkKey('49.36.1.2', 'Mozilla/5.0 Android', T + 3600 * 1000)).toBe(a);
    expect(networkKey('49.36.1.2', 'Mozilla/5.0 Android', T + 24 * 3600 * 1000)).not.toBe(a);
    expect(networkKey('49.36.1.3', 'Mozilla/5.0 Android', T)).not.toBe(a);
    expect(a).not.toContain('49.36');
  });
  it('take the address from nginx, not from what the client sent', () => {
    const req = (h: Record<string, string>) => new Request('http://x/', { headers: h });
    expect(clientIp(req({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '6.6.6.6, 1.1.1.1' }))).toBe('1.1.1.1');
    expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 2.2.2.2' }))).toBe('2.2.2.2'); // first entry is client-supplied
  });
});

describe('bots', () => {
  it('drops tools and headless browsers, keeps phones', () => {
    for (const ua of ['curl/8.5', 'python-requests/2.31', 'Mozilla/5.0 HeadlessChrome/120', 'Googlebot/2.1', '', null]) {
      expect(isBot(ua)).toBe(true);
    }
    expect(isBot('Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36')).toBe(false);
  });
});

describe('unusual jumps', () => {
  const base = { views24h: 200, baselineDaily: 10, top3Share: 0.1, openRate: 0.2 };
  it('flags a big jump from a few networks or with no card opens', () => {
    expect(isSuspicious({ ...base, top3Share: 0.6 })).toBe(true);
    expect(isSuspicious({ ...base, openRate: 0.005 })).toBe(true);
  });
  it('does not flag real growth: spread across networks with normal opens', () => {
    expect(isSuspicious(base)).toBe(false);
  });
  it('does not flag small shops or normal days', () => {
    expect(isSuspicious({ ...base, views24h: 25, top3Share: 0.9 })).toBe(false);
    expect(isSuspicious({ ...base, baselineDaily: 50, top3Share: 0.9 })).toBe(false);
  });
});
