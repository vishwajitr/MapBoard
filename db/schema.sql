-- MapBoard schema (Postgres 14+ with PostGIS 3)
-- Idempotent: safe to run more than once.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Coverage regions MapBoard serves. India is seeded as the initial nationwide region;
-- local billboard zones can still be configured by neighborhood.
CREATE TABLE IF NOT EXISTS areas (
  id          TEXT PRIMARY KEY,                 -- e.g. 'india' or 'mira-road-east'
  name        TEXT NOT NULL,
  center      GEOGRAPHY(POINT, 4326) NOT NULL,
  boundary    GEOGRAPHY(POLYGON, 4326),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A shop or a creator. Every approved listing gets a free basic pin.
CREATE TABLE IF NOT EXISTS listings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id       TEXT NOT NULL REFERENCES areas(id),
  kind          TEXT NOT NULL CHECK (kind IN ('shop', 'creator')),
  name          TEXT NOT NULL,
  category      TEXT NOT NULL CHECK (category IN
                  ('food', 'beauty', 'tuition', 'health', 'fashion', 'services', 'creator')),
  phone         TEXT NOT NULL,                  -- E.164, e.g. +919812345678
  whatsapp      TEXT,
  instagram     TEXT,
  photo_url     TEXT,
  reel_url      TEXT,
  offer         TEXT,                           -- one-line offer, shown on the card
  address       TEXT,
  location      GEOGRAPHY(POINT, 4326) NOT NULL,
  location_source TEXT NOT NULL DEFAULT 'pin' CHECK (location_source IN ('pin', 'gps')),
  gps_accuracy_m  REAL,
  hours_open    TIME,                           -- local (IST) opening time; NULL = unknown
  hours_close   TIME,                           -- may be earlier than open (past midnight)
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
  review_note   TEXT,
  reports_count INT NOT NULL DEFAULT 0,         -- "report this listing" button
  -- Secret for the owner's private stats link (/my/<token>); no login needed.
  owner_token   TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS listings_location_gix ON listings USING GIST (location);
CREATE INDEX IF NOT EXISTS listings_status_idx ON listings (area_id, status);

-- Fixed billboard slots beside a named road or junction. At most max_slots
-- concurrent bookings per zone.
CREATE TABLE IF NOT EXISTS billboard_zones (
  id          TEXT PRIMARY KEY,                 -- e.g. 'station-road-west-exit'
  area_id     TEXT NOT NULL REFERENCES areas(id),
  road_name   TEXT NOT NULL,
  anchor      GEOGRAPHY(POINT, 4326) NOT NULL,  -- where the billboard is drawn
  bearing_deg REAL NOT NULL DEFAULT 0,          -- road direction, to angle the board
  zone        GEOGRAPHY(POLYGON, 4326) NOT NULL,-- visible when the viewport overlaps this
  price_week  INT NOT NULL CHECK (price_week BETWEEN 199 AND 499),
  max_slots   INT NOT NULL DEFAULT 5 CHECK (max_slots BETWEEN 1 AND 5)
);
CREATE INDEX IF NOT EXISTS billboard_zones_zone_gix ON billboard_zones USING GIST (zone);

-- A paid (or free-trial) placement: boost, creator pin, spotlight or billboard.
CREATE TABLE IF NOT EXISTS placements (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  format      TEXT NOT NULL CHECK (format IN ('boost', 'creator', 'spotlight', 'billboard')),
  zone_id     TEXT REFERENCES billboard_zones(id),
  headline    TEXT,                             -- billboard / spotlight copy
  image_url   TEXT,
  starts_at   TIMESTAMPTZ NOT NULL DEFAULT now(), -- reset when the placement goes live
  ends_at     TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
  price_inr   INT NOT NULL DEFAULT 0,           -- 0 for the free launch trial
  -- pending: waiting for listing approval and, if price_inr > 0, payment.
  -- Goes active when the listing is approved AND (price_inr = 0 OR paid_at IS NOT NULL).
  status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'active', 'cancelled', 'expired')),
  duration_days INT NOT NULL CHECK (duration_days > 0),
  is_launch_trial BOOLEAN NOT NULL DEFAULT false,
  razorpay_order_id TEXT UNIQUE,
  paid_at     TIMESTAMPTZ,
  payment_ref TEXT,                             -- verified UPI UTR or Razorpay payment id
  upi_utr_claimed TEXT,                         -- UTR the shop typed in after paying by UPI; admin verifies
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK ((format = 'billboard') = (zone_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS placements_live_idx ON placements (status, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS placements_zone_idx ON placements (zone_id) WHERE zone_id IS NOT NULL;

-- Every view and tap. session_id is a random per-tab id from the browser; no
-- personal data and no user location is stored.
CREATE TABLE IF NOT EXISTS events (
  id           BIGSERIAL PRIMARY KEY,
  listing_id   UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  placement_id UUID REFERENCES placements(id) ON DELETE SET NULL,
  type         TEXT NOT NULL CHECK (type IN
                 ('view', 'tap', 'call', 'whatsapp', 'directions', 'instagram', 'save', 'report')),
  session_id   TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_listing_time_idx ON events (listing_id, created_at);
CREATE INDEX IF NOT EXISTS events_session_idx ON events (session_id, placement_id);

-- Columns added after the first release (no-ops on a fresh database).
ALTER TABLE placements ADD COLUMN IF NOT EXISTS upi_utr_claimed TEXT;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS owner_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex');
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_type_check;
ALTER TABLE events ADD CONSTRAINT events_type_check CHECK (type IN
  ('view', 'tap', 'call', 'whatsapp', 'directions', 'instagram', 'save', 'report'));

-- Offer changes from the owner's stats page wait for approval (the live offer stays until then).
ALTER TABLE listings ADD COLUMN IF NOT EXISTS pending_offer TEXT;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS pending_offer_at TIMESTAMPTZ;
-- One-time secret for the approve link emailed to the admin; replaced by each new change.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS offer_review_token TEXT UNIQUE;
-- When the admin was last emailed about this listing's pending offer (throttles mail).
ALTER TABLE listings ADD COLUMN IF NOT EXISTS offer_mail_at TIMESTAMPTZ;

-- Fake-count protection (lib/signing.ts).
-- net_key: daily-rotating keyed hash of network address + browser type; never the IP itself.
-- Wiped after 2 days by `npm run daily`.
ALTER TABLE events ADD COLUMN IF NOT EXISTS net_key TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS day DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::date;
-- A person counts once per shop, action and day (views are kept per load for the billboard cap).
CREATE UNIQUE INDEX IF NOT EXISTS events_once_per_day_uix
  ON events (listing_id, session_id, type, day) WHERE type <> 'view';
CREATE INDEX IF NOT EXISTS events_netcap_idx ON events (listing_id, day, type, net_key);
CREATE INDEX IF NOT EXISTS events_netkey_cleanup_idx ON events (created_at) WHERE net_key IS NOT NULL;
