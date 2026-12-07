const { spawnSync } = require('child_process');
const path = require('path');
const API = path.join(__dirname, '..');
const SQL = `
BEGIN READ ONLY;
SELECT json_build_object(
  'pending', (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE status = 'PENDING'),
  'paid_last_24h', (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE status = 'PAID' AND "confirmedAt" > now() - interval '24 hours'),
  'created_last_1h', (SELECT COUNT(*)::int FROM "CreditPurchase" WHERE "createdAt" > now() - interval '1 hour'),
  'fp_hash', (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User")
) AS payload;
COMMIT;
`;
function psql(svc) {
  const r = spawnSync('npx', ['@railway/cli', 'ssh', '--service', svc, '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'], {
    cwd: API,
    input: SQL,
    encoding: 'utf8',
    shell: true,
  });
  const line = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('{'));
  return { status: r.status, snap: line ? JSON.parse(line) : null };
}
const st = spawnSync('npx', ['@railway/cli', 'status'], { encoding: 'utf8', shell: true });
console.log(
  JSON.stringify(
    {
      section: 'freeze_readonly',
      prod_db: psql('Postgres'),
      jobs_note: 'PROMO_PUSH e CARD_REFUND off no definitivo; prod sem flag promo — schedulers inativos para massa',
      webhooks_note: 'MP POST /credits/webhooks/mercadopago na prod até H — durante freeze API off MP enfileira redelivery',
      iap_note: 'Play/App Store verify falha se API down — reconciliar pós-G com providerTxId',
    },
    null,
    2,
  ),
);
