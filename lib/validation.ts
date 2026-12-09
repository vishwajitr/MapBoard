import { z } from 'zod';
import { CATEGORIES } from './types';
import { PLANS } from './pricing';

const phone = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .transform((s) => (/^\d{10}$/.test(s) ? `+91${s}` : s))
  .pipe(z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'));

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().or(z.literal('').transform(() => undefined));
// http(s) only: a "javascript:" link in a shop's photo or reel would run script when clicked.
const url = z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).trim().max(500).optional()
  .or(z.literal('').transform(() => undefined));

// Approximate India bounds, including the island territories.
const locationRangeError = 'sweetspots.tech supports listings across India. Move the pin to your business location within India.';
const lat = z.coerce.number().min(6.5, { error: locationRangeError }).max(37.2, { error: locationRangeError });
const lng = z.coerce.number().min(68.0, { error: locationRangeError }).max(97.5, { error: locationRangeError });

export const zoneQuerySchema = z.object({ lat, lng });

export const signupSchema = z
  .object({
    kind: z.enum(['shop', 'creator']),
    name: z.string().trim().min(2).max(80),
    category: z.enum(CATEGORIES),
    phone,
    whatsapp: phone.optional().or(z.literal('').transform(() => undefined)),
    instagram: z
      .string().trim().max(60).optional()
      .transform((s) => (s ? s.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '') : undefined))
      .pipe(z.string().regex(/^[A-Za-z0-9._]{1,30}$/).optional()),
    photoUrl: url,
    reelUrl: url,
    offer: z.string().trim().max(120).optional(),
    address: z.string().trim().max(200).optional(),
    lat,
    lng,
    locationSource: z.enum(['pin', 'gps']),
    gpsAccuracyM: z.coerce.number().min(0).max(5000).optional(),
    hoursOpen: hhmm,
    hoursClose: hhmm,
    plan: z.enum(Object.keys(PLANS) as [keyof typeof PLANS, ...(keyof typeof PLANS)[]]),
    zoneId: z.string().max(80).optional(),
    headline: z.string().trim().max(60).optional(),
    consent: z.literal(true, { message: 'Please accept the listing rules' }),
  })
  .refine((d) => d.plan !== 'billboard_week' || !!d.zoneId, { message: 'Choose a billboard location', path: ['zoneId'] })
  .refine((d) => d.kind !== 'creator' || d.category === 'creator', { message: 'Creators use the creator category', path: ['category'] });
export type SignupInput = z.infer<typeof signupSchema>;

export const eventsSchema = z.object({
  sessionId: z.string().max(80),
  events: z
    .array(
      z.object({
        listingId: z.string().uuid(),
        placementId: z.string().uuid().nullable().optional(),
        type: z.enum(['view', 'tap', 'call', 'whatsapp', 'directions', 'instagram', 'save', 'report']),
        receipt: z.string().max(32).optional(), // proof the server showed this shop to this visitor
      }),
    )
    .min(1)
    .max(100),
});

export const feedQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(100).max(5000).default(3000),
  categories: z
    .string().optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : []))
    .pipe(z.array(z.enum(CATEGORIES))),
  openNow: z.enum(['1', '0', 'true', 'false']).optional().transform((v) => v === '1' || v === 'true'),
  sessionId: z.string().max(80).optional(), // server-signed; a missing or invalid one starts a new visit
});
