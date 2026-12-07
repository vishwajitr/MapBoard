import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** GET /api/zones: billboard locations with free slots, for the signup form. */
export async function GET() {
  const res = await pool().query(
    `SELECT z.id, z.road_name, z.price_week, z.max_slots,
            ST_Y(z.anchor::geometry) AS lat, ST_X(z.anchor::geometry) AS lng,
            z.max_slots - count(p.id)::int AS free_slots
       FROM billboard_zones z
       LEFT JOIN placements p ON p.zone_id = z.id
             AND p.status IN ('active', 'pending') AND p.ends_at > now()
      GROUP BY z.id ORDER BY z.road_name`,
  );
  return NextResponse.json(res.rows.map((r) => ({ ...r, lat: Number(r.lat), lng: Number(r.lng) })));
}
