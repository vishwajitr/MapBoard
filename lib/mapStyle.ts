import type { StyleSpecification } from 'maplibre-gl';

/**
 * Free map tiles, no API key: OpenFreeMap (OpenStreetMap data, MIT-licensed
 * styles, no usage limits for reasonable traffic; see openfreemap.org).
 * Override with NEXT_PUBLIC_MAP_STYLE_URL (e.g. your own self-hosted tiles).
 */
export const MAP_STYLE: string | StyleSpecification =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron';

export const [AREA_LAT, AREA_LNG] = (process.env.NEXT_PUBLIC_AREA_CENTER ?? '19.2813,72.8605').split(',').map(Number);
