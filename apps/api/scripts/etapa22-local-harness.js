/**
 * Etapa 22: HTTP pós-recovery, smoke admin, concorrência cupons, welcome idempotência.
 * Loopback only. Não imprime credenciais reais.
 */
const { spawn, spawnSync } = require('child_process');
const { Client } = require('pg');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';
const API_PORT = 3022;
const API_ROOT = path.join(__dirname, '..');
const SRC_DB = 'after_etapa20_t0';
const WORK_DB = 'after_etapa22_work';
const WELCOME_SECRET = 'etapa22-local-welcome-hmac-secret-32chars!!';
const JWT_SECRET = 'etapa22-local-jwt-secret-min-32-chars-ok';
const ADMIN_EMAIL = 'etapa22-admin@after-homolog.invalid';
const ADMIN_PASSWORD = 'Etapa22LocalAdmin!Only';
const VENUE_A_EMAIL = 'etapa22-venue-a@after-homolog.invalid';
const VENUE_B_EMAIL = 'etapa22-venue-b@after-homolog.invalid';
const VENUE_PASS = 'Etapa22Venue!Only';

function dbUrl(db) {
  return `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${db}?schema=public`;
}

const log = (step, data) => console.log(JSON.stringify({ step, ...data }));

async function adminExec(sql) {
  const c = new Client({ connectionString: dbUrl('postgres') });
  await c.connect();
  await c.query(sql);
  await c.end();
}

async function workExec(sql, params = []) {
  const c = new Client({ connectionString: dbUrl(WORK_DB) });
  await c.connect();
  await c.query(sql, params);
  await c.end();
}

async function fingerprint(db) {
  const c = new Client({ connectionString: dbUrl(db) });
  await c.connect();
  const r = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "CreditCouponRedemption") AS redemptions,
      (SELECT COALESCE(SUM(balance),0)::bigint FROM "CreditWallet") AS balance_sum,
      (SELECT COALESCE(SUM("vipBalance"),0)::bigint FROM "CreditWallet") AS vip_sum
  `);
  await c.end();
  return r.rows[0];
}

async function prepareDatabase() {
  await adminExec(`DROP DATABASE IF EXISTS ${WORK_DB} WITH (FORCE)`);
  await adminExec(`CREATE DATABASE ${WORK_DB} WITH TEMPLATE ${SRC_DB}`);

  const hashAdmin = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const hashVenue = await bcrypt.hash(VENUE_PASS, 10);
  const c = new Client({ connectionString: dbUrl(WORK_DB) });
  await c.connect();

  const adminId = 'etapa22-admin-001';
  await c.query(
    `INSERT INTO "User" (id, name, email, "passwordHash", role, state, city, "createdAt", "updatedAt")
     VALUES ($1, 'Etapa22 Admin', $2, $3, 'ADMIN', 'SP', 'Local', now(), now())
     ON CONFLICT (email) DO UPDATE SET role='ADMIN', "passwordHash"=$3`,
    [adminId, ADMIN_EMAIL, hashAdmin],
  );

  const venueAUser = 'etapa22-venue-user-a';
  const venueBUser = 'etapa22-venue-user-b';
  const venueA = 'etapa22-venue-a';
  const venueB = 'etapa22-venue-b';

  for (const [uid, email, vid, name] of [
    [venueAUser, VENUE_A_EMAIL, venueA, 'Bar A'],
    [venueBUser, VENUE_B_EMAIL, venueB, 'Bar B'],
  ]) {
    await c.query(
      `INSERT INTO "User" (id, name, email, "passwordHash", role, state, city, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'VENUE', 'SP', 'Campinas', now(), now())
       ON CONFLICT DO NOTHING`,
      [uid, name, email, hashVenue],
    );
    await c.query(
      `INSERT INTO "Venue" (id, "ownerUserId", name, city, state, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 'Campinas', 'SP', now(), now())
       ON CONFLICT DO NOTHING`,
      [vid, uid, name],
    );
    await c.query(
      `INSERT INTO "CreditWallet" ("venueId", balance, "vipBalance", "updatedAt")
       VALUES ($1, 0, 0, now()) ON CONFLICT DO NOTHING`,
      [vid],
    );
  }

  const coupons = [
    ['ETAPA22A', 'COMMON', 2, 1, 1],
    ['ETAPA22B', 'COMMON', 3, 1, 2],
    ['ETAPA22V', 'VIP', 2, 1, 1],
  ];
  for (const [code, kind, amount, maxTotal, maxVenue] of coupons) {
    const id = `etapa22-coupon-${code.toLowerCase()}`;
    await c.query(
      `INSERT INTO "CreditCoupon" (
        id, code, "creditAmount", "creditKind", active, "maxRedemptions", "maxRedemptionsPerVenue",
        "createdAt", "updatedAt"
      ) VALUES ($1, $2, $3, $4::"CouponCreditKind", true, $5, $6, now(), now())
      ON CONFLICT (code) DO UPDATE SET active=true, "maxRedemptions"=$5, "maxRedemptionsPerVenue"=$6`,
      [id, code, amount, kind, maxTotal, maxVenue],
    );
  }

  await c.end();
  log('database_prepared', { database: WORK_DB, synthetic_admin: true });
}

function startApi() {
  return spawn('node', ['dist/src/main.js'], {
    cwd: API_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: dbUrl(WORK_DB),
      PORT: String(API_PORT),
      JWT_SECRET,
      WELCOME_CREDIT_HMAC_SECRET: WELCOME_SECRET,
      PROMO_PUSH_ENABLED: 'false',
      CARD_REFUND_RECONCILE_ENABLED: 'false',
      MERCADO_PAGO_SANDBOX: 'true',
      NODE_ENV: 'development',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitReady(proc, ms = 45000) {
  const base = `http://127.0.0.1:${API_PORT}`;
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (proc.exitCode != null) {
      throw new Error(`API exited early code=${proc.exitCode}`);
    }
    try {
      const r = await fetch(`${base}/locations/states`);
      if (r.status === 200) return base;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('API not ready');
}

