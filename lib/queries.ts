import { pool } from './db';
import type { Candidate, Format, Listing } from './types';

/** Billboards are loaded from a wider ring than pins: they are seen while panning. */
const BILLBOARD_RADIUS_M = 6000;

const LISTING_COLUMNS = `
  l.id, l.kind, l.name, l.category, l.phone, l.whatsapp, l.instagram, l.photo_url, l.reel_url,
  l.offer, l.address, ST_Y(l.location::geometry) AS lat, ST_X(l.location::geometry) AS lng,
  to_char(l.hours_open, 'HH24:MI') AS hours_open, to_char(l.hours_close, 'HH24:MI') AS hours_close`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rowToListing(r: any): Listing {
  return {
    id: r.id, kind: r.kind, name: r.name, category: r.category, phone: r.phone,
    whatsapp: r.whatsapp, instagram: r.instagram, photoUrl: r.photo_url, reelUrl: r.reel_url,
    offer: r.offer, address: r.address, lat: Number(r.lat), lng: Number(r.lng),
    hoursOpen: r.hours_open, hoursClose: r.hours_close,
  };
}

/** Every approved listing and live placement near a point, before ranking. */
export async function loadCandidates(lat: number, lng: number, radiusM: number): Promise<Candidate[]> {
  const db = pool();
  const point = 'ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography';

  const pinsAndPlacements = await db.query(
    `SELECT ${LISTING_COLUMNS},
            ST_Distance(l.location, ${point}) AS distance_m,
            p.id AS placement_id, p.format, p.headline, p.image_url
       FROM listings l
       LEFT JOIN placements p
              ON p.listing_id = l.id AND p.status = 'active'
             AND p.format IN ('boost', 'creator', 'spotlight')
             AND now() >= p.starts_at AND now() < p.ends_at
      WHERE l.status = 'approved'
        AND ST_DWithin(l.location, ${point}, $3)`,
    [lat, lng, radiusM],
  );

  const out: Candidate[] = [];
  const basicDone = new Set<string>();
  for (const r of pinsAndPlacements.rows) {
    const listing = rowToListing(r);
    const distanceM = Number(r.distance_m);
    if (!basicDone.has(listing.id)) {
      basicDone.add(listing.id);
      out.push({ listing, format: 'basic', placementId: null, distanceM });
    }
    if (r.placement_id) {
      out.push({
        listing, format: r.format as Format, placementId: r.placement_id, distanceM,
        headline: r.headline, imageUrl: r.image_url,
      });
    }
  }

  const billboards = await db.query(
    `SELECT ${LISTING_COLUMNS},
            ST_Distance(z.anchor, ${point}) AS distance_m,
            p.id AS placement_id, p.headline, p.image_url,
            z.id AS zone_id, z.road_name, z.bearing_deg,
            ST_Y(z.anchor::geometry) AS a_lat, ST_X(z.anchor::geometry) AS a_lng
       FROM placements p
       JOIN billboard_zones z ON z.id = p.zone_id
       JOIN listings l ON l.id = p.listing_id AND l.status = 'approved'
      WHERE p.format = 'billboard' AND p.status = 'active'
        AND now() >= p.starts_at AND now() < p.ends_at
        AND ST_DWithin(z.zone, ${point}, $3)`,
    [lat, lng, BILLBOARD_RADIUS_M],
  );
  for (const r of billboards.rows) {
    out.push({
      listing: rowToListing(r), format: 'billboard', placementId: r.placement_id,
      distanceM: Number(r.distance_m), zoneId: r.zone_id, roadName: r.road_name,
      anchor: { lat: Number(r.a_lat), lng: Number(r.a_lng) }, bearingDeg: Number(r.bearing_deg),
      headline: r.headline, imageUrl: r.image_url,
    });
  }
  return out;
}

/** What this browser session has already seen, for frequency caps. */
export async function loadSessionHistory(sessionId: string) {
  const res = await pool().query(
    `SELECT e.placement_id, p.format, count(*)::int AS n
       FROM events e JOIN placements p ON p.id = e.placement_id
      WHERE e.session_id = $1 AND e.type = 'view' AND e.created_at > now() - interval '12 hours'
      GROUP BY e.placement_id, p.format`,
    [sessionId],
  );
  const seenPlacements: Record<string, number> = {};
  let spotlightSeen = false;
  for (const r of res.rows) {
    seenPlacements[r.placement_id] = r.n;
    if (r.format === 'spotlight') spotlightSeen = true;
  }
  return { seenPlacements, spotlightSeen };
}
