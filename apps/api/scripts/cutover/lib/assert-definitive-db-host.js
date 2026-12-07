/**
 * Allowlist for D1 restore target only — after-db-definitive (postgres-d4a).
 * Never use for production or homolog URLs.
 */

const { parseHost } = require('./assert-database-url');

const EXPECTED = {
  projectName: 'miraculous-growth',
  environmentName: 'production',
  serviceName: 'after-db-definitive',
  serviceId: '8ed47105-18d9-49b8-8855-1bd52ead9189',
  allowedHost: 'postgres-d4a.railway.internal',
  database: 'railway',
};

const FORBIDDEN_HOSTS = new Set([
  'postgres.railway.internal',
  'postgres-cdw.railway.internal',
]);

const FORBIDDEN_SERVICE_NAMES = new Set(['Postgres', 'after-api-v2-db']);

function assertDefinitiveRestoreTarget(
  { serviceName, serviceId, databaseUrl },
  { label = 'restore_target' } = {},
) {
  if (!serviceName || FORBIDDEN_SERVICE_NAMES.has(serviceName)) {
    throw new Error(`${label}: serviceName proibido ou ausente (${serviceName})`);
  }
  if (serviceName !== EXPECTED.serviceName) {
    throw new Error(`${label}: serviceName deve ser ${EXPECTED.serviceName}; recebido ${serviceName}`);
  }
  if (serviceId && serviceId !== EXPECTED.serviceId) {
    throw new Error(`${label}: serviceId diverge do esperado para after-db-definitive`);
  }
  if (!databaseUrl?.trim()) {
    throw new Error(`${label}: DATABASE_URL ausente`);
  }
  const { host, database } = parseHost(databaseUrl);
  if (FORBIDDEN_HOSTS.has(host)) {
    throw new Error(`${label}: host proibido (${host}) — abortar restore`);
  }
  if (host !== EXPECTED.allowedHost) {
    throw new Error(`${label}: host deve ser ${EXPECTED.allowedHost}; recebido ${host}`);
  }
  if (database && database !== EXPECTED.database) {
    throw new Error(`${label}: database deve ser ${EXPECTED.database}; recebido ${database}`);
  }
  return { host, database: database || EXPECTED.database, serviceName, serviceId };
}

function assertRestoreServiceCli(serviceFlag) {
  const s = String(serviceFlag || '').trim();
  if (s !== EXPECTED.serviceName) {
    throw new Error(`CLI --service deve ser "${EXPECTED.serviceName}"; recebido "${s}"`);
  }
  if (FORBIDDEN_SERVICE_NAMES.has(s)) {
    throw new Error(`CLI --service proibido: ${s}`);
  }
}

module.exports = {
  EXPECTED_DEFINITIVE_DB: EXPECTED,
  assertDefinitiveRestoreTarget,
  assertRestoreServiceCli,
};
