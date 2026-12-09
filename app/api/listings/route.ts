import { NextResponse } from 'next/server';
import { tx } from '@/lib/db';
import { signupSchema } from '@/lib/validation';
import { bad } from '@/lib/http';
import { LAUNCH, PLAN_FORMAT, PLANS, paymentsEnabled } from '@/lib/pricing';
import { freeSlots } from '@/lib/placements';
import { publicUrl, sendAdminMail } from '@/lib/mail';

const AREA_ID = process.env.AREA_ID ?? 'india';

/**
 * POST /api/listings: shop or creator signup (web form; the WhatsApp bot can
 * post here too). Creates a pending listing and, for a paid plan, a pending
 * placement. Nothing goes live until an admin approves it.
 */
export async function POST(req: Request) {
  const parsed = signupSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error);
  const d = parsed.data;

  try {
    const result = await tx(async (c) => {
      // Prevent duplicate listings nearby without blocking the same business in another Indian city.
      const dup = await c.query(
        `SELECT 1 FROM listings
          WHERE phone = $1 AND kind = $2 AND status <> 'rejected'
            AND ST_DWithin(location, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography, 250)`,
        [d.phone, d.kind, d.lat, d.lng],
      );
      if (dup.rowCount) throw new UserError('This number already has a listing. Message us on WhatsApp to change it.', 409);

      const listing = await c.query(
        `INSERT INTO listings (area_id, kind, name, category, phone, whatsapp, instagram, photo_url, reel_url,
                               offer, address, location, location_source, gps_accuracy_m, hours_open, hours_close)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, ST_SetSRID(ST_MakePoint($13, $12), 4326)::geography,
                 $14,$15,$16,$17)
         RETURNING id, owner_token`,
        [AREA_ID, d.kind, d.name, d.category, d.phone, d.whatsapp ?? d.phone, d.instagram ?? null,
         d.photoUrl ?? null, d.reelUrl ?? null, d.offer ?? null, d.address ?? null, d.lat, d.lng,
         d.locationSource, d.gpsAccuracyM ?? null, d.hoursOpen ?? null, d.hoursClose ?? null],
      );
      const listingId: string = listing.rows[0].id;
      const ownerUrl = `/my/${listing.rows[0].owner_token}`;

      let plan = d.plan;
      let launchTrial = false;
      // Launch offer: the first shops choosing Free get a free Boost; early creators a free creator pin.
      if (plan === 'free') {
        const trials = await c.query(`SELECT count(*)::int AS n FROM placements WHERE is_launch_trial`);
        if (trials.rows[0].n < LAUNCH.freeBoostShops) {
          plan = d.kind === 'creator' ? 'creator_month' : 'boost_week';
          launchTrial = true;
        }
      }
      if (plan === 'free') return { listingId, ownerUrl, placement: null };

      const format = PLAN_FORMAT[plan];
      let price = PLANS[plan].priceInr ?? 0;
      let days: number = PLANS[plan].days;
      let zoneId: string | null = null;
      if (format === 'billboard') {
        const slots = await freeSlots(c, d.zoneId!);
        if (!slots) throw new UserError('Unknown billboard location', 400);
        if (slots.free <= 0) throw new UserError('That billboard location is full. Pick another one.', 409);
        zoneId = d.zoneId!;
        price = slots.priceWeek;
      }
      if (launchTrial) days = d.kind === 'creator' ? 30 : LAUNCH.freeBoostDays;
      if (launchTrial || !paymentsEnabled()) price = 0; // no charges until the map has real users

      const placement = await c.query(
        `INSERT INTO placements (listing_id, format, zone_id, headline, price_inr, duration_days, is_launch_trial)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, format, price_inr, duration_days`,
        [listingId, format, zoneId, d.headline ?? d.offer ?? null, price, days, launchTrial],
      );
      return { listingId, ownerUrl, placement: placement.rows[0] };
    });
    // Sent after the signup is saved; a mail failure is logged and never loses a signup.
    await sendAdminMail(
      `sweetspots.tech: new ${d.kind} to review: ${d.name}`,
      `${d.name} (${d.category}, ${d.phone}) signed up${result.placement ? ` with ${result.placement.format}` : ''}.\n` +
      `Offer: ${d.offer || '(none)'}\n\nReview it: ${publicUrl(req)}/admin`,
    );
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    if (e instanceof UserError) return bad(e.message, e.status);
    throw e;
  }
}

class UserError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}
