/**
 * T0 remoto — somente com T0_REMOTE_EXECUTE_ENABLED=yes + env D2/T0 (ver t0-constants EXECUTE_ENV_KEYS).
 * Sem retry automático.
 */
const fs = require('fs');
const path = require('path');
const {
  assertExecuteAuthorization,
  transitionState,
  assertPostMigrate,
} = require('./cutover/lib/t0-orchestrator');
const { EXECUTE_ENV_KEYS } = require('./cutover/lib/t0-constants');
const {
  OUT_DIR,
  remotePrecheck,
  remoteFreezeCheck,
  remoteBackupT0,
  remoteWipe,
  remoteRestore,
  runMigrateE,
  runPostValidate,
  readInventory,
} = require('./cutover/lib/t0-remote-phases');

const API_ROOT = path.join(__dirname, '..');
const RESULT = path.join(__dirname, 'cutover', 'etapa24b22-t0-remote-result.json');

function assertRemoteGate(env) {
  if (env.T0_REMOTE_EXECUTE_ENABLED !== 'yes') {
    throw new Error('Defina T0_REMOTE_EXECUTE_ENABLED=yes (gate explícito além das variáveis D2/T0)');
  }
  assertExecuteAuthorization(env);
}

function stamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
}

function saveResult(payload) {
  fs.writeFileSync(RESULT, JSON.stringify(payload, null, 2));
}

async function main() {
  const env = process.env;
  assertRemoteGate(env);

  const completedPhases = [];
  let lastValidated = null;
  const log = { section: 't0_remote_execute', started_at: new Date().toISOString(), operations: [] };

  try {
    const pre = await remotePrecheck();
    lastValidated = 'PRECHECK';
    completedPhases.push('PRECHECK');
    log.operations.push({ phase: 'PRECHECK', ok: true, detail: pre });

    const freeze = remoteFreezeCheck(env);
    transitionState('PRECHECK', 'FREEZE_VERIFIED', freeze);
    lastValidated = 'FREEZE_VERIFIED';
    completedPhases.push('FREEZE_VERIFIED');
    log.operations.push({ phase: 'FREEZE_VERIFIED', ok: true });

    const outFile = path.join(OUT_DIR, `after-producao-t0-${stamp()}.dump`);
    const backup = await remoteBackupT0(outFile);
    transitionState('FREEZE_VERIFIED', 'BACKUP_VERIFIED', backup);
    lastValidated = 'BACKUP_VERIFIED';
    completedPhases.push('BACKUP_VERIFIED');
    log.operations.push({
      phase: 'BACKUP_VERIFIED',
      ok: true,
      backup_basename: path.basename(outFile),
      sha256: backup.meta.sha256,
    });

    const wipe = remoteWipe(backup, env);
    transitionState('BACKUP_VERIFIED', 'DESTINATION_CLEARED', wipe);
    lastValidated = 'DESTINATION_CLEARED';
    completedPhases.push('DESTINATION_CLEARED');
    log.operations.push({ phase: 'DESTINATION_CLEARED', ok: true });

    const restore = await remoteRestore(backup);
    transitionState('DESTINATION_CLEARED', 'RESTORE_VERIFIED', restore);
    lastValidated = 'RESTORE_VERIFIED';
    completedPhases.push('RESTORE_VERIFIED');
    log.operations.push({ phase: 'RESTORE_VERIFIED', ok: true, migrations: restore.inventory.migrations });

    runMigrateE();
    const postMig = readInventory('after-db-definitive');
    assertPostMigrate(postMig);
    const migEvidence = { ok: true, inventory: postMig };
    transitionState('RESTORE_VERIFIED', 'MIGRATIONS_VERIFIED', migEvidence);
    lastValidated = 'MIGRATIONS_VERIFIED';
    completedPhases.push('MIGRATIONS_VERIFIED');
    log.operations.push({ phase: 'MIGRATIONS_VERIFIED', ok: true, migrations: postMig.migrations });

    runPostValidate();
    const finalEvidence = { ok: true, fp_hash: postMig.fp_hash };
    transitionState('MIGRATIONS_VERIFIED', 'FINAL_VALIDATED', finalEvidence);
    lastValidated = 'FINAL_VALIDATED';
    completedPhases.push('FINAL_VALIDATED');

    log.status = 'completed';
    log.ok = true;
    log.lastValidated = lastValidated;
    log.completedPhases = completedPhases;
    log.finished_at = new Date().toISOString();
    saveResult(log);
    console.log(JSON.stringify({ section: 't0_remote_completed', lastValidated, backup: path.basename(outFile) }, null, 2));
    process.exit(0);
  } catch (e) {
    log.status = 'stopped';
    log.ok = false;
    log.state = 'STOPPED';
    log.error = e.message;
    log.lastValidated = lastValidated;
    log.completedPhases = completedPhases;
    log.finished_at = new Date().toISOString();
    saveResult(log);
    console.log(JSON.stringify({ section: 't0_remote_stopped', error: e.message, lastValidated, completedPhases }, null, 2));
    process.exit(1);
  }
}

main();
