const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const API = path.join(__dirname, '..');
const MIGRATIONS_DIR = path.join(API, 'prisma', 'migrations');

const mig = spawnSync(
  'npx',
  ['@railway/cli', 'ssh', '--service', 'after-db-definitive', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'],
  {
    cwd: API,
    input: `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;`,
    encoding: 'utf8',
    shell: true,
  },
);
const live = (mig.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const repo = fs.readdirSync(MIGRATIONS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const prod = spawnSync(
  'npx',
  ['@railway/cli', 'ssh', '--service', 'Postgres', '--', 'psql', '-U', 'postgres', '-d', 'railway', '-t', '-A'],
  {
    cwd: API,
    input: `SELECT COUNT(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;`,
    encoding: 'utf8',
    shell: true,
  },
);
console.log(
  JSON.stringify({
    definitive_migration_count: live.length,
    repo_count: repo.length,
    lists_equal: live.length === repo.length && live.every((m, i) => m === repo[i]),
    live_sorted_by_name: live,
    repo_sorted: repo,
    prod_migration_count: (prod.stdout || '').trim(),
    prod_ssh_status: prod.status,
  }),
);
