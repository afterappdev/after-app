/**
 * Garante analyticsReportRequest ONGOING no App Store Connect (só cria se faltar).
 * Uso local — não mexe no Railway. Não imprime .p8 nem JWT.
 *
 * node -r ts-node/register/transpile-only scripts/asc-ensure-ongoing-analytics.js \
 *   --issuer <APP_STORE_CONNECT_ISSUER_ID> \
 *   --key-id <APP_STORE_CONNECT_KEY_ID> \
 *   --p8 <caminho-arquivo.p8> \
 *   [--app-id 6812746791]
 */
const { existsSync, readFileSync } = require('fs');
const { resolve } = require('path');

const API = 'https://api.appstoreconnect.apple.com/v1';
const DEFAULT_APP_ID = '6812746791';

function parseArgs(argv) {
  const out = { appId: DEFAULT_APP_ID };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--issuer' && argv[i + 1]) {
      out.issuer = argv[++i].trim();
    } else if (a === '--key-id' && argv[i + 1]) {
      out.keyId = argv[++i].trim();
    } else if (a === '--p8' && argv[i + 1]) {
      out.p8Path = resolve(argv[++i]);
    } else if (a === '--app-id' && argv[i + 1]) {
      out.appId = argv[++i].trim();
    } else if (a === '--help' || a === '-h') {
      out.help = true;
    }
  }
  return out;
}

function pickAppleErrors(body) {
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  return errors.map((e) => ({
    status: e.status ?? null,
    code: e.code ?? null,
    title: e.title ?? null,
    detail: e.detail ?? null,
  }));
}

async function ascJson(method, url, jwt, body) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return {
    http_status: res.status,
    apple_errors: pickAppleErrors(json),
    body: res.ok ? json : null,
  };
}

function loadJwtFromCli(args) {
  if (!args.issuer || !args.keyId || !args.p8Path) return null;
  if (!existsSync(args.p8Path)) return null;
  const privateKey = readFileSync(args.p8Path, 'utf8');
  process.env.APP_STORE_CONNECT_ISSUER_ID = args.issuer;
  process.env.APP_STORE_CONNECT_KEY_ID = args.keyId;
  process.env.APP_STORE_CONNECT_PRIVATE_KEY = privateKey;
  const jwtPath = require.resolve('../src/admin/store-metrics/app-store-connect-jwt');
  delete require.cache[jwtPath];
  const { createAppStoreConnectJwt } = require(jwtPath);
  return createAppStoreConnectJwt();
}

async function listOngoing(appId, jwt) {
  const url = `${API}/apps/${appId}/analyticsReportRequests?limit=20`;
  const list = await ascJson('GET', url, jwt);
  const rows = list.body?.data ?? [];
  const ongoing = rows.find((r) => r.attributes?.accessType === 'ONGOING');
  return {
    list,
    ongoingId: ongoing?.id ?? null,
    requestCount: rows.length,
  };
}

(async () => {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(
      [
        'Uso:',
        '  node -r ts-node/register/transpile-only scripts/asc-ensure-ongoing-analytics.js',
        '    --issuer <uuid> --key-id <key id> --p8 <arquivo.p8> [--app-id <apple id>]',
      ].join('\n'),
    );
    process.exit(0);
  }

  const report = {
    app_id: args.appId,
    jwt: 'unavailable',
    action: null,
    get_before: null,
    post_create: null,
    get_after: null,
  };

  const jwt = loadJwtFromCli(args);
  if (!jwt) {
    report.error =
      'issuer, key-id e --p8 válidos são obrigatórios (arquivo .p8 deve existir).';
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }
  report.jwt = 'ok';

  const before = await listOngoing(args.appId, jwt);
  report.get_before = {
    http_status: before.list.http_status,
    apple_errors: before.list.apple_errors,
    request_count: before.requestCount,
    ongoing_request_id: before.ongoingId ? '[present]' : null,
    has_active_ongoing_request: Boolean(before.ongoingId),
  };

  if (before.list.http_status !== 200) {
    report.action = 'aborted_list_failed';
    console.log(JSON.stringify(report, null, 2));
    process.exit(2);
  }

  if (before.ongoingId) {
    report.action = 'skipped_already_active';
    report.get_after = report.get_before;
    console.log(JSON.stringify(report, null, 2));
    process.exit(0);
  }

  report.action = 'creating_ongoing';
  const post = await ascJson('POST', `${API}/analyticsReportRequests`, jwt, {
    data: {
      type: 'analyticsReportRequests',
      attributes: { accessType: 'ONGOING' },
      relationships: {
        app: { data: { type: 'apps', id: args.appId } },
      },
    },
  });
  report.post_create = {
    http_status: post.http_status,
    apple_errors: post.apple_errors,
    created_request_id:
      post.body?.data?.id ? '[present]' : null,
  };

  const after = await listOngoing(args.appId, jwt);
  report.get_after = {
    http_status: after.list.http_status,
    apple_errors: after.list.apple_errors,
    request_count: after.requestCount,
    ongoing_request_id: after.ongoingId ? '[present]' : null,
    has_active_ongoing_request: Boolean(after.ongoingId),
  };

  console.log(JSON.stringify(report, null, 2));
  process.exit(after.ongoingId ? 0 : 3);
})().catch((e) => {
  console.error(JSON.stringify({ fatal: String(e) }));
  process.exit(1);
});