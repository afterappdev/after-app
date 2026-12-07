const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const API = path.join(__dirname, '..');
const sqlPath = path.join(__dirname, 'vip-push-prod-audit.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

const identity =
  process.env.RAILWAY_SSH_IDENTITY ||
  'C:\\Users\\User\\.ssh\\id_ed25519_railway';

const r = spawnSync(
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

const line = (r.stdout || '')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .find((l) => l.startsWith('{'));

if (r.status !== 0 || !line) {
  process.stderr.write(
    JSON.stringify(
      {
        ok: false,
        status: r.status,
        error: r.error?.message,
        stderr: (r.stderr || '').slice(0, 800),
        stdout_tail: (r.stdout || '').slice(-400),
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

try {
  const payload = JSON.parse(line);
  process.stdout.write(JSON.stringify({ ok: true, ...payload }, null, 2));
} catch (e) {
  process.stderr.write(JSON.stringify({ ok: false, parseError: e.message }, null, 2));
  process.exit(1);
}