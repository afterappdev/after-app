const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const DUMP = 'C:\\After-Backups\\after-producao-etapa20-20261023.dump';
const CONTAINER = 'after-cutover-dryrun-pg';
const DB = 'after_etapa20_t0';
const DB_PRE = 'after_etapa20_schema23';
const HOST = '127.0.0.1';
const PORT = 55435;
const USER = 'dryrun';
const PASS = 'dryrun';
const API = path.join(__dirname, '..');
const BASELINE_FILE = path.join(__dirname, 'cutover', 'etapa20-baseline.json');

function sh(cmd) {
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || cmd).slice(0, 500));
  return r.stdout;
}

async function inventory(url) {
  const c = new Client({ connectionString: url });
  await c.connect();
  const r = await c.query(`
    SELECT
      (SELECT COUNT(*)::int FROM "User") AS users,
      (SELECT COUNT(*)::int FROM "User" WHERE role='USER') AS users_user,
      (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN') AS users_admin,
      (SELECT COUNT(*)::int FROM "User" WHERE role='VENUE') AS users_venue,
      (SELECT COUNT(*)::int FROM "Venue") AS venues,
      (SELECT COUNT(*)::int FROM "CreditPurchase") AS purchases,
      (SELECT COUNT(*)::int FROM "CreditCoupon") AS coupons,
      (SELECT COUNT(*)::int FROM "CreditCouponRedemption") AS redemptions,
      (SELECT COUNT(*)::int FROM "Report") AS reports,
      (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_hash,
      (SELECT md5(string_agg(id || '|' || email || '|' || "passwordHash", ',' ORDER BY id)) FROM "User") AS fp_email,
      (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS migrations
  `);
  const cmu = await c.query(
    `SELECT id, role, "passwordHash" IS NOT NULL AS has_hash, "updatedAt" FROM "User" WHERE id='cmu757mou00052ivqxrkrl8yp'`,
  );
  await c.end();
  return { counts: r.rows[0], cmu757: cmu.rows[0] ?? null };
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));
  if (!fs.existsSync(DUMP)) throw new Error('dump etapa20 ausente');

  sh(`docker cp "${DUMP}" ${CONTAINER}:/tmp/etapa20.dump`);
  sh(`docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "DROP DATABASE IF EXISTS ${DB} WITH (FORCE);"`);
  sh(`docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "CREATE DATABASE ${DB};"`);
  sh(
    `docker exec ${CONTAINER} pg_restore --no-owner --no-acl --exit-on-error -U ${USER} -d ${DB} /tmp/etapa20.dump`,
  );

  const url23 = `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${DB}?schema=public`;
  const pre = await inventory(url23);
  log('post_restore_pre_migrate', pre);

  sh(`docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "DROP DATABASE IF EXISTS ${DB_PRE} WITH (FORCE);"`);
  sh(`docker exec ${CONTAINER} psql -U ${USER} -d postgres -c "CREATE DATABASE ${DB_PRE} WITH TEMPLATE ${DB};"`);
  log('schema23_clone', { database: DB_PRE, migrations: pre.counts.migrations });

  const migrate = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: API,
    env: { ...process.env, DATABASE_URL: url23 },
    encoding: 'utf8',
    shell: true,
  });
  if (migrate.status !== 0) {
    log('migrate_failed', { stderr: migrate.stderr?.slice(-2000), stdout: migrate.stdout?.slice(-2000) });
    process.exit(4);
  }
  log('migrate_ok', { tail: migrate.stdout.split(/\r?\n/).slice(-8) });

  const post = await inventory(url23);
  const baseline = {
    ...post.counts,
    cmu757_required: true,
    source_dump: 'after-producao-etapa20-20261023.dump',
    generated_at: new Date().toISOString(),
  };
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(baseline, null, 2));
  log('post_migrate', { ...post, baseline_file: BASELINE_FILE });

  const invalidFk = new Client({ connectionString: url23 });
  await invalidFk.connect();
  const fk = await invalidFk.query(
    `SELECT COUNT(*)::int AS n FROM pg_constraint WHERE contype='f' AND NOT convalidated`,
  );
  await invalidFk.end();
  log('integrity', { invalid_fks: fk.rows[0].n });
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'failed', message: e.message }));
  process.exit(1);
});
