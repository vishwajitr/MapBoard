import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { bad } from '@/lib/http';
import { zoneQuerySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

/** GET /api/zones: billboard locations with free slots, for the signup form. */
export async function GET(req: Request) {
  const parsed = zoneQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return bad(parsed.error);
  const { lat, lng } = parsed.data;
  const res = await pool().query(
    `SELECT z.id, z.road_name, z.price_week, z.max_slots,
            ST_Y(z.anchor::geometry) AS lat, ST_X(z.anchor::geometry) AS lng,
            z.max_slots - count(p.id)::int AS free_slots
       FROM billboard_zones z
       LEFT JOIN placements p ON p.zone_id = z.id
             AND p.status IN ('active', 'pending') AND p.ends_at > now()
      WHERE ST_DWithin(z.zone, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, 6000)
      GROUP BY z.id ORDER BY z.road_name`,
    [lat, lng],
  );
  return NextResponse.json(res.rows.map((r) => ({ ...r, lat: Number(r.lat), lng: Number(r.lng) })));
}
