/**
 * ETAPA 24B.13 — Operação F Onda 2: 8 admin GETs com JWT efêmero, after-db-definitive only.
 * Requires F_ONDA2_AUTHORIZED=yes. No login, no prod JWT, bind 127.0.0.1 only.
 */
const { spawnSync, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { JwtService } = require('@nestjs/jwt');
const {
  assertDefinitiveRestoreTarget,
  EXPECTED_DEFINITIVE_DB,
} = require('./cutover/lib/assert-definitive-db-host');

const API_ROOT = path.join(__dirname, '..');
const TUNNEL_PORT = Number(process.env.F_TUNNEL_PORT || 55443);
const API_PORT = 3024;
const API_HOST = '127.0.0.1';
const D1_FP = 'e5f6d4c2c5fbc833ff70d069ae41a94b';

function log(step, data) {
  console.log(JSON.stringify({ step, ts: new Date().toISOString(), ...data }));
}

function railway(args, opts = {}) {
  return spawnSync('npx', ['@railway/cli', ...args], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 20 * 1024 * 1024,
    ...opts,
  });
}

function railwayVars(service) {
  const r = railway(['variables', '--service', service, '--json']);
  const i = (r.stdout || '').indexOf('{');
  if (i < 0) throw new Error(`variables failed: ${service}`);
  return JSON.parse(r.stdout.slice(i));
}

function jwtFingerprint(secret) {
  return crypto.createHash('sha256').update(String(secret)).digest('hex').slice(0, 16);
}

