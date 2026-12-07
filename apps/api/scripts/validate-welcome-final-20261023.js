const { spawnSync } = require('child_process');
const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DUMP = 'C:\\After-Backups\\after-producao-20261023.dump';
const RESTORE_DB = 'after_welcome_final_validate_20261023';
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const PG17 = 'C:\\Program Files\\PostgreSQL\\17\\bin';
const EXPECTED_MIGRATIONS = 34;

function stripQuery(url) {
  return url.split('?')[0];
}

function replaceDb(url, dbName) {
  const u = new URL(url.replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://'));
  u.pathname = `/${dbName}`;
  return `postgresql://${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}@${u.hostname}:${u.port || 5432}${u.pathname}`;
}

async function main() {
  const baseUrl = stripQuery(process.env.DATABASE_URL || '');
  if (!baseUrl) throw new Error('DATABASE_URL local ausente em apps/api/.env');

  const admin = new Client({ connectionString: replaceDb(baseUrl, 'postgres') });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [RESTORE_DB]);
  if (exists.rowCount) {
    await admin.query(`DROP DATABASE "${RESTORE_DB}" WITH (FORCE)`);
    console.log(JSON.stringify({ step: 'dropped_previous', database: RESTORE_DB }));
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

  const beforeClient = new Client({ connectionString: restoreUrl });
  await beforeClient.connect();
  const beforeUsers = await beforeClient.query('SELECT COUNT(*)::int AS n FROM "User"');
  const beforeFp = await beforeClient.query(
    `SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) AS fp FROM "User"`,
  );
  const migrationsBefore = await beforeClient.query(`
    SELECT COUNT(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::int AS applied
    FROM "_prisma_migrations"
  `);
  await beforeClient.end();

  process.env.MIGRATION_VALIDATE = 'authorized';
  process.env.MIGRATION_VALIDATE_DATABASE_URL = `${restoreUrl}?schema=public`;
  const validate = spawnSync(
    process.execPath,
    ['--require', 'ts-node/register/transpile-only', path.join(__dirname, 'migration-validate-local.ts')],
    { cwd: path.join(__dirname, '..'), env: process.env, encoding: 'utf8' },
  );
  process.stdout.write(validate.stdout || '');
  if (validate.stderr) process.stderr.write(validate.stderr);
  if (validate.status !== 0) process.exit(validate.status ?? 1);

  const afterClient = new Client({ connectionString: restoreUrl });
  await afterClient.connect();
  const afterUsers = await afterClient.query('SELECT COUNT(*)::int AS n FROM "User"');
  const afterFp = await afterClient.query(
    `SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) AS fp FROM "User"`,
  );
  const migrations = await afterClient.query(`
    SELECT migration_name FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    ORDER BY migration_name
  `);
  const pending = await afterClient.query(`
    SELECT COUNT(*)::int AS n FROM "_prisma_migrations"
    WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL
  `);
  const provisionTable = await afterClient.query(`
    SELECT to_regclass('public."WelcomeCreditVenueProvision"') IS NOT NULL AS exists
  `);
  await afterClient.end();

  const summary = {
    step: 'summary',
    database: RESTORE_DB,
    usersBefore: beforeUsers.rows[0].n,
    usersAfter: afterUsers.rows[0].n,
    userFingerprintMatch: beforeFp.rows[0].fp === afterFp.rows[0].fp,
    migrationsBeforeRestore: migrationsBefore.rows[0].applied,
    migrationsAppliedTotal: migrations.rows.length,
    expectedMigrations: EXPECTED_MIGRATIONS,
    pendingMigrations: pending.rows[0].n,
    welcomeCreditVenueProvisionTable: provisionTable.rows[0].exists,
    includesVenueProvisionMigration: migrations.rows.some((r) =>
      r.migration_name.includes('welcome_credit_venue_provision'),
    ),
    ok:
      afterUsers.rows[0].n === 16 &&
      beforeUsers.rows[0].n === afterUsers.rows[0].n &&
      migrations.rows.length === EXPECTED_MIGRATIONS &&
      pending.rows[0].n === 0 &&
      provisionTable.rows[0].exists,
  };
  console.log(JSON.stringify(summary));
  if (!summary.ok) process.exit(1);
}

main().catch((error) => {
  console.error(JSON.stringify({ step: 'failed', message: error.message }));
  process.exit(1);
});
