/**
 * Inventário read-only para cutover (loopback only).
 *
 *   CUTOVER_PREFLIGHT=authorized
 *   CUTOVER_DATABASE_URL=postgresql://...@127.0.0.1:55435/after_cutover_dryrun?schema=public
 *
 * Não imprime senhas, DATABASE_URL completa nem dados pessoais.
 */
const { Client } = require('pg');
const { assertLoopback, assertPreflightAuthorized } = require('./lib/assert-database-url');

const PRESERVED_USER_IDS = ['cmu757mou00052ivqxrkrl8yp'];

async function tableExists(c, name) {
  const r = await c.query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema='public' AND table_name=$1
    ) AS e`,
    [name],
  );
  return r.rows[0].e;
}

async function countTable(c, name) {
  if (!(await tableExists(c, name))) return { exists: false, count: null };
  const r = await c.query(`SELECT COUNT(*)::int AS n FROM "${name}"`);
  return { exists: true, count: r.rows[0].n };
}

async function main() {
  assertPreflightAuthorized();
  const url = process.env.CUTOVER_DATABASE_URL?.trim();
  if (!url) throw new Error('CUTOVER_DATABASE_URL ausente');
  const target = assertLoopback(url);

  const client = new Client({ connectionString: url });
  await client.connect();

  await client.query('BEGIN READ ONLY');

  const accounts = await client.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "User" WHERE role='USER') AS users_user,
      (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN') AS users_admin,
      (SELECT COUNT(*)::int FROM "User" WHERE role='VENUE') AS users_venue,
      (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_hash,
      (SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_email
  `);

  const migrations = await client.query(`
    SELECT COUNT(*)::int AS finished FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
  `);

  const invalidFk = await client.query(`
    SELECT COUNT(*)::int AS n FROM pg_constraint WHERE contype = 'f' AND NOT convalidated
  `);

  const dupProviderTx = await client.query(`
    SELECT COUNT(*)::int AS n FROM (
      SELECT "providerTxId" FROM "CreditPurchase"
      WHERE "providerTxId" IS NOT NULL GROUP BY "providerTxId" HAVING COUNT(*) > 1
    ) d
  `);

  const wallets = await countTable(client, 'CreditWallet');
  let balanceSum = null;
  let vipSum = null;
  if (wallets.exists) {
    balanceSum = (await client.query(`SELECT COALESCE(SUM(balance),0)::bigint AS s FROM "CreditWallet"`)).rows[0].s;
    if (await tableExists(client, 'CreditWallet')) {
      const col = await client.query(
        `SELECT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name='CreditWallet' AND column_name='vipBalance'
        ) AS e`,
      );
      if (col.rows[0].e) {
        vipSum = (await client.query(`SELECT COALESCE(SUM("vipBalance"),0)::bigint AS s FROM "CreditWallet"`)).rows[0].s;
      }
    }
  }

  const financial = {
    CreditPurchase: await countTable(client, 'CreditPurchase'),
    CreditRefundAudit: await countTable(client, 'CreditRefundAudit'),
    CreditObligation: await countTable(client, 'CreditObligation'),
    CreditLedgerEntry: await countTable(client, 'CreditLedgerEntry'),
    WelcomeCreditClaim: await countTable(client, 'WelcomeCreditClaim'),
    WelcomeCreditVenueProvision: await countTable(client, 'WelcomeCreditVenueProvision'),
    VipCreditEntry: await countTable(client, 'VipCreditEntry'),
    CreditCoupon: await countTable(client, 'CreditCoupon'),
    CreditCouponRedemption: await countTable(client, 'CreditCouponRedemption'),
    Report: await countTable(client, 'Report'),
    balanceSum,
    vipSum,
    duplicateProviderTxId: dupProviderTx.rows[0].n,
  };

  const homolog = await client.query(`
    SELECT COUNT(*)::int AS invalid_domain_users
    FROM "User" WHERE email LIKE '%@after-homolog.invalid'
  `);

  const preserved = [];
  for (const id of PRESERVED_USER_IDS) {
    const r = await client.query(
      `SELECT id, role, "updatedAt" FROM "User" WHERE id = $1`,
      [id],
    );
    preserved.push(r.rows[0] ? { id, present: true, role: r.rows[0].role, updatedAt: r.rows[0].updatedAt } : { id, present: false });
  }

  await client.query('COMMIT');
  await client.end();

  console.log(
    JSON.stringify(
      {
        section: 'preflight_readonly',
        target: { host: target.host, port: target.port, database: target.database },
        accounts: accounts.rows[0],
        migrations_finished: migrations.rows[0].finished,
        invalid_foreign_keys: invalidFk.rows[0].n,
        wallets,
        financial,
        homolog_invalid_domain_users: homolog.rows[0].invalid_domain_users,
        preserved_users: preserved,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ section: 'preflight_error', message: e.message }));
  process.exit(1);
});
