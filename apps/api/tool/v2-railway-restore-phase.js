const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const DUMP = 'C:\\After-Backups\\after-producao-20261023.dump';
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const VARS_FILE = path.join(process.env.TEMP, 'vars-v2db-restore.json');
const TUNNEL_PORT = Number(process.env.RESTORE_TUNNEL_PORT || '54321');
const REPO = path.join('d:', 'ARQUIVOS PEPE', 'AFTER', 'codigo', 'AFTER');
const API_ROOT = path.join(REPO, 'apps', 'api');

function fail(msg) {
  console.log(JSON.stringify({ ok: false, error: msg }));
  process.exit(1);
}

function loadDbUrl() {
  const raw = fs.readFileSync(VARS_FILE, 'utf8');
  const url = JSON.parse(raw.slice(raw.indexOf('{'))).DATABASE_URL;
  if (!url || typeof url !== 'string') fail('missing_database_url');
  if (url.includes('postgres.railway.internal')) fail('refuses_prod_postgres_internal');
  if (!url.includes('postgres-cdw.railway.internal')) fail('unexpected_db_host');
  return url.split('?')[0];
}

function toLocalUrl(baseUrl, port) {
  const u = new URL(baseUrl.replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://'));
  u.hostname = '127.0.0.1';
  u.port = String(port);
  return `postgresql://${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}@${u.hostname}:${u.port}${u.pathname}`;
}

async function queryCounts(client) {
  const counts = await client.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "Venue") AS venues,
      (SELECT COUNT(*)::int FROM "CreditWallet") AS wallets,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM _prisma_migrations WHERE finished_at IS NOT NULL) AS migrations_finished,
      (SELECT COUNT(*)::int FROM _prisma_migrations) AS migrations_rows
  `);
  const fp = await client.query(`
    SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) AS user_hash_fp FROM "User"
  `);
  const dup = await client.query(`
    SELECT COUNT(*)::int AS n FROM (SELECT email FROM "User" GROUP BY email HAVING COUNT(*) > 1) d
  `);
  const orphanVenues = await client.query(`
    SELECT COUNT(*)::int AS n FROM "Venue" v
    LEFT JOIN "User" u ON u.id = v."ownerUserId" WHERE u.id IS NULL
  `);
  return {
    counts: counts.rows[0],
    userHashFingerprint: fp.rows[0]?.user_hash_fp ?? null,
    duplicateEmails: dup.rows[0].n,
    orphanVenues: orphanVenues.rows[0].n,
  };
}

async function main() {
  const phase = process.argv[2];
  const remoteBase = loadDbUrl();
  const localBase = toLocalUrl(remoteBase, TUNNEL_PORT);
  const adminUrl = localBase.replace(/\/[^/]+$/, '/postgres');
  const dbName =
    new URL(localBase.replace(/^postgresql:\/\//, 'http://')).pathname.slice(1) || 'railway';

  if (phase === 'precheck_ssh') {
    const ver = spawnSync(
      'npx @railway/cli ssh --service after-api-v2-db -- psql -U postgres -d railway -tAc "SHOW server_version"',
      { encoding: 'utf8', shell: true, cwd: REPO },
    );
    const version = (ver.stdout || ver.stderr || '').trim().split(/\r?\n/).pop();
    if (!version.includes('18')) fail('not_postgresql_18');
    console.log(JSON.stringify({ ok: true, pgVersion: version }));
    return;
  }

  if (phase === 'drop_create') {
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [dbName],
    );
    await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${dbName}"`);
    await admin.end();
    console.log(JSON.stringify({ ok: true, step: 'drop_create', database: dbName }));
    return;
  }

  if (phase === 'restore') {
    const r = spawnSync(
      path.join(PG18, 'pg_restore.exe'),
      ['--no-owner', '--no-acl', '--exit-on-error', `--dbname=${localBase}`, DUMP],
      { encoding: 'utf8' },
    );
    if (r.status !== 0) {
      console.log(
        JSON.stringify({
          ok: false,
          step: 'pg_restore',
          stderr: (r.stderr || r.stdout || '').slice(-2000),
        }),
      );
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, step: 'pg_restore' }));
    return;
  }

  if (phase === 'validate' || phase === 'validate_final') {
    const c = new Client({ connectionString: localBase });
    await c.connect();
    const data = await queryCounts(c);
    let extra = {};
    if (phase === 'validate_final') {
      const mig = await c.query(`
        SELECT migration_name, finished_at IS NOT NULL AS finished
        FROM _prisma_migrations ORDER BY started_at
      `);
      extra = {
        migrationsFinished: mig.rows.filter((row) => row.finished).length,
        migrationsFailed: mig.rows.filter((row) => !row.finished).map((row) => row.migration_name),
      };
    }
    await c.end();
    console.log(JSON.stringify({ ok: true, step: phase, ...data, ...extra }));
    return;
  }

  if (phase === 'migrate') {
    const r = spawnSync('npx prisma migrate deploy', {
      encoding: 'utf8',
      cwd: API_ROOT,
      env: { ...process.env, DATABASE_URL: `${localBase}?schema=public` },
      shell: true,
    });
    const out = (r.stdout || '') + (r.stderr || '');
    if (r.status !== 0) {
      console.log(JSON.stringify({ ok: false, step: 'migrate', output: out.slice(-4000) }));
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, step: 'migrate', outputTail: out.slice(-1500) }));
    return;
  }

  fail('unknown_phase');
}

main().catch((e) => fail(e.message));
