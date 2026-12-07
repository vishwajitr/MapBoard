export const CATEGORIES = ['food', 'beauty', 'tuition', 'health', 'fashion', 'services', 'creator'] as const;
export type Category = (typeof CATEGORIES)[number];

export type Format = 'basic' | 'boost' | 'creator' | 'spotlight' | 'billboard';

export interface Listing {
  id: string;
  kind: 'shop' | 'creator';
  name: string;
  category: Category;
  phone: string;
  whatsapp: string | null;
  instagram: string | null;
  photoUrl: string | null;
  reelUrl: string | null;
  offer: string | null;
  address: string | null;
  lat: number;
  lng: number;
  hoursOpen: string | null; // "HH:MM" IST
  hoursClose: string | null;
}

/** A listing or placement that could be shown, before the rule engine runs. */
export interface Candidate {
  listing: Listing;
  format: Format;
  placementId: string | null;
  distanceM: number;
  // billboard / spotlight only
  zoneId?: string | null;
  roadName?: string | null;
  anchor?: { lat: number; lng: number } | null;
  bearingDeg?: number | null;
  headline?: string | null;
  imageUrl?: string | null;
}

export interface FeedItem extends Candidate {
  rank: number;
  openNow: boolean | null;
  /** Signed proof that the server showed this shop to this visitor (lib/signing.ts). */
  receipt?: string;
}

export interface Feed {
  pins: FeedItem[]; // basic, boost and creator pins, ranked for the list view
  billboards: FeedItem[];
  spotlight: FeedItem | null;
  dealOfTheDay: FeedItem | null;
  /** The visitor id to use from now on (server-signed). */
  session?: string;
}
