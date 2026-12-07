/**
 * Separate, idempotent IBGE backfill for users and venues.
 *
 * Dry-run unless AFTER_IBGE_BACKFILL_APPLY=true.
 * Refuses to open a database unless both are set in the process:
 *   AFTER_IBGE_BACKFILL=authorized
 *   AFTER_IBGE_BACKFILL_TARGET=disposable-local-only
 * Also refuses hosts that look like Railway, AWS, Neon, Supabase or Render.
 * Never overwrites a non-null ibgeCityId. Does not send notifications.
 * Do not point this at production.
 */
import { PrismaClient } from '@prisma/client';
import { planIbgeBackfill } from '../src/promo-push/ibge-backfill';

const REFUSED = ['railway', 'rlwy', 'amazonaws', 'neon', 'supabase', 'render'];

function refuse(message: string): never {
  console.error(message);
  process.exit(2);
}

function assertAuthorized(): string {
  if (process.env.AFTER_IBGE_BACKFILL !== 'authorized') {
    refuse('backfill recusado: AFTER_IBGE_BACKFILL não autorizado');
  }
  if (process.env.AFTER_IBGE_BACKFILL_TARGET !== 'disposable-local-only') {
    refuse('backfill recusado: destino não é o banco descartável local');
  }
  const url = process.env.AFTER_IBGE_BACKFILL_DATABASE_URL ?? '';
  if (!url.startsWith('postgresql://') && !url.startsWith('postgres://')) {
    refuse('backfill recusado: AFTER_IBGE_BACKFILL_DATABASE_URL ausente');
  }
  const host = url.toLowerCase();
  if (REFUSED.some((marker) => host.includes(marker))) {
    refuse('backfill recusado: host remoto');
  }
  if (!host.includes('127.0.0.1:55432/after_credit_ledger_test')) {
    refuse('backfill recusado: só o PostgreSQL descartável 127.0.0.1:55432');
  }
  return url;
}

async function loadCities(): Promise<{ id: number; name: string; uf: string }[]> {
  const res = await fetch(
    'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome',
  );
  if (!res.ok) refuse('backfill recusado: IBGE indisponível');
  const data = (await res.json()) as {
    id: number;
    nome: string;
    microrregiao?: { mesorregiao?: { UF?: { sigla?: string } } };
    'regiao-imediata'?: { 'regiao-intermediaria'?: { UF?: { sigla?: string } } };
  }[];
  return data.map((city) => ({
    id: city.id,
    name: city.nome,
    uf:
      city.microrregiao?.mesorregiao?.UF?.sigla ??
      city['regiao-imediata']?.['regiao-intermediaria']?.UF?.sigla ??
      '',
  }));
}

async function main(): Promise<void> {
  const url = assertAuthorized();
  const apply = process.env.AFTER_IBGE_BACKFILL_APPLY === 'true';
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const cities = await loadCities();
    if (cities.length < 1000) refuse('backfill recusado: catálogo IBGE incompleto');
    const users = await prisma.user.findMany({
      select: { id: true, city: true, state: true, ibgeCityId: true },
    });
    const venues = await prisma.venue.findMany({
      select: { id: true, city: true, state: true, ibgeCityId: true },
    });
    const userPlan = planIbgeBackfill(users, cities);
    const venuePlan = planIbgeBackfill(venues, cities);
    console.log(
      `backfill users=${userPlan.length} venues=${venuePlan.length} apply=${apply}`,
    );
    if (!apply) return;
    for (const row of userPlan) {
      await prisma.user.updateMany({
        where: { id: row.id, ibgeCityId: null },
        data: { ibgeCityId: row.ibgeCityId },
      });
    }
    for (const row of venuePlan) {
      await prisma.venue.updateMany({
        where: { id: row.id, ibgeCityId: null },
        data: { ibgeCityId: row.ibgeCityId },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main();
