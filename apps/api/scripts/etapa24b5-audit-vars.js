/**
 * Read-only Tier A audit — no secret values in output.
 */
const crypto = require('crypto');
const { spawnSync } = require('child_process');

function vars(service) {
  const r = spawnSync('npx', ['@railway/cli', 'variables', '--service', service, '--json'], {
    encoding: 'utf8',
    shell: true,
  });
  if (r.status !== 0) throw new Error(`variables failed: ${service}`);
  return JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
}

function hostFromDbUrl(url) {
  if (!url) return null;
  return new URL(String(url).replace(/^postgresql:/, 'http:')).hostname;
}

function fp(value) {
  if (value == null || String(value).length === 0) return null;
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

const api = vars('after-api-definitive');
const prodApi = vars('after-app');
const defDb = vars('after-db-definitive');

const keys = [
  'DATABASE_URL',
  'NODE_ENV',
  'JWT_SECRET',
  'WELCOME_CREDIT_HMAC_SECRET',
  'MERCADO_PAGO_SANDBOX',
  'CARD_REFUND_RECONCILE_ENABLED',
  'PROMO_PUSH_ENABLED',
];

const presence = Object.fromEntries(
  keys.map((k) => [k, api[k] != null && String(api[k]).length > 0 ? 'set' : 'missing']),
);

const welcomeLen = api.WELCOME_CREDIT_HMAC_SECRET
  ? String(api.WELCOME_CREDIT_HMAC_SECRET).length
  : 0;

console.log(
  JSON.stringify(
    {
      step: 'tier_a_audit',
      presence,
      database_url_hostname: hostFromDbUrl(api.DATABASE_URL),
      definitive_db_hostname: hostFromDbUrl(defDb.DATABASE_URL),
      database_reference_correct:
        hostFromDbUrl(api.DATABASE_URL) === hostFromDbUrl(defDb.DATABASE_URL),
      node_env: api.NODE_ENV ?? null,
      mercado_pago_sandbox: api.MERCADO_PAGO_SANDBOX ?? null,
      card_refund_reconcile: api.CARD_REFUND_RECONCILE_ENABLED ?? null,
      promo_push_enabled: api.PROMO_PUSH_ENABLED ?? null,
      jwt_secret_matches_after_app:
        !!api.JWT_SECRET &&
        !!prodApi.JWT_SECRET &&
        fp(api.JWT_SECRET) === fp(prodApi.JWT_SECRET),
      jwt_fingerprint_definitive: api.JWT_SECRET ? fp(api.JWT_SECRET) : null,
      jwt_fingerprint_after_app: prodApi.JWT_SECRET ? fp(prodApi.JWT_SECRET) : null,
      welcome_secret_length: welcomeLen,
      welcome_length_ok: welcomeLen >= 32,
      prod_jwt_set: !!prodApi.JWT_SECRET,
    },
    null,
    2,
  ),
);
