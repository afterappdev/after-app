/** Inventário read-only T0 (sem segredos). */

const { CANONICAL_USER_ID } = require('./t0-constants');

const INVENTORY_SQL = `
BEGIN READ ONLY;
SELECT json_build_object(
  'section','t0_inventory_snapshot',
  'captured_at', now(),
  'users', (SELECT COUNT(*)::int FROM "User"),
  'users_user', (SELECT COUNT(*)::int FROM "User" WHERE role='USER'),
  'users_admin', (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN'),
  'users_venue', (SELECT COUNT(*)::int FROM "User" WHERE role='VENUE'),
  'venues', (SELECT COUNT(*)::int FROM "Venue"),
  'purchases', (SELECT COUNT(*)::int FROM "CreditPurchase"),
  'purchases_pending', (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE status='PENDING'),
  'wallets', (SELECT COUNT(*)::int FROM "CreditWallet"),
  'coupons', (SELECT COUNT(*)::int FROM "CreditCoupon"),
  'redemptions', (SELECT COUNT(*)::int FROM "CreditCouponRedemption"),
  'reports', (SELECT COUNT(*)::int FROM "Report"),
  'migrations', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),
  'migrations_failed', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE rolled_back_at IS NOT NULL OR (finished_at IS NULL AND started_at IS NOT NULL)),
  'fp_hash', (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User"),
  'homolog_users', (SELECT COUNT(*)::int FROM "User" WHERE email LIKE '%@after-homolog.invalid'),
  'cmu757_present', (SELECT EXISTS (SELECT 1 FROM "User" WHERE id='${CANONICAL_USER_ID}'))
) AS payload;
COMMIT;
`;

const EMPTY_DEFINITIVE_SQL = `
SELECT json_build_object(
  'public_tables', (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'),
  'prisma_migrations', (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_name='_prisma_migrations')
) AS payload;
`;

function parseInventoryLine(stdout) {
  const line = (stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  return line ? JSON.parse(line) : null;
}

function assertStableFreezeSamples(sampleA, sampleB, { label = 'freeze' } = {}) {
  if (!sampleA || !sampleB) {
    throw new Error(`${label}: amostras de inventário ausentes`);
  }
  if (sampleA.fp_hash !== sampleB.fp_hash) {
    throw new Error(`${label}: fp_hash divergiu (${sampleA.fp_hash} vs ${sampleB.fp_hash})`);
  }
  const keys = ['users', 'migrations', 'purchases_pending'];
  for (const k of keys) {
    if (sampleA[k] !== sampleB[k]) {
      throw new Error(`${label}: ${k} divergiu (${sampleA[k]} vs ${sampleB[k]})`);
    }
  }
  return { stable: true, fp_hash: sampleA.fp_hash };
}

module.exports = {
  INVENTORY_SQL,
  EMPTY_DEFINITIVE_SQL,
  parseInventoryLine,
  assertStableFreezeSamples,
};
