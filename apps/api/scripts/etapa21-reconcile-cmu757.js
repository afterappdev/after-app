/**
 * Valida reconciliação da conta cmu757 entre baseline T0 e delta contaminado.
 * Read-only + simulação de UPDATE de reconcile em clone local.
 */
const { Client } = require('pg');

const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';
const ID = 'cmu757mou00052ivqxrkrl8yp';

function url(db) {
  return `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${db}?schema=public`;
}

async function row(db) {
  const c = new Client({ connectionString: url(db) });
  await c.connect();
  const r = await c.query(
    `SELECT id, city, state, "passwordHash", "updatedAt" FROM "User" WHERE id=$1`,
    [ID],
  );
  await c.end();
  return r.rows[0] ?? null;
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));
  const t0 = await row('after_etapa20_t0');
  const delta = await row('after_etapa20_delta');
  log('cmu757_compare', {
    t0: t0 ? { city: t0.city, state: t0.state, updatedAt: t0.updatedAt, hash_fp: 'redacted' } : null,
    delta: delta ? { city: delta.city, state: delta.state, updatedAt: delta.updatedAt } : null,
    password_hash_equal: !!(t0 && delta && t0.passwordHash === delta.passwordHash),
    homolog_drift_on_delta: t0 && delta ? t0.city !== delta.city : null,
  });

  // Reconcile simulation on disposable clone
  const admin = new Client({ connectionString: url('postgres') });
  await admin.connect();
  const clone = 'after_etapa21_reconcile_sim';
  await admin.query(`DROP DATABASE IF EXISTS ${clone} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${clone} WITH TEMPLATE after_etapa20_delta`);
  await admin.end();

  const c = new Client({ connectionString: url(clone) });
  await c.connect();
  if (t0) {
    await c.query(
      `UPDATE "User" SET city=$2, state=$3, "updatedAt"=$4 WHERE id=$1`,
      [ID, t0.city, t0.state, t0.updatedAt],
    );
  }
  const fixed = await c.query(`SELECT city, state, "updatedAt" FROM "User" WHERE id=$1`, [ID]);
  await c.end();
  log('reconcile_simulation', {
    database: clone,
    after_update_matches_t0:
      t0 &&
      fixed.rows[0].city === t0.city &&
      fixed.rows[0].state === t0.state,
    deleted: false,
  });
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'reconcile_failed', message: e.message }));
  process.exit(1);
});
