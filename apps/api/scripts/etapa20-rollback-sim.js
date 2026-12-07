/**
 * Simulação read-only de rollback schema 23 vs 35 com delta sintético.
 */
const { Client } = require('pg');

const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';

function url(db) {
  return `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${db}?schema=public`;
}

async function tableExists(c, name) {
  const r = await c.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1) AS e`,
    [name],
  );
  return r.rows[0].e;
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));
  const oldC = new Client({ connectionString: url('after_etapa20_schema23') });
  const newC = new Client({ connectionString: url('after_etapa20_delta') });
  await oldC.connect();
  await newC.connect();

  const blockers = [];

  const newPurchases = await newC.query(
    `SELECT COUNT(*)::int AS n FROM "CreditPurchase" WHERE id LIKE 'etapa20syn-%'`,
  );
  const newVipWallet = await newC.query(
    `SELECT "vipBalance" FROM "CreditWallet" WHERE "venueId"='etapa20syn-venue-001'`,
  );

  const oldHasVipCol = await oldC.query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name='CreditWallet' AND column_name='vipBalance'
    ) AS e`,
  );
  if (!oldHasVipCol.rows[0].e && (newVipWallet.rows[0]?.vipBalance ?? 0) > 0) {
    blockers.push({
      code: 'VIP_BALANCE_NO_COLUMN',
      message: 'Schema 23 não possui vipBalance; saldo VIP pós-cutover não replayável no banco antigo.',
      alternative: 'Rollback operacional: manter Postgres em schema 35 + redeploy API v2 anterior, ou export/replay manual.',
    });
  }

  const oldHasWelcomeClaim = await tableExists(oldC, 'WelcomeCreditClaim');
  const oldHasRefundAudit = await tableExists(oldC, 'CreditRefundAudit');
  if (newPurchases.rows[0].n > 0 && oldHasRefundAudit) {
    log('refund_audit_replay', {
      can_insert_audit_row: true,
      note: 'CreditRefundAudit existe em schema 23; replay de compra/audit parcial possível com SQL idempotente.',
    });
  }

  if (!oldHasWelcomeClaim) {
    blockers.push({
      code: 'WELCOME_CLAIM_TABLE',
      message: 'WelcomeCreditClaim ausente em schema 23; grants welcome v2 não representáveis.',
      alternative: 'Manter schema 35 ou adiar welcome até forward-only cutover.',
    });
  }

  const oldUsers = await oldC.query(`SELECT COUNT(*)::int AS n FROM "User"`);
  const newUsers = await newC.query(`SELECT COUNT(*)::int AS n FROM "User"`);
  const replayableUsers = await newC.query(
    `SELECT COUNT(*)::int AS n FROM "User" WHERE id LIKE 'etapa20syn-%'`,
  );

  log('rollback_sim_summary', {
    schema23_users: oldUsers.rows[0].n,
    schema35_delta_users: newUsers.rows[0].n,
    synthetic_users_to_replay: replayableUsers.rows[0].n,
    synthetic_purchases: newPurchases.rows[0].n,
    blockers,
    rollback_schema23_approved: blockers.length === 0,
    operational_rollback_v2_api: 'Viável: DNS de volta + banco schema 35 preservado; binário after-app antigo incompatível com schema 35.',
  });

  await oldC.end();
  await newC.end();
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'rollback_sim_failed', message: e.message }));
  process.exit(1);
});
