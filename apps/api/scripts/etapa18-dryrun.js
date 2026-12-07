const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const DUMP = 'C:\\After-Backups\\after-producao-20261023.dump';
const DB = 'after_cutover_dryrun';
const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const API = path.join(__dirname, '..');

function refuse(url) {
  const l = url.toLowerCase();
  if (!l.includes('127.0.0.1') && !l.includes('localhost')) throw new Error('host não loopback');
  if (l.includes('railway')) throw new Error('host Railway recusado');
}

const baseUrl = `postgresql://${USER}:${PASS}@${HOST}:${PORT}/postgres`;
const dbUrl = `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${DB}?schema=public`;
refuse(baseUrl);
refuse(dbUrl);

function run(exe, args, opts = {}) {
  const r = spawnSync(exe, args, { encoding: 'utf8', shell: false, ...opts });
  return { status: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' };
}

async function inventory(client) {
  const q = await client.query(`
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
      (SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_with_email
  `);
  const cmu = await client.query(
    `SELECT id, role, "updatedAt" FROM "User" WHERE id = $1`,
    ['cmu757mou00052ivqxrkrl8yp'],
  );
  const mig = await client.query(`
    SELECT COUNT(*)::int AS finished FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
  `);
  return { counts: q.rows[0], cmu757: cmu.rows[0] ?? null, migrations: mig.rows[0].finished };
}

async function financialSnapshot(client) {
  const tables = [
    'CreditWallet',
    'CreditPurchase',
    'CreditRefundAudit',
    'CreditObligation',
    'CreditLedgerEntry',
    'WelcomeCreditClaim',
    'WelcomeCreditVenueProvision',
    'VipCreditEntry',
    'CreditCoupon',
    'CreditCouponRedemption',
  ];
  const out = {};
  for (const t of tables) {
    const ex = await client.query(
      `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1) AS e`,
      [t],
    );
    if (!ex.rows[0].e) {
      out[t] = { exists: false, count: null };
      continue;
    }
    const c = await client.query(`SELECT COUNT(*)::int AS n FROM "${t}"`);
    out[t] = { exists: true, count: c.rows[0].n };
  }
  const purchFp = await client.query(`
    SELECT md5(string_agg(
      id || '|' || status::text || '|' || COALESCE("providerTxId",'') || '|' || "packageKey" || '|' || credits::text,
      ',' ORDER BY id
    )) AS fp FROM "CreditPurchase"
  `);
  const couponFp = await client.query(`
    SELECT md5(string_agg(id || '|' || code || '|' || "creditAmount"::text, ',' ORDER BY id)) AS fp FROM "CreditCoupon"
  `);
  const redeemFp = await client.query(`
    SELECT md5(string_agg(id || '|' || "couponId" || '|' || "creditAmount"::text, ',' ORDER BY id)) AS fp FROM "CreditCouponRedemption"
  `);
  return {
    tables: out,
    purchaseFingerprint: purchFp.rows[0]?.fp ?? null,
    couponFingerprint: couponFp.rows[0]?.fp ?? null,
    redemptionFingerprint: redeemFp.rows[0]?.fp ?? null,
  };
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));

  if (!fs.existsSync(DUMP)) throw new Error('dump ausente');
  const list = run(path.join(PG18, 'pg_restore.exe'), ['--list', DUMP]);
  if (list.status !== 0) throw new Error('pg_restore --list falhou');
  const toc = list.stdout.split(/\r?\n/).filter(Boolean);
  log('backup_validation', {
    bytes: fs.statSync(DUMP).size,
    tocLines: toc.length,
    unexpectedDataLines: toc.filter((l) => /TABLE DATA PUBLIC/i.test(l)).length,
  });

  const admin = new Client({ connectionString: baseUrl });
  await admin.connect();
  const ver = await admin.query('SHOW server_version');
  log('postgres_local', {
    host: HOST,
    port: PORT,
    version: ver.rows[0].server_version,
    database: DB,
    container: 'after-cutover-dryrun-pg',
  });
  await admin.end();

  log('restore_skipped', {
    note: 'Restore executado via container after-cutover-dryrun-pg (PG18). Reexecute container se vazio.',
  });
  const probe = new Client({ connectionString: dbUrl });
  await probe.connect();
  const usersProbe = await probe.query('SELECT COUNT(*)::int AS n FROM "User"');
  await probe.end();
  if (usersProbe.rows[0].n === 0) {
    log('restore_missing', { users: 0 });
    process.exit(1);
  }

  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  const before = await inventory(client);
  const finBefore = await financialSnapshot(client);
  log('post_restore_inventory', before);
  log('financial_before_migrate', finBefore);

  const expected = {
    users: 16,
    users_user: 15,
    users_admin: 1,
    users_venue: 0,
    venues: 0,
    purchases: 0,
    coupons: 1,
    redemptions: 2,
    reports: 10,
    migrations: 23,
  };
  const mismatch = Object.entries(expected).filter(([k, v]) => before.counts[k] !== v && k !== 'migrations' ? before[k] !== v : before.migrations !== v);
  const mismatch2 = [];
  for (const [k, v] of Object.entries(expected)) {
    const actual = k === 'migrations' ? before.migrations : before.counts[k];
    if (actual !== v) mismatch2.push({ k, expected: v, actual });
  }
  if (mismatch2.length) {
    log('inventory_mismatch_stop', { mismatch: mismatch2 });
    await client.end();
    process.exit(3);
  }
  if (!before.cmu757) {
    log('cmu757_missing_stop', {});
    await client.end();
    process.exit(3);
  }
  await client.end();

  const migrate = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: API,
    env: { ...process.env, DATABASE_URL: dbUrl },
    encoding: 'utf8',
    shell: true,
  });
  const migrateResult = {
    status: migrate.status ?? 1,
    stdout: migrate.stdout || '',
    stderr: migrate.stderr || '',
  };
  if (migrateResult.status !== 0) {
    log('migrate_failed', {
      stdout: migrateResult.stdout.slice(-2500),
      stderr: migrateResult.stderr.slice(-2500),
    });
    process.exit(4);
  }
  log('migrate_deploy_ok', { appliedTail: migrateResult.stdout.split(/\r?\n/).slice(-10) });

  const afterClient = new Client({ connectionString: dbUrl });
  await afterClient.connect();
  const after = await inventory(afterClient);
  const finAfter = await financialSnapshot(afterClient);
  const invalidFk = await afterClient.query(`
    SELECT COUNT(*)::int AS n FROM pg_constraint WHERE contype = 'f' AND NOT convalidated
  `);
  const schemaCols = await afterClient.query(`
    SELECT
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='Venue' AND column_name='documentDigits') AS venue_document,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='CreditWallet' AND column_name='vipBalance') AS wallet_vip,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='CreditCoupon' AND column_name='creditKind') AS coupon_kind,
      EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name='WelcomeCreditVenueProvision') AS welcome_provision_table
  `);
  log('post_migrate_inventory', after);
  log('financial_after_migrate', finAfter);
  log('schema_flags', schemaCols.rows[0]);
  log('referential_integrity', { invalid_fks: invalidFk.rows[0].n });

  log('comparison_summary', {
    user_fp_hash_preserved: before.counts.fp_hash === after.counts.fp_hash,
    user_fp_email_preserved: before.counts.fp_with_email === after.counts.fp_with_email,
    users_preserved: before.counts.users === after.counts.users,
    coupons_preserved: before.counts.coupons === after.counts.coupons,
    redemptions_preserved: before.counts.redemptions === after.counts.redemptions,
    reports_preserved: before.counts.reports === after.counts.reports,
    purchases_preserved: before.counts.purchases === after.counts.purchases,
    purchase_fp_preserved: finBefore.purchaseFingerprint === finAfter.purchaseFingerprint,
    coupon_fp_preserved: finBefore.couponFingerprint === finAfter.couponFingerprint,
    redemption_fp_preserved: finBefore.redemptionFingerprint === finAfter.redemptionFingerprint,
    cmu757_present: !!after.cmu757,
    cmu757_updated_at: after.cmu757?.updatedAt,
    migrations_35: after.migrations === 35,
  });
  await afterClient.end();
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'fatal', message: e.message }));
  process.exit(1);
});
