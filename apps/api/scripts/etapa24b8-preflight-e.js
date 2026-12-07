/**
 * ETAPA 24B.8 — Preflight read-only Operação E (sem migrate deploy).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  assertDefinitiveRestoreTarget,
  EXPECTED_DEFINITIVE_DB,
} = require('./cutover/lib/assert-definitive-db-host');

const API_ROOT = path.join(__dirname, '..');
const MIGRATIONS_DIR = path.join(API_ROOT, 'prisma', 'migrations');
const D1_BASELINE = path.join(__dirname, 'cutover', 'etapa24b7-d1-baseline.json');

function railway(args, opts = {}) {
  return spawnSync('npx', ['@railway/cli', ...args], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 20 * 1024 * 1024,
    ...opts,
  });
}

function parseJsonStdout(r) {
  const s = r.stdout || '';
  const i = s.indexOf('{');
  if (i < 0) return null;
  return JSON.parse(s.slice(i));
}

function listRepoMigrations() {
  return fs
    .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

function readMigrationSql(name) {
  const p = path.join(MIGRATIONS_DIR, name, 'migration.sql');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
}

function analyzeSql(sql) {
  const upper = sql.toUpperCase();
  return {
    drop_table: /\bDROP TABLE\b/i.test(sql),
    drop_column: /\bDROP COLUMN\b/i.test(sql),
    drop_type: /\bDROP TYPE\b/i.test(sql),
    drop_index: /\bDROP INDEX\b/i.test(sql) && !/DROP INDEX.*CREATE/i.test(sql.replace(/\n/g, ' ')),
    insert: /\bINSERT INTO\b/i.test(sql),
    update: /\bUPDATE\b/i.test(sql),
    delete: /\bDELETE FROM\b/i.test(sql),
    alter_type: /\bALTER TYPE\b/i.test(sql),
    create_table: /\bCREATE TABLE\b/i.test(sql),
    add_constraint: /\bADD CONSTRAINT\b/i.test(sql),
    using_cast: /\bUSING\b/i.test(sql),
  };
}

function psqlDefinitive(sql) {
  return railway(['ssh', '--service', 'after-db-definitive', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    input: sql,
  });
}

const INVENTORY_SQL = `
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
  'card_reconcile_lock_rows', (SELECT COUNT(*)::int FROM "CardReconcileLock"),
  'invalid_fks', (SELECT COUNT(*)::int FROM pg_constraint WHERE contype='f' AND NOT convalidated)
) AS payload;
COMMIT;
`;

const MIG_LIST_SQL = `
SELECT migration_name FROM "_prisma_migrations"
WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
ORDER BY finished_at;
`;

function main() {
  const repoAll = listRepoMigrations();
  const d1 = JSON.parse(fs.readFileSync(D1_BASELINE, 'utf8'));
  const applied = d1.migration_names || [];
  const pending = repoAll.filter((m) => !applied.includes(m));

  const defVars = parseJsonStdout(railway(['variables', '--service', 'after-db-definitive', '--json']));
  assertDefinitiveRestoreTarget({
    serviceName: EXPECTED_DEFINITIVE_DB.serviceName,
    serviceId: EXPECTED_DEFINITIVE_DB.serviceId,
    databaseUrl: defVars?.DATABASE_URL,
  });

  const invR = psqlDefinitive(INVENTORY_SQL);
  const invLine = (invR.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  const live = invLine ? JSON.parse(invLine) : null;

  const migR = psqlDefinitive(MIG_LIST_SQL);
  const liveMigs = (migR.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const pendingAnalysis = pending.map((name) => {
    const sql = readMigrationSql(name);
    const flags = analyzeSql(sql);
    return { name, flags, bytes: sql.length };
  });

  const deployments = railway(['deployment', 'list', '--service', 'after-api-definitive', '--json']);
  let deploymentCount = null;
  try {
    const dep = deployments.status === 0 ? JSON.parse(deployments.stdout || '[]') : null;
    deploymentCount = Array.isArray(dep) ? dep.length : null;
  } catch {
    deploymentCount = null;
  }

  const fpMatch = live?.fp_hash === d1.inventory_definitive_post_restore?.fp_hash;
  const migMatch =
    liveMigs.length === applied.length && liveMigs.every((m, i) => m === applied[i]);

  console.log(
    JSON.stringify(
      {
        section: 'etapa24b8_preflight_e',
        generated_at: new Date().toISOString(),
        railway: {
          definitive_service: EXPECTED_DEFINITIVE_DB.serviceName,
          definitive_service_id: EXPECTED_DEFINITIVE_DB.serviceId,
          allowed_host: EXPECTED_DEFINITIVE_DB.allowedHost,
          host_guard_ok: true,
        },
        repo: { total_migrations: repoAll.length, applied_count: applied.length, pending_count: pending.length },
        pending_migrations_ordered: pending,
        pending_analysis: pendingAnalysis,
        d1_baseline_fingerprint: d1.inventory_definitive_post_restore?.fp_hash,
        live_inventory: live,
        live_migrations: liveMigs,
        live_matches_d1_baseline: { fingerprint: fpMatch, migration_list: migMatch, migration_count: live?.migrations_finished === 23 },
        api_definitive: { deployment_count: deploymentCount },
        prepared_migrate: {
          env_gate: 'E_AUTHORIZED=yes',
          host_gate: 'assertDefinitiveRestoreTarget on DATABASE_URL (postgres-d4a only)',
          command_ps1: [
            '$env:E_AUTHORIZED="yes"',
            'cd apps/api',
            '# Obter DATABASE_URL via railway variables --service after-db-definitive (não logar URL)',
            'node scripts/etapa24b8-migrate-e-run.js',
          ],
          command_manual: 'E_AUTHORIZED=yes + DATABASE_URL from after-db-definitive only → npx prisma migrate deploy (via guarded script)',
        },
        risks_summary: pendingAnalysis.filter((p) =>
          ['drop_table', 'drop_column', 'insert', 'update', 'delete', 'using_cast'].some((k) => p.flags[k]),
        ),
      },
      null,
      2,
    ),
  );
}

main();
