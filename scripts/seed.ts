/**
 * Seeds India coverage plus Mira Road East's local billboard zones. With --demo it also
 * adds clearly labelled demo listings so the map has something to show in
 * development. Never run --demo against production.
 *
 * Coordinates are approximate; check each zone on the map before selling it.
 */
import { pool, tx } from '../lib/db';

const INDIA = { id: 'india', name: 'India', lat: 20.5937, lng: 78.9629 };
const AREA = { id: 'mira-road-east', name: 'Mira Road East', lat: 19.2813, lng: 72.8605 };

// [id, road name, lat, lng, bearing, ₹/week]
const ZONES: [string, string, number, number, number, number][] = [
  ['station-road-east-exit', 'Station Road · East exit', 19.2809, 72.8579, 95, 499],
  ['shanti-nagar-main', 'Shanti Nagar main road', 19.2768, 72.8636, 20, 299],
  ['hatkesh-junction', 'Hatkesh junction', 19.2742, 72.8732, 75, 249],
  ['poonam-sagar-circle', 'Poonam Sagar circle', 19.2872, 72.8664, 0, 299],
  ['shanti-park-road', 'Shanti Park road', 19.2836, 72.8694, 110, 199],
];

// [name, category, lat, lng, offer, open, close, kind, plan]
const DEMO: [string, string, number, number, string | null, string, string, 'shop' | 'creator', string | null][] = [
  ['[Demo] Station Road Sweets', 'food', 19.2806, 72.8592, 'Fresh kaju katli ₹50 off per kg today', '08:00', '22:30', 'shop', 'boost'],
  ['[Demo] Shanti Nagar Salon', 'beauty', 19.2771, 72.8641, 'Haircut + head massage ₹199', '10:00', '21:00', 'shop', 'boost'],
  ['[Demo] Bright Minds Tuition', 'tuition', 19.2752, 72.8689, 'Free demo class for Std 8–10', '15:00', '21:00', 'shop', null],
  ['[Demo] Hatkesh Clinic', 'health', 19.2745, 72.8725, null, '09:00', '13:00', 'shop', null],
  ['[Demo] Poonam Sagar Cafe', 'food', 19.2869, 72.8672, 'Cold coffee 1+1 after 4 pm', '11:00', '01:00', 'shop', 'billboard'],
  ['[Demo] Mobile Point', 'services', 19.2817, 72.8611, 'Screen guard free with any cover', '10:30', '21:30', 'shop', 'spotlight'],
  ['[Demo] Trend Boutique', 'fashion', 19.2840, 72.8698, 'Navratri chaniya choli 20% off', '11:00', '21:00', 'shop', null],
  ['[Demo] Mira Road Food Walks', 'creator', 19.2826, 72.8630, 'New reel: 5 vada pav spots under ₹30', '00:00', '00:00', 'creator', 'creator'],
];

async function main() {
  const demo = process.argv.includes('--demo');
  await tx(async (c) => {
    await c.query(
      `INSERT INTO areas (id, name, center) VALUES ($1, $2, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, center = EXCLUDED.center`,
      [INDIA.id, INDIA.name, INDIA.lat, INDIA.lng],
    );
    await c.query(
      `INSERT INTO areas (id, name, center) VALUES ($1, $2, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, center = EXCLUDED.center`,
      [AREA.id, AREA.name, AREA.lat, AREA.lng],
    );
    for (const [id, road, lat, lng, bearing, price] of ZONES) {
      await c.query(
        `INSERT INTO billboard_zones (id, area_id, road_name, anchor, bearing_deg, zone, price_week)
         VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography, $6,
                 ST_Buffer(ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography, 250), $7)
         ON CONFLICT (id) DO UPDATE SET road_name = EXCLUDED.road_name, anchor = EXCLUDED.anchor,
                bearing_deg = EXCLUDED.bearing_deg, zone = EXCLUDED.zone, price_week = EXCLUDED.price_week`,
        [id, AREA.id, road, lat, lng, bearing, price],
      );
    }
    console.log(`India coverage, Mira Road area, and ${ZONES.length} billboard zones ready.`);

    if (!demo) return;
    await c.query(`DELETE FROM listings WHERE name LIKE '[Demo]%'`);
    for (const [i, [name, category, lat, lng, offer, open, close, kind, plan]] of DEMO.entries()) {
      const phone = `+9190000000${String(i).padStart(2, '0')}`;
      const l = await c.query(
        `INSERT INTO listings (area_id, kind, name, category, phone, whatsapp, offer, location, hours_open, hours_close,
                               status, approved_at, instagram, address)
         VALUES ($1,$2,$3,$4,$5,$5,$6, ST_SetSRID(ST_MakePoint($8, $7), 4326)::geography, $9, $10,
                 'approved', now(), $11, 'Mira Road East')
         RETURNING id`,
        [AREA.id, kind, name, category, phone, offer, lat, lng, open, close, kind === 'creator' ? 'instagram' : null],
      );
      if (!plan) continue;
      const zone = plan === 'billboard' ? 'poonam-sagar-circle' : null;
      await c.query(
        `INSERT INTO placements (listing_id, format, zone_id, headline, duration_days, status, starts_at, ends_at)
         VALUES ($1, $2, $3, $4, 30, 'active', now() - interval '1 hour', now() + interval '30 days')`,
        [l.rows[0].id, plan, zone, offer],
      );
    }
    console.log(`${DEMO.length} demo listings added.`);
  });
}

main().finally(() => pool().end());
