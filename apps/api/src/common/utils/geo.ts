import {
  assessNominatimResults,
  type GeocodeAssessment,
  type NominatimHit,
} from './geo-quality';

export type GeoPoint = { lat: number; lng: number };

const geoCache = new Map<string, GeoPoint | null>();
const nominatimRawCache = new Map<string, NominatimHit[]>();

export function parseCoord(value?: string): number | null {
  if (value == null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isFiniteCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isValidLatLng(point: {
  lat?: unknown;
  lng?: unknown;
}): point is GeoPoint {
  return (
    isFiniteCoord(point.lat) &&
    isFiniteCoord(point.lng) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

export function haversineKm(
  from: GeoPoint,
  to: { lat?: number | null; lng?: number | null },
): number | null {
  if (to.lat == null || to.lng == null) return null;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const earthKm = 6371;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) *
      Math.cos(toRad(to.lat)) *
      Math.sin(dLng / 2) ** 2;
  return earthKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function nominatimSearchRaw(
  cacheKey: string,
  query: string,
  limit = 2,
): Promise<NominatimHit[]> {
  const key = `${cacheKey.trim().toLowerCase()}#${limit}`;
  if (nominatimRawCache.has(key)) {
    return nominatimRawCache.get(key) ?? [];
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', String(limit));

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'AfterApp/1.0 (https://app-after.com.br)',
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return [];
    }
    const data = (await res.json()) as NominatimHit[];
    nominatimRawCache.set(key, data);
    return data;
  } catch {
    return [];
  }
}

async function nominatimSearch(cacheKey: string, query: string): Promise<GeoPoint | null> {
  const key = cacheKey.trim().toLowerCase();
  if (!key) return null;
  if (geoCache.has(key)) {
    return geoCache.get(key) ?? null;
  }

  const data = await nominatimSearchRaw(cacheKey, query, 1);
  const first = data[0];
  const lat = first?.lat != null ? Number(first.lat) : NaN;
  const lng = first?.lon != null ? Number(first.lon) : NaN;
  const point = isValidLatLng({ lat, lng }) ? { lat, lng } : null;
  geoCache.set(key, point);
  return point;
}

export async function geocodeVenueProfileAssessed(input: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
}): Promise<GeocodeAssessment> {
  const query = venueProfileGeoQuery(input);
  if (!query) {
    return { point: null, precision: 'failed', status: 'failed' };
  }
  const cacheKey = `venue-assessed:${query}`;
  const hits = await nominatimSearchRaw(cacheKey, query, 2);
  const assessed = assessNominatimResults(hits, {
    city: input.city ?? '',
    state: input.state ?? '',
    address: input.address,
  });
  if (assessed.point) {
    geoCache.set(cacheKey.toLowerCase(), assessed.point);
  }
  return assessed;
}

export async function geocodeCity(city: string): Promise<GeoPoint | null> {
  const name = city.trim();
  if (!name) return null;
  return nominatimSearch(`city:${name}`, `${name}, Brasil`);
}

export async function geocodePlace(query: string): Promise<GeoPoint | null> {
  const q = query.trim();
  if (!q) return null;
  return nominatimSearch(`place:${q}`, q);
}

export function contactsStreetAddress(contacts: unknown): string {
  if (!contacts || typeof contacts !== 'object' || Array.isArray(contacts)) {
    return '';
  }
  const address = (contacts as { address?: unknown }).address;
  return typeof address === 'string' ? address.trim() : '';
}

/** Query for the street address saved on the venue profile. */
export function venueProfileGeoQuery(input: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
}): string | null {
  const address = input.address?.trim() ?? '';
  if (!address) return null;
  const parts = [address, input.city?.trim(), input.state?.trim(), 'Brasil'].filter(
    (part) => part,
  );
  return parts.join(', ');
}

export async function geocodeVenueProfile(input: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
}): Promise<GeoPoint | null> {
  const assessed = await geocodeVenueProfileAssessed(input);
  return assessed.status === 'approved' ? assessed.point : null;
}

/** Stored coordinates, or geocode from profile address when missing. */
export async function resolveVenueMapPoint(venue: {
  lat?: number | null;
  lng?: number | null;
  contacts: unknown;
  city: string | null;
  state: string | null;
}): Promise<GeoPoint | null> {
  if (isValidLatLng(venue)) {
    return { lat: venue.lat, lng: venue.lng };
  }
  return geocodeVenueProfile({
    address: contactsStreetAddress(venue.contacts),
    city: venue.city,
    state: venue.state,
  });
}
