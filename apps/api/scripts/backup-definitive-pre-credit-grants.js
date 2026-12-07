/**
 * Backup lógico read-only do Postgres definitivo (after-db-definitive).
 * Não altera o banco remoto.
 */
const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API_ROOT = path.join(__dirname, '..');
const STAMP = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const OUT_DIR = 'C:\\After-Backups';
const OUT_FILE = path.join(OUT_DIR, `after-db-definitive-pre-credit-grants-${STAMP}.dump`);

const COUNT_SQL = `
SELECT COUNT(*)::int
FROM "_prisma_migrations"
WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;
`;

function railwayPsql(sql) {
  return spawnSync(
    'railway',
    [
      'ssh',
      '--service',
      'after-db-definitive',
      '--',
      'psql',
      '-U',
      'postgres',
      '-d',
      'railway',
      '-t',
      '-A',
      '-c',
      sql.trim(),
    ],
    { cwd: API_ROOT, encoding: 'utf8', shell: true, maxBuffer: 10 * 1024 * 1024, timeout: 300000 },
  );
}

function pgDumpToFile() {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const tmp = `${OUT_FILE}.partial`;
    const out = fs.openSync(tmp, 'w');
    const child = spawn(
      'railway',
      [
        'ssh',
        '--service',
        'after-db-definitive',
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
  const before = railwayPsql(COUNT_SQL);
  const migrationsBefore = parseInt((before.stdout || '').trim(), 10);
  console.log(
    JSON.stringify({
      step: 'backup_pre_check',
      migrations_before: Number.isFinite(migrationsBefore) ? migrationsBefore : null,
      psql_status: before.status,
    }),
  );
  if (before.status !== 0) {
    throw new Error('psql pre-check falhou');
  }

  await pgDumpToFile();

  const stat = fs.statSync(OUT_FILE);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(OUT_FILE)).digest('hex');

  const after = railwayPsql(COUNT_SQL);
  const migrationsAfter = parseInt((after.stdout || '').trim(), 10);

  console.log(
    JSON.stringify(
      {
        step: 'backup_complete',
        path: OUT_FILE,
        bytes: stat.size,
        sha256,
        migrations_before: migrationsBefore,
        migrations_after: migrationsAfter,
        restore_hint:
          'pg_restore -d <target_db> --no-owner --no-acl after-db-definitive-pre-credit-grants-*.dump (usar volume Railway ou instância local)',
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'backup_failed', message: e.message }));
  process.exit(1);
});