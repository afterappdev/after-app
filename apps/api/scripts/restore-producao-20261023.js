const { spawnSync } = require('child_process');
const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DUMP = 'C:\\After-Backups\\after-producao-20261023.dump';
const RESTORE_DB = 'after_migration_validate_20261023';
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const PG17 = 'C:\\Program Files\\PostgreSQL\\17\\bin';

function stripQuery(url) {
  return url.split('?')[0];
}

function replaceDb(url, dbName) {
  const u = new URL(url.replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://'));
  u.pathname = `/${dbName}`;
  return `postgresql://${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}@${u.hostname}:${u.port || 5432}${u.pathname}`;
}

async function fingerprint(client) {
  const counts = await client.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "Venue") AS venues,
      (SELECT COUNT(*)::int FROM "CreditWallet") AS wallets,
      (SELECT COALESCE(SUM(balance), 0)::int FROM "CreditWallet") AS balance_sum,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE "packageKey" = 'welcome') AS welcome_purchases,
      (SELECT COALESCE(SUM(credits), 0)::int FROM "CreditPurchase" WHERE "packageKey" = 'welcome') AS welcome_credits,
      (SELECT COUNT(*)::int FROM "Banner") AS banners,
      (SELECT COUNT(*)::int FROM "VenuePhoto") AS photos,
      (SELECT COUNT(*)::int FROM "Venue" v LEFT JOIN "User" u ON u.id = v."ownerUserId" WHERE u.id IS NULL) AS orphan_venues,
      (SELECT COUNT(*)::int FROM "CreditWallet" w LEFT JOIN "Venue" v ON v.id = w."venueId" WHERE v.id IS NULL) AS orphan_wallets,
      (SELECT COUNT(*)::int FROM (
        SELECT email FROM "User" GROUP BY email HAVING COUNT(*) > 1
      ) d) AS duplicate_emails,
      (SELECT COUNT(*)::int FROM "Venue" v WHERE NOT EXISTS (
        SELECT 1 FROM "CreditPurchase" p WHERE p."venueId" = v.id AND p."packageKey" = 'welcome'
      )) AS venues_without_welcome
  `);
  const fp = await client.query(`
    SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) AS user_hash_fp FROM "User"
  `);
  const freshness = await client.query(`
    SELECT
      (SELECT MAX("createdAt") FROM "User") AS latest_user,
      (SELECT MAX("createdAt") FROM "Venue") AS latest_venue,
      (SELECT COUNT(*)::int FROM "Venue" WHERE "createdAt" >= TIMESTAMPTZ '2026-10-22 00:00:00-03') AS venues_since_oct22,
      (SELECT COUNT(*)::int FROM "Venue" WHERE "createdAt" >= TIMESTAMPTZ '2026-10-23 00:00:00-03') AS venues_since_oct23
  `);
  return {
    counts: counts.rows[0],
    userHashFingerprint: fp.rows[0]?.user_hash_fp ?? null,
    freshness: freshness.rows[0],
  };
}

async function migrationSummary(client) {
  const rows = await client.query(`
    SELECT migration_name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back
    FROM "_prisma_migrations"
    ORDER BY started_at
  `);
  const finished = rows.rows.filter((r) => r.finished && !r.rolled_back).map((r) => r.migration_name);
  const pendingDeploy = finished.length;
  return { totalRows: rows.rows.length, finishedNames: finished, finishedCount: finished.length };
}

async function main() {
  const baseUrl = stripQuery(process.env.DATABASE_URL || '');
  if (!baseUrl) throw new Error('DATABASE_URL local ausente em apps/api/.env');

  const serverVersion = spawnSync(path.join(PG17, 'psql.exe'), [
    replaceDb(baseUrl, 'postgres'),
    '-tAc',
    'SHOW server_version',
  ], { encoding: 'utf8' });
  console.log(JSON.stringify({
    step: 'local_server',
    version: (serverVersion.stdout || '').trim(),
    restoreTool: spawnSync(path.join(PG18, 'pg_restore.exe'), ['--version'], { encoding: 'utf8' }).stdout.trim(),
  }));

  const list = spawnSync(path.join(PG18, 'pg_restore.exe'), ['--list', DUMP], { encoding: 'utf8' });
  if (list.status !== 0) throw new Error('pg_restore --list falhou');
  console.log(JSON.stringify({
    step: 'dump_integrity',
    tocLines: list.stdout.split(/\r?\n/).filter(Boolean).length,
    bytes: require('fs').statSync(DUMP).size,
  }));

  const admin = new Client({ connectionString: replaceDb(baseUrl, 'postgres') });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [RESTORE_DB]);
  if (exists.rowCount) {
    console.log(JSON.stringify({
      step: 'blocked',
      reason: `Banco ${RESTORE_DB} já existe. Interrompido para não sobrescrever.`,
    }));
    await admin.end();
    process.exit(2);
  }
  await admin.query(`CREATE DATABASE "${RESTORE_DB}"`);
  await admin.end();

  const restoreUrl = replaceDb(baseUrl, RESTORE_DB);
  const restore = spawnSync(
    path.join(PG18, 'pg_restore.exe'),
    ['--no-owner', '--no-acl', '--exit-on-error', `--dbname=${restoreUrl}`, DUMP],
    { encoding: 'utf8' },
  );
  if (restore.status !== 0) {
    console.error(restore.stderr || restore.stdout);
    throw new Error('pg_restore falhou');
  }

  const client = new Client({ connectionString: restoreUrl });
  await client.connect();
  const before = await fingerprint(client);
  const migrationsBefore = await migrationSummary(client);
  console.log(JSON.stringify({ step: 'before_restore_counts', ...before, migrationsBefore }));

  await client.end();

  process.env.MIGRATION_VALIDATE = 'authorized';
  process.env.MIGRATION_VALIDATE_DATABASE_URL = `${restoreUrl}?schema=public`;
  const validate = spawnSync(
    process.execPath,
    ['--require', 'ts-node/register/transpile-only', path.join(__dirname, 'migration-validate-local.ts')],
    { cwd: path.join(__dirname, '..'),
      env: process.env,
      encoding: 'utf8' },
  );
  process.stdout.write(validate.stdout || '');
  if (validate.stderr) process.stderr.write(validate.stderr);
  if (validate.status !== 0) process.exit(validate.status ?? 1);

  const afterClient = new Client({ connectionString: restoreUrl });
  await afterClient.connect();
  let welcomeClaims = { rows: [{ n: 0 }] };
  try {
    welcomeClaims = await afterClient.query('SELECT COUNT(*)::int AS n FROM "WelcomeCreditClaim"');
  } catch {
    welcomeClaims = { rows: [{ n: null }] };
  }
  let venuesWelcomeNoDocument = null;
  try {
    const row = await afterClient.query(`
      SELECT COUNT(*)::int AS n FROM "Venue" v
      WHERE (v."documentType" IS NULL OR v."documentDigits" IS NULL)
        AND EXISTS (
          SELECT 1 FROM "CreditPurchase" p
          WHERE p."venueId" = v.id AND p."packageKey" = 'welcome'
        )
    `);
    venuesWelcomeNoDocument = row.rows[0].n;
  } catch {
    venuesWelcomeNoDocument = null;
  }
  const integrity = await afterClient.query(`
    SELECT
      (SELECT COUNT(*)::int FROM pg_constraint WHERE contype = 'f' AND NOT convalidated) AS invalid_fks,
      (SELECT COUNT(*)::int FROM "Venue" v WHERE NOT EXISTS (
        SELECT 1 FROM "CreditWallet" w WHERE w."venueId" = v.id
      )) AS venues_without_wallet
  `);
  console.log(JSON.stringify({
    step: 'welcome_policy',
    welcomeClaims: welcomeClaims.rows[0].n,
    venuesWithoutWelcomePurchase: before.counts.venues_without_welcome,
    venuesWithWelcomeButNoDocument: venuesWelcomeNoDocument,
    note: 'Completar CPF/CNPJ usa claim HISTORICAL quando há compra welcome; saldo não muda (código + testes).',
  }));
  console.log(JSON.stringify({ step: 'integrity', ...integrity.rows[0] }));
  await afterClient.end();

  console.log(JSON.stringify({ step: 'done', database: RESTORE_DB }));
}

main().catch((error) => {
  console.error(JSON.stringify({ step: 'failed', message: error.message }));
  process.exit(1);
});
