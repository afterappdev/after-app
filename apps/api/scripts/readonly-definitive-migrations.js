const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const API = path.join(__dirname, '..');
const REPO_MIGRATIONS = fs
  .readdirSync(path.join(API, 'prisma', 'migrations'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const sql =
  'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;';

const identity = process.env.RAILWAY_SSH_IDENTITY || 'C:\\Users\\User\\.ssh\\id_ed25519_railway';
const mig = spawnSync(
  'railway',
  [
    'ssh',
    '-s',
    'after-db-definitive',
    '-i',
    identity,
    '--',
    'psql',
    '-U',
    'postgres',
    '-d',
    'railway',
    '-t',
    '-A',
  ],
  {
    cwd: API,
    input: sql,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 10 * 1024 * 1024,
    timeout: 600000,
  },
);

const live = (mig.stdout || '')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter(Boolean);
const pending = REPO_MIGRATIONS.filter((m) => !live.includes(m));
const unexpected = live.filter((m) => !REPO_MIGRATIONS.includes(m));

console.log(
  JSON.stringify(
    {
      status: mig.status,
      stderr: (mig.stderr || '').trim().slice(0, 500),
      live_count: live.length,
      repo_count: REPO_MIGRATIONS.length,
      pending,
      unexpected_in_db: unexpected,
      live_tail: live.slice(-8),
      pending_is_exactly: pending,
    },
    null,
    2,
  ),
);

if (mig.status !== 0) process.exit(mig.status ?? 1);