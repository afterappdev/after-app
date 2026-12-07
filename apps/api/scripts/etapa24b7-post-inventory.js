const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const INVENTORY_SQL = `
BEGIN READ ONLY;
SELECT json_build_object(
  'section','inventory_snapshot',
  'captured_at', now(),
  'users', (SELECT COUNT(*)::int FROM "User"),
  'users_user', (SELECT COUNT(*)::int FROM "User" WHERE role='USER'),
  'users_admin', (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN'),
  'users_venue', (SELECT COUNT(*)::int FROM "User" WHERE role='VENUE'),
  'venues', (SELECT COUNT(*)::int FROM "Venue"),
  'purchases', (SELECT COUNT(*)::int FROM "CreditPurchase"),
  'wallets', (SELECT COUNT(*)::int FROM "CreditWallet"),
  'refund_audits', (SELECT COUNT(*)::int FROM "CreditRefundAudit"),
  'coupons', (SELECT COUNT(*)::int FROM "CreditCoupon"),
  'redemptions', (SELECT COUNT(*)::int FROM "CreditCouponRedemption"),
  'reports', (SELECT COUNT(*)::int FROM "Report"),
  'migrations', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),
  'fp_hash', (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User"),
  'fp_email', (SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) FROM "User"),
  'homolog_users', (SELECT COUNT(*)::int FROM "User" WHERE email LIKE '%@after-homolog.invalid'),
  'cmu757_present', (SELECT EXISTS (SELECT 1 FROM "User" WHERE id='cmu757mou00052ivqxrkrl8yp'))
) AS payload;
COMMIT;
`;

const API_ROOT = path.join(__dirname, '..');
const BASELINE = path.join(__dirname, 'cutover', 'etapa24b7-d1-baseline.json');

function psql(service) {
  return spawnSync(
    'npx',
    ['@railway/cli', 'ssh', '--service', service, '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'],
    { cwd: API_ROOT, input: INVENTORY_SQL, encoding: 'utf8', shell: true },
  );
}

const def = psql('after-db-definitive');
const prod = psql('Postgres');
const line = (stdout) => (stdout || '').split(/\r?\n/).find((l) => l.startsWith('{')) || null;
const snapDef = line(def.stdout) ? JSON.parse(line(def.stdout)) : null;
const snapProd = line(prod.stdout) ? JSON.parse(line(prod.stdout)) : null;

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
baseline.inventory_definitive_post_restore = snapDef;
baseline.migrations_applied_count = snapDef?.migrations ?? null;
baseline.homolog_invalid_users = snapDef?.homolog_users ?? null;
baseline.cmu757_present = snapDef?.cmu757_present ?? null;
baseline.inventory_reconciled_at = new Date().toISOString();
fs.writeFileSync(BASELINE, JSON.stringify(baseline, null, 2));

console.log(
  JSON.stringify({
    definitive_exit: def.status,
    definitive_stderr: (def.stderr || '').slice(-400),
    prod_exit: prod.status,
    snapDef,
    prod_matches_backup_fp: snapProd?.fp_hash === baseline.inventory_at_backup?.fp_hash,
    def_matches_backup_fp: snapDef?.fp_hash === baseline.inventory_at_backup?.fp_hash,
  }),
);
