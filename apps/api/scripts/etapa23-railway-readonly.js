/**
 * Auditoria Railway read-only: presença de variáveis (sem valores) + metadados de deploy.
 * Uso: node etapa23-railway-readonly.js
 * Requer: npx @railway/cli autenticado e projeto linkado.
 */
const { spawnSync } = require('child_process');
function runRailway(args) {
  const r = spawnSync('npx', ['@railway/cli', ...args], {
    encoding: 'utf8',
    shell: true,
    maxBuffer: 20 * 1024 * 1024,
  });
  return { code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function auditKeysFromJson(text) {
  const start = text.indexOf('{');
  if (start < 0) throw new Error('JSON Railway ausente');
  const obj = JSON.parse(text.slice(start));
  const keys = new Set(Object.keys(obj).filter((k) => !k.startsWith('RAILWAY_')));
  const groups = {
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
  const audit = {};
  for (const [group, list] of Object.entries(groups)) {
    audit[group] = Object.fromEntries(
      list.map((k) => [k, !keys.has(k) ? 'missing' : obj[k] != null && String(obj[k]).length > 0 ? 'set' : 'empty']),
    );
  }
  const flags = {
    MERCADO_PAGO_SANDBOX: keys.has('MERCADO_PAGO_SANDBOX') ? String(obj.MERCADO_PAGO_SANDBOX) : 'missing',
    NODE_ENV: keys.has('NODE_ENV') ? String(obj.NODE_ENV) : 'missing',
  };
  return { audit, flags, keyCount: keys.size };
}

function serviceVariables(service) {
  const r = runRailway(['variables', '--service', service, '--json']);
  if (r.code !== 0) {
    return { service, error: (r.stderr || r.stdout).trim().slice(0, 300) };
  }
  try {
    const { audit, flags, keyCount } = auditKeysFromJson(r.stdout);
    return { service, keyCount, flags, audit };
  } catch (e) {
    return { service, error: e.message };
  }
}

function deploymentMeta(service) {
  const r = runRailway(['deployment', 'list', '--service', service, '--json']);
  if (r.code !== 0) {
    return { service, deployments: null, error: (r.stderr || r.stdout).trim().slice(0, 200) };
  }
  try {
    const start = r.stdout.indexOf('[') >= 0 ? r.stdout.indexOf('[') : r.stdout.indexOf('{');
    const parsed = JSON.parse(r.stdout.slice(start));
    const list = Array.isArray(parsed) ? parsed : parsed.deployments || [parsed];
    const latest = list[0] || list[list.length - 1];
    if (!latest) return { service, deployments: 0 };
    return {
      service,
      deploymentId: latest.id,
      status: latest.status,
      createdAt: latest.createdAt,
      meta: latest.meta ? { commitHash: latest.meta.commitHash, commitMessage: latest.meta.commitMessage?.slice(0, 80) } : undefined,
    };
  } catch (e) {
    return { service, error: e.message };
  }
}

function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));
  const who = runRailway(['whoami']);
  log('railway_whoami', { ok: who.code === 0, detail: who.code === 0 ? who.stdout.trim().slice(0, 120) : who.stderr.trim().slice(0, 120) });

  const status = runRailway(['status', '--json']);
  if (status.code === 0) {
    try {
      const j = JSON.parse(status.stdout.slice(status.stdout.indexOf('{')));
      log('railway_status', {
        project: j.project?.name,
        environment: j.environment?.name,
        service: j.service?.name,
      });
    } catch {
      log('railway_status', { raw: status.stdout.trim().slice(0, 200) });
    }
  } else {
    log('railway_status', { error: status.stderr.trim().slice(0, 200) });
  }

  for (const svc of ['after-app', 'after-api-v2', 'Postgres', 'after-api-v2-db']) {
    log('service_variables', serviceVariables(svc));
    log('service_deployment', deploymentMeta(svc));
  }

  log('railway_notes', {
    buildCommand: 'Railway Nixpacks / repo apps/api: npm run build (package.json)',
    startCommand: 'railway.toml: npx prisma migrate deploy && npm run start:prod',
    healthcheck: 'Não definido em railway.toml (default Railway / HTTP)',
    domains: {
      prod_api_public: 'https://api.app-after.com.br (DNS externo)',
      v2_railway: 'https://after-api-v2-production.up.railway.app',
    },
  });
}

main();
