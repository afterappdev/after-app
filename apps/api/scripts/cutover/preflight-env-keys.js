/**
 * Lista presença/ausência de chaves de integração (sem valores).
 * Uso local: compare JSON exportado do Railway com --keys-only.
 *
 *   node preflight-env-keys.js --keys-only < vars-after-app.json
 */
const REQUIRED_GROUPS = {
  core: ['DATABASE_URL', 'JWT_SECRET', 'NODE_ENV', 'WELCOME_CREDIT_HMAC_SECRET'],
  google_oauth: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'OAUTH_REDIRECT_ORIGINS', 'PUBLIC_API_URL'],
  apple_signin: ['APPLE_SERVICE_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_TOKEN_ENCRYPTION_KEY', 'APPLE_REDIRECT_URI'],
  store_billing: ['GOOGLE_PLAY_PACKAGE_NAME', 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', 'APPLE_BUNDLE_ID', 'APPLE_SHARED_SECRET', 'APPLE_APP_APPLE_ID'],
  mercado_pago: ['MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_PUBLIC_KEY', 'MERCADO_PAGO_SANDBOX', 'MERCADO_PAGO_WEBHOOK_SECRET'],
  email: ['RESEND_API_KEY', 'RESEND_FROM'],
  fcm: ['FIREBASE_SERVICE_ACCOUNT_JSON'],
  r2: ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL'],
  promo: ['PROMO_PUSH_ENABLED', 'PROMO_PUSH_ALLOWLIST_USER_IDS'],
  card_reconcile: ['CARD_REFUND_RECONCILE_ENABLED'],
};

function auditKeys(obj) {
  const keys = new Set(Object.keys(obj).filter((k) => !k.startsWith('RAILWAY_')));
  const report = {};
  for (const [group, list] of Object.entries(REQUIRED_GROUPS)) {
    report[group] = Object.fromEntries(
      list.map((k) => [k, keys.has(k) ? (obj[k] ? 'set' : 'empty') : 'missing']),
    );
  }
  return report;
}

async function main() {
  const keysOnly = process.argv.includes('--keys-only');
  if (keysOnly) {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    const json = JSON.parse(text.slice(text.indexOf('{')));
    console.log(JSON.stringify({ section: 'env_keys_audit', audit: auditKeys(json) }, null, 2));
    return;
  }
  console.log(JSON.stringify({
    section: 'env_keys_help',
    usage: 'railway variable list --json | node preflight-env-keys.js --keys-only',
    groups: Object.keys(REQUIRED_GROUPS),
  }, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ section: 'preflight_error', message: e.message }));
  process.exit(1);
});
