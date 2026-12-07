/** Refuses remote hosts unless explicitly allowed (never for destructive ops). */

const REFUSED_HOST_MARKERS = [
  'railway',
  'rlwy.net',
  'rlwy',
  'amazonaws.com',
  'neon.tech',
  'supabase.co',
  'render.com',
  'postgres.railway.internal',
  'postgres-cdw.railway.internal',
];

function parseHost(urlRaw) {
  const url = urlRaw.trim();
  const normalized = url.replace(/^postgresql:\/\//, 'http://').replace(/^postgres:\/\//, 'http://');
  const u = new URL(normalized);
  return { host: u.hostname.toLowerCase(), port: u.port || '5432', database: u.pathname.replace(/^\//, '').split('?')[0] };
}

function assertLoopback(urlRaw, { label = 'DATABASE_URL' } = {}) {
  const { host, port, database } = parseHost(urlRaw);
  const loopback = host === '127.0.0.1' || host === 'localhost';
  if (!loopback) {
    throw new Error(`${label} deve ser loopback (127.0.0.1 ou localhost); recebido host=${host}`);
  }
  for (const marker of REFUSED_HOST_MARKERS) {
    if (urlRaw.toLowerCase().includes(marker)) {
      throw new Error(`${label} recusado: marcador remoto "${marker}"`);
    }
  }
  return { host, port, database };
}

function assertPreflightAuthorized() {
  if (process.env.CUTOVER_PREFLIGHT !== 'authorized') {
    throw new Error('Defina CUTOVER_PREFLIGHT=authorized para executar preflight');
  }
}

module.exports = { assertLoopback, assertPreflightAuthorized, REFUSED_HOST_MARKERS, parseHost };
