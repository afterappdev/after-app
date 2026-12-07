/**
 * Orquestrador D2/T0 — lógica testável (sem Railway por padrão).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  RAILWAY,
  PROD,
  DEFINITIVE,
  FORBIDDEN_DB_SERVICES,
  FORBIDDEN_DB_HOSTS,
  SCHEMA,
  CANONICAL_USER_ID,
  D1_DUMP_NAME_PATTERN,
  T0_DUMP_NAME_PATTERN,
  T0_STATES,
  EXECUTE_ENV_KEYS,
  assertDefinitiveRestoreTarget,
  assertRestoreServiceCli,
} = require('./t0-constants');
const { assertStableFreezeSamples } = require('./t0-inventory');

function hostnameFromDatabaseUrl(url) {
  if (!url) return null;
  const normalized = String(url).replace(/^postgresql:/, 'http:').replace(/^postgres:/, 'http:');
  return new URL(normalized).hostname.toLowerCase();
}

function assertBackupSourceService(serviceName, serviceId) {
  if (serviceName !== PROD.dbServiceName) {
    throw new Error(`backup source service deve ser ${PROD.dbServiceName}; recebido ${serviceName}`);
  }
  if (FORBIDDEN_DB_SERVICES.has(serviceName) && serviceName !== PROD.dbServiceName) {
    throw new Error(`backup source proibido: ${serviceName}`);
  }
  if (serviceId && serviceId !== PROD.dbServiceId && PROD.dbServiceId) {
    /* Postgres service id optional in ops */
  }
  return { serviceName, role: 'prod_backup_source' };
}

function assertBackupSourceHost(databaseUrl) {
  const host = hostnameFromDatabaseUrl(databaseUrl);
  if (!host || host !== PROD.dbHost) {
    throw new Error(`backup DATABASE_URL host deve ser ${PROD.dbHost}; recebido ${host}`);
  }
  if (FORBIDDEN_DB_HOSTS.has(host) && host === DEFINITIVE.dbHost) {
    throw new Error('backup host aponta para definitivo — abortar');
  }
  return { host };
}

function assertWipeTarget({ serviceName, serviceId, databaseUrl, apiOffline, deploymentCount }) {
  if (FORBIDDEN_DB_SERVICES.has(serviceName)) {
    throw new Error(`wipe proibido no serviço ${serviceName}`);
  }
  assertDefinitiveRestoreTarget({ serviceName, serviceId, databaseUrl }, { label: 'wipe' });
  if (deploymentCount != null && deploymentCount > 0) {
    throw new Error('wipe bloqueado: after-api-definitive com deployments ativos');
  }
  if (apiOffline === false) {
    throw new Error('wipe bloqueado: API definitiva deve estar Offline');
  }
  return { ok: true };
}

function assertRestoreTarget({ serviceName, databaseUrl }) {
  assertRestoreServiceCli(serviceName);
  assertDefinitiveRestoreTarget({ serviceName, databaseUrl }, { label: 'restore' });
  return { ok: true };
}

function assertMigrateTarget({ serviceName, serviceId, databaseUrl }) {
  assertDefinitiveRestoreTarget({ serviceName, serviceId, databaseUrl }, { label: 'migrate' });
  return { ok: true };
}

