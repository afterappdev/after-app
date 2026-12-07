/**
 * Compara fingerprints do banco alvo com baseline esperada (Etapa 17/18).
 * Read-only. Baseline embutida do backup ensaiado pós-migrate.
 */
const { Client } = require('pg');
const { assertLoopback, assertPreflightAuthorized } = require('./lib/assert-database-url');

const fs = require('fs');
const path = require('path');

function loadBaseline() {
  const file =
    process.env.CUTOVER_BASELINE_FILE ||
    path.join(__dirname, 'etapa20-baseline.json');
  if (fs.existsSync(file)) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return {
    users: 16,
    users_user: 15,
    users_admin: 1,
    users_venue: 0,
    venues: 0,
    purchases: 0,
    coupons: 1,
    redemptions: 2,
    reports: 10,
    migrations: 35,
    fp_hash: 'e5f6d4c2c5fbc833ff70d069ae41a94b',
    fp_email: '5c09e9602c6d7ecbdbf9e09ba79a56af',
  };
}

const BASELINE = loadBaseline();

async function main() {
  assertPreflightAuthorized();
  const url = process.env.CUTOVER_DATABASE_URL?.trim();
  if (!url) throw new Error('CUTOVER_DATABASE_URL ausente');
  assertLoopback(url);

  const c = new Client({ connectionString: url });
  await c.connect();
  const r = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "User" WHERE role='USER') AS users_user,
      (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN') AS users_admin,
      (SELECT COUNT(*)::int FROM "User" WHERE role='VENUE') AS users_venue,
      (SELECT COUNT(*)::int FROM "Venue") AS venues,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditCoupon") AS coupons,
      (SELECT COUNT(*)::int FROM "CreditCouponRedemption") AS redemptions,
      (SELECT COUNT(*)::int FROM "Report") AS reports,
      (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_hash,
      (SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_email,
      (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS migrations
  `);
  await c.end();

  const actual = r.rows[0];
  const compareKeys = [
    'users',
    'users_user',
    'users_admin',
    'users_venue',
    'venues',
    'purchases',
    'coupons',
    'redemptions',
    'reports',
    'migrations',
    'fp_hash',
    'fp_email',
  ];
  const diffs = [];
  for (const k of compareKeys) {
    const expected = BASELINE[k];
    if (expected == null) continue;
    if (String(actual[k]) !== String(expected)) {
      diffs.push({ field: k, expected, actual: actual[k] });
    }
  }

  console.log(
    JSON.stringify(
      {
        section: 'preflight_baseline_compare',
        ok: diffs.length === 0,
        diffs,
        homolog_hint:
          diffs.length && actual.users > BASELINE.users
            ? 'Contagens acima do baseline indicam homolog ou delta T0 — não falhar automaticamente; interpretar contexto.'
            : null,
      },
      null,
      2,
    ),
  );
  process.exit(diffs.length ? 2 : 0);
}

main().catch((e) => {
  console.error(JSON.stringify({ section: 'preflight_error', message: e.message }));
  process.exit(1);
});
