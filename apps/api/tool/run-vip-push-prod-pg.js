const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const API = path.join(__dirname, '..');
const sql = fs.readFileSync(path.join(__dirname, 'vip-push-prod-audit.sql'), 'utf8');

function railwayJson(args) {
  const r = spawnSync('railway', args, {
    cwd: API,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 5 * 1024 * 1024,
    timeout: 60000,
  });
  if (r.status !== 0) {
    throw new Error(`railway failed: ${(r.stderr || r.stdout || '').slice(0, 300)}`);
  }
  const start = r.stdout.indexOf('{');
  if (start < 0) throw new Error('railway json missing');
  return JSON.parse(r.stdout.slice(start));
}

function pickDatabaseUrl(vars) {
  const candidates = [
    'DATABASE_PUBLIC_URL',
    'DATABASE_URL',
    'POSTGRES_URL',
  ];
  for (const key of candidates) {
    const value = vars[key];
    if (typeof value === 'string' && value.trim()) {
      const host = new URL(value.replace(/^postgresql:\/\//, 'http://')).hostname;
      if (host === 'localhost' || host.endsWith('.railway.internal')) continue;
      return value;
    }
  }
  for (const key of candidates) {
    const value = vars[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

async function main() {
  const vars = railwayJson(['variables', '--service', 'after-db-definitive', '--json']);
  const databaseUrl = pickDatabaseUrl(vars);
  if (!databaseUrl) throw new Error('no database url from railway variables');

  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes('sslmode=require') ? undefined : { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
    statement_timeout: 60000,
    query_timeout: 60000,
  });

  await client.connect();
  try {
    const res = await client.query(sql);
    const row = res.rows.find((r) => r.payload) || res.rows[0];
    const payload = row?.payload ?? row;
    process.stdout.write(JSON.stringify({ ok: true, source: 'postgres_public', ...payload }, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  process.stderr.write(JSON.stringify({ ok: false, error: e.message }, null, 2));
  process.exit(1);
});