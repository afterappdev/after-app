const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const PG_BIN = 'C:\\Program Files\\PostgreSQL\\17\\bin';
const work = path.join(require('os').tmpdir(), 'after-railway-backup-validate');
fs.mkdirSync(work, { recursive: true });

function stripQuery(url) {
  return url.split('?')[0];
}

function replaceDb(url, dbName) {
  const u = new URL(url.replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://'));
  u.pathname = `/${dbName}`;
  return `postgresql://${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}@${u.hostname}:${u.port || 5432}${u.pathname}`;
}

function parseTarget(url) {
  const u = new URL(url.replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://'));
  const host = u.hostname.toLowerCase();
  const markers = ['railway', 'rlwy', 'amazonaws', 'neon', 'supabase', 'render'];
  return {
    host,
    port: u.port || '5432',
    db: u.pathname.replace(/^\//, ''),
    remote: markers.some((m) => host.includes(m)),
    local: host === 'localhost' || host === '127.0.0.1',
  };
}

async function main() {
  const sourceUrl = stripQuery(process.env.AFTER_READONLY_DATABASE_URL || process.env.DATABASE_URL || '');
  if (!sourceUrl) throw new Error('DATABASE_URL ausente');
  const source = parseTarget(sourceUrl);
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const dumpFile = path.join(work, `after-readonly-${stamp}.dump`);
  const restoreDb = `after_migration_validate_${stamp}`.toLowerCase();

  console.log(JSON.stringify({ step: 'source', ...source, dumpFile, restoreDb }));

  const dump = spawnSync(path.join(PG_BIN, 'pg_dump.exe'), [
    '--format=custom',
    '--no-owner',
    '--no-acl',
    `--dbname=${sourceUrl}`,
    `--file=${dumpFile}`,
  ], { encoding: 'utf8' });
  if (dump.status !== 0) {
    console.error(dump.stderr || dump.stdout);
    throw new Error('pg_dump falhou');
  }

  const list = spawnSync(path.join(PG_BIN, 'pg_restore.exe'), ['--list', dumpFile], { encoding: 'utf8' });
  if (list.status !== 0) {
    console.error(list.stderr || list.stdout);
    throw new Error('pg_restore --list falhou');
  }
  const tocLines = list.stdout.split(/\r?\n/).filter(Boolean).length;
  console.log(JSON.stringify({ step: 'dump_integrity', tocLines, bytes: fs.statSync(dumpFile).size }));

  if (!source.local) {
    console.log(JSON.stringify({
      step: 'blocked',
      reason: 'Dump remoto obtido; copie o arquivo dump para esta máquina e restaure em loopback com AFTER_READONLY_DATABASE_URL local.',
      dumpFile,
    }));
    return;
  }

  const admin = new Client({ connectionString: replaceDb(sourceUrl, 'postgres') });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [restoreDb]);
  if (exists.rowCount) throw new Error(`Banco ${restoreDb} já existe`);
  await admin.query(`CREATE DATABASE "${restoreDb}"`);
  await admin.end();

  const restoreUrl = replaceDb(sourceUrl, restoreDb);
  const restore = spawnSync(
    path.join(PG_BIN, 'pg_restore.exe'),
    ['--no-owner', '--no-acl', `--dbname=${restoreUrl}`, dumpFile],
    { encoding: 'utf8' },
  );
  if (restore.status !== 0 && !restore.stderr.includes('warnings')) {
    console.error(restore.stderr || restore.stdout);
  }

  const check = new Client({ connectionString: restoreUrl });
  await check.connect();
  const tables = await check.query(
    `SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  await check.end();
  if (tables.rows[0].n < 5) throw new Error('Restauração incompleta');

  process.env.MIGRATION_VALIDATE = 'authorized';
  process.env.MIGRATION_VALIDATE_DATABASE_URL = `${restoreUrl}?schema=public`;
  const validate = spawnSync(
    process.execPath,
    ['--require', 'ts-node/register/transpile-only', path.join(__dirname, 'migration-validate-local.ts')],
    { cwd: path.join(__dirname, '..'), env: process.env, encoding: 'utf8' },
  );
  process.stdout.write(validate.stdout || '');
  process.stderr.write(validate.stderr || '');
  if (validate.status !== 0) process.exit(validate.status ?? 1);

  console.log(JSON.stringify({ step: 'done', restoreDb, dumpFile }));
}

main().catch((error) => {
  console.error(JSON.stringify({ step: 'failed', message: error.message }));
  process.exit(1);
});
