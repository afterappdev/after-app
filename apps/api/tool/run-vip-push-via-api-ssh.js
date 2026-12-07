const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const API = path.join(__dirname, '..');
const sql = fs.readFileSync(path.join(__dirname, 'vip-push-prod-audit.sql'), 'utf8');
const identity =
  process.env.RAILWAY_SSH_IDENTITY ||
  'C:\\Users\\User\\.ssh\\id_ed25519_railway';

const r = spawnSync(
  'railway',
  [
    'ssh',
    '-s',
    'after-api-definitive',
    '-i',
    identity,
    '--',
    'sh',
    '-lc',
    'psql "$DATABASE_URL" -t -A',
  ],
  {
    cwd: API,
    input: sql,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 10 * 1024 * 1024,
    timeout: 180000,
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
        stderr: (r.stderr || '').slice(0, 1200),
        stdout_tail: (r.stdout || '').slice(-600),
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

const payload = JSON.parse(line);
process.stdout.write(JSON.stringify({ ok: true, ...payload }, null, 2));