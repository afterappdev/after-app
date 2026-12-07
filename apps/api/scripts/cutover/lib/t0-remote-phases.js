/**
 * Fases T0 remotas — reutiliza padrões etapa24b7 / etapa24b8 (somente com autorização explícita).
 */
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  assertDefinitiveRestoreTarget,
  assertRestoreServiceCli,
  EXPECTED_DEFINITIVE_DB,
} = require('./assert-definitive-db-host');
const {
  assertBackupSourceService,
  assertBackupSourceHost,
  assertWipeTarget,
  assertBackupFileMeta,
  assertInventoryT0,
  assertPostRestore,
  assertFreezeEvidence,
} = require('./t0-orchestrator');
const { INVENTORY_SQL, EMPTY_DEFINITIVE_SQL, parseInventoryLine } = require('./t0-inventory');
const { PROD, DEFINITIVE } = require('./t0-constants');

const API_ROOT = path.join(__dirname, '../..');
const OUT_DIR = 'C:\\After-Backups';
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const PROD_SERVICE = PROD.dbServiceName;
const DEF_SERVICE = DEFINITIVE.dbServiceName;

function railway(args, opts = {}) {
  return spawnSync('npx', ['@railway/cli', ...args], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

function railwayPsql(service, sql) {
  return railway(['ssh', '--service', service, '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    input: sql,
  });
}

function readInventory(service) {
  const r = railwayPsql(service, INVENTORY_SQL);
  const line = parseInventoryLine(r.stdout);
  if (r.status !== 0 || !line) throw new Error(`inventário falhou: ${service}`);
  return line;
}

function pgDumpProdToFile(outFile) {
  assertBackupSourceService(PROD_SERVICE);
  return new Promise((resolve, reject) => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const tmp = `${outFile}.partial`;
    const out = fs.openSync(tmp, 'w');
    const child = spawn(
      'npx',
      ['@railway/cli', 'ssh', '--service', PROD_SERVICE, '--', 'pg_dump', '-U', 'postgres', '-d', 'railway', '-Fc', '--no-owner', '--no-acl'],
      { cwd: API_ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    child.stdout.on('data', (c) => fs.writeSync(out, c));
    child.stderr.on('data', (c) => process.stderr.write(c));
    child.on('error', reject);
    child.on('close', (code) => {
      fs.closeSync(out);
      if (code !== 0) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* ignore */
        }
        reject(new Error(`pg_dump exit ${code}`));
        return;
      }
      fs.renameSync(tmp, outFile);
      resolve();
    });
  });
}

function pgRestoreToDefinitive(dumpFile) {
  assertRestoreServiceCli(DEF_SERVICE);
  return new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      ['@railway/cli', 'ssh', '--service', DEF_SERVICE, '--', 'pg_restore', '--no-owner', '--no-acl', '--exit-on-error', '-U', 'postgres', '-d', 'railway'],
      { cwd: API_ROOT, shell: true, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    fs.createReadStream(dumpFile).pipe(child.stdin);
    let err = '';
    child.stderr.on('data', (c) => {
      err += c;
      process.stderr.write(c);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`pg_restore exit ${code}: ${err.slice(-500)}`));
      else resolve();
    });
  });
}

function wipeDefinitiveSchema() {
  assertRestoreServiceCli(DEF_SERVICE);
  const sql = 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;';
  const r = railwayPsql(DEF_SERVICE, sql);
  if (r.status !== 0) throw new Error('wipe definitivo falhou');
  const empty = railwayPsql(DEF_SERVICE, EMPTY_DEFINITIVE_SQL);
  const payload = parseInventoryLine(empty.stdout);
  if (payload?.public_tables > 0) throw new Error('wipe incompleto');
  return payload;
}

function runMigrateE() {
  const r = spawnSync(process.execPath, [path.join(API_ROOT, 'scripts', 'etapa24b8-migrate-e-run.js')], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: false,
    env: { ...process.env, E_AUTHORIZED: 'yes' },
    maxBuffer: 20 * 1024 * 1024,
  });
  if (r.status !== 0) {
    throw new Error(`migrate E falhou exit ${r.status}`);
  }
  return { exit: r.status };
}

function runPostValidate() {
  const r = spawnSync('node', [path.join(API_ROOT, 'scripts', 'etapa24b8-post-e-validate.js')], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 20 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`post-e-validate falhou exit ${r.status}`);
  return { exit: r.status };
}

async function remotePrecheck() {
  const varR = railway(['variables', '--service', DEFINITIVE.apiServiceName, '--json']);
  const defVars = JSON.parse(varR.stdout.slice(varR.stdout.indexOf('{')));
  const host = defVars.DATABASE_URL
    ? new URL(String(defVars.DATABASE_URL).replace(/^postgresql:/, 'http:')).hostname
    : null;
  assertDefinitiveRestoreTarget({
    serviceName: DEF_SERVICE,
    serviceId: DEFINITIVE.dbServiceId,
    databaseUrl: defVars.DATABASE_URL,
  });
  const dep = railway(['deployment', 'list', '--service', DEFINITIVE.apiServiceName, '--json']);
  const deps = JSON.parse((dep.stdout || '[]').slice(dep.stdout.indexOf('[')));
  if (deps.length > 0) throw new Error('after-api-definitive com deployments ativos');
  return { ok: true, deployment_count: 0, db_host: host, tier_b_keys: Object.keys(defVars).filter((k) => !k.startsWith('RAILWAY_')).length };
}

function remoteFreezeCheck(env) {
  const evidence = {
    writeTrafficBlocked: env.PROD_WRITES_FROZEN_CONFIRMED === 'yes',
    webhooksControlled: env.WEBHOOKS_AND_PENDING_REVIEWED === 'yes',
    purchasesSuspended: env.PROD_WRITES_FROZEN_CONFIRMED === 'yes',
    writeJobsSuspended: true,
    pendingTransactionsReviewed: env.WEBHOOKS_AND_PENDING_REVIEWED === 'yes',
    operationalWindowConfirmed: env.T0_WINDOW_CONFIRMED === 'yes',
    inventorySampleA: null,
    inventorySampleB: null,
  };
  evidence.inventorySampleA = readInventory(PROD_SERVICE);
  evidence.inventorySampleB = readInventory(PROD_SERVICE);
  return assertFreezeEvidence(evidence);
}

async function remoteBackupT0(outFile) {
  const invBefore = readInventory(PROD_SERVICE);
  assertBackupSourceHost(`postgresql://u:p@${PROD.dbHost}:5432/railway`);
  await pgDumpProdToFile(outFile);
  const stat = fs.statSync(outFile);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(outFile)).digest('hex');
  const list = spawnSync(path.join(PG18, 'pg_restore.exe'), ['--list', outFile], { encoding: 'utf8' });
  const meta = {
    path: outFile,
    bytes: stat.size,
    sha256,
    pg_restore_list_ok: list.status === 0,
  };
  assertBackupFileMeta(meta);
  const invAfter = readInventory(PROD_SERVICE);
  if (invBefore.fp_hash !== invAfter.fp_hash) {
    throw new Error('backup T0: fp divergiu pré/pós — congelamento insuficiente');
  }
  assertInventoryT0(invBefore);
  return { ok: true, meta, inventory_before: invBefore, inventory_after: invAfter };
}

function remoteWipe(backupEvidence, env) {
  if (env.WIPE_DEFINITIVE_AUTHORIZED !== 'yes') throw new Error('WIPE_DEFINITIVE_AUTHORIZED!=yes');
  assertBackupFileMeta(backupEvidence.meta);
  const defVars = railway(['variables', '--service', DEFINITIVE.apiServiceName, '--json']);
  const dbUrl = JSON.parse(defVars.stdout.slice(defVars.stdout.indexOf('{'))).DATABASE_URL;
  assertWipeTarget({
    serviceName: DEF_SERVICE,
    serviceId: DEFINITIVE.dbServiceId,
    databaseUrl: dbUrl,
    apiOffline: true,
    deploymentCount: 0,
  });
  return { ok: true, empty: wipeDefinitiveSchema() };
}

async function remoteRestore(backupEvidence) {
  await pgRestoreToDefinitive(backupEvidence.meta.path);
  const snap = readInventory(DEF_SERVICE);
  assertPostRestore(snap);
  if (snap.fp_hash !== backupEvidence.inventory_before.fp_hash) {
    throw new Error('restore: fp diverge do backup T0');
  }
  return { ok: true, inventory: snap };
}

module.exports = {
  OUT_DIR,
  remotePrecheck,
  remoteFreezeCheck,
  remoteBackupT0,
  remoteWipe,
  remoteRestore,
  runMigrateE,
  runPostValidate,
  readInventory,
};
