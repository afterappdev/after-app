/**
 * Detecta subgraph de homologação (read-only). Evita depender só de data.
 *
 * Evidências:
 * - domínio @after-homolog.invalid
 * - cupons HOMOLOG%
 * - venues owned by homolog users
 * - purchases/redemptions ligados
 *
 * Não lista e-mail completo; só ids e contagens.
 */
const { Client } = require('pg');
const { assertLoopback, assertPreflightAuthorized } = require('./lib/assert-database-url');

async function main() {
  assertPreflightAuthorized();
  const url = process.env.CUTOVER_DATABASE_URL?.trim();
  if (!url) throw new Error('CUTOVER_DATABASE_URL ausente');
  assertLoopback(url);

  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query('BEGIN READ ONLY');

  const users = await c.query(`
    SELECT id, role FROM "User" WHERE email LIKE '%@after-homolog.invalid' ORDER BY id
  `);
  const userIds = users.rows.map((r) => r.id);

  const venues = userIds.length
    ? await c.query(
        `SELECT v.id FROM "Venue" v WHERE v."ownerUserId" = ANY($1::text[]) ORDER BY v.id`,
        [userIds],
      )
    : { rows: [] };
  const venueIds = venues.rows.map((r) => r.id);

  const purchases = venueIds.length
    ? await c.query(
        `SELECT COUNT(*)::int AS n FROM "CreditPurchase" WHERE "venueId" = ANY($1::text[])`,
        [venueIds],
      )
    : { rows: [{ n: 0 }] };

  const homologCoupons = await c.query(
    `SELECT COUNT(*)::int AS n FROM "CreditCoupon" WHERE code LIKE 'HOMOLOG%'`,
  );

  const redemptions = await c.query(`
    SELECT COUNT(*)::int AS n FROM "CreditCouponRedemption" r
    JOIN "CreditCoupon" c ON c.id = r."couponId"
    WHERE c.code LIKE 'HOMOLOG%'
       OR c."createdById" = ANY($1::text[])
  `, [userIds.length ? userIds : ['__none__']]);

  await c.query('COMMIT');
  await c.end();

  console.log(
    JSON.stringify(
      {
        section: 'preflight_homolog_graph',
        homolog_user_count: userIds.length,
        homolog_user_ids: userIds,
        homolog_venue_ids: venueIds,
        purchases_on_homolog_venues: purchases.rows[0].n,
        homolog_prefix_coupons: homologCoupons.rows[0].n,
        redemptions_homolog_linked: redemptions.rows[0].n,
        note: 'Purge futuro deve remover este subgraph; preservar cmu757mou00052ivqxrkrl8yp reconciliando com prod.',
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
