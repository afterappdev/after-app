/**
 * Operação E — prisma migrate deploy SOMENTE após E_AUTHORIZED=yes.
 * Validates DATABASE_URL targets after-db-definitive (postgres-d4a), then
 * uses Railway SSH tunnel for local Prisma (internal host unreachable off-network).
 */
const { spawnSync, spawn } = require('child_process');
const path = require('path');
const { assertDefinitiveRestoreTarget, EXPECTED_DEFINITIVE_DB } = require('./cutover/lib/assert-definitive-db-host');

const API_ROOT = path.join(__dirname, '..');
const TUNNEL_PORT = Number(process.env.E_TUNNEL_PORT || process.env.F_TUNNEL_PORT || 55446);
const TUNNEL_SERVICE = EXPECTED_DEFINITIVE_DB.serviceName;

function railwayVars(service) {
  const r = spawnSync('npx', ['@railway/cli', 'variables', '--service', service, '--json'], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: true,
  });
  const i = (r.stdout || '').indexOf('{');
  if (i < 0) throw new Error('variables fetch failed');
  return JSON.parse(r.stdout.slice(i));
}

function resolveDefinitiveDatabaseUrl() {
  const vars = railwayVars(EXPECTED_DEFINITIVE_DB.serviceName);
  if (!vars.DATABASE_URL) throw new Error('DATABASE_URL ausente no serviço definitivo');
  const fromEnv = process.env.DATABASE_URL?.trim();
  if (fromEnv) {
    try {
      assertDefinitiveRestoreTarget({
        serviceName: EXPECTED_DEFINITIVE_DB.serviceName,
        serviceId: EXPECTED_DEFINITIVE_DB.serviceId,
        databaseUrl: fromEnv,
        label: 'migrate_E_env',
      });
      return fromEnv;
    } catch {
      /* ignore local / wrong-host DATABASE_URL in shell */
    }
  }
  return vars.DATABASE_URL;
}

function toTunnelUrl(remoteUrl, localPort) {
  const normalized = remoteUrl.trim().replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://');
  const u = new URL(normalized);
  const user = decodeURIComponent(u.username || 'postgres');
  const pass = decodeURIComponent(u.password || '');
  const db = u.pathname.replace(/^\//, '').split('?')[0] || 'railway';
  const qs = u.search ? u.search : '';
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@127.0.0.1:${localPort}/${db}${qs}`;
}

function openTunnel() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'npx',
      ['@railway/cli', 'connect', TUNNEL_SERVICE, '--tunnel-only', '--port', String(TUNNEL_PORT)],
      { cwd: API_ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let buf = '';
    let settled = false;
    const isReady = () =>
      buf.includes('PostgreSQL tunnel open') ||
      buf.includes('tunnel open') ||
      buf.includes(`Port:     ${TUNNEL_PORT}`);
    const maybeReady = () => {
      if (!settled && isReady()) {
        settled = true;
        resolve(child);
      }
    };
    child.stdout.on('data', (c) => {
      buf += c;
      maybeReady();
    });
    child.stderr.on('data', (c) => {
      buf += c;
      maybeReady();
    });
    child.on('error', (err) => {
      if (!settled) reject(err);
    });
    child.on('exit', (code) => {
      if (!settled) {
        reject(new Error(`tunnel exit ${code} before ready`));
      }
    });
    setTimeout(() => {
      if (!settled) reject(new Error('tunnel timeout'));
    }, 120000);
  });
}

async function main() {
  if (process.env.E_AUTHORIZED !== 'yes') {
    throw new Error('Defina E_AUTHORIZED=yes para Operação E');
  }

  const remoteUrl = resolveDefinitiveDatabaseUrl();
  assertDefinitiveRestoreTarget({
    serviceName: EXPECTED_DEFINITIVE_DB.serviceName,
    serviceId: EXPECTED_DEFINITIVE_DB.serviceId,
    databaseUrl: remoteUrl,
    label: 'migrate_E',
  });

  console.log(
    JSON.stringify({
      step: 'migrate_e_start',
      remote_host: EXPECTED_DEFINITIVE_DB.allowedHost,
      tunnel: `127.0.0.1:${TUNNEL_PORT}`,
      service: EXPECTED_DEFINITIVE_DB.serviceName,
    }),
  );

  let tunnelProc;
  try {
    tunnelProc = await openTunnel();
    process.env.DATABASE_URL = toTunnelUrl(remoteUrl, TUNNEL_PORT);

    const migrate = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: API_ROOT,
      env: { ...process.env },
      encoding: 'utf8',
      shell: true,
      maxBuffer: 20 * 1024 * 1024,
    });

    console.log(
      JSON.stringify({
        step: migrate.status === 0 ? 'migrate_e_ok' : 'migrate_e_failed',
        exit: migrate.status,
        tail_stdout: (migrate.stdout || '').split(/\r?\n/).slice(-25).join('\n'),
        tail_stderr: (migrate.stderr || '').split(/\r?\n/).slice(-15).join('\n'),
      }),
    );
    if (migrate.status !== 0) process.exit(migrate.status);
    process.exit(0);
  } finally {
    if (tunnelProc && !tunnelProc.killed) {
      try {
        tunnelProc.kill();
      } catch {
        /* ignore */
      }
    }
  }
}

main().catch((e) => {
  console.log(JSON.stringify({ step: 'migrate_e_failed', message: e.message }));
  process.exit(1);
});
