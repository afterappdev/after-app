/**
 * ETAPA 24B.21 — Simulação T0 (mocks only).
 * node --test scripts/etapa24b20-t0-orchestrator.test.js scripts/etapa24b21-t0-simulation.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');
const {
  runExecuteSimulation,
  createDefaultSimulationDeps,
  assertFreezeEvidence,
  assertExecuteAuthorization,
  runExecute,
} = require('./cutover/lib/t0-orchestrator');
const { SCHEMA } = require('./cutover/lib/t0-constants');

test('simulation success completes all phases', async () => {
  const r = await runExecuteSimulation();
  assert.equal(r.ok, true);
  assert.equal(r.status, 'completed');
  assert.equal(r.lastValidated, 'FINAL_VALIDATED');
  assert.equal(r.completedPhases.length, 7);
  assert.equal(r.schema.after_restore, SCHEMA.prodMigrations);
  assert.equal(r.schema.after_migrate, SCHEMA.finalMigrations);
});

test('simulation stops when freeze not confirmed', async () => {
  const base = createDefaultSimulationDeps();
  const r = await runExecuteSimulation({
    ...base,
    async runFreezeVerification() {
      return {
        writeTrafficBlocked: false,
        webhooksControlled: true,
        purchasesSuspended: true,
        writeJobsSuspended: true,
        pendingTransactionsReviewed: true,
        operationalWindowConfirmed: true,
        inventorySampleA: { fp_hash: 'a', users: 1, migrations: 23, purchases_pending: 0 },
        inventorySampleB: { fp_hash: 'a', users: 1, migrations: 23, purchases_pending: 0 },
      };
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.state, 'STOPPED');
  assert.equal(r.lastValidated, 'PRECHECK');
  assert.match(r.error, /writeTrafficBlocked/);
});

test('simulation stops on fingerprint divergent during freeze', async () => {
  const base = createDefaultSimulationDeps();
  const r = await runExecuteSimulation({
    ...base,
    async runFreezeVerification() {
      return {
        writeTrafficBlocked: true,
        webhooksControlled: true,
        purchasesSuspended: true,
        writeJobsSuspended: true,
        pendingTransactionsReviewed: true,
        operationalWindowConfirmed: true,
        inventorySampleA: { fp_hash: 'a', users: 1, migrations: 23, purchases_pending: 0 },
        inventorySampleB: { fp_hash: 'b', users: 1, migrations: 23, purchases_pending: 0 },
      };
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.lastValidated, 'PRECHECK');
});

test('simulation stops on invalid backup (D1 dump)', async () => {
  const base = createDefaultSimulationDeps();
  const r = await runExecuteSimulation({
    ...base,
    async runBackupT0() {
      const meta = {
        path: 'C:\\After-Backups\\after-producao-d1-20261023-121530.dump',
        bytes: 5000,
        pg_restore_list_ok: true,
      };
      const { assertBackupFileMeta } = require('./cutover/lib/t0-orchestrator');
      assertBackupFileMeta(meta);
      return { ok: true, meta };
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.lastValidated, 'FREEZE_VERIFIED');
});

test('simulation stops on restore without wipe', async () => {
  const base = createDefaultSimulationDeps();
  const r = await runExecuteSimulation({
    ...base,
    async runWipeDefinitive() {
      return { ok: true, public_tables: 99 };
    },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /destino não foi limpo/);
  assert.equal(r.lastValidated, 'DESTINATION_CLEARED');
});

test('simulation stops on migration failure', async () => {
  const base = createDefaultSimulationDeps();
  const r = await runExecuteSimulation({
    ...base,
    async runMigrateE(restoreEvidence) {
      return {
        ok: true,
        inventory: {
          ...restoreEvidence.inventory,
          migrations: 30,
          migrations_failed: 1,
        },
        applied_pending: 5,
      };
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.lastValidated, 'RESTORE_VERIFIED');
});

test('assertFreezeEvidence rejects missing flags', () => {
  assert.throws(() =>
    assertFreezeEvidence({
      writeTrafficBlocked: true,
      webhooksControlled: true,
      purchasesSuspended: true,
      writeJobsSuspended: true,
      pendingTransactionsReviewed: true,
      operationalWindowConfirmed: false,
      inventorySampleA: { fp_hash: 'x', users: 1, migrations: 23, purchases_pending: 0 },
      inventorySampleB: { fp_hash: 'x', users: 1, migrations: 23, purchases_pending: 0 },
    }),
  );
});

test('real EXECUTE remains blocked with full authorization env', async () => {
  const env = {
    T0_EXECUTE_AUTHORIZED: 'yes',
    D2_T0_AUTHORIZED: 'yes',
    T0_WINDOW_CONFIRMED: 'yes',
    PROD_WRITES_FROZEN_CONFIRMED: 'yes',
    WEBHOOKS_AND_PENDING_REVIEWED: 'yes',
    WIPE_DEFINITIVE_AUTHORIZED: 'yes',
  };
  assertExecuteAuthorization(env);
  await assert.rejects(() => runExecute({ env }), /desabilitado/);
});

test('CLI execute mode exit 3 even with authorization env', () => {
  const apiRoot = path.join(__dirname, '..');
  const r = spawnSync('node', [path.join(__dirname, 'etapa24b20-t0-run.js'), '--mode', 'execute'], {
    cwd: apiRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      T0_EXECUTE_AUTHORIZED: 'yes',
      D2_T0_AUTHORIZED: 'yes',
      T0_WINDOW_CONFIRMED: 'yes',
      PROD_WRITES_FROZEN_CONFIRMED: 'yes',
      WEBHOOKS_AND_PENDING_REVIEWED: 'yes',
      WIPE_DEFINITIVE_AUTHORIZED: 'yes',
    },
  });
  assert.equal(r.status, 3);
  assert.match(r.stdout, /t0_execute_remote_disabled/);
});
