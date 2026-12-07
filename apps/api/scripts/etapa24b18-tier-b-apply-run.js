/**
 * ETAPA 24B.18 — Tier B apply (after-api-definitive only).
 * Requires: TIER_B_24B18_AUTHORIZED=yes
 * Sets variables via `railway variable set KEY --stdin --skip-deploys` (no KEY=VALUE argv).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const TARGET = 'after-api-definitive';
const TARGET_ID = 'da9dc018-2b77-408a-9318-52da8e0cb95c';
const SOURCE = 'after-app';
const SOURCE_ID = '2b63b989-66a8-49ad-b10d-8602e9f90b69';
const DEF_DB_HOST = 'postgres-d4a.railway.internal';
const MANIFEST = path.join(__dirname, 'cutover/etapa24b17-tier-b-apply-manifest.json');
const OUT = path.join(__dirname, 'cutover/etapa24b18-tier-b-apply-result.json');

const TIER_A = [
  'DATABASE_URL',
  'JWT_SECRET',
  'NODE_ENV',
  'MERCADO_PAGO_SANDBOX',
  'WELCOME_CREDIT_HMAC_SECRET',
  'PROMO_PUSH_ENABLED',
  'CARD_REFUND_RECONCILE_ENABLED',
];

function fail(result, message) {
  result.status = 'failed';
  result.error = message;
  result.finished_at = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ section: 'tier_b_apply_failed', message }, null, 2));
  process.exit(1);
}

function fp(v) {
  if (v == null || String(v).length === 0) return null;
  return crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 16);
}

function runRailway(args, stdin) {
  const r = spawnSync('npx', ['@railway/cli', ...args], {
    encoding: 'utf8',
    shell: true,
    input: stdin ?? undefined,
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function fetchVars(service) {
  const r = runRailway(['variables', '--service', service, '--json']);
  if (r.code !== 0) {
    throw new Error(`variables fetch failed for ${service}`);
  }
  const start = r.stdout.indexOf('{');
  if (start < 0) throw new Error(`variables JSON missing for ${service}`);
  return JSON.parse(r.stdout.slice(start));
}

function deploymentCount() {
  const r = runRailway(['deployment', 'list', '--service', TARGET, '--json']);
  if (r.code !== 0) throw new Error('deployment list failed');
  const start = r.stdout.indexOf('[');
  if (start < 0) return 0;
  const arr = JSON.parse(r.stdout.slice(start));
  return Array.isArray(arr) ? arr.length : 0;
}

function hostFromDb(url) {
  if (!url) return null;
  return new URL(String(url).replace(/^postgresql:/, 'http:')).hostname;
}

function customKeyCount(obj) {
  return Object.keys(obj).filter((k) => !k.startsWith('RAILWAY_')).length;
}

function setVarSecure(key, value) {
  const r = runRailway(
    ['variable', 'set', key, '--stdin', '--service', TARGET, '--skip-deploys', '--json'],
    String(value),
  );
  if (r.code !== 0) {
    const msg = (r.stderr || r.stdout).replace(/[^\x20-\x7E\n\r]/g, '?').slice(0, 240);
    throw new Error(`variable set failed: ${key} (${msg})`);
  }
}

function assertDeploymentsZero(result, label) {
  const n = deploymentCount();
  result.checks.push({ label, deployments: n });
  if (n !== 0) {
    fail(result, `unexpected deployments after ${label}: ${n}`);
  }
}

function main() {
  if (process.env.TIER_B_24B18_AUTHORIZED !== 'yes') {
    console.error(JSON.stringify({ section: 'tier_b_apply_aborted', reason: 'TIER_B_24B18_AUTHORIZED!=yes' }));
    process.exit(1);
  }

  if (!fs.existsSync(MANIFEST)) {
    console.error(JSON.stringify({ section: 'tier_b_apply_aborted', reason: 'manifest missing' }));
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const copyKeys = manifest.copiar_literal;
  const adaptKeys = manifest.adaptar.map((a) => a.name);
  const omitKeys = manifest.omitir.map((o) => o.name);

  if (copyKeys.length !== 25 || adaptKeys.length !== 4 || omitKeys.length !== 7) {
    console.error(JSON.stringify({ section: 'tier_b_apply_aborted', reason: 'manifest partition mismatch' }));
    process.exit(1);
  }

  const result = {
    section: 'tier_b_apply_24b18',
    authorization: 'TIER_B_24B18_AUTHORIZED=yes',
    started_at: new Date().toISOString(),
    target: { name: TARGET, id: TARGET_ID },
    source: { name: SOURCE, id: SOURCE_ID, read_only: true },
    status: 'in_progress',
    applied_literal: [],
    applied_adapt: [],
    omitted: omitKeys,
    tier_a_preserved: TIER_A,
    checks: [],
    public_urls_adapted: {},
    fingerprints: {},
    errors: [],
  };

  let prod;
  let defBefore;
  try {
    prod = fetchVars(SOURCE);
    defBefore = fetchVars(TARGET);
  } catch (e) {
    fail(result, e.message);
  }

  result.preflight = {
    prod_custom_keys: customKeyCount(prod),
    def_custom_keys_before: customKeyCount(defBefore),
    deployments_before: deploymentCount(),
  };

  if (result.preflight.deployments_before !== 0) {
    fail(result, 'preflight: deployments not zero');
  }
  if (result.preflight.def_custom_keys_before !== 7) {
    fail(result, `preflight: expected 7 def keys, got ${result.preflight.def_custom_keys_before}`);
  }
  if (hostFromDb(defBefore.DATABASE_URL) !== DEF_DB_HOST) {
    fail(result, 'preflight: DATABASE_URL host not definitive');
  }

  for (const k of TIER_A) {
    if (defBefore[k] == null || String(defBefore[k]).length === 0) {
      fail(result, `preflight: Tier A missing on def: ${k}`);
    }
  }

  result.fingerprints.before = {
    jwt: fp(defBefore.JWT_SECRET),
    welcome: fp(defBefore.WELCOME_CREDIT_HMAC_SECRET),
    apple_token_encryption: fp(prod.APPLE_TOKEN_ENCRYPTION_KEY),
  };

  if (defBefore.MERCADO_PAGO_SANDBOX !== 'true') {
    fail(result, 'preflight: MERCADO_PAGO_SANDBOX must be true on def');
  }
  if (defBefore.PROMO_PUSH_ENABLED !== 'false') {
    fail(result, 'preflight: PROMO_PUSH_ENABLED must be false');
  }
  if (defBefore.CARD_REFUND_RECONCILE_ENABLED !== 'false') {
    fail(result, 'preflight: CARD_REFUND_RECONCILE_ENABLED must be false');
  }

  const allToApply = [...copyKeys, ...adaptKeys];
  for (const k of allToApply) {
    if (TIER_A.includes(k)) fail(result, `manifest key overlaps Tier A: ${k}`);
    if (omitKeys.includes(k)) fail(result, `manifest key overlaps omit: ${k}`);
    const v = prod[k];
    if (v == null || String(v).trim().length === 0) {
      fail(result, `source missing or empty: ${k}`);
    }
  }

  // Phase 4 — literal copy (batch checks every 5 keys)
  let batch = 0;
  for (const key of copyKeys) {
    try {
      setVarSecure(key, prod[key]);
      result.applied_literal.push(key);
      batch += 1;
      if (batch % 5 === 0) assertDeploymentsZero(result, `after_literal_${batch}`);
    } catch (e) {
      result.errors.push({ key, phase: 'literal', message: e.message });
      fail(result, e.message);
    }
  }
  assertDeploymentsZero(result, 'after_literal_complete');

  // Phase 5 — adapt (baseline = prod values per manifest prep)
  for (const key of adaptKeys) {
    try {
      setVarSecure(key, prod[key]);
      result.applied_adapt.push(key);
      result.public_urls_adapted[key] = String(prod[key]).slice(0, 512);
      assertDeploymentsZero(result, `after_adapt_${key}`);
    } catch (e) {
      result.errors.push({ key, phase: 'adapt', message: e.message });
      fail(result, e.message);
    }
  }

  let defAfter;
  try {
    defAfter = fetchVars(TARGET);
  } catch (e) {
    fail(result, e.message);
  }

  result.fingerprints.after = {
    jwt: fp(defAfter.JWT_SECRET),
    welcome: fp(defAfter.WELCOME_CREDIT_HMAC_SECRET),
    apple_token_encryption: fp(defAfter.APPLE_TOKEN_ENCRYPTION_KEY),
  };

  if (result.fingerprints.before.jwt !== result.fingerprints.after.jwt) {
    fail(result, 'post: JWT fingerprint changed');
  }
  if (result.fingerprints.before.welcome !== result.fingerprints.after.welcome) {
    fail(result, 'post: WELCOME fingerprint changed');
  }
  if (result.fingerprints.after.apple_token_encryption !== result.fingerprints.before.apple_token_encryption) {
    fail(result, 'post: APPLE_TOKEN_ENCRYPTION_KEY mismatch vs prod');
  }

  if (hostFromDb(defAfter.DATABASE_URL) !== DEF_DB_HOST) {
    fail(result, 'post: DATABASE_URL host changed');
  }
  if (defAfter.MERCADO_PAGO_SANDBOX !== 'true') {
    fail(result, 'post: MERCADO_PAGO_SANDBOX not true');
  }

  const defCount = customKeyCount(defAfter);
  result.post = {
    def_custom_keys_after: defCount,
    deployments_after: deploymentCount(),
    expected_def_keys: 36,
  };

  if (result.post.deployments_after !== 0) {
    fail(result, 'post: deployments not zero');
  }
  if (defCount !== 36) {
    fail(result, `post: expected 36 custom keys, got ${defCount}`);
  }

  for (const k of omitKeys) {
    if (defAfter[k] != null && String(defAfter[k]).length > 0) {
      fail(result, `post: omitted key present on def: ${k}`);
    }
  }

  result.status = 'completed';
  result.finished_at = new Date().toISOString();
  result.hold = {
    note: 'Start command not queried via CLI; 0 deployments + Offline expected',
    deployments_zero: true,
  };
  result.go_24b18 = 'GO';

  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.log(
    JSON.stringify(
      {
        section: 'tier_b_apply_completed',
        applied_literal: result.applied_literal.length,
        applied_adapt: result.applied_adapt.length,
        def_keys: defCount,
        deployments: 0,
        out: path.relative(process.cwd(), OUT),
      },
      null,
      2,
    ),
  );
}

main();
