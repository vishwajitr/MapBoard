# sweetspots.tech

A live map of local shops and creators across India. Businesses can rent fixed-price promoted pins and neighborhood billboards where inventory is configured. Residents discover today's nearby deals within 2–3 km. Shops get a simple stats page and a Monday report.

The first map view and initial billboard inventory are in Mira Road East; residents can use the location button to explore nearby listings anywhere in India. Shop pins are supported across India, while billboards are offered only within 6 km of configured road inventory.

Design and UX plan (7 screens, clickable): https://claude.ai/artifact/HALcw1eSWsah8p77o2vUTE

## What's in the MVP

| Who | Page | What it does |
| --- | --- | --- |
| Residents | `/` | Map with pins, road billboards, filters (open now, within 1 km, category), deal of the day, Nearby list with one spotlight per visit, saved shops, shop card with Call / WhatsApp / Directions / Instagram, report button |
| Shops & creators | `/join` | 2-step signup: details + GPS or pin location, then plan. Gets a private stats link |
| Shop owner | `/my/<token>` | Plain-words stats: saw your shop, opened your card, saved your deal, calls + WhatsApp chats, directions, compared with the period before; send a new offer line for approval |
| Shop owner | `/pay/<id>` | Pay by UPI (button + QR), then enter the UTR |
| Shop counter | `/standee/<id>` | Printable A6 card: "Find our offers on sweetspots.tech" + QR that opens the shop's card (`/?shop=<id>`) |
| You | `/admin` | Approve / reject / suspend listings, send owner links, print standees, confirm UPI payments, send Monday reports, copy today's deals round-up for Telegram / WhatsApp groups |

The app is a PWA: residents can install sweetspots.tech from Chrome ("Add to Home screen"), and it shows an offline screen without network. Listings are accepted across India; billboards can be booked only where local inventory has been configured.

The ad rule engine (`lib/ruleEngine.ts`) picks what each visitor sees. It ranks Boost above Creator above basic pins, then nearest first, and rotates tied boosts between visitors. Billboards are capped at 5 per road, with a per-visit view cap. Spotlight shows once per visit, within 2 km. Deal of the day rotates daily.

## Free by default

| Need | Free choice used | Optional paid upgrade |
| --- | --- | --- |
| Map tiles | [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data, no key) + MapLibre GL | Self-host tiles, or a MapTiler style via `NEXT_PUBLIC_MAP_STYLE_URL` |
| Database | Postgres + PostGIS on your own VPS | none |
| Payments | UPI deep link + QR to your own UPI ID; you confirm the UTR in `/admin` | Razorpay (`lib/razorpay.ts`, ~2% per payment) for automatic confirmation |
| Monday reports | `wa.me` links: `/admin` › reports, tap Send | WhatsApp Cloud API (Meta charges per template message) |
| Owner login | Secret link per shop, no OTP or SMS cost | none |
| Admin alerts | Email over any SMTP: Gmail app password or Brevo free plan (`SMTP_URL`). New signups and offer changes, each offer change with a review link | none |
| Fonts and icons | Inter + Space Grotesk (SIL OFL), hand-written SVG icons | none |

Nobody is charged while `PAYMENTS_ENABLED=false`: every plan is recorded at ₹0. The first 30 shops get a free 60-day Boost either way. Switch it on once the map has about 2,000 weekly users.

## Run it

Needs Node 20+ and Postgres 14+ with PostGIS 3.

```bash
cp .env.example .env.local   # set DATABASE_URL and ADMIN_TOKEN (16+ chars)
npm install
npm run db:migrate
npm run db:seed              # area + 5 billboard roads
npm run db:seed -- --demo    # optional: 8 "[Demo]" shops for local testing; never in production
npm run dev
npm test                     # rule engine + stats wording
```

Cron on the VPS (Monday reports at 9:00 IST; daily cleanup at 2:45 IST):

```bash
30 3 * * 1 cd /path/to/MapBoard && npm run report:weekly
15 21 * * * cd /path/to/MapBoard && npm run daily
```

