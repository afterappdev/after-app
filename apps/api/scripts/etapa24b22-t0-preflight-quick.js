/** Read-only T0 preflight — sem segredos. */
const { spawnSync } = require('child_process');
const path = require('path');
const crypto = require('crypto');

const API = path.join(__dirname, '..');
const PENDING_SQL = `
SELECT json_build_object(
  'pending_purchases', (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE status = 'PENDING'),
  'migrations', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)
) AS payload;
`;

function psql(service, sql) {
  const r = spawnSync('npx', ['@railway/cli', 'ssh', '--service', service, '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    cwd: API,
    input: sql,
    encoding: 'utf8',
    shell: true,
  });
  const line = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  return { status: r.status, snap: line ? JSON.parse(line) : null };
}

function fpOnly(key) {
  const r = spawnSync('npx', ['@railway/cli', 'variables', '--service', key, '--json'], { encoding: 'utf8', shell: true });
  const o = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
  const dk = Object.keys(o).filter((k) => !k.startsWith('RAILWAY_'));
  const host = o.DATABASE_URL
    ? new URL(String(o.DATABASE_URL).replace(/^postgresql:/, 'http:')).hostname
    : null;
  return {
    custom_keys: dk.length,
    db_host: host,
    mp_sandbox: o.MERCADO_PAGO_SANDBOX,
    jwt_fp: o.JWT_SECRET ? crypto.createHash('sha256').update(String(o.JWT_SECRET)).digest('hex').slice(0, 16) : null,
  };
}

function main() {
  const dep = spawnSync('npx', ['@railway/cli', 'deployment', 'list', '--service', 'after-api-definitive', '--json'], {
    encoding: 'utf8',
    shell: true,
  });
  const deployments = JSON.parse((dep.stdout || '[]').slice(dep.stdout.indexOf('[')));
  console.log(
    JSON.stringify(
      {
        section: 't0_preflight_quick',
        api_definitive: { offline_expected: true, deployments: deployments.length },
        vars: fpOnly('after-api-definitive'),
        prod_db: psql('Postgres', PENDING_SQL),
        def_db: psql('after-db-definitive', PENDING_SQL),
        hold: 'PENDENTE_CONFIRMACAO_MANUAL_PAINEL',
      },
      null,
      2,
    ),
  );
}

main();