function stopApi(proc) {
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

async function httpJson(method, url, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(url, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  let json = null;
  const text = await r.text();
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: r.status, json };
}

async function loginAdmin(base) {
  const r = await httpJson('POST', `${base}/admin/auth/login`, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  if (r.status !== 201 && r.status !== 200) {
    throw new Error(`admin login failed ${r.status}`);
  }
  return r.json.accessToken;
}

async function loginVenue(base, email) {
  const r = await httpJson('POST', `${base}/auth/login`, {
    email,
    password: VENUE_PASS,
  });
  if (r.status !== 201 && r.status !== 200) {
    throw new Error(`venue login failed ${email} ${r.status}`);
  }
  return r.json.accessToken;
}

async function runPublicAndAdmin401(base) {
  const checks = [
    ['GET', `${base}/locations/states`, null, null, 200],
    ['GET', `${base}/admin/dashboard`, null, null, 401],
    ['GET', `${base}/admin/accounts/cities`, null, null, 401],
    ['GET', `${base}/admin/sales/summary`, null, null, 401],
  ];
  const results = [];
  for (const [method, url, body, token, expect] of checks) {
    const r = await httpJson(method, url, body, token);
    results.push({ url: url.replace(base, ''), status: r.status, expect, ok: r.status === expect });
  }
  return results;
}

async function runAdminSmoke(base, token) {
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
  const results = [];
  for (const p of paths) {
    const r = await httpJson('GET', `${base}${p}`, null, token);
    results.push({ path: p, status: r.status, ok: r.status === 200 });
  }
  return results;
}

async function redeem(base, token, code) {
  return httpJson('POST', `${base}/credits/coupons/redeem`, { code }, token);
}

async function countRedemptions(code) {
  const c = new Client({ connectionString: dbUrl(WORK_DB) });
  await c.connect();
  const r = await c.query(
    `SELECT COUNT(*)::int AS n FROM "CreditCouponRedemption" r
     JOIN "CreditCoupon" c ON c.id = r."couponId" WHERE c.code = $1`,
    [code],
  );
  const w = await c.query(
    `SELECT COALESCE(SUM(balance),0)::int AS common, COALESCE(SUM("vipBalance"),0)::int AS vip
     FROM "CreditWallet" w JOIN "Venue" v ON v.id = w."venueId"
     WHERE v."ownerUserId" LIKE 'etapa22-venue-user-%'`,
  );
  await c.end();
  return { redemptions: r.rows[0].n, wallets: w.rows[0] };
}

async function runCouponConcurrency(base) {
  const tokenA = await loginVenue(base, VENUE_A_EMAIL);
  const tokenB = await loginVenue(base, VENUE_B_EMAIL);
  const scenarios = [];

  // A: same venue, same coupon, parallel
  const aCalls = await Promise.allSettled([
    redeem(base, tokenA, 'ETAPA22A'),
    redeem(base, tokenA, 'etapa22a'),
  ]);
  const aStats = await countRedemptions('ETAPA22A');
  scenarios.push({
    id: 'A_same_venue_parallel',
    fulfilled: aCalls.filter((x) => x.status === 'fulfilled' && x.value.status < 400).length,
    rejected_http: aCalls.filter((x) => x.status === 'fulfilled' && x.value.status >= 400).length,
    ...aStats,
    ok: aStats.redemptions === 1 && aStats.wallets.common === 2,
  });

  // B: two venues, last global slot (maxRedemptions=1)
  await workExec(`DELETE FROM "CreditCouponRedemption" WHERE "couponId" LIKE 'etapa22-coupon-%'`);
  await workExec(`UPDATE "CreditWallet" SET balance=0, "vipBalance"=0 WHERE "venueId" LIKE 'etapa22-venue-%'`);

  const bCalls = await Promise.allSettled([
    redeem(base, tokenA, 'ETAPA22B'),
    redeem(base, tokenB, 'ETAPA22B'),
  ]);
  const bStats = await countRedemptions('ETAPA22B');
  scenarios.push({
    id: 'B_last_global_slot',
    fulfilled: bCalls.filter((x) => x.status === 'fulfilled' && x.value.status < 400).length,
    ...bStats,
    ok: bStats.redemptions === 1 && bStats.wallets.common === 3,
  });

  // C: COMMON — segundo resgate do mesmo venue após limite global esgotado (deve falhar)
  const c1 = await redeem(base, tokenA, 'ETAPA22B');
  const cStats = await countRedemptions('ETAPA22B');
  scenarios.push({
    id: 'C_common_limit_enforced',
    status: c1.status,
    redemptions: cStats.redemptions,
    common_balance: cStats.wallets.common,
    ok: c1.status === 400 && cStats.redemptions === 1,
  });

  // D: VIP
  await workExec(`DELETE FROM "CreditCouponRedemption" WHERE "couponId"='etapa22-coupon-etapa22v'`);
  await workExec(`UPDATE "CreditWallet" SET "vipBalance"=0 WHERE "venueId"='etapa22-venue-a'`);
  const d1 = await redeem(base, tokenA, 'ETAPA22V');
  const dWallet = await (async () => {
    const cx = new Client({ connectionString: dbUrl(WORK_DB) });
    await cx.connect();
    const r = await cx.query(`SELECT "vipBalance" FROM "CreditWallet" WHERE "venueId"='etapa22-venue-a'`);
    await cx.end();
    return r.rows[0]?.vipBalance ?? 0;
  })();
  scenarios.push({
    id: 'D_vip',
    status: d1.status,
    vipBalance: dWallet,
    ok: (d1.status === 200 || d1.status === 201) && Number(dWallet) === 2,
  });

  // E: repeat after simulated timeout (second identical request)
  const e1 = await redeem(base, tokenA, 'ETAPA22V');
  const eStats = await countRedemptions('ETAPA22V');
  scenarios.push({
    id: 'E_repeat_after_success',
    second_status: e1.status,
    redemptions: eStats.redemptions,
    ok: e1.status === 400 && eStats.redemptions === 1,
  });

  return scenarios;
}

async function runWelcomeTests(base) {
  const { reserveWelcomeCredit, welcomeCreditDocumentKey } = require('../dist/src/credits/welcome-credit');
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl(WORK_DB) } } });
  const doc = { documentType: 'CPF', documentDigits: '52998224725' };
  const secret = WELCOME_SECRET;

  const parallel = await Promise.all([
    prisma.$transaction((tx) => reserveWelcomeCredit(tx, doc, secret)),
    prisma.$transaction((tx) => reserveWelcomeCredit(tx, doc, secret)),
  ]);
  const claims = await prisma.welcomeCreditClaim.count({
    where: { documentKey: welcomeCreditDocumentKey(secret, doc) },
  });

  await prisma.$disconnect();
  return {
    parallel_results: parallel.map((r) => (r ? 'claimed' : 'skipped')),
    claim_rows: claims,
    ok: claims === 1,
  };
}