function toTunnelUrl(remoteUrl, localPort, readOnly) {
  const normalized = remoteUrl.trim().replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://');
  const u = new URL(normalized);
  const user = decodeURIComponent(u.username || 'postgres');
  const pass = decodeURIComponent(u.password || '');
  const db = u.pathname.replace(/^\//, '').split('?')[0] || 'railway';
  let qs = u.search ? u.search.replace(/^\?/, '') : '';
  if (readOnly) {
    const ro = 'options=-c%20default_transaction_read_only%3Dtrue';
    qs = qs ? `${qs}&${ro}` : ro;
  }
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${API_HOST}:${localPort}/${db}${qs ? `?${qs}` : ''}`;
}

function openTunnel() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      ['@railway/cli', 'connect', EXPECTED_DEFINITIVE_DB.serviceName, '--tunnel-only', '--port', String(TUNNEL_PORT)],
      { cwd: API_ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let buf = '';
    const ready = () => buf.includes('tunnel open') || buf.includes(`Port:     ${TUNNEL_PORT}`);
    child.stdout.on('data', (c) => {
      buf += c;
      if (ready()) resolve(child);
    });
    child.stderr.on('data', (c) => {
      buf += c;
      if (ready()) resolve(child);
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (!ready()) reject(new Error(`tunnel exit ${code}`));
    });
    setTimeout(() => reject(new Error('tunnel timeout')), 120000);
  });
}

function psqlDef(sql) {
  return railway(['ssh', '--service', 'after-db-definitive', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    input: sql,
  });
}

function preflightDb() {
  const sql = `
BEGIN READ ONLY;
SELECT json_build_object(
  'migrations_finished', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),
  'migrations_failed', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE rolled_back_at IS NOT NULL OR (finished_at IS NULL AND started_at IS NOT NULL)),
  'users', (SELECT COUNT(*)::int FROM "User"),
  'users_admin', (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN'),
  'coupons', (SELECT COUNT(*)::int FROM "CreditCoupon"),
  'redemptions', (SELECT COUNT(*)::int FROM "CreditCouponRedemption"),
  'reports', (SELECT COUNT(*)::int FROM "Report"),
  'fp_hash', (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User"),
  'homolog_users', (SELECT COUNT(*)::int FROM "User" WHERE email LIKE '%@after-homolog.invalid'),
  'invalid_fks', (SELECT COUNT(*)::int FROM pg_constraint WHERE contype='f' AND NOT convalidated)
) AS payload;
COMMIT;
`;
  const r = psqlDef(sql);
  const line = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  if (!line) throw new Error('preflight db inventory failed');
  return JSON.parse(line);
}

function fetchAdminSubject() {
  const sql = `
BEGIN READ ONLY;
SELECT json_build_object('id', id, 'email', email) AS payload
FROM "User" WHERE role='ADMIN' ORDER BY id LIMIT 1;
COMMIT;
`;
  const r = psqlDef(sql);
  const line = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  if (!line) throw new Error('admin user lookup failed');
  const row = JSON.parse(line);
  if (!row.id || !row.email) throw new Error('admin user missing');
  return row;
}

function prodSpot() {
  const r = railway(['ssh', '--service', 'Postgres', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    input: `SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;`,
  });
  return parseInt((r.stdout || '').trim(), 10);
}

function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(proc.pid), '/f', '/t'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    /* ignore */
  }
}

async function waitApi(base, ms = 90000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const r = await fetch(`${base}/locations/states`);
      if (r.status === 200) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('API not ready');
}

function summarizeBody(json) {
  if (!json || typeof json !== 'object') return { type: typeof json };
  const out = { topLevelKeys: Object.keys(json).slice(0, 20) };
  if (Array.isArray(json.items)) out.itemsCount = json.items.length;
  if (typeof json.total === 'number') out.total = json.total;
  if (typeof json.page === 'number') out.page = json.page;
  if (json.totals && typeof json.totals === 'object') out.totalsKeys = Object.keys(json.totals);
  if (json.summary && typeof json.summary === 'object') out.summaryKeys = Object.keys(json.summary);
  return out;
}

async function adminGet(path, token) {
  const url = `http://${API_HOST}:${API_PORT}${path}`;
  const t0 = Date.now();
  const r = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  let json = null;
  const text = await r.text();
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return {
    path,
    status: r.status,
    durationMs: Date.now() - t0,
    bodySummary: summarizeBody(json),
    ok: r.status === 200,
  };
}

async function main() {
  if (process.env.F_ONDA2_AUTHORIZED !== 'yes') {
    throw new Error('Defina F_ONDA2_AUTHORIZED=yes');
  }

  const repoRoot = path.join(API_ROOT, '..', '..');
  const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  const branch = spawnSync('git', ['branch', '--show-current'], { cwd: repoRoot, encoding: 'utf8' });
  if (git.stdout.trim() !== '0b18e67') throw new Error(`commit inesperado: ${git.stdout.trim()}`);
  if (branch.stdout.trim() !== 'release/after-v2-202610') throw new Error(`branch inesperada: ${branch.stdout.trim()}`);

  log('preflight_whoami', { ok: railway(['whoami']).status === 0 });

  const before = preflightDb();
  log('preflight_db_before', { snap: before });
  if (before.migrations_finished !== 35 || before.migrations_failed !== 0) throw new Error('migrations invalid');
  if (before.fp_hash !== D1_FP) throw new Error('fingerprint mismatch');
  if (before.users !== 16 || before.users_admin !== 1) throw new Error('users/admin count');
  if (before.coupons !== 1 || before.redemptions !== 2 || before.reports !== 10) throw new Error('counts mismatch');
  if (before.homolog_users !== 0) throw new Error('homolog present');

  log('preflight_api_deployments', {
    output: (railway(['deployment', 'list', '--service', 'after-api-definitive']).stdout || '').trim().slice(0, 80),
  });

  const defDbVars = railwayVars('after-db-definitive');
  const apiVars = railwayVars('after-api-definitive');
  assertDefinitiveRestoreTarget({
    serviceName: EXPECTED_DEFINITIVE_DB.serviceName,
    serviceId: EXPECTED_DEFINITIVE_DB.serviceId,
    databaseUrl: defDbVars.DATABASE_URL,
  });

  const tempJwtSecret = crypto.randomBytes(32).toString('hex');
  const railwayJwtFp = apiVars.JWT_SECRET ? jwtFingerprint(apiVars.JWT_SECRET) : null;
  const tempJwtFp = jwtFingerprint(tempJwtSecret);
  if (railwayJwtFp && railwayJwtFp === tempJwtFp) throw new Error('ephemeral JWT collision');
  log('jwt_ephemeral', {
    ephemeral_fingerprint_prefix: tempJwtFp,
    railway_jwt_not_used: true,
    prod_compatible: false,
    expires_in: '5m',
  });

  const admin = fetchAdminSubject();
  log('admin_subject_loaded', { admin_id_prefix: admin.id.slice(0, 8), email_domain: admin.email.split('@')[1] || 'unknown' });

  const jwt = new JwtService({ secret: tempJwtSecret, signOptions: { expiresIn: '5m' } });
  const accessToken = jwt.sign({ sub: admin.id, email: admin.email, role: 'ADMIN' });

  const build = spawnSync('npm', ['run', 'build'], { cwd: API_ROOT, encoding: 'utf8', shell: true });
  log('build', { exit: build.status });
  if (build.status !== 0) throw new Error('build failed');

  let tunnelProc;
  let apiProc;
  const smokeResults = [];
  try {
    tunnelProc = await openTunnel();
    log('tunnel_open', { port: TUNNEL_PORT, host: API_HOST });

    const databaseUrl = toTunnelUrl(defDbVars.DATABASE_URL, TUNNEL_PORT, true);
    apiProc = spawn('node', ['dist/src/main.js'], {
      cwd: API_ROOT,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        PORT: String(API_PORT),
        AFTER_BIND_HOST: API_HOST,
        NODE_ENV: 'test',
        PROMO_PUSH_ENABLED: 'false',
        CARD_REFUND_RECONCILE_ENABLED: 'false',
        MERCADO_PAGO_SANDBOX: 'true',
        JWT_SECRET: tempJwtSecret,
        WELCOME_CREDIT_HMAC_SECRET: apiVars.WELCOME_CREDIT_HMAC_SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const base = `http://${API_HOST}:${API_PORT}`;
    await waitApi(base);
    log('bootstrap_ok', { bind: API_HOST, port: API_PORT, schedulers: 'test_env_off' });

    const paths = [
      '/admin/dashboard',
      '/admin/accounts?page=1&limit=5',
      '/admin/accounts/cities',
      '/admin/accounts/stats',
      '/admin/sales/summary?yearMonth=2026-10',
      '/admin/sales?page=1&limit=5',
      '/admin/coupons?page=1&limit=5',
      '/admin/reports?page=1&limit=5',
    ];

    for (const p of paths) {
      const r = await adminGet(p, accessToken);
      smokeResults.push(r);
      log('smoke_admin_get', { path: r.path, status: r.status, durationMs: r.durationMs, bodySummary: r.bodySummary, ok: r.ok });
      if (!r.ok) throw new Error(`HTTP ${r.status} on ${p}`);
    }
  } finally {
    killProc(apiProc);
    killProc(tunnelProc);
    log('processes_stopped', { api: !!apiProc, tunnel: !!tunnelProc });
  }

  const after = preflightDb();
  const prodMig = prodSpot();
  log('post_validate', {
    snap: after,
    fp_unchanged: after.fp_hash === before.fp_hash && after.fp_hash === D1_FP,
    prod_migrations: prodMig,
    deployments: (railway(['deployment', 'list', '--service', 'after-api-definitive']).stdout || '').trim().slice(0, 80),
  });

  if (after.fp_hash !== D1_FP || prodMig !== 23) throw new Error('post validation failed');

  const reportPath = path.join(__dirname, 'cutover', 'etapa24b12-f-onda2-result.json');
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        operation: 'F_onda2',
        generated_at: new Date().toISOString(),
        jwt_ephemeral_fingerprint_prefix: tempJwtFp,
        railway_jwt_not_used: true,
        admin_id_prefix: admin.id.slice(0, 8),
        preflight_before: before,
        post_validate: after,
        smoke_results: smokeResults.map(({ path: p, status, durationMs, bodySummary, ok }) => ({
          path: p,
          status,
          durationMs,
          bodySummary,
          ok,
        })),
        prod_migrations: prodMig,
        all_ok: smokeResults.every((s) => s.ok),
      },
      null,
      2,
    ),
  );
  log('report_written', { path: reportPath });
}

main().catch((e) => {
  log('f_onda2_failed', { message: e.message });
  process.exit(1);
});
