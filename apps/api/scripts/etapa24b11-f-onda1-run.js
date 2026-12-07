/**
 * ETAPA 24B.11 — Operação F Onda 1: smoke HTTP read-only local → after-db-definitive.
 * Requires F_ONDA1_AUTHORIZED=yes. No JWT, no writes, bind 127.0.0.1 only.
 */
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  assertDefinitiveRestoreTarget,
  EXPECTED_DEFINITIVE_DB,
} = require('./cutover/lib/assert-definitive-db-host');

const API_ROOT = path.join(__dirname, '..');
const TUNNEL_PORT = Number(process.env.F_TUNNEL_PORT || 55443);
const API_PORT = 3024;
const API_HOST = '127.0.0.1';
const D1_FP = 'e5f6d4c2c5fbc833ff70d069ae41a94b';
const BASELINE_E = path.join(__dirname, 'cutover', 'etapa24b8-e-baseline.json');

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
  const q = qs ? `?${qs}` : '';
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${API_HOST}:${localPort}/${db}${q}`;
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

async function smokeGet(url, expect) {
  const r = await fetch(url, { method: 'GET' });
  return { url: url.replace(`http://${API_HOST}:${API_PORT}`, ''), status: r.status, expect, ok: r.status === expect };
}

async function main() {
  if (process.env.F_ONDA1_AUTHORIZED !== 'yes') {
    throw new Error('Defina F_ONDA1_AUTHORIZED=yes');
  }

  const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: path.join(API_ROOT, '..', '..'), encoding: 'utf8' });
  const branch = spawnSync('git', ['branch', '--show-current'], { cwd: path.join(API_ROOT, '..', '..'), encoding: 'utf8' });
  if (git.stdout.trim() !== '0b18e67') throw new Error(`commit inesperado: ${git.stdout.trim()}`);
  if (branch.stdout.trim() !== 'release/after-v2-202610') throw new Error(`branch inesperada: ${branch.stdout.trim()}`);

  const whoami = railway(['whoami']);
  log('preflight_whoami', { ok: whoami.status === 0 });

  const before = preflightDb();
  log('preflight_db_before', { snap: before });
  if (before.migrations_finished !== 35 || before.migrations_failed !== 0) throw new Error('migrations invalid');
  if (before.fp_hash !== D1_FP) throw new Error('fingerprint mismatch baseline E');
  if (before.users !== 16 || before.coupons !== 1 || before.redemptions !== 2 || before.reports !== 10) {
    throw new Error('counts mismatch');
  }
  if (before.homolog_users !== 0) throw new Error('homolog data present');

  const dep = railway(['deployment', 'list', '--service', 'after-api-definitive']);
  log('preflight_api_deployments', { output: (dep.stdout || dep.stderr || '').trim().slice(0, 80) });

  const defDbVars = railwayVars('after-db-definitive');
  const apiVars = railwayVars('after-api-definitive');
  assertDefinitiveRestoreTarget({
    serviceName: EXPECTED_DEFINITIVE_DB.serviceName,
    serviceId: EXPECTED_DEFINITIVE_DB.serviceId,
    databaseUrl: defDbVars.DATABASE_URL,
  });
  log('preflight_db_guard', { remote_host: EXPECTED_DEFINITIVE_DB.allowedHost, tunnel: `${API_HOST}:${TUNNEL_PORT}` });

  const build = spawnSync('npm', ['run', 'build'], { cwd: API_ROOT, encoding: 'utf8', shell: true });
  log('build', { exit: build.status, tail: (build.stdout || build.stderr || '').split(/\r?\n/).slice(-5).join('\n') });
  if (build.status !== 0) throw new Error('build failed');

  let tunnelProc;
  let apiProc;
  const smokeResults = [];
  try {
    tunnelProc = await openTunnel();
    log('tunnel_open', { port: TUNNEL_PORT, bind: API_HOST });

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
        JWT_SECRET: apiVars.JWT_SECRET,
        WELCOME_CREDIT_HMAC_SECRET: apiVars.WELCOME_CREDIT_HMAC_SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let apiErr = '';
    apiProc.stderr.on('data', (c) => {
      apiErr += c;
    });
    apiProc.on('exit', (code) => {
      if (code != null && code !== 0) log('api_exit_early', { code, stderrTail: apiErr.slice(-500) });
    });

    const base = `http://${API_HOST}:${API_PORT}`;
    await waitApi(base);
    log('bootstrap_ok', { bind: API_HOST, port: API_PORT, node_env: 'test' });

    const tests = [
      [`${base}/locations/states`, 200],
      [`${base}/locations/cities?q=Campinas`, 200],
      [`${base}/admin/dashboard`, 401],
      [`${base}/admin/accounts?page=1&limit=5`, 401],
    ];
    for (const [url, expect] of tests) {
      const r = await smokeGet(url, expect);
      smokeResults.push(r);
      log('smoke_get', r);
      if (!r.ok) throw new Error(`unexpected HTTP ${r.status} for ${r.url}`);
    }
  } finally {
    killProc(apiProc);
    killProc(tunnelProc);
    log('processes_stopped', { api: !!apiProc, tunnel: !!tunnelProc });
  }

  const after = preflightDb();
  const prodMig = prodSpot();
  const depAfter = railway(['deployment', 'list', '--service', 'after-api-definitive']);
  log('post_validate', {
    snap: after,
    fp_unchanged: after.fp_hash === before.fp_hash && after.fp_hash === D1_FP,
    prod_migrations: prodMig,
    deployments: (depAfter.stdout || '').trim().slice(0, 80),
    smoke: smokeResults,
  });

  if (after.migrations_finished !== 35 || after.fp_hash !== D1_FP) throw new Error('post fingerprint/count failed');
  if (prodMig !== 23) throw new Error('prod migrations changed');

  const reportPath = path.join(__dirname, 'cutover', 'etapa24b11-f-onda1-result.json');
  fs.writeFileSync(
    reportPath,
    JSON.stringify(
      {
        operation: 'F_onda1',
        generated_at: new Date().toISOString(),
        preflight_before: before,
        post_validate: after,
        smoke_results: smokeResults,
        prod_migrations: prodMig,
        fp_before: before.fp_hash,
        fp_after: after.fp_hash,
        all_smoke_ok: smokeResults.every((s) => s.ok),
      },
      null,
      2,
    ),
  );
  log('report_written', { path: reportPath });
}

main().catch((e) => {
  log('f_onda1_failed', { message: e.message });
  process.exit(1);
});