async function runMpWebhookSmoke(base) {
  const r = await httpJson('POST', `${base}/credits/webhooks/mercadopago?data.id=ETAPA22-FAKE&type=order`, {});
  return { status: r.status, ok: r.status === 200 || r.status === 401 || r.status === 403 };
}

async function main() {
  const outcomes = { ok: true };
  const backupPath = 'C:\\After-Backups\\after-producao-etapa20-20261023.dump';
  let backupSha = null;
  if (fs.existsSync(backupPath)) {
    const buf = fs.readFileSync(backupPath);
    backupSha = crypto.createHash('sha256').update(buf).digest('hex');
  }
  log('audit_backup', { path: backupPath, bytes: fs.existsSync(backupPath) ? fs.statSync(backupPath).size : 0, sha256: backupSha });

  const fpBefore = await fingerprint(SRC_DB);
  await prepareDatabase();
  const fpWorkBefore = await fingerprint(WORK_DB);
  let fpBeforeRestart = null;

  let proc = startApi();
  let base;
  try {
    base = await waitReady(proc);
    const pub = await runPublicAndAdmin401(base);
    const pubOk = pub.every((x) => x.ok);
    log('http_public_401', { round: 1, results: pub, ok: pubOk });
    outcomes.ok &&= pubOk;

    const adminToken = await loginAdmin(base);
    const smoke1 = await runAdminSmoke(base, adminToken);
    const smokeOk = smoke1.every((x) => x.ok);
    log('admin_smoke', { round: 1, results: smoke1, ok: smokeOk });
    outcomes.ok &&= smokeOk;

    const coupons = await runCouponConcurrency(base);
    const couponOk = coupons.every((s) => s.ok);
    log('coupon_concurrency', { scenarios: coupons, ok: couponOk });
    outcomes.ok &&= couponOk;

    const welcome = await runWelcomeTests(base);
    log('welcome_idempotency', welcome);
    outcomes.ok &&= welcome.ok;

    const mp = await runMpWebhookSmoke(base);
    log('mp_webhook_smoke', mp);
    outcomes.ok &&= mp.ok;
    fpBeforeRestart = await fingerprint(WORK_DB);
  } finally {
    stopApi(proc);
    await new Promise((r) => setTimeout(r, 1500));
  }

  proc = startApi();
  try {
    base = await waitReady(proc);
    const pub2 = await runPublicAndAdmin401(base);
    const adminToken2 = await loginAdmin(base);
    const smoke2 = await runAdminSmoke(base, adminToken2);
    const restartOk = pub2.every((x) => x.ok) && smoke2.every((x) => x.ok);
    log('http_after_restart', {
      public: pub2.every((x) => x.ok),
      admin: smoke2.every((x) => x.ok),
      ok: restartOk,
    });
    outcomes.ok &&= restartOk;
  } finally {
    stopApi(proc);
  }

  const fpAfter = await fingerprint(WORK_DB);
  const srcUnchanged = JSON.stringify(fpBefore) === JSON.stringify(await fingerprint(SRC_DB));
  const restartPreserves =
    fpBeforeRestart != null && JSON.stringify(fpBeforeRestart) === JSON.stringify(fpAfter);
  log('data_preservation', {
    src_db_unchanged: srcUnchanged,
    work_fingerprint_initial: fpWorkBefore,
    work_fingerprint_before_restart: fpBeforeRestart,
    work_fingerprint_after_restart: fpAfter,
    restart_db_unchanged: restartPreserves,
  });
  outcomes.ok &&= srcUnchanged && restartPreserves;

  log('harness_summary', outcomes);
  process.exit(outcomes.ok ? 0 : 2);
}

main().catch((e) => {
  log('harness_failed', { message: e.message, stack: e.stack?.split('\n').slice(0, 5) });
  process.exit(1);
});
