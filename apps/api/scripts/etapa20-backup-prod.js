/**
 * Backup lógico read-only da produção Railway (serviço Postgres).
 * Escreve dump local; não altera o banco remoto.
 */
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const OUT_DIR = 'C:\\After-Backups';
const OUT_FILE = path.join(OUT_DIR, 'after-producao-etapa20-20261023.dump');
const PG18 = 'C:\\Program Files\\PostgreSQL\\18\\bin';
const API_ROOT = path.join(__dirname, '..');
const INVENTORY_SQL = `
BEGIN READ ONLY;
SELECT json_build_object(
  'section','prod_inventory_snapshot',
  'captured_at', now(),
  'users', (SELECT COUNT(*)::int FROM "User"),
  'users_user', (SELECT COUNT(*)::int FROM "User" WHERE role='USER'),
  'users_admin', (SELECT COUNT(*)::int FROM "User" WHERE role='ADMIN'),
  'users_venue', (SELECT COUNT(*)::int FROM "User" WHERE role='VENUE'),
  'venues', (SELECT COUNT(*)::int FROM "Venue"),
  'purchases', (SELECT COUNT(*)::int FROM "CreditPurchase"),
  'coupons', (SELECT COUNT(*)::int FROM "CreditCoupon"),
  'redemptions', (SELECT COUNT(*)::int FROM "CreditCouponRedemption"),
  'reports', (SELECT COUNT(*)::int FROM "Report"),
  'migrations', (SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),
  'fp_hash', (SELECT md5(string_agg(id || '|' || "passwordHash", ',' ORDER BY id)) FROM "User"),
  'cmu757_present', (SELECT EXISTS (SELECT 1 FROM "User" WHERE id='cmu757mou00052ivqxrkrl8yp'))
) AS payload;
COMMIT;
`;

function railwayPsql(sql) {
  const r = spawnSync(
    'npx',
    ['@railway/cli', 'ssh', '--service', 'Postgres', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'],
    {
      cwd: API_ROOT,
      input: sql,
      encoding: 'utf8',
      shell: true,
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function pgDumpToFile() {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const tmp = `${OUT_FILE}.partial`;
    const out = fs.openSync(tmp, 'w');
    const child = spawn(
      'npx',
      [
        '@railway/cli',
        'ssh',
        '--service',
        'Postgres',
        '--',
        'pg_dump',
        '-U',
        'postgres',
        '-d',
        'railway',
        '-Fc',
        '--no-owner',
        '--no-acl',
      ],
      { cwd: API_ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    child.stdout.on('data', (chunk) => fs.writeSync(out, chunk));
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      fs.closeSync(out);
      if (code !== 0) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* ignore */
        }
        reject(new Error(`pg_dump remoto exit ${code}`));
        return;
      }
      fs.renameSync(tmp, OUT_FILE);
      resolve();
    });
  });
}

async function main() {
  const log = (step, data) => console.log(JSON.stringify({ step, ...data }));

  const invBefore = railwayPsql(INVENTORY_SQL);
  log('prod_inventory_before_backup', {
    exit: invBefore.status,
    line: invBefore.stdout.split(/\r?\n/).find((l) => l.startsWith('{')),
  });

  const ver = spawnSync(path.join(PG18, 'pg_dump.exe'), ['--version'], { encoding: 'utf8' });
  log('pg_dump_local_version', { version: (ver.stdout || ver.stderr || '').trim() });

  await pgDumpToFile();

  const stat = fs.statSync(OUT_FILE);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(OUT_FILE)).digest('hex');
  const list = spawnSync(path.join(PG18, 'pg_restore.exe'), ['--list', OUT_FILE], { encoding: 'utf8' });
  const tocLines = (list.stdout || '').split(/\r?\n/).filter(Boolean).length;

  log('backup_written', {
    path: OUT_FILE,
    bytes: stat.size,
    sha256: hash,
    tocLines,
    pg_restore_list_ok: list.status === 0,
  });

  const invAfter = railwayPsql(INVENTORY_SQL);
  log('prod_inventory_after_backup', {
    exit: invAfter.status,
    line: invAfter.stdout.split(/\r?\n/).find((l) => l.startsWith('{')),
  });
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'backup_failed', message: e.message }));
  process.exit(1);
});
