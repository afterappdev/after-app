require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Client } = require('pg');

const url = 'postgresql://after:after@127.0.0.1:5432/after_migration_validate_20261023';

async function main() {
  const c = new Client({ connectionString: url });
  await c.connect();
  const summary = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "User" WHERE role = 'USER') AS users_common,
      (SELECT COUNT(*)::int FROM "User" WHERE role = 'VENUE') AS users_venue_role,
      (SELECT COUNT(*)::int FROM "User" WHERE role = 'ADMIN') AS users_admin,
      (SELECT COUNT(*)::int FROM "Venue") AS venues,
      (SELECT COUNT(*)::int FROM "CreditWallet") AS wallets,
      (SELECT COALESCE(SUM(balance), 0)::int FROM "CreditWallet") AS balance_sum,
      (SELECT COALESCE(SUM("vipBalance"), 0)::int FROM "CreditWallet") AS vip_sum,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE "packageKey" = 'welcome') AS welcome_purchases,
      (SELECT COALESCE(SUM(credits), 0)::int FROM "CreditPurchase" WHERE "packageKey" = 'welcome') AS welcome_credits,
      (SELECT COUNT(*)::int FROM "Banner") AS banners,
      (SELECT COUNT(*)::int FROM "VenuePhoto") AS photos,
      (SELECT COUNT(*)::int FROM "User" WHERE "googleId" IS NOT NULL) AS google_users,
      (SELECT COUNT(*)::int FROM "User" WHERE "appleId" IS NOT NULL) AS apple_users,
      (SELECT COUNT(*)::int FROM "User" WHERE "createdAt" >= TIMESTAMPTZ '2026-10-22 00:00:00-03') AS users_since_oct22,
      (SELECT COUNT(*)::int FROM "User" WHERE "createdAt" >= TIMESTAMPTZ '2026-10-23 00:00:00-03') AS users_since_oct23,
      (SELECT COUNT(*)::int FROM "Venue" WHERE "createdAt" >= TIMESTAMPTZ '2026-10-22 00:00:00-03') AS venues_since_oct22,
      (SELECT COUNT(*)::int FROM "Venue" v WHERE NOT EXISTS (
        SELECT 1 FROM "CreditPurchase" p WHERE p."venueId" = v.id AND p."packageKey" = 'welcome'
      )) AS venues_without_welcome,
      (SELECT COUNT(*)::int FROM "Venue" v WHERE (v."documentType" IS NULL OR v."documentDigits" IS NULL)
        AND EXISTS (
          SELECT 1 FROM "CreditPurchase" p WHERE p."venueId" = v.id AND p."packageKey" = 'welcome'
        )) AS venues_welcome_no_document,
      (SELECT COUNT(*)::int FROM "WelcomeCreditClaim") AS welcome_claims,
      (SELECT COUNT(*)::int FROM "Venue" v LEFT JOIN "User" u ON u.id = v."ownerUserId" WHERE u.id IS NULL) AS orphan_venues,
      (SELECT COUNT(*)::int FROM "CreditWallet" w LEFT JOIN "Venue" v ON v.id = w."venueId" WHERE v.id IS NULL) AS orphan_wallets,
      (SELECT COUNT(*)::int FROM (
        SELECT email FROM "User" GROUP BY email HAVING COUNT(*) > 1
      ) d) AS duplicate_emails,
      (SELECT COUNT(*)::int FROM pg_constraint WHERE contype = 'f' AND NOT convalidated) AS invalid_fks,
      (SELECT MAX("createdAt") FROM "User") AS latest_user,
      (SELECT MAX("createdAt") FROM "Venue") AS latest_venue
  `);
  const migrations = await c.query(`
    SELECT
      COUNT(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::int AS applied,
      COUNT(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL)::int AS failed,
      COUNT(*)::int AS total_rows
    FROM "_prisma_migrations"
  `);
  const fp = await c.query(`SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) AS fp FROM "User"`);
  console.log(JSON.stringify({
    step: 'final',
    counts: summary.rows[0],
    userHashFingerprint: fp.rows[0]?.fp,
    migrations: migrations.rows[0],
  }, null, 2));
  await c.end();
}
main();
