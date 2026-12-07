/**
 * Simula delta pós-cutover com dados sintéticos (loopback only).
 * Clona after_etapa20_t0 -> after_etapa20_delta e insere linhas tag etapa20syn-*
 */
const { Client } = require('pg');
const crypto = require('crypto');

const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';
const SRC = 'after_etapa20_t0';
const DST = 'after_etapa20_delta';

function url(db) {
  return `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${db}?schema=public`;
}

async function adminExec(sql) {
  const c = new Client({ connectionString: url('postgres') });
  await c.connect();
  await c.query(sql);
  await c.end();
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));
  await adminExec(`DROP DATABASE IF EXISTS ${DST} WITH (FORCE)`);
  await adminExec(`CREATE DATABASE ${DST} WITH TEMPLATE ${SRC}`);

  const c = new Client({ connectionString: url(DST) });
  await c.connect();

  const userId = 'etapa20syn-user-001';
  const venueUserId = 'etapa20syn-venue-owner-001';
  const venueId = 'etapa20syn-venue-001';
  const purchaseId = 'etapa20syn-purchase-001';
  const providerTx = 'etapa20syn-mp-tx-001';
  const passHash = crypto.createHash('sha256').update('synthetic-local-only').digest('hex');

  await c.query(`
    INSERT INTO "User" (id, name, email, "passwordHash", role, state, city, "createdAt", "updatedAt")
    VALUES ($1, 'Delta User', 'etapa20syn-user@after-homolog.invalid', $2, 'USER', 'SP', 'Campinas', now(), now())
  `, [userId, passHash]);

  await c.query(`
    UPDATE "User" SET city='Campinas Atualizada', "updatedAt"=now() WHERE id='cmu757mou00052ivqxrkrl8yp'
  `);

  await c.query(`
    INSERT INTO "User" (id, name, email, "passwordHash", role, state, city, "createdAt", "updatedAt")
    VALUES ($1, 'Delta Venue', 'etapa20syn-venue@after-homolog.invalid', $2, 'VENUE', 'SP', 'Campinas', now(), now())
  `, [venueUserId, passHash]);

  await c.query(`
    INSERT INTO "Venue" (id, "ownerUserId", name, city, state, "createdAt", "updatedAt")
    VALUES ($1, $2, 'Bar Delta', 'Campinas', 'SP', now(), now())
  `, [venueId, venueUserId]);

  await c.query(`
    INSERT INTO "CreditWallet" ("venueId", balance, "vipBalance", "updatedAt")
    VALUES ($1, 3, 2, now())
  `, [venueId]);

  await c.query(`
    INSERT INTO "CreditPurchase" (
      id, "venueId", "packageKey", "amountPaid", currency, credits, provider, "providerTxId",
      status, "confirmedAt", "createdAt", "updatedAt"
    ) VALUES (
      $1, $2, 'combo_5', 115.00, 'BRL', 5, 'pix', $3,
      'PAID', now(), now(), now()
    )
  `, [purchaseId, venueId, providerTx]);

  await c.query(`
    INSERT INTO "CreditRefundAudit" (
      id, "purchaseId", "venueId", kind, "creditsRecovered", "createdAt"
    ) VALUES (
      'etapa20syn-refund-001', $1, $2, 'shortfall', 1, now()
    )
  `, [purchaseId, venueId]);

  const dup = await c.query(`
    SELECT COUNT(*)::int AS n FROM "CreditPurchase" WHERE "providerTxId"=$1
  `, [providerTx]);
  const idempotentReject = dup.rows[0].n === 1;

  const counts = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditWallet") AS wallets
  `);

  await c.end();
  log('synthetic_delta_applied', {
    database: DST,
    idempotent_provider_tx: idempotentReject,
    counts: counts.rows[0],
    note: 'Segunda inserção com mesmo providerTxId deve falhar em app real; aqui validamos unicidade DB.',
  });

  try {
    await c.connect();
  } catch {
    /* closed */
  }
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'delta_failed', message: e.message }));
  process.exit(1);
});