It expires finished plans, frees billboard slots held by bookings left unpaid for 7 days, and prints each report with a Send link. The same list is in `/admin` › reports.

## Web app and Android app

One codebase serves both:

- **Web app:** the Next.js site. It works in any browser, and Chrome on Android offers "Add to Home screen" (PWA).
- **Android app** (`android/`): a Trusted Web Activity. It opens the web app full-screen in the phone's Chrome, with an in-app WebView fallback, so every web deploy updates the app too. Shop links and QR standees open in the app when it's installed.

GitHub Actions (`.github/workflows/android.yml`) builds the APK, to share directly, and the AAB, for the Play Store. It runs on every change under `android/`, or by hand from Actions › Android app › Run workflow. Download both from the run's **Artifacts**.

One-time setup:

1. Deploy the web app on your domain over HTTPS.
2. In GitHub › Settings › Secrets and variables › Actions, add the variable `MAPBOARD_HOST` = your domain (e.g. `mapboard.in`).
3. On your computer, run `scripts/android-keystore.sh` and add the 4 secrets it prints. Back up the `.jks` file and its password: without them the Play Store app can never be updated.
4. Run the workflow. Copy `ANDROID_CERT_SHA256` from the run summary into the server's `.env.local` and restart. `/.well-known/assetlinks.json` then proves the app and site belong together, so the browser bar disappears.
5. Play Store: upload the `.aab` (one-time $25 developer account). With Play App Signing, add Play's "App signing key" SHA-256 to `ANDROID_CERT_SHA256` too, comma-separated.

Until steps 1–3 are done, builds are debug-signed and point at a placeholder domain: they're for checking that the build works, not for users.

## Offer changes need your approval

When an owner edits their offer on `/my/<token>`, the old offer stays live and you get an email with a review link (at most one email per shop every 15 minutes). The link opens a page showing the current and new offer side by side, with Approve and Reject buttons. Opening the link changes nothing, so email scanners can't approve by accident. If the owner edits again before you decide, the same link shows the latest text, and an Approve for text you didn't see is refused. Without email set up, use `/admin` › offers.

## Shop numbers can't be faked

Every number on a shop's stats page and Monday report is distinct people, counted only when:

- the visitor id was issued and signed by the server (ids can't be made up),
- the server actually showed that shop to that visitor (a signed receipt from the map data, valid 2–4 hours),
- it isn't a bot or another website, and
- the same phone or Wi-Fi network has added at most 5 people to that shop for that action today.

Networks are told apart by a keyed hash that changes daily and is wiped after 2 days. No IP address is stored. If a shop's views still jump more than 5× above normal, mostly from a few networks or with almost no card opens, it shows in `/admin` › checks, and the owner sees "Checking" instead of the views number until the jump passes. Set `EVENT_SECRET` in production, and run `npm run daily` from cron.

## Deploy on your VPS (Hostinger or any Ubuntu server)

`deploy/setup-vps.sh` installs Postgres + PostGIS, nginx, free HTTPS (certbot) and pm2. `deploy/nginx.conf` adds rate limits on the write endpoints, and `deploy/ecosystem.config.cjs` keeps the app running.

## Security

Run the check before every deploy:

```bash
npm run security
```

It audits npm packages and scans the code for risky patterns. In Claude Code, `/security-check` (`.claude/skills/security-check/SKILL.md`) also walks through the manual checklist (SQL injection, XSS, admin/owner access, payments, secrets, abuse) and reports findings by severity.

## Notes

- Billboard road coordinates in `scripts/seed.ts` are approximate. Check each one on the map before selling it.
- Location never leaves the visitor's phone, except as the map centre used to fetch nearby pins. The server stores no location and no personal data for residents. Events carry a random per-tab id only.
- Reported listings move to the top of `/admin` › approved with a count. They are never hidden automatically, so a rival can't take a shop down with fake reports.
- Directions open Google Maps as a plain link (free, no API key).
