/**
 * Server-signed visitor ids, "shown" receipts and privacy-safe network keys.
 * Together they make a shop's numbers count only real visitors who were
 * actually shown that shop:
 *
 *  - Visitor id: issued by the server with the map data and signed, so ids
 *    can no longer be made up offline.
 *  - Receipt: the feed signs (visitor, shop, 2-hour window) for every shop it
 *    returns. An event only counts with a valid receipt, so nobody can add
 *    views for a shop the server never showed them.
 *  - Network key: a keyed hash of (network address, browser type, IST day).
 *    It changes every day, cannot be turned back into an IP address, and is
 *    wiped from the database after 2 days. Used to cap how many "people" one
 *    phone or Wi-Fi network can add to a shop's numbers per day.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const DEV_SECRET = 'mapboard-dev-only-secret-change-me';

function secret(): string {
  const s = process.env.EVENT_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('EVENT_SECRET must be set (32+ random characters) in production');
  }
  return DEV_SECRET;
}

const mac = (data: string, bytes = 16) =>
  createHmac('sha256', secret()).update(data).digest().subarray(0, bytes).toString('base64url');

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// ---------- Visitor ids ---------------------------------------------------

export const SESSION_TTL_S = 24 * 3600;
export const SESSION_PATTERN = /^v1\.[a-f0-9]{24}\.\d{9,11}\.[A-Za-z0-9_-]{22}$/;

export function issueSession(nowMs = Date.now()): string {
  const body = `v1.${randomBytes(12).toString('hex')}.${Math.floor(nowMs / 1000)}`;
  return `${body}.${mac(`sid|${body}`)}`;
}

export function verifySession(sid: string | null | undefined, nowMs = Date.now()): boolean {
  if (!sid || !SESSION_PATTERN.test(sid)) return false;
  const cut = sid.lastIndexOf('.');
  const body = sid.slice(0, cut);
  if (!safeEqual(sid.slice(cut + 1), mac(`sid|${body}`))) return false;
  const issued = Number(body.split('.')[2]);
  const age = nowMs / 1000 - issued;
  return age >= -60 && age <= SESSION_TTL_S;
}

/** Keep a valid id, or start a new visit. */
export const ensureSession = (sid: string | null | undefined, nowMs = Date.now()) =>
  verifySession(sid, nowMs) ? sid! : issueSession(nowMs);

// ---------- "Shown" receipts ----------------------------------------------

const WINDOW_MS = 2 * 3600 * 1000;
export const RECEIPT_PATTERN = /^[A-Za-z0-9_-]{16}$/;

export function receipt(sid: string, listingId: string, nowMs = Date.now()): string {
  return mac(`shown|${sid}|${listingId}|${Math.floor(nowMs / WINDOW_MS)}`, 12);
}

/** Valid in the 2-hour window it was issued in and the next one (so 2–4 hours). */
export function verifyReceipt(r: string | null | undefined, sid: string, listingId: string, nowMs = Date.now()): boolean {
  if (!r || !RECEIPT_PATTERN.test(r)) return false;
  const w = Math.floor(nowMs / WINDOW_MS);
  return [w, w - 1].some((win) => safeEqual(r, mac(`shown|${sid}|${listingId}|${win}`, 12)));
}

// ---------- Network keys ----------------------------------------------------

/** IST calendar day, e.g. "2026-12-07". */
export const istDay = (nowMs = Date.now()) => new Date(nowMs + 330 * 60_000).toISOString().slice(0, 10);

export function networkKey(ip: string, userAgent: string, nowMs = Date.now()): string {
  return mac(`net|${istDay(nowMs)}|${ip}|${userAgent}`, 12);
}

/**
 * Client address. nginx sets X-Real-IP to the real address, overwriting
 * anything the browser sent (deploy/nginx.conf), and the app only listens on
 * 127.0.0.1, so it can't be reached around nginx. Fallback: the LAST
 * X-Forwarded-For entry, which our proxy added (earlier entries are
 * client-supplied and could be faked).
 */
export function clientIp(req: Request): string {
  const real = req.headers.get('x-real-ip')?.trim();
  if (real) return real;
  const fwd = req.headers.get('x-forwarded-for')?.split(',').map((x) => x.trim()).filter(Boolean);
  return fwd?.length ? fwd[fwd.length - 1] : 'unknown';
}

// ---------- Bots ------------------------------------------------------------

const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|headless|phantomjs|puppeteer|playwright|selenium|curl\/|wget|python-requests|python-urllib|aiohttp|httpclient|okhttp|go-http-client|java\/|axios\/|node-fetch|undici|postman|insomnia|scrapy|lighthouse|^$/i;

export const isBot = (userAgent: string | null) => BOT_UA.test((userAgent ?? '').trim());
