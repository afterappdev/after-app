/**
 * Ensaio de recuperação operacional schema 35 (loopback).
 * Simula: estado pós-cutover -> snapshot -> "falha" -> restart API -> comparar fingerprints.
 */
const { spawnSync } = require('child_process');
const { Client } = require('pg');
const crypto = require('crypto');
const fs = require('fs');

const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';
const DB = 'after_etapa20_delta';
const API = require('path').join(__dirname, '..');

function url(db = DB) {
  return `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${db}?schema=public`;
}

async function fingerprint(c) {
  const r = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditWallet") AS wallets,
      (SELECT COALESCE(SUM(balance),0)::bigint FROM "CreditWallet") AS balance_sum,
      (SELECT COALESCE(SUM("vipBalance"),0)::bigint FROM "CreditWallet") AS vip_sum,
      (SELECT COUNT(*)::int FROM "CreditRefundAudit") AS refund_audits,
      (SELECT md5(string_agg(id||'|'||COALESCE("providerTxId",''),',' ORDER BY id)) FROM "CreditPurchase") AS purchase_fp,
      (SELECT COUNT(*)::int FROM (
        SELECT "providerTxId" FROM "CreditPurchase" WHERE "providerTxId" IS NOT NULL
        GROUP BY "providerTxId" HAVING COUNT(*)>1
      ) d) AS dup_tx
  `);
  return r.rows[0];
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));

  const c = new Client({ connectionString: url() });
  await c.connect();
  const before = await fingerprint(c);
  await c.end();
  log('pre_recovery_fingerprint', before);

  // Simulated recovery: new DB connection + API boot (no schema downgrade)
  const boot = spawnSync('node', ['dist/src/main.js'], {
    cwd: API,
    env: {
      ...process.env,
      DATABASE_URL: url(),
      PORT: '3021',
      PROMO_PUSH_ENABLED: 'false',
      CARD_REFUND_RECONCILE_ENABLED: 'false',
      MERCADO_PAGO_SANDBOX: 'true',
    },
    encoding: 'utf8',
    timeout: 12000,
  });
  const bootOk = (boot.stdout || '').includes('Nest application successfully started');
  if (bootOk) {
    spawnSync('powershell', ['-Command', 'Get-NetTCPConnection -LocalPort 3021 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }'], {
      shell: true,
    });
  }
  log('api_recovery_boot', { ok: bootOk, exit: boot.status });

  let httpOk = false;
  if (bootOk) {
    const probe = spawnSync(
      'powershell',
      ['-Command', 'try { (Invoke-WebRequest -Uri http://127.0.0.1:3021/locations/states -UseBasicParsing -TimeoutSec 8).StatusCode } catch { 0 }'],
      { encoding: 'utf8', shell: true },
    );
    httpOk = (probe.stdout || '').trim() === '200';
  }
  log('api_recovery_http', { locations_states: httpOk ? 200 : 'fail' });

  const c2 = new Client({ connectionString: url() });
  await c2.connect();
  const after = await fingerprint(c2);
  await c2.end();

  const unchanged = JSON.stringify(before) === JSON.stringify(after);
  log('post_recovery_fingerprint', { ...after, unchanged_from_pre_recovery: unchanged });

  // Idempotency probe: duplicate providerTxId must fail
  const c3 = new Client({ connectionString: url() });
  await c3.connect();
  let dupBlocked = false;
  try {
    await c3.query(`
      INSERT INTO "CreditPurchase" (
        id, "venueId", "packageKey", "amountPaid", currency, credits, provider, "providerTxId",
        status, "createdAt", "updatedAt"
      ) SELECT
        'etapa21-dup-probe', "venueId", "packageKey", "amountPaid", currency, credits, provider, "providerTxId",
        status, now(), now()
      FROM "CreditPurchase" WHERE "providerTxId"='etapa20syn-mp-tx-001' LIMIT 1
    `);
  } catch (e) {
    dupBlocked = e.code === '23505';
  }
  await c3.end();
  log('idempotency_db_provider_tx', { duplicate_insert_blocked: dupBlocked });

  if (!unchanged || !dupBlocked) process.exit(2);
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'recovery_drill_failed', message: e.message }));
  process.exit(1);
});
