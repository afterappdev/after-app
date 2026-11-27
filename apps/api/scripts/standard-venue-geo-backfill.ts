/**
 * Backfill idempotente de lat/lng para perfis STANDARD publicados.
 * Dry-run ativo por padrão — use --apply para persistir (apenas staging/dev).
 *
 * Proteções: coords usáveis intactas; concorrência por updatedAt+endereço; rollback JSONL.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { PrismaClient, StandardProfileStatus, VenueProfileKind } from '@prisma/client';
import { parseEnvFile } from '../src/common/card-test-env';
import {
  contactsStreetAddress,
  geocodeVenueProfileAssessed,
} from '../src/common/utils/geo';
import { isUsableStoredCoord } from '../src/common/utils/geo-quality';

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
  const rollbackArg = argv.find((a) => a.startsWith('--rollback-out='));
  const delayMs = delayArg ? Number(delayArg.split('=')[1]) : DEFAULT_DELAY_MS;
  const rollbackOut =
    rollbackArg?.split('=')[1] ??
    resolve(process.cwd(), `standard-geo-rollback-${Date.now()}.jsonl`);
  return {
    apply,
    delayMs: Number.isFinite(delayMs) ? delayMs : DEFAULT_DELAY_MS,
    rollbackOut,
  };
}

async function main(): Promise<void> {
  const { apply, delayMs, rollbackOut } = parseArgs(process.argv.slice(2));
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
    skippedUsableCoords: 0,
    skippedNoAddress: 0,
    geocodeApproved: 0,
    geocodeRejected: 0,
    applied: 0,
    skipConcurrent: 0,
  };

  console.log(
    JSON.stringify({
      phase: 'start',
      ...summary,
      rollbackOut,
      hint: apply
        ? 'APLICANDO updates no banco apontado por DATABASE_URL'
        : 'dry-run — passe --apply para gravar',
    }),
  );

  for (const venue of rows) {
    if (
      isUsableStoredCoord({
        lat: venue.lat ?? undefined,
        lng: venue.lng ?? undefined,
      })
    ) {
      summary.skippedUsableCoords++;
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
    const assessed = await geocodeVenueProfileAssessed({
      address,
      city: venue.city,
      state: venue.state,
    });

    if (assessed.status !== 'approved' || !assessed.point) {
      summary.geocodeRejected++;
      console.log(
        JSON.stringify({
          action: 'geocode_rejected',
          venueId: venue.id,
          name: venue.name,
          address,
          city: venue.city,
          state: venue.state,
          status: assessed.status,
          precision: assessed.precision,
          detail: assessed.detail ?? null,
        }),
      );
      continue;
    }

    summary.geocodeApproved++;
    const line = {
      action: apply ? 'apply' : 'proposed',
      venueId: venue.id,
      name: venue.name,
      address,
      city: venue.city,
      state: venue.state,
      addressSnapshot: address,
      previousLat: venue.lat,
      previousLng: venue.lng,
      proposedLat: assessed.point.lat,
      proposedLng: assessed.point.lng,
      precision: assessed.precision,
      assessedStatus: assessed.status,
      venueUpdatedAt: venue.updatedAt.toISOString(),
    };
    console.log(JSON.stringify(line));

    appendFileSync(rollbackOut, `${JSON.stringify(line)}\n`, 'utf8');

    if (apply) {
      const fresh = await prisma.venue.findUnique({
        where: { id: venue.id },
        select: {
          id: true,
          lat: true,
          lng: true,
          updatedAt: true,
          contacts: true,
          city: true,
          state: true,
        },
      });
      if (
        !fresh ||
        fresh.updatedAt.getTime() !== venue.updatedAt.getTime() ||
        contactsStreetAddress(fresh.contacts) !== address ||
        fresh.city !== venue.city ||
        fresh.state !== venue.state ||
        isUsableStoredCoord({
          lat: fresh.lat ?? undefined,
          lng: fresh.lng ?? undefined,
        })
      ) {
        summary.skipConcurrent++;
        console.log(
          JSON.stringify({
            action: 'skip_concurrent',
            venueId: venue.id,
            reason: 'stale_row_or_coords_already_set',
          }),
        );
        continue;
      }

      const result = await prisma.venue.updateMany({
        where: {
          id: venue.id,
          updatedAt: venue.updatedAt,
        },
        data: { lat: assessed.point.lat, lng: assessed.point.lng },
      });
      if (result.count === 1) {
        summary.applied++;
      } else {
        summary.skipConcurrent++;
        console.log(
          JSON.stringify({
            action: 'skip_concurrent',
            venueId: venue.id,
            reason: 'updatedAt_or_address_or_coords_changed',
          }),
        );
      }
    }
  }

  writeFileSync(
    `${rollbackOut}.summary.json`,
    JSON.stringify({ phase: 'done', ...summary }, null, 2),
    'utf8',
  );
  console.log(JSON.stringify({ phase: 'done', ...summary, rollbackOut }));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});