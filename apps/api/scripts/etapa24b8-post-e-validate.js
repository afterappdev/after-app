/**
 * Pós-Operação E — inventário read-only no after-db-definitive (sem segredos).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const API_ROOT = path.join(__dirname, '..');
const MIGRATIONS_DIR = path.join(API_ROOT, 'prisma', 'migrations');
const D1_FP = 'e5f6d4c2c5fbc833ff70d069ae41a94b';
const BASELINE_OUT = path.join(__dirname, 'cutover', 'etapa24b8-e-baseline.json');

function railwayPsql(sql) {
  return spawnSync(
    'npx',
    ['@railway/cli', 'ssh', '--service', 'after-db-definitive', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'],
    { cwd: API_ROOT, input: sql, encoding: 'utf8', shell: true, maxBuffer: 20 * 1024 * 1024 },
  );
}

const SQL = `
BEGIN READ ONLY;
SELECT json_build_object(
  'users', (SELECT COUNT(*)::int FROM "User"),
  'coupons', (SELECT COUNT(*)::int FROM "CreditCoupon"),
  'redemptions', (SELECT COUNT(*)::int FROM "CreditCouponRedemption"),
  'reports', (SELECT COUNT(*)::int FROM "Report"),
  'migrations_finished', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),
  'migrations_failed', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE rolled_back_at IS NOT NULL OR (finished_at IS NULL AND started_at IS NOT NULL)),
  'fp_hash', (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User"),
  'homolog_users', (SELECT COUNT(*)::int FROM "User" WHERE email LIKE '%@after-homolog.invalid'),
  'cmu757_present', (SELECT EXISTS (SELECT 1 FROM "User" WHERE id='cmu757mou00052ivqxrkrl8yp')),
  'invalid_fks', (SELECT COUNT(*)::int FROM pg_constraint WHERE contype='f' AND NOT convalidated),
  'coupon_common', (SELECT COUNT(*)::int FROM "CreditCoupon" WHERE "creditKind" = 'COMMON'),
  'coupon_non_common', (SELECT COUNT(*)::int FROM "CreditCoupon" WHERE "creditKind" IS DISTINCT FROM 'COMMON'),
  'redemption_common', (SELECT COUNT(*)::int FROM "CreditCouponRedemption" WHERE "creditKind" = 'COMMON'),
  'promo_disabled_users', (SELECT COUNT(*)::int FROM "User" WHERE "promoNotificationsEnabled" = false),
  'has_welcome_claim', (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='WelcomeCreditClaim')),
  'has_vip_entry', (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='VipCreditEntry')),
  'has_credit_obligation', (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='CreditObligation')),
  'has_credit_ledger', (SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='CreditLedgerEntry'))
) AS payload;
COMMIT;
`;

const MIG_SQL = `
SELECT migration_name FROM "_prisma_migrations"
WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
ORDER BY migration_name;
`;

function main() {
  const inv = railwayPsql(SQL);
  const line = (inv.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  const snap = line ? JSON.parse(line) : null;

  const mig = railwayPsql(MIG_SQL);
  const liveMigs = (mig.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const repoMigs = fs
    .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  // prod check via Postgres service
  const prod = spawnSync(
    'npx',
    ['@railway/cli', 'ssh', '--service', 'Postgres', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'],
    {
      cwd: API_ROOT,
      input: `BEGIN READ ONLY; SELECT json_build_object('users',(SELECT COUNT(*)::int FROM "User"),'migrations',(SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),'fp_hash',(SELECT md5(string_agg(id||'|'||"passwordHash",',' ORDER BY id)) FROM "User")) AS payload; COMMIT;`,
      encoding: 'utf8',
      shell: true,
    },
  );
  const prodLine = (prod.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  const prodSnap = prodLine ? JSON.parse(prodLine) : null;

  const checks = {
    migrations_35: snap?.migrations_finished === 35,
    migrations_failed_0: snap?.migrations_failed === 0,
    repo_list_match: liveMigs.length === repoMigs.length && liveMigs.every((m, i) => m === repoMigs[i]),
    users_16: snap?.users === 16,
    coupons_1: snap?.coupons === 1,
    redemptions_2: snap?.redemptions === 2,
    reports_10: snap?.reports === 10,
    fp_unchanged: snap?.fp_hash === D1_FP,
    cmu757: snap?.cmu757_present === true,
    homolog_0: snap?.homolog_users === 0,
    invalid_fks_0: snap?.invalid_fks === 0,
    coupon_all_common: snap?.coupons === snap?.coupon_common && snap?.coupon_non_common === 0,
    redemption_all_common: snap?.redemptions === snap?.redemption_common,
    promo_all_false: snap?.promo_disabled_users === 16,
    prod_unchanged: prodSnap?.migrations === 23 && prodSnap?.fp_hash === D1_FP && prodSnap?.users === 16,
  };

  const baseline = {
    operation: 'E',
    generated_at: new Date().toISOString(),
    d1_fingerprint_expected: D1_FP,
    post_migration: snap,
    migration_names: liveMigs,
    repo_migration_count: repoMigs.length,
    prod_spot_check: prodSnap,
    checks,
    all_ok: Object.values(checks).every(Boolean),
  };
  fs.writeFileSync(BASELINE_OUT, JSON.stringify(baseline, null, 2));
  console.log(JSON.stringify({ section: 'post_e_validate', baseline_path: BASELINE_OUT, checks, snap, migration_count: liveMigs.length }, null, 2));
  if (!baseline.all_ok) process.exit(3);
}

main();
