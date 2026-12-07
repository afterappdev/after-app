/**
 * ETAPA 24B.15 — Tier B audit (keys only, no secret values).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REQUIRED_GROUPS = {
  core: ['DATABASE_URL', 'JWT_SECRET', 'NODE_ENV', 'WELCOME_CREDIT_HMAC_SECRET'],
  google_oauth: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'OAUTH_REDIRECT_ORIGINS', 'PUBLIC_API_URL', 'GOOGLE_CLIENT_IDS'],
  apple_signin: ['APPLE_SERVICE_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_TOKEN_ENCRYPTION_KEY', 'APPLE_REDIRECT_URI'],
  store_billing: ['GOOGLE_PLAY_PACKAGE_NAME', 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', 'APPLE_BUNDLE_ID', 'APPLE_SHARED_SECRET', 'APPLE_APP_APPLE_ID'],
  mercado_pago: ['MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_PUBLIC_KEY', 'MERCADO_PAGO_SANDBOX', 'MERCADO_PAGO_WEBHOOK_SECRET'],
  email: ['RESEND_API_KEY', 'RESEND_FROM'],
  smtp_legacy: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_PORT', 'SMTP_FROM'],
  fcm: ['FIREBASE_SERVICE_ACCOUNT_JSON'],
  r2: ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL'],
  promo: ['PROMO_PUSH_ENABLED', 'PROMO_PUSH_ALLOWLIST_USER_IDS'],
  card_reconcile: ['CARD_REFUND_RECONCILE_ENABLED'],
  public: ['PUBLIC_APP_URL'],
  admin_seed: ['ADMIN_EMAIL', 'ADMIN_PASSWORD'],
};

function vars(service) {
  const r = spawnSync('npx', ['@railway/cli', 'variables', '--service', service, '--json'], {
    encoding: 'utf8',
    shell: true,
  });
  if (r.status !== 0) throw new Error(`variables failed: ${service}`);
  return JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
}

function hostFromDb(url) {
  if (!url) return null;
  return new URL(String(url).replace(/^postgresql:/, 'http:')).hostname;
}

function auditKeys(obj) {
  const keys = new Set(Object.keys(obj).filter((k) => !k.startsWith('RAILWAY_')));
  const report = {};
  for (const [group, list] of Object.entries(REQUIRED_GROUPS)) {
    report[group] = Object.fromEntries(
      list.map((k) => [k, keys.has(k) ? (obj[k] != null && String(obj[k]).length > 0 ? 'set' : 'empty') : 'missing']),
    );
  }
  return report;
}

function main() {
  const prod = vars('after-app');
  const def = vars('after-api-definitive');
  const prodKeys = Object.keys(prod).filter((k) => !k.startsWith('RAILWAY_')).sort();
  const defKeys = Object.keys(def).filter((k) => !k.startsWith('RAILWAY_')).sort();

  console.log(
    JSON.stringify(
      {
        section: 'tier_b_audit',
        generated_at: new Date().toISOString(),
        hosts: {
          prod_database_hostname: hostFromDb(prod.DATABASE_URL),
          def_database_hostname: hostFromDb(def.DATABASE_URL),
          database_ref_correct: hostFromDb(prod.DATABASE_URL) !== hostFromDb(def.DATABASE_URL),
        },
        key_counts: { after_app: prodKeys.length, after_api_definitive: defKeys.length },
        only_on_prod: prodKeys.filter((k) => !defKeys.includes(k)),
        only_on_definitive: defKeys.filter((k) => !prodKeys.includes(k)),
        shared_keys: prodKeys.filter((k) => defKeys.includes(k)),
        flags: {
          prod_mercado_pago_sandbox: prod.MERCADO_PAGO_SANDBOX ?? null,
          def_mercado_pago_sandbox: def.MERCADO_PAGO_SANDBOX ?? null,
          def_promo_push: def.PROMO_PUSH_ENABLED ?? null,
          def_card_reconcile: def.CARD_REFUND_RECONCILE_ENABLED ?? null,
        },
        prod_audit: auditKeys(prod),
        def_audit: auditKeys(def),
      },
      null,
      2,
    ),
  );

  const out = path.join(__dirname, 'cutover', 'etapa24b15-tier-b-audit.json');
  fs.writeFileSync(out, JSON.stringify(JSON.parse(JSON.stringify({
    note: 'keys and presence only — no secret values',
    generated_at: new Date().toISOString(),
    prod_audit: auditKeys(prod),
    def_audit: auditKeys(def),
    only_on_prod: prodKeys.filter((k) => !defKeys.includes(k)),
    only_on_definitive: defKeys.filter((k) => !prodKeys.includes(k)),
  })), null, 2));
}

main();
