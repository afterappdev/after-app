/**
 * Dry-run real contra produção: somente GET na API pública + Nominatim (sem DB).
 *
 * Uso: npx ts-node --transpile-only scripts/standard-venue-geo-dry-run-prod-readonly.ts
 * Env: API_BASE_URL (default https://api.app-after.com.br), DELAY_MS (default 1100)
 */
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import {
  contactsStreetAddress,
  geocodeVenueProfileAssessed,
} from '../src/common/utils/geo';
import { isUsableStoredCoord } from '../src/common/utils/geo-quality';

const API =
  process.env.API_BASE_URL?.trim() || 'https://api.app-after.com.br';
const DELAY_MS = Number(process.env.DELAY_MS ?? 1100);

type VenueRow = {
  id: string;
  name: string;
  city: string;
  state: string;
  lat?: number | null;
  lng?: number | null;
  contacts?: unknown;
  isStandardProfile?: boolean;
  profileKind?: string;
};

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`GET ${path} → ${res.status}`);
  }
  return (await res.json()) as T;
}

async function discoverStandardVenues(): Promise<Map<string, VenueRow>> {
  const map = new Map<string, VenueRow>();
  const queries = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('');
  for (const q of queries) {
    const list = await getJson<VenueRow[]>(
      `/venues/search?q=${encodeURIComponent(q)}`,
    );
    for (const venue of list) {
      const standard =
        venue.isStandardProfile === true || venue.profileKind === 'STANDARD';
      if (standard) map.set(venue.id, venue);
    }
  }

  const cityKeys = new Set(
    [...map.values()].map((v) => `${v.city}\u001f${v.state}`),
  );
  for (const key of cityKeys) {
    const [city] = key.split('\u001f');
    let venues: VenueRow[] = [];
    try {
      venues = await getJson(
        `/home/venues?city=${encodeURIComponent(city)}`,
      );
    } catch {
      continue;
    }
    for (const venue of venues) {
      const standard =
        venue.isStandardProfile === true || venue.profileKind === 'STANDARD';
      if (standard) map.set(venue.id, venue);
    }
  }
  return map;
}

async function main() {
  const discovered = await discoverStandardVenues();
  const venues = [...discovered.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR'),
  );

  const summary = {
    api: API,
    totalStandard: venues.length,
    skippedUsableCoords: 0,
    skippedNoAddress: 0,
    approved: 0,
    ambiguous: 0,
    generic: 0,
    mismatch: 0,
    failed: 0,
  };

  const report: unknown[] = [];
  console.log(JSON.stringify({ phase: 'start', ...summary }));

  for (const venue of venues) {
    const address = contactsStreetAddress(venue.contacts);
    const row: Record<string, unknown> = {
      venueId: venue.id,
      name: venue.name,
      city: venue.city,
      state: venue.state,
      address,
      previousLat: venue.lat ?? null,
      previousLng: venue.lng ?? null,
    };

    if (
      isUsableStoredCoord({
        lat: venue.lat ?? undefined,
        lng: venue.lng ?? undefined,
      })
    ) {
      summary.skippedUsableCoords++;
      row.status = 'skip_coords_valid';
      report.push(row);
      continue;
    }

    if (address.length < 2) {
      summary.skippedNoAddress++;
      row.status = 'skip_no_address';
      report.push(row);
      continue;
    }

    await sleep(DELAY_MS);
    const assessed = await geocodeVenueProfileAssessed({
      address,
      city: venue.city,
      state: venue.state,
    });

    row.assessedStatus = assessed.status;
    row.precision = assessed.precision;
    row.detail = assessed.detail ?? null;
    row.proposedLat = assessed.point?.lat ?? null;
    row.proposedLng = assessed.point?.lng ?? null;

    switch (assessed.status) {
      case 'approved':
        summary.approved++;
        row.status = 'approved';
        break;
      case 'ambiguous':
        summary.ambiguous++;
        row.status = 'ambiguous';
        break;
      case 'generic':
        summary.generic++;
        row.status = 'generic';
        break;
      case 'mismatch':
        summary.mismatch++;
        row.status = 'mismatch';
        break;
      default:
        summary.failed++;
        row.status = 'failed';
        break;
    }
    report.push(row);
    console.log(JSON.stringify(row));
  }

  const outPath = resolve(
    process.cwd(),
    `standard-geo-dry-run-${new Date().toISOString().slice(0, 10)}.json`,
  );
  writeFileSync(
    outPath,
    JSON.stringify({ summary: { ...summary, phase: 'done' }, report }, null, 2),
    'utf8',
  );
  console.log(JSON.stringify({ phase: 'done', ...summary, reportFile: outPath }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});