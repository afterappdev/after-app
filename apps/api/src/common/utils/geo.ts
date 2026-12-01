type GeoPoint = { lat: number; lng: number };

const geoCache = new Map<string, GeoPoint | null>();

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

async function nominatimSearch(cacheKey: string, query: string): Promise<GeoPoint | null> {
  const key = cacheKey.trim().toLowerCase();
  if (!key) return null;
  if (geoCache.has(key)) {
    return geoCache.get(key) ?? null;
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '1');

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'AfterApp/1.0 (https://app-after.com.br)',
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const first = data[0];
    const lat = first?.lat != null ? Number(first.lat) : NaN;
    const lng = first?.lon != null ? Number(first.lon) : NaN;
    const point = isValidLatLng({ lat, lng }) ? { lat, lng } : null;
    geoCache.set(key, point);
    return point;
  } catch {
    return null;
  }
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

function normalizeBrazilianStreetAddress(address: string): string {
  let line = address.trim();
  if (!line) return line;
  const replacements: Array<[RegExp, string]> = [
    [/\bJd\.?\s+/gi, 'Jardim '],
    [/\bAv\.?\s+/gi, 'Avenida '],
    [/\bR\.?\s+/gi, 'Rua '],
    [/\bAl\.?\s+/gi, 'Alameda '],
    [/\bRod\.?\s+/gi, 'Rodovia '],
    [/\bEst\.?\s+/gi, 'Estrada '],
    [/\bPça\.?\s+/gi, 'Praça '],
    [/\bTv\.?\s+/gi, 'Travessa '],
  ];
  for (const [pattern, value] of replacements) {
    line = line.replace(pattern, value);
  }
  line = line.replace(/Kubistichek/gi, 'Kubitschek');
  return line.replace(/\s+/g, ' ').trim();
}

/** Queries tried in order until Nominatim returns a point. */
export function geocodeVenueProfileQueries(input: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
}): string[] {
  const raw = input.address?.trim() ?? '';
  if (!raw) return [];
  const city = input.city?.trim() ?? '';
  const state = input.state?.trim() ?? '';
  const suffix = [city, state, 'Brasil'].filter((part) => part);
  const seen = new Set<string>();
  const queries: string[] = [];
  const push = (street: string) => {
    const part = street.trim();
    if (!part) return;
    const query = [...[part], ...suffix].join(', ');
    if (seen.has(query)) return;
    seen.add(query);
    queries.push(query);
  };

  const normalized = normalizeBrazilianStreetAddress(raw);
  push(normalized);

  const beforeDash = normalized.split(/\s+-\s+/)[0]?.trim() ?? '';
  if (beforeDash && beforeDash !== normalized) {
    push(beforeDash);
  }

  const parts = normalized
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    push(parts.slice(0, 2).join(', '));
  }
  if (parts.length >= 1) {
    push(parts[0]!);
  }

  return queries;
}

/** Query for the street address saved on the venue profile. */
export function venueProfileGeoQuery(input: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
}): string | null {
  return geocodeVenueProfileQueries(input)[0] ?? null;
}

export async function geocodeVenueProfile(input: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
}): Promise<GeoPoint | null> {
  for (const query of geocodeVenueProfileQueries(input)) {
    const point = await geocodePlace(query);
    if (point) return point;
  }
  return null;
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
