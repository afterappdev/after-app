const { Client } = require('pg');

const dbUrl = 'postgresql://dryrun:dryrun@127.0.0.1:55435/after_cutover_dryrun?schema=public';

async function main() {
  const c = new Client({ connectionString: dbUrl });
  await c.connect();
  const inv = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "CreditCoupon") AS coupons,
      (SELECT COUNT(*)::int FROM "CreditCouponRedemption") AS redemptions,
      (SELECT COUNT(*)::int FROM "Report") AS reports,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_hash,
      (SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_email,
      (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS migrations
  `);
  const cmu = await c.query(
    `SELECT id, role, city, state, "ageBand", "updatedAt" FROM "User" WHERE id = $1`,
    ['cmu757mou00052ivqxrkrl8yp'],
  );
  const coupon = await c.query(`SELECT id, code, "creditAmount", "creditKind"::text AS kind FROM "CreditCoupon"`);
  await c.end();
  console.log(
    JSON.stringify(
      {
        inventory: inv.rows[0],
        cmu757: cmu.rows[0],
        coupons: coupon.rows,
        preserved: {
          fp_hash: inv.rows[0].fp_hash === 'e5f6d4c2c5fbc833ff70d069ae41a94b',
          fp_email: inv.rows[0].fp_email === '5c09e9602c6d7ecbdbf9e09ba79a56af',
          counts: inv.rows[0].users === 16 && inv.rows[0].coupons === 1 && inv.rows[0].redemptions === 2,
          migrations: inv.rows[0].migrations === 35,
        },
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
