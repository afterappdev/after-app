/**
 * Identidades fixas T0 — independentes de input do operador.
 */
const {
  EXPECTED_DEFINITIVE_DB,
  assertDefinitiveRestoreTarget,
  assertRestoreServiceCli,
} = require('./assert-definitive-db-host');

const RAILWAY = {
  projectName: 'miraculous-growth',
  projectId: 'ff593326-2f49-40e0-8bed-b5c6df0c8a0',
  environmentName: 'production',
};

const PROD = {
  apiServiceName: 'after-app',
  apiServiceId: '2b63b989-66a8-49ad-b10d-8602e9f90b69',
  dbServiceName: 'Postgres',
  dbHost: 'postgres.railway.internal',
};

const DEFINITIVE = {
  apiServiceName: 'after-api-definitive',
  apiServiceId: 'da9dc018-2b77-408a-9318-52da8e0cb95c',
  dbServiceName: EXPECTED_DEFINITIVE_DB.serviceName,
  dbServiceId: EXPECTED_DEFINITIVE_DB.serviceId,
  dbHost: EXPECTED_DEFINITIVE_DB.allowedHost,
};

const FORBIDDEN_DB_SERVICES = new Set(['Postgres', 'after-api-v2-db']);
const FORBIDDEN_DB_HOSTS = new Set(['postgres.railway.internal', 'postgres-cdw.railway.internal']);

const SCHEMA = {
  prodMigrations: 23,
  finalMigrations: 35,
  pendingAfterT0: 12,
};

const CANONICAL_USER_ID = 'cmu757mou00052ivqxrkrl8yp';

/** D1 drill dumps must not be used as T0 source. */
const D1_DUMP_NAME_PATTERN = /^after-producao-d1-\d{8}-\d{6}\.dump$/i;
const T0_DUMP_NAME_PATTERN = /^after-producao-t0-\d{8}-\d{6}\.dump$/i;

const T0_STATES = Object.freeze([
  'PRECHECK',
  'FREEZE_VERIFIED',
  'BACKUP_VERIFIED',
  'DESTINATION_CLEARED',
  'RESTORE_VERIFIED',
  'MIGRATIONS_VERIFIED',
  'FINAL_VALIDATED',
  'STOPPED',
]);

const EXECUTE_ENV_KEYS = Object.freeze({
  master: 'T0_EXECUTE_AUTHORIZED',
  d2t0: 'D2_T0_AUTHORIZED',
  window: 'T0_WINDOW_CONFIRMED',
  freeze: 'PROD_WRITES_FROZEN_CONFIRMED',
  pending: 'WEBHOOKS_AND_PENDING_REVIEWED',
  wipe: 'WIPE_DEFINITIVE_AUTHORIZED',
});

/** Gate adicional — variáveis D2/T0 sozinhas não iniciam T0 remoto. */
const REMOTE_EXECUTE_GATE = 'T0_REMOTE_EXECUTE_ENABLED';

module.exports = {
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
  REMOTE_EXECUTE_GATE,
  EXPECTED_DEFINITIVE_DB,
  assertDefinitiveRestoreTarget,
  assertRestoreServiceCli,
};
