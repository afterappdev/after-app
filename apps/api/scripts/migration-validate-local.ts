/**
 * Validates a restored production dump on loopback only.
 * Set MIGRATION_VALIDATE=authorized and MIGRATION_VALIDATE_DATABASE_URL.
 * Never reads DATABASE_URL or Railway hosts.
 */
import { spawnSync } from 'child_process';
import { createHash } from 'crypto';
import { PrismaClient } from '@prisma/client';

const REFUSED = ['railway', 'rlwy', 'amazonaws', 'neon', 'supabase', 'render', 'production'];

function assertAuthorizedUrl(raw: string): string {
  if (process.env.MIGRATION_VALIDATE !== 'authorized') {
    throw new Error('MIGRATION_VALIDATE não autorizado');
  }
  const url = raw.trim();
  const lower = url.toLowerCase();
  if (!lower.includes('127.0.0.1') && !lower.includes('localhost')) {
    throw new Error('MIGRATION_VALIDATE_DATABASE_URL deve ser loopback');
  }
  if (REFUSED.some((marker) => lower.includes(marker))) {
    throw new Error('host remoto recusado');
  }
  return url;
}

async function fingerprint(prisma: PrismaClient) {
  const counts = await prisma.$queryRaw<
    Array<{
      users: number;
      venues: number;
      wallets: number;
      balance_sum: number;
      purchases: number;
      welcome_purchases: number;
      banners: number;
      photos: number;
      orphan_venues: number;
      orphan_wallets: number;
      duplicate_emails: number;
      welcome_credits: number;
      google_users: number;
      apple_users: number;
      venues_without_welcome: number;
    }>
  >`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "Venue") AS venues,
      (SELECT COUNT(*)::int FROM "CreditWallet") AS wallets,
      (SELECT COALESCE(SUM(balance), 0)::int FROM "CreditWallet") AS balance_sum,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE "packageKey" = 'welcome') AS welcome_purchases,
      (SELECT COALESCE(SUM(credits), 0)::int FROM "CreditPurchase" WHERE "packageKey" = 'welcome') AS welcome_credits,
      (SELECT COUNT(*)::int FROM "User" WHERE "googleId" IS NOT NULL) AS google_users,
      (SELECT COUNT(*)::int FROM "User" WHERE "appleId" IS NOT NULL) AS apple_users,
      (SELECT COUNT(*)::int FROM "Banner") AS banners,
      (SELECT COUNT(*)::int FROM "VenuePhoto") AS photos,
      (SELECT COUNT(*)::int FROM "Venue" v WHERE NOT EXISTS (
        SELECT 1 FROM "CreditPurchase" p WHERE p."venueId" = v.id AND p."packageKey" = 'welcome'
      )) AS venues_without_welcome,
      (SELECT COUNT(*)::int FROM "Venue" v LEFT JOIN "User" u ON u.id = v."ownerUserId" WHERE u.id IS NULL) AS orphan_venues,
      (SELECT COUNT(*)::int FROM "CreditWallet" w LEFT JOIN "Venue" v ON v.id = w."venueId" WHERE v.id IS NULL) AS orphan_wallets,
      (SELECT COUNT(*)::int FROM (
        SELECT email FROM "User" GROUP BY email HAVING COUNT(*) > 1
      ) d) AS duplicate_emails
  `;
  const row = counts[0];
  const userFp = await prisma.$queryRaw<Array<{ fp: string }>>`
    SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) AS fp FROM "User"
  `;
  return {
    counts: row,
    userFingerprint: userFp[0]?.fp ?? null,
    dumpMarker: createHash('sha256').update(JSON.stringify(row)).digest('hex').slice(0, 16),
  };
}

async function main() {
  const url = assertAuthorizedUrl(process.env.MIGRATION_VALIDATE_DATABASE_URL ?? '');
  process.env.DATABASE_URL = url;
  const prisma = new PrismaClient();
  const before = await fingerprint(prisma);
  console.log(JSON.stringify({ step: 'before', ...before }));

  const prismaCli = require('path').join(__dirname, '..', 'node_modules', 'prisma', 'build', 'index.js');
  const schema = require('path').join(__dirname, '..', 'prisma', 'schema.prisma');
  const deploy = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', schema], {
    cwd: require('path').join(__dirname, '..'),
    env: process.env,
    encoding: 'utf8',
  });
  if (deploy.status !== 0) {
    console.error(deploy.stdout);
    console.error(deploy.stderr);
    process.exit(deploy.status ?? 1);
  }

  const after = await fingerprint(prisma);
  const freshness = await prisma.$queryRaw<
    Array<{ latest_user: Date | null; latest_venue: Date | null; venues_today: number }>
  >`
    SELECT
      (SELECT MAX("createdAt") FROM "User") AS latest_user,
      (SELECT MAX("createdAt") FROM "Venue") AS latest_venue,
      (SELECT COUNT(*)::int FROM "Venue" WHERE "createdAt" >= DATE '2026-10-22') AS venues_today
  `;
  const welcomeClaims = await prisma.$queryRaw<Array<{ claims: number }>>`
    SELECT COUNT(*)::int AS claims FROM "WelcomeCreditClaim"
  `;
  const migrations = await prisma.$queryRaw<Array<{ total: number; pending: number }>>`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL)::int AS pending
    FROM "_prisma_migrations"
  `;
  console.log(
    JSON.stringify({
      step: 'after',
      ...after,
      migrations: migrations[0],
      preserved: {
        users: before.counts.users === after.counts.users,
        venues: before.counts.venues === after.counts.venues,
        balance_sum: before.counts.balance_sum === after.counts.balance_sum,
        purchases: before.counts.purchases === after.counts.purchases,
        welcome_purchases: before.counts.welcome_purchases === after.counts.welcome_purchases,
        welcome_credits: before.counts.welcome_credits === after.counts.welcome_credits,
        userFingerprint: before.userFingerprint === after.userFingerprint,
      },
      freshness: freshness[0],
      welcomeClaims: welcomeClaims[0]?.claims ?? 0,
    }),
  );
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
