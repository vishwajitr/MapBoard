---
name: security-check
description: Check MapBoard for vulnerabilities - vulnerable npm packages, SQL injection, XSS, missing auth on admin/owner routes, unvalidated input, leaked secrets and payment flaws. Use before every deploy, after adding a dependency or API route, or when asked to check security or vulnerabilities.
---

# MapBoard security check

Run every step, then report. Do not skip a step because an earlier one was clean.

## 1. Automated scan (dependencies + code patterns)

```bash
npm run security
```

This runs `scripts/security-scan.sh`, which:
- runs `npm audit --omit=dev` (packages that ship to production) and fails on **high** or **critical**
- runs `npm audit` for dev tools and reports, but does not fail
- greps the code for the risky patterns listed in step 2, and prints each hit with file:line

Fix vulnerable packages with `npm audit fix` (never `--force` without reading what it upgrades). If no fix exists, say whether the vulnerable code path is reachable in MapBoard.

## 2. Review every hit and these rules by hand

Read the code around each hit; a grep match is not a finding until you confirm it.

| Area | Rule | Where to look |
| --- | --- | --- |
| SQL injection | Every query uses `$1, $2…` parameters. Template strings in SQL may only insert **constants written in our code**, never request data. | `pool().query`, `c.query` in `app/api/**`, `lib/**`, `scripts/**` |
| XSS | `dangerouslySetInnerHTML` and `innerHTML` only take our constant icons (`lib/icons.ts`) or library output (`qrcode`). Shop-supplied text (name, offer, headline) is rendered with `textContent` or JSX only. | `components/MapApp.tsx`, `app/**/page.tsx` |
| Admin auth | Every handler under `app/api/admin/**` calls `isAdmin(req)` first. `ADMIN_TOKEN` must be 16+ characters (`lib/http.ts` refuses shorter). | `app/api/admin/**` |
| Owner links | `/my/<token>` and `/api/my/<token>` check the token format (32 hex) and only touch the listing with that `owner_token`. Tokens are never logged or put in analytics. | `app/my/**`, `app/api/my/**`, `lib/ownerStats.ts` |
| Input validation | Every POST body and query string goes through a zod schema (`lib/validation.ts` or inline) before use. Coordinates are bounded to the service area. | `app/api/**` |
| Links from shops | Photo, reel and Instagram values are validated (`url()` / handle regex). Outbound links use `rel="noopener noreferrer"`. A `javascript:` URL must never reach an `href` or `src`. | `lib/validation.ts`, `components/MapApp.tsx` |
| Payments | A placement goes live only via `activateReady` after admin approval **and** (price 0, admin-confirmed UTR, or Razorpay webhook with a valid HMAC signature and matching amount). Shops can claim a UTR but never mark themselves paid. | `lib/placements.ts`, `app/api/pay/**`, `app/api/admin/payments`, `app/api/payments/webhook` |
| Secrets | No `.env*` file (other than `.env.example`) is tracked by git; no keys or tokens in code. | `git ls-files`, grep in scan |
| Privacy | No resident location or personal data is stored. Events hold a server-signed visitor id and a daily-rotating network key (keyed hash, never the IP), wiped after 2 days by `npm run daily`. | `app/api/events`, `lib/signing.ts`, `scripts/daily.ts` |
| Fake counts | `/api/events` only counts: non-bot user agents, same-site requests, server-signed visitor ids, events carrying a valid "shown" receipt for that shop, at most 5 people per network per shop/action/day, one per person per shop/action/day. `EVENT_SECRET` (32+ chars) is set in production. The app listens on 127.0.0.1 only and nginx overwrites `X-Real-IP`, so the network cap can't be dodged by faking headers. Owner numbers are distinct people. | `lib/signing.ts`, `app/api/events/route.ts`, `deploy/` |
| Abuse | Write endpoints (`/api/events`, `/api/listings`, `/api/pay`, `/api/my`) are rate limited at nginx (`deploy/nginx.conf`). Session ids are made up by the browser, so nothing a visitor sends may hide, suspend or pay for a listing: reports only flag for admin review. | `deploy/nginx.conf`, `app/api/events/route.ts` |
| Offer review | Owner offer changes never go live without approval. The emailed `/review/offer/<token>` link only shows a page (GET changes nothing, so mail scanners can't approve); the decision is a POST that must match the text the reviewer saw. Admin mail is throttled per shop. | `lib/offers.ts`, `app/review/**`, `app/api/review/**`, `app/api/my/**` |
| Headers | `next.config.ts` sends the security headers on every page and `Referrer-Policy: no-referrer` on `/my`, `/pay`, `/admin`, `/review` (their URLs or pages hold secrets). | `next.config.ts` |

Also run the built-in `/security-review` on the current branch's changes when one is available.

## 3. Report

List findings most severe first. For each: **severity** (critical / high / medium / low), **file:line**, what an attacker could do, and the fix. Say plainly when a step found nothing. Do not claim the app is secure; say what was checked.