function assertBackupFileMeta(meta, { forT0 = true } = {}) {
  const base = path.basename(meta.path || '');
  if (!meta.path || !base) throw new Error('backup path ausente');
  if (forT0 && D1_DUMP_NAME_PATTERN.test(base)) {
    throw new Error(`dump D1 obsoleto para T0: ${base}`);
  }
  if (forT0 && !T0_DUMP_NAME_PATTERN.test(base)) {
    throw new Error(`nome dump T0 inválido (esperado after-producao-t0-YYYYMMDD-HHMMSS.dump): ${base}`);
  }
  if (meta.bytes == null || meta.bytes < 1024) throw new Error('backup bytes inválido');
  if (meta.pg_restore_list_ok === false) throw new Error('pg_restore --list falhou');
  if (meta.sha256 && meta.sha256.length !== 64) throw new Error('sha256 inválido');
  if (meta.sha256Computed && meta.sha256 !== meta.sha256Computed) {
    throw new Error('sha256 diverge do arquivo');
  }
  return { ok: true, basename: base };
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function assertInventoryT0(snapshot, { label = 'inventory' } = {}) {
  if (!snapshot) throw new Error(`${label}: snapshot ausente`);
  if (snapshot.migrations !== SCHEMA.prodMigrations) {
    throw new Error(`${label}: migrations=${snapshot.migrations} (esperado ${SCHEMA.prodMigrations})`);
  }
  if (snapshot.migrations_failed > 0) {
    throw new Error(`${label}: migrations_failed=${snapshot.migrations_failed}`);
  }
  if (snapshot.homolog_users !== 0) {
    throw new Error(`${label}: homolog_users=${snapshot.homolog_users}`);
  }
  if (!snapshot.cmu757_present) {
    throw new Error(`${label}: usuário canônico ${CANONICAL_USER_ID} ausente`);
  }
  return { ok: true, fp_hash: snapshot.fp_hash };
}

function assertPostRestore(snapshot) {
  assertInventoryT0(snapshot, { label: 'post_restore' });
  return { ok: true };
}

function assertPostMigrate(snapshot) {
  if (!snapshot) throw new Error('post_migrate: snapshot ausente');
  if (snapshot.migrations !== SCHEMA.finalMigrations) {
    throw new Error(`post_migrate: migrations=${snapshot.migrations} (esperado ${SCHEMA.finalMigrations})`);
  }
  if (snapshot.migrations_failed > 0) {
    throw new Error(`post_migrate: migrations_failed=${snapshot.migrations_failed}`);
  }
  return { ok: true };
}

function assertExecuteAuthorization(env = process.env) {
  const missing = [];
  for (const key of Object.values(EXECUTE_ENV_KEYS)) {
    if (env[key] !== 'yes') missing.push(key);
  }
  if (missing.length) {
    throw new Error(`EXECUTE bloqueado — defina yes: ${missing.join(', ')}`);
  }
  return { ok: true };
}

function transitionState(current, next, evidence) {
  const order = T0_STATES;
  const ci = order.indexOf(current);
  const ni = order.indexOf(next);
  if (ci < 0 || ni < 0) throw new Error(`estado inválido ${current} -> ${next}`);
  if (next === 'STOPPED') return { state: 'STOPPED', evidence };
  if (ni !== ci + 1) {
    throw new Error(`transição inválida ${current} -> ${next} (exige sequência)`);
  }
  if (!evidence || evidence.ok !== true) {
    throw new Error(`transição ${current} -> ${next} sem evidência ok`);
  }
  return { state: next, evidence };
}

function buildExecutionPlan() {
  return {
    railway: RAILWAY,
    prod: { api: PROD.apiServiceName, db: PROD.dbServiceName, dbHost: PROD.dbHost },
    definitive: {
      api: DEFINITIVE.apiServiceName,
      db: DEFINITIVE.dbServiceName,
      dbHost: DEFINITIVE.dbHost,
    },
    schema: SCHEMA,
    phases: [
      { state: 'PRECHECK', actions: ['whoami', 'railway status', 'tier B keys', '0 deployments', 'HOLD manual'] },
      { state: 'FREEZE_VERIFIED', actions: ['freeze checklist', '2x inventory READ ONLY prod', 'pending purchases SQL'] },
      { state: 'BACKUP_VERIFIED', actions: ['pg_dump Postgres', 'sha256', 'pg_restore --list', 'inventory pre/post'] },
      { state: 'DESTINATION_CLEARED', actions: ['WIPE_DEFINITIVE_AUTHORIZED', 'DROP SCHEMA public CASCADE', 'empty check'] },
      { state: 'RESTORE_VERIFIED', actions: ['pg_restore after-db-definitive', 'inventory 23 mig', 'fp T0'] },
      { state: 'MIGRATIONS_VERIFIED', actions: ['E_AUTHORIZED', 'etapa24b8-migrate-e-run.js', '35 mig'] },
      { state: 'FINAL_VALIDATED', actions: ['etapa24b8-post-e-validate.js', 'baseline JSON'] },
    ],
    reuse_scripts: [
      'etapa20-backup-prod.js (backup pattern)',
      'etapa24b7-d1-run.js (pg_dump/pg_restore stream)',
      'etapa24b8-migrate-e-run.js',
      'etapa24b8-post-e-validate.js',
    ],
    execute_env: EXECUTE_ENV_KEYS,
  };
}

function runDryRun(options = {}) {
  const plan = buildExecutionPlan();
  const validations = [];

  try {
    assertBackupSourceService(PROD.dbServiceName);
    validations.push({ check: 'backup_source_service', ok: true });
  } catch (e) {
    validations.push({ check: 'backup_source_service', ok: false, error: e.message });
  }

  try {
    assertBackupSourceHost(`postgresql://u:p@${PROD.dbHost}:5432/railway`);
    validations.push({ check: 'backup_source_host', ok: true });
  } catch (e) {
    validations.push({ check: 'backup_source_host', ok: false, error: e.message });
  }

  try {
    assertWipeTarget({
      serviceName: DEFINITIVE.dbServiceName,
      serviceId: DEFINITIVE.dbServiceId,
      databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`,
      apiOffline: true,
      deploymentCount: 0,
    });
    validations.push({ check: 'wipe_target_guard', ok: true });
  } catch (e) {
    validations.push({ check: 'wipe_target_guard', ok: false, error: e.message });
  }

  try {
    assertRestoreTarget({
      serviceName: DEFINITIVE.dbServiceName,
      databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`,
    });
    validations.push({ check: 'restore_target_guard', ok: true });
  } catch (e) {
    validations.push({ check: 'restore_target_guard', ok: false, error: e.message });
  }

  for (const bad of [
    { serviceName: 'Postgres', databaseUrl: `postgresql://u:p@${PROD.dbHost}:5432/railway` },
    { serviceName: 'after-api-v2-db', databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway` },
  ]) {
    let blocked = false;
    try {
      assertWipeTarget({
        ...bad,
        serviceId: 'x',
        apiOffline: true,
        deploymentCount: 0,
      });
    } catch {
      blocked = true;
    }
    validations.push({ check: `wipe_blocked_${bad.serviceName}`, ok: blocked });
  }

  try {
    assertExecuteAuthorization({});
    validations.push({ check: 'execute_blocked_without_env', ok: false });
  } catch {
    validations.push({ check: 'execute_blocked_without_env', ok: true });
  }

  const freezeOk = assertStableFreezeSamples(
    { fp_hash: 'abc', users: 16, migrations: 23, purchases_pending: 0 },
    { fp_hash: 'abc', users: 16, migrations: 23, purchases_pending: 0 },
  );
  validations.push({ check: 'freeze_sample_logic', ok: freezeOk.stable });

  const allOk = validations.every((v) => v.ok);
  return {
    mode: 'DRY_RUN',
    plan,
    validations,
    ok: allOk,
    state: allOk ? 'PRECHECK_READY' : 'STOPPED',
    outPath: options.outPath,
  };
}

async function runExecute(deps) {
  assertExecuteAuthorization(deps.env || process.env);
  throw new Error(
    'EXECUTE remoto permanece desabilitado neste repositório — use --mode simulate ou janela operacional futura',
  );
}

/** Evidências operacionais de congelamento (fp estável é auxiliar). */
function assertFreezeEvidence(evidence, { label = 'freeze' } = {}) {
  if (!evidence) throw new Error(`${label}: evidência ausente`);
  const flags = [
    'writeTrafficBlocked',
    'webhooksControlled',
    'purchasesSuspended',
    'writeJobsSuspended',
    'pendingTransactionsReviewed',
    'operationalWindowConfirmed',
  ];
  for (const k of flags) {
    if (evidence[k] !== true) {
      throw new Error(`${label}: ${k} não confirmado`);
    }
  }
  const stable = assertStableFreezeSamples(evidence.inventorySampleA, evidence.inventorySampleB);
  return {
    ok: true,
    fp_hash: stable.fp_hash,
    auxiliary_note: 'fingerprint estável não prova isoladamente ausência de escritas',
  };
}

const SIMULATION_FP = 'e5f6d4c2c5fbc833ff70d069ae41a94b';

function defaultInventoryT0(overrides = {}) {
  return {
    section: 't0_inventory_snapshot',
    users: 16,
    migrations: SCHEMA.prodMigrations,
    migrations_failed: 0,
    purchases_pending: 0,
    homolog_users: 0,
    cmu757_present: true,
    fp_hash: SIMULATION_FP,
    ...overrides,
  };
}

function createDefaultSimulationDeps() {
  const backupPath = 'C:\\After-Backups\\after-producao-t0-20261023-150000.dump';
  let definitiveEmpty = false;
  return {
    env: {},
    async runPrecheck() {
      assertBackupSourceService(PROD.dbServiceName);
      assertBackupSourceHost(`postgresql://u:p@${PROD.dbHost}:5432/railway`);
      assertWipeTarget({
        serviceName: DEFINITIVE.dbServiceName,
        serviceId: DEFINITIVE.dbServiceId,
        databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`,
        apiOffline: true,
        deploymentCount: 0,
      });
      return {
        ok: true,
        project: RAILWAY.projectName,
        environment: RAILWAY.environmentName,
        tier_b_custom_keys: 36,
        deployment_count: 0,
        api_offline: true,
        hold_manual_pending: true,
      };
    },
    async runFreezeVerification() {
      const sample = defaultInventoryT0();
      return {
        writeTrafficBlocked: true,
        webhooksControlled: true,
        purchasesSuspended: true,
        writeJobsSuspended: true,
        pendingTransactionsReviewed: true,
        operationalWindowConfirmed: true,
        inventorySampleA: sample,
        inventorySampleB: { ...sample },
      };
    },
    async runBackupT0() {
      const meta = {
        path: backupPath,
        bytes: 512000,
        sha256: 'a'.repeat(64),
        pg_restore_list_ok: true,
        source_service: PROD.dbServiceName,
        source_host: PROD.dbHost,
      };
      assertBackupFileMeta(meta);
      const invBefore = defaultInventoryT0();
      const invAfter = defaultInventoryT0();
      assertInventoryT0(invBefore);
      assertInventoryT0(invAfter);
      if (invBefore.fp_hash !== invAfter.fp_hash) {
        throw new Error('backup: fp divergiu pré/pós');
      }
      return { ok: true, meta, inventory_before: invBefore, inventory_after: invAfter };
    },
    async runWipeDefinitive(backupEvidence) {
      if (!backupEvidence?.meta) throw new Error('wipe: backup T0 não verificado');
      assertBackupFileMeta(backupEvidence.meta);
      assertWipeTarget({
        serviceName: DEFINITIVE.dbServiceName,
        serviceId: DEFINITIVE.dbServiceId,
        databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`,
        apiOffline: true,
        deploymentCount: 0,
      });
      definitiveEmpty = true;
      return { ok: true, public_tables: 0, prisma_migrations: 0 };
    },
    async runRestoreT0(backupEvidence) {
      if (!definitiveEmpty) throw new Error('restore: destino não foi limpo');
      assertRestoreTarget({
        serviceName: DEFINITIVE.dbServiceName,
        databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`,
      });
      const snap = defaultInventoryT0();
      assertPostRestore(snap);
      if (snap.fp_hash !== backupEvidence.inventory_before.fp_hash) {
        throw new Error('restore: fp T0 diverge do backup');
      }
      return { ok: true, inventory: snap };
    },
    async runMigrateE(restoreEvidence) {
      assertMigrateTarget({
        serviceName: DEFINITIVE.dbServiceName,
        serviceId: DEFINITIVE.dbServiceId,
        databaseUrl: `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`,
      });
      const fp = restoreEvidence.inventory.fp_hash;
      const snap = {
        ...restoreEvidence.inventory,
        migrations: SCHEMA.finalMigrations,
        migrations_failed: 0,
        fp_hash: fp,
      };
      assertPostMigrate(snap);
      return { ok: true, inventory: snap, applied_pending: SCHEMA.pendingAfterT0 };
    },
    async runFinalValidation(migrateEvidence) {
      if (migrateEvidence.inventory.migrations !== SCHEMA.finalMigrations) {
        throw new Error('final: migrations incompletas');
      }
      return { ok: true, fp_hash: migrateEvidence.inventory.fp_hash };
    },
  };
}

/** Simulação integral D2/T0 — apenas deps mock; zero SSH/Railway/Prisma real. */
async function runExecuteSimulation(deps = {}) {
  const merged = { ...createDefaultSimulationDeps(), ...deps };
  const completedPhases = [];
  const operations = [];
  let lastValidated = null;
  let backupEvidence;
  let restoreEvidence;
  let migrateEvidence;

  const record = (name, detail) => {
    operations.push({ phase: name, at: new Date().toISOString(), ...detail });
  };

  try {
    const precheckEvidence = await merged.runPrecheck();
    if (!precheckEvidence.ok) throw new Error('precheck falhou');
    lastValidated = 'PRECHECK';
    completedPhases.push('PRECHECK');
    record('PRECHECK', { ok: true });

    const freezeRaw = await merged.runFreezeVerification();
    const freezeEvidence = assertFreezeEvidence(freezeRaw);
    transitionState('PRECHECK', 'FREEZE_VERIFIED', freezeEvidence);
    lastValidated = 'FREEZE_VERIFIED';
    completedPhases.push('FREEZE_VERIFIED');
    record('FREEZE_VERIFIED', { ok: true, fp_hash: freezeEvidence.fp_hash });

    backupEvidence = await merged.runBackupT0();
    transitionState('FREEZE_VERIFIED', 'BACKUP_VERIFIED', backupEvidence);
    lastValidated = 'BACKUP_VERIFIED';
    completedPhases.push('BACKUP_VERIFIED');
    record('BACKUP_VERIFIED', { ok: true, backup_basename: path.basename(backupEvidence.meta.path) });

    const wipeEvidence = await merged.runWipeDefinitive(backupEvidence);
    transitionState('BACKUP_VERIFIED', 'DESTINATION_CLEARED', wipeEvidence);
    lastValidated = 'DESTINATION_CLEARED';
    completedPhases.push('DESTINATION_CLEARED');
    record('DESTINATION_CLEARED', { ok: true });

    restoreEvidence = await merged.runRestoreT0(backupEvidence);
    transitionState('DESTINATION_CLEARED', 'RESTORE_VERIFIED', restoreEvidence);
    lastValidated = 'RESTORE_VERIFIED';
    completedPhases.push('RESTORE_VERIFIED');
    record('RESTORE_VERIFIED', { ok: true, migrations: restoreEvidence.inventory.migrations });

    migrateEvidence = await merged.runMigrateE(restoreEvidence);
    assertPostMigrate(migrateEvidence.inventory);
    transitionState('RESTORE_VERIFIED', 'MIGRATIONS_VERIFIED', migrateEvidence);
    lastValidated = 'MIGRATIONS_VERIFIED';
    completedPhases.push('MIGRATIONS_VERIFIED');
    record('MIGRATIONS_VERIFIED', {
      ok: true,
      migrations: migrateEvidence.inventory.migrations,
      applied_pending: migrateEvidence.applied_pending,
    });

    const finalEvidence = await merged.runFinalValidation(migrateEvidence);
    transitionState('MIGRATIONS_VERIFIED', 'FINAL_VALIDATED', finalEvidence);
    lastValidated = 'FINAL_VALIDATED';
    completedPhases.push('FINAL_VALIDATED');
    record('FINAL_VALIDATED', { ok: true });

    return {
      mode: 'SIMULATE',
      status: 'completed',
      ok: true,
      lastValidated,
      completedPhases,
      operations,
      fingerprint: finalEvidence.fp_hash,
      schema: { after_restore: SCHEMA.prodMigrations, after_migrate: SCHEMA.finalMigrations },
    };
  } catch (error) {
    return {
      mode: 'SIMULATE',
      status: 'stopped',
      ok: false,
      state: 'STOPPED',
      lastValidated,
      completedPhases,
      operations,
      error: error.message,
      note: 'sem retry automático; sem rollback destrutivo',
    };
  }
}

module.exports = {
  T0_STATES,
  hostnameFromDatabaseUrl,
  assertBackupSourceService,
  assertBackupSourceHost,
  assertWipeTarget,
  assertRestoreTarget,
  assertMigrateTarget,
  assertBackupFileMeta,
  sha256File,
  assertInventoryT0,
  assertPostRestore,
  assertPostMigrate,
  assertExecuteAuthorization,
  assertStableFreezeSamples,
  transitionState,
  buildExecutionPlan,
  runDryRun,
  runExecute,
  assertFreezeEvidence,
  createDefaultSimulationDeps,
  runExecuteSimulation,
};
