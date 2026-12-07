/**
 * Testes locais T0 — sem Railway.
 * node --test scripts/etapa24b20-t0-orchestrator.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  assertBackupSourceHost,
  assertBackupSourceService,
  assertWipeTarget,
  assertRestoreTarget,
  assertMigrateTarget,
  assertBackupFileMeta,
  assertInventoryT0,
  assertExecuteAuthorization,
  assertStableFreezeSamples,
  transitionState,
  runDryRun,
  runExecute,
  sha256File,
} = require('./cutover/lib/t0-orchestrator');
const { DEFINITIVE, PROD, SCHEMA } = require('./cutover/lib/t0-constants');

const DEF_URL = `postgresql://u:p@${DEFINITIVE.dbHost}:5432/railway`;
const PROD_URL = `postgresql://u:p@${PROD.dbHost}:5432/railway`;

test('backup source must be Postgres prod host', () => {
  assertBackupSourceService('Postgres');
  assertBackupSourceHost(PROD_URL);
  assert.throws(() => assertBackupSourceHost(DEF_URL));
  assert.throws(() => assertBackupSourceService('after-db-definitive'));
});

test('wipe blocked on prod and homolog services', () => {
  assert.throws(() =>
    assertWipeTarget({
      serviceName: 'Postgres',
      serviceId: 'x',
      databaseUrl: PROD_URL,
      apiOffline: true,
      deploymentCount: 0,
    }),
  );
  assert.throws(() =>
    assertWipeTarget({
      serviceName: 'after-api-v2-db',
      serviceId: 'x',
      databaseUrl: DEF_URL,
      apiOffline: true,
      deploymentCount: 0,
    }),
  );
});

test('wipe allowed only on definitive with offline api and zero deployments', () => {
  assertWipeTarget({
    serviceName: DEFINITIVE.dbServiceName,
    serviceId: DEFINITIVE.dbServiceId,
    databaseUrl: DEF_URL,
    apiOffline: true,
    deploymentCount: 0,
  });
  assert.throws(() =>
    assertWipeTarget({
      serviceName: DEFINITIVE.dbServiceName,
      serviceId: DEFINITIVE.dbServiceId,
      databaseUrl: DEF_URL,
      apiOffline: true,
      deploymentCount: 1,
    }),
  );
});

test('restore and migrate require definitive target', () => {
  assertRestoreTarget({ serviceName: DEFINITIVE.dbServiceName, databaseUrl: DEF_URL });
  assertMigrateTarget({
    serviceName: DEFINITIVE.dbServiceName,
    serviceId: DEFINITIVE.dbServiceId,
    databaseUrl: DEF_URL,
  });
  assert.throws(() => assertRestoreTarget({ serviceName: 'Postgres', databaseUrl: PROD_URL }));
});

test('backup file rejects D1 naming for T0', () => {
  assert.throws(() =>
    assertBackupFileMeta({
      path: 'C:\\After-Backups\\after-producao-d1-20261023-121530.dump',
      bytes: 5000,
      pg_restore_list_ok: true,
    }),
  );
  assertBackupFileMeta({
    path: 'C:\\After-Backups\\after-producao-t0-20261023-140000.dump',
    bytes: 5000,
    pg_restore_list_ok: true,
  });
});

test('backup file rejects invalid toc and size', () => {
  assert.throws(() =>
    assertBackupFileMeta({
      path: 'C:\\After-Backups\\after-producao-t0-20261023-140000.dump',
      bytes: 100,
      pg_restore_list_ok: true,
    }),
  );
  assert.throws(() =>
    assertBackupFileMeta({
      path: 'C:\\After-Backups\\after-producao-t0-20261023-140000.dump',
      bytes: 5000,
      pg_restore_list_ok: false,
    }),
  );
});

test('sha256 file helper', () => {
  const tmp = path.join(os.tmpdir(), `t0-test-${Date.now()}.bin`);
  fs.writeFileSync(tmp, 'hello-t0');
  const hash = sha256File(tmp);
  assert.equal(hash.length, 64);
  fs.unlinkSync(tmp);
});

test('freeze requires stable fingerprint and counts', () => {
  assertStableFreezeSamples(
    { fp_hash: 'x', users: 1, migrations: 23, purchases_pending: 0 },
    { fp_hash: 'x', users: 1, migrations: 23, purchases_pending: 0 },
  );
  assert.throws(() =>
    assertStableFreezeSamples(
      { fp_hash: 'a', users: 1, migrations: 23, purchases_pending: 0 },
      { fp_hash: 'b', users: 1, migrations: 23, purchases_pending: 0 },
    ),
  );
});

test('inventory T0 expectations', () => {
  assertInventoryT0({
    migrations: SCHEMA.prodMigrations,
    migrations_failed: 0,
    homolog_users: 0,
    cmu757_present: true,
    fp_hash: 'abc',
  });
  assert.throws(() =>
    assertInventoryT0({
      migrations: 35,
      migrations_failed: 0,
      homolog_users: 0,
      cmu757_present: true,
    }),
  );
});

test('state transitions are sequential', () => {
  assert.deepEqual(transitionState('PRECHECK', 'FREEZE_VERIFIED', { ok: true }).state, 'FREEZE_VERIFIED');
  assert.throws(() => transitionState('PRECHECK', 'BACKUP_VERIFIED', { ok: true }));
  assert.equal(transitionState('PRECHECK', 'STOPPED', { ok: true }).state, 'STOPPED');
});

test('execute authorization requires all env keys', () => {
  assert.throws(() => assertExecuteAuthorization({}));
  const env = {
    T0_EXECUTE_AUTHORIZED: 'yes',
    D2_T0_AUTHORIZED: 'yes',
    T0_WINDOW_CONFIRMED: 'yes',
    PROD_WRITES_FROZEN_CONFIRMED: 'yes',
    WEBHOOKS_AND_PENDING_REVIEWED: 'yes',
    WIPE_DEFINITIVE_AUTHORIZED: 'yes',
  };
  assertExecuteAuthorization(env);
});

test('runExecute throws even with authorization (no remote in tests)', async () => {
  const env = {
    T0_EXECUTE_AUTHORIZED: 'yes',
    D2_T0_AUTHORIZED: 'yes',
    T0_WINDOW_CONFIRMED: 'yes',
    PROD_WRITES_FROZEN_CONFIRMED: 'yes',
    WEBHOOKS_AND_PENDING_REVIEWED: 'yes',
    WIPE_DEFINITIVE_AUTHORIZED: 'yes',
  };
  await assert.rejects(() => runExecute({ env }), /desabilitado/);
});

test('dry run passes local guard validations', () => {
  const r = runDryRun();
  assert.equal(r.mode, 'DRY_RUN');
  assert.equal(r.ok, true);
});
