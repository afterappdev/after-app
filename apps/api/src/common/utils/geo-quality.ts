type GeoPoint = { lat: number; lng: number };

function streetFromContext(address?: string | null): string {
  return typeof address === 'string' ? address.trim() : '';
}

type NominatimAddress = {
  road?: string;
  house_number?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  state?: string;
  state_district?: string;
};

export type NominatimHit = {
  lat?: string;
  lon?: string;
  display_name?: string;
  type?: string;
  class?: string;
  importance?: number;
  address?: NominatimAddress;
};

export type GeocodePrecision =
  | 'house'
  | 'street'
  | 'area'
  | 'municipality'
  | 'rejected';

export type GeocodeAssessment = {
  point: GeoPoint | null;
  precision: GeocodePrecision | 'failed';
  status: 'approved' | 'ambiguous' | 'generic' | 'mismatch' | 'failed';
  detail?: string;
};

const SAO_PAULO_STATE_NAMES = ['SÃO PAULO', 'SAO PAULO', 'SP'];

export function isUsableStoredCoord(point: {
  lat?: unknown;
  lng?: unknown;
}): boolean {
  if (
    typeof point.lat !== 'number' ||
    typeof point.lng !== 'number' ||
    !Number.isFinite(point.lat) ||
    !Number.isFinite(point.lng)
  ) {
    return false;
  }
  if (point.lat < -90 || point.lat > 90 || point.lng < -180 || point.lng > 180) {
    return false;
  }
  if (point.lat === 0 && point.lng === 0) {
    return false;
  }
  return true;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase();
}

function municipalityFromHit(hit: NominatimHit): string {
  const addr = hit.address ?? {};
  return (
    addr.city ?? addr.town ?? addr.village ?? addr.municipality ?? ''
  ).trim();
}

function stateMatchesUf(hit: NominatimHit, uf: string): boolean {
  const stateRaw = hit.address?.state ?? '';
  if (!stateRaw) return true;
  const state = normalizeForMatch(stateRaw);
  const expected = uf.trim().toUpperCase();
  if (expected.length === 2 && state.includes(expected.toLowerCase())) {
    return true;
  }
  if (expected === 'SP') {
    return SAO_PAULO_STATE_NAMES.some((name) =>
      state.includes(normalizeForMatch(name)),
    );
  }
  return state.includes(normalizeForMatch(expected)) || expected.length > 2;
}

function cityMatches(hit: NominatimHit, city: string): boolean {
  const found = municipalityFromHit(hit);
  if (!found || !city.trim()) return true;
  const a = normalizeForMatch(found);
  const b = normalizeForMatch(city);
  return a.includes(b) || b.includes(a);
}

function precisionFromHit(hit: NominatimHit): GeocodePrecision {
  const addr = hit.address ?? {};
  if (addr.house_number && addr.road) return 'house';
  if (addr.road) return 'street';
  if (hit.type === 'city' || hit.type === 'town' || hit.type === 'village') {
    return 'municipality';
  }
  if (hit.class === 'highway') return 'street';
  return 'area';
}

function isGenericCentroid(hit: NominatimHit): boolean {
  if (hit.class === 'boundary' && hit.type === 'administrative') return true;
  if (
    hit.type === 'administrative' &&
    (hit.importance ?? 0) > 0.45 &&
    !hit.address?.road
  ) {
    return true;
  }
  if (precisionFromHit(hit) === 'municipality' && !hit.address?.road) {
    return true;
  }
  return false;
}

function addressExpectsStreet(address: string): boolean {
  return /\d/.test(address);
}

export function assessNominatimResults(
  hits: NominatimHit[],
  context: { city: string; state: string; address?: string | null },
): GeocodeAssessment {
  if (!hits.length) {
    return { point: null, precision: 'failed', status: 'failed' };
  }

  const viable = hits
    .map((hit) => {
      const lat = hit.lat != null ? Number(hit.lat) : NaN;
      const lng = hit.lon != null ? Number(hit.lon) : NaN;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return { hit, point: { lat, lng } };
    })
    .filter((row): row is { hit: NominatimHit; point: GeoPoint } => row != null);

  if (!viable.length) {
    return { point: null, precision: 'failed', status: 'failed' };
  }

  if (viable.length >= 2) {
    const [a, b] = viable;
    const dLat = Math.abs(a.point.lat - b.point.lat);
    const dLng = Math.abs(a.point.lng - b.point.lng);
    if (dLat < 0.02 && dLng < 0.02) {
      return {
        point: null,
        precision: 'rejected',
        status: 'ambiguous',
        detail: 'Múltiplos resultados Nominatim próximos',
      };
    }
  }

  const pick = viable[0];
  const { hit, point } = pick;

  if (!stateMatchesUf(hit, context.state)) {
    return {
      point: null,
      precision: 'rejected',
      status: 'mismatch',
      detail: 'UF do resultado não confere',
    };
  }

  if (!cityMatches(hit, context.city)) {
    return {
      point: null,
      precision: 'rejected',
      status: 'mismatch',
      detail: 'Município do resultado não confere',
    };
  }

  if (isGenericCentroid(hit)) {
    return {
      point: null,
      precision: 'rejected',
      status: 'generic',
      detail: 'Resultado genérico (centróide municipal/administrativo)',
    };
  }

  const streetAddress = streetFromContext(context.address);
  const precision = precisionFromHit(hit);
  if (addressExpectsStreet(streetAddress) && precision === 'municipality') {
    return {
      point: null,
      precision: 'rejected',
      status: 'generic',
      detail: 'Endereço com numeração, mas geocode só municipal',
    };
  }

  return {
    point,
    precision,
    status: 'approved',
    detail: hit.display_name,
  };
}