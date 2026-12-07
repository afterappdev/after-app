/**
 * ETAPA 24B.7 — Operação D1: backup prod (Postgres) + restore after-db-definitive only.
 * Requires operator authorization. No migrations, no DROP, no prod/homolog writes.
 */
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  assertDefinitiveRestoreTarget,
  assertRestoreServiceCli,
  EXPECTED_DEFINITIVE_DB,
} = require('./cutover/lib/assert-definitive-db-host');

const API_ROOT = path.join(__dirname, '..');
const OUT_DIR = 'C:\\After-Backups';
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const RESTORE_SERVICE = EXPECTED_DEFINITIVE_DB.serviceName;
const PROD_SERVICE = 'Postgres';
const BASELINE_OUT = path.join(__dirname, 'cutover', 'etapa24b7-d1-baseline.json');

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

const EMPTY_CHECK_SQL = `
SELECT json_build_object(
  'public_tables', (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'),
  'prisma_migrations', (SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_name='_prisma_migrations')
) AS payload;
`;

function log(step, data) {
  console.log(JSON.stringify({ step, ts: new Date().toISOString(), ...data }));
}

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
  if (i < 0) throw new Error('Railway JSON ausente');
  return JSON.parse(s.slice(i));
}

function hostnameFromVars(json) {
  const u = json.DATABASE_URL;
  if (!u) return null;
  return new URL(String(u).replace(/^postgresql:/, 'http:')).hostname;
}

function railwayPsql(service, sql) {
  const r = railway(['ssh', '--service', service, '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    input: sql,
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function inventoryLine(stdout) {
  return stdout.split(/\r?\n/).find((l) => l.startsWith('{')) || null;
}

function pgDumpToFile(outFile) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const tmp = `${outFile}.partial`;
    const out = fs.openSync(tmp, 'w');
    const child = spawn(
      'npx',
      ['@railway/cli', 'ssh', '--service', PROD_SERVICE, '--', 'pg_dump', '-U', 'postgres', '-d', 'railway', '-Fc', '--no-owner', '--no-acl'],
      { cwd: API_ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    child.stdout.on('data', (chunk) => fs.writeSync(out, chunk));
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      fs.closeSync(out);
      if (code !== 0) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* ignore */
        }
        reject(new Error(`pg_dump remoto exit ${code}`));
        return;
      }
      fs.renameSync(tmp, outFile);
      resolve();
    });
  });
}

function pgRestoreToDefinitive(dumpFile) {
  assertRestoreServiceCli(RESTORE_SERVICE);
  return new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      [
        '@railway/cli',
        'ssh',
        '--service',
        RESTORE_SERVICE,
        '--',
        'pg_restore',
        '--no-owner',
        '--no-acl',
        '--exit-on-error',
        '-U',
        'postgres',
        '-d',
        'railway',
      ],
      { cwd: API_ROOT, shell: true, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    const input = fs.createReadStream(dumpFile);
    input.pipe(child.stdin);
    input.on('error', reject);
    let err = '';
    child.stderr.on('data', (c) => {
      err += c;
      process.stderr.write(c);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`pg_restore exit ${code}`));
      else resolve({ stderrTail: err.slice(-1500) });
    });
  });
}

async function main() {
  if (process.env.D1_AUTHORIZED !== 'yes') {
    throw new Error('Defina D1_AUTHORIZED=yes para executar Operação D1');
  }

  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const outFile = path.join(OUT_DIR, `after-producao-d1-${stamp}.dump`);

  // --- Preflight ---
  const whoami = railway(['whoami']);
  log('preflight_whoami', { ok: whoami.status === 0, line: (whoami.stdout || whoami.stderr || '').trim().slice(0, 200) });

  const status = railway(['status', '--json']);
  const statusJson = status.status === 0 ? parseJsonStdout(status) : null;
  log('preflight_railway_status', {
    ok: status.status === 0,
    project: statusJson?.project?.name,
    environment: statusJson?.environment?.name,
  });

  const prodVars = parseJsonStdout(railway(['variables', '--service', PROD_SERVICE, '--json']));
  const defVars = parseJsonStdout(railway(['variables', '--service', RESTORE_SERVICE, '--json']));
  const homologVars = parseJsonStdout(railway(['variables', '--service', 'after-api-v2-db', '--json']));
  const apiDefVars = parseJsonStdout(railway(['variables', '--service', 'after-api-definitive', '--json']));

  const prodHost = hostnameFromVars(prodVars);
  const defHost = hostnameFromVars(defVars);
  const homologHost = hostnameFromVars(homologVars);
  const apiDefDbHost = hostnameFromVars(apiDefVars);

  log('preflight_hosts', {
    prod_host: prodHost,
    definitive_host: defHost,
    homolog_host: homologHost,
    api_definitive_db_host: apiDefDbHost,
  });

  assertDefinitiveRestoreTarget({
    serviceName: RESTORE_SERVICE,
    serviceId: EXPECTED_DEFINITIVE_DB.serviceId,
    databaseUrl: defVars.DATABASE_URL,
  });

  const prodVer = railwayPsql(PROD_SERVICE, 'SHOW server_version;');
  const defVer = railwayPsql(RESTORE_SERVICE, 'SHOW server_version;');
  log('preflight_pg_version', {
    prod: (prodVer.stdout || '').trim().split(/\r?\n/)[0],
    definitive: (defVer.stdout || '').trim().split(/\r?\n/)[0],
  });

  const emptyBefore = railwayPsql(RESTORE_SERVICE, EMPTY_CHECK_SQL);
  const emptyPayload = inventoryLine(emptyBefore.stdout);
  log('preflight_definitive_empty', { exit: emptyBefore.status, payload: emptyPayload ? JSON.parse(emptyPayload) : null });

  if (emptyPayload) {
    const e = JSON.parse(emptyPayload);
    if (e.public_tables > 0 || e.prisma_migrations > 0) {
      throw new Error('Banco definitivo não está vazio — abortar (sem limpeza destrutiva autorizada)');
    }
  }

  // --- Backup ---
  const invBefore = railwayPsql(PROD_SERVICE, INVENTORY_SQL);
  const snapshotBefore = invBefore.stdout ? JSON.parse(inventoryLine(invBefore.stdout)) : null;
  log('prod_inventory_before_backup', { exit: invBefore.status, snapshot: snapshotBefore });

  const ver = spawnSync(path.join(PG18, 'pg_dump.exe'), ['--version'], { encoding: 'utf8' });
  log('pg_dump_local_version', { version: (ver.stdout || ver.stderr || '').trim() });

  await pgDumpToFile(outFile);

  const stat = fs.statSync(outFile);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(outFile)).digest('hex');
  const list = spawnSync(path.join(PG18, 'pg_restore.exe'), ['--list', outFile], { encoding: 'utf8' });
  const tocLines = (list.stdout || '').split(/\r?\n/).filter(Boolean).length;
  log('backup_written', {
    path: outFile,
    bytes: stat.size,
    sha256: hash,
    tocLines,
    pg_restore_list_ok: list.status === 0,
  });
  if (list.status !== 0 || stat.size < 1024) {
    throw new Error('Backup inválido (TOC ou tamanho)');
  }

  const invAfter = railwayPsql(PROD_SERVICE, INVENTORY_SQL);
  log('prod_inventory_after_backup', {
    exit: invAfter.status,
    snapshot: invAfter.stdout ? JSON.parse(inventoryLine(invAfter.stdout)) : null,
  });

  // --- Restore (definitive only) ---
  assertRestoreServiceCli(RESTORE_SERVICE);
  let restoreResult;
  try {
    restoreResult = await pgRestoreToDefinitive(outFile);
    log('pg_restore_complete', { service: RESTORE_SERVICE, ...restoreResult });
  } catch (e) {
    log('pg_restore_failed', { message: e.message, note: 'Parar sem limpeza destrutiva' });
    process.exit(2);
  }

  // --- Post-restore inventory ---
  const invDef = railwayPsql(RESTORE_SERVICE, INVENTORY_SQL);
  const snapshotDef = invDef.stdout ? JSON.parse(inventoryLine(invDef.stdout)) : null;
  log('definitive_inventory_post_restore', { exit: invDef.status, snapshot: snapshotDef });

  const migList = railwayPsql(
    RESTORE_SERVICE,
    `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY finished_at;`,
  );
  const migrationNames = (migList.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  log('migration_names_count', { count: migrationNames.length, first: migrationNames[0], last: migrationNames[migrationNames.length - 1] });

  // Prod unchanged spot-check
  const invProdFinal = railwayPsql(PROD_SERVICE, INVENTORY_SQL);
  log('prod_inventory_final_unchanged_check', {
    exit: invProdFinal.status,
    snapshot: invProdFinal.stdout ? JSON.parse(inventoryLine(invProdFinal.stdout)) : null,
  });

  const baseline = {
    operation: 'D1',
    generated_at: new Date().toISOString(),
    backup: {
      path: outFile,
      bytes: stat.size,
      sha256: hash,
      toc_lines: tocLines,
    },
    inventory_at_backup: snapshotBefore,
    inventory_definitive_post_restore: snapshotDef,
    migrations_applied_count: snapshotDef?.migrations ?? null,
    migration_names: migrationNames,
    homolog_invalid_users: snapshotDef?.homolog_users ?? null,
    cmu757_present: snapshotDef?.cmu757_present ?? null,
    prod_host: prodHost,
    definitive_host: defHost,
    expected_migrations_prod_schema: 23,
  };
  fs.writeFileSync(BASELINE_OUT, JSON.stringify(baseline, null, 2));
  log('baseline_written', { path: BASELINE_OUT });

  const deployments = railway(['deployment', 'list', '--service', 'after-api-definitive', '--json']);
  let deploymentCount = null;
  try {
    const depJson = deployments.status === 0 ? JSON.parse(deployments.stdout || '[]') : null;
    deploymentCount = Array.isArray(depJson) ? depJson.length : null;
  } catch {
    deploymentCount = null;
  }
  log('api_definitive_status', {
    deployments_exit: deployments.status,
    deployment_count: deploymentCount,
    api_db_host_matches_definitive: apiDefDbHost === defHost,
  });

  const mismatches = [];
  if (snapshotBefore && snapshotDef) {
    if (snapshotDef.fp_hash !== snapshotBefore.fp_hash) {
      mismatches.push('fp_hash difere backup vs definitivo (esperado igual ao snapshot do dump)');
    }
    for (const k of ['users', 'users_admin', 'venues', 'coupons', 'redemptions', 'reports', 'purchases', 'wallets']) {
      if (snapshotDef[k] !== snapshotBefore[k]) mismatches.push(`count ${k}: backup ${snapshotBefore[k]} vs def ${snapshotDef[k]}`);
    }
    if (snapshotDef.migrations !== 23) mismatches.push(`migrations=${snapshotDef.migrations} (esperado 23)`);
    if (snapshotDef.homolog_users !== 0) mismatches.push(`homolog_users=${snapshotDef.homolog_users}`);
    if (!snapshotDef.cmu757_present) mismatches.push('cmu757 ausente');
  }

  log('validation_summary', { mismatches, ok: mismatches.length === 0 });
  if (mismatches.length) process.exit(3);
}

main().catch((e) => {
  log('d1_failed', { message: e.message });
  process.exit(1);
});
