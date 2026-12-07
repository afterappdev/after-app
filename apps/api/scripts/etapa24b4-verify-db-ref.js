/**
 * Verifica DATABASE_URL do after-api-definitive aponta para postgres-d4a (definitivo).
 * Não imprime credenciais.
 */
const { spawnSync } = require('child_process');

function hostFor(service) {
  const r = spawnSync('npx', ['@railway/cli', 'variables', '--service', service, '--json'], {
    encoding: 'utf8',
    shell: true,
  });
  const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
  const u = j.DATABASE_URL || '';
  const h = new URL(u.replace(/^postgresql:/, 'http:'));
  return h.hostname;
}

const api = spawnSync(
  'npx',
  ['@railway/cli', 'variables', '--service', 'after-api-definitive', '--json'],
  { encoding: 'utf8', shell: true },
);
const apiJson = JSON.parse(api.stdout.slice(api.stdout.indexOf('{')));
const apiKeys = Object.keys(apiJson).filter((k) => !k.startsWith('RAILWAY_'));
const apiDbHost = apiJson.DATABASE_URL
  ? new URL(String(apiJson.DATABASE_URL).replace(/^postgresql:/, 'http:')).hostname
  : null;
const defHost = hostFor('after-db-definitive');

console.log(
  JSON.stringify({
    step: 'tier_a_db_ref_verify',
    api_database_hostname: apiDbHost,
    definitive_db_hostname: defHost,
    prod_db_host: hostFor('Postgres'),
    homolog_db_host: hostFor('after-api-v2-db'),
    api_has_database_url: apiKeys.includes('DATABASE_URL'),
    api_custom_keys: apiKeys,
    reference_correct: !!apiDbHost && apiDbHost === defHost,
  }),
);
