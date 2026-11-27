/**
 * Backfill idempotente de lat/lng para perfis STANDARD publicados.
 * Dry-run ativo por padrão — use --apply para persistir (apenas staging/dev).
 *
 * Proteções: não sobrescreve coordenadas válidas; rate limit Nominatim; saída JSONL.
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { PrismaClient, StandardProfileStatus, VenueProfileKind } from '@prisma/client';
import { parseEnvFile } from '../src/common/card-test-env';
import {
  contactsStreetAddress,
  geocodeVenueProfile,
  isValidLatLng,
} from '../src/common/utils/geo';

const DEFAULT_DELAY_MS = 1100;

function loadEnvFromDotenv(): void {
  let content = '';
  try {
    content = readFileSync(resolve(process.cwd(), '.env'), 'utf8');
  } catch {
    return;
  }
  const parsed = parseEnvFile(content);
  if (!process.env.DATABASE_URL && parsed.DATABASE_URL) {
    process.env.DATABASE_URL = parsed.DATABASE_URL;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function parseArgs(argv: string[]) {
  const apply = argv.includes('--apply');
  const delayArg = argv.find((a) => a.startsWith('--delay-ms='));
  const delayMs = delayArg ? Number(delayArg.split('=')[1]) : DEFAULT_DELAY_MS;
  return { apply, delayMs: Number.isFinite(delayMs) ? delayMs : DEFAULT_DELAY_MS };
}

async function main(): Promise<void> {
  const { apply, delayMs } = parseArgs(process.argv.slice(2));
  loadEnvFromDotenv();
  const prisma = new PrismaClient();
  const rows = await prisma.venue.findMany({
    where: {
      profileKind: VenueProfileKind.STANDARD,
      standardProfileStatus: StandardProfileStatus.PUBLISHED,
    },
    select: {
      id: true,
      name: true,
      city: true,
      state: true,
      lat: true,
      lng: true,
      contacts: true,
      updatedAt: true,
    },
    orderBy: { name: 'asc' },
  });

  const summary = {
    dryRun: !apply,
    total: rows.length,
    skippedValidCoords: 0,
    skippedNoAddress: 0,
    geocodeOk: 0,
    geocodeFailed: 0,
    applied: 0,
  };

  console.log(
    JSON.stringify({
      phase: 'start',
      ...summary,
      hint: apply
        ? 'APLICANDO updates no banco apontado por DATABASE_URL'
        : 'dry-run — passe --apply para gravar',
    }),
  );

  for (const venue of rows) {
    if (
      isValidLatLng({
        lat: venue.lat ?? undefined,
        lng: venue.lng ?? undefined,
      })
    ) {
      summary.skippedValidCoords++;
      console.log(
        JSON.stringify({
          action: 'skip',
          reason: 'coords_valid',
          venueId: venue.id,
          name: venue.name,
          lat: venue.lat,
          lng: venue.lng,
        }),
      );
      continue;
    }

    const address = contactsStreetAddress(venue.contacts);
    if (address.length < 2) {
      summary.skippedNoAddress++;
      console.log(
        JSON.stringify({
          action: 'skip',
          reason: 'no_address',
          venueId: venue.id,
          name: venue.name,
        }),
      );
      continue;
    }

    await sleep(delayMs);
    const point = await geocodeVenueProfile({
      address,
      city: venue.city,
      state: venue.state,
    });

    if (!point) {
      summary.geocodeFailed++;
      console.log(
        JSON.stringify({
          action: 'geocode_failed',
          venueId: venue.id,
          name: venue.name,
          address,
          city: venue.city,
          state: venue.state,
        }),
      );
      continue;
    }

    summary.geocodeOk++;
    const line = {
      action: apply ? 'apply' : 'proposed',
      venueId: venue.id,
      name: venue.name,
      address,
      city: venue.city,
      state: venue.state,
      previousLat: venue.lat,
      previousLng: venue.lng,
      proposedLat: point.lat,
      proposedLng: point.lng,
      precision: 'nominatim_address',
    };
    console.log(JSON.stringify(line));

    if (apply) {
      const result = await prisma.venue.updateMany({
        where: {
          id: venue.id,
          OR: [{ lat: null }, { lng: null }],
        },
        data: { lat: point.lat, lng: point.lng },
      });
      if (result.count === 1) {
        summary.applied++;
      } else {
        console.log(
          JSON.stringify({
            action: 'skip_concurrent',
            venueId: venue.id,
            reason: 'coords_already_set',
          }),
        );
      }
    }
  }

  console.log(JSON.stringify({ phase: 'done', ...summary }));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});