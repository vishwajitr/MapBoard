/**
 * Starting prices from the plan (₹). To be tested with the first 30 shops,
 * not validated figures. Billboard prices come from each zone (₹199–499/week).
 */
export const PLANS = {
  free: { label: 'Free', priceInr: 0, days: 0 },
  boost_week: { label: 'Boost · 1 week', priceInr: 99, days: 7 },
  boost_month: { label: 'Boost · 1 month', priceInr: 299, days: 30 },
  creator_month: { label: 'Creator pin · 1 month', priceInr: 149, days: 30 },
  spotlight_day: { label: 'Spotlight · 1 day', priceInr: 49, days: 1 },
  billboard_week: { label: 'Road billboard · 1 week', priceInr: null, days: 7 },
} as const;
export type PlanId = keyof typeof PLANS;

export const PLAN_FORMAT: Record<Exclude<PlanId, 'free'>, 'boost' | 'creator' | 'spotlight' | 'billboard'> = {
  boost_week: 'boost',
  boost_month: 'boost',
  creator_month: 'creator',
  spotlight_day: 'spotlight',
  billboard_week: 'billboard',
};

/** Launch offer: the first N approved shops get a free Boost for this many days. */
export const LAUNCH = {
  freeBoostShops: Number(process.env.LAUNCH_FREE_BOOST_SHOPS ?? 30),
  freeBoostDays: Number(process.env.LAUNCH_FREE_BOOST_DAYS ?? 60),
};

/** Charge nobody until the map has this many weekly users (see README). */
export const paymentsEnabled = () => process.env.PAYMENTS_ENABLED === 'true';
