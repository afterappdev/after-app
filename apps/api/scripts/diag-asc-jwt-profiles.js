/**
 * Testa qual par issuer/key/private gera JWT aceito na ASC (sem imprimir segredos).
 */
const { createPrivateKey, sign: cryptoSign } = require('crypto');
const { normalizeApplePrivateKey } = require('../src/auth/apple-web.util');

const API = 'https://api.appstoreconnect.apple.com/v1';

function jwtFor({ issuerId, keyId, privateKeyPem }) {
  const privateKey = normalizeApplePrivateKey(privateKeyPem);
  if (!issuerId || !keyId || !privateKey) return null;
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: issuerId,
      iat: now,
      exp: now + 1200,
      aud: 'appstoreconnect-v1',
    }),
  ).toString('base64url');
  const unsigned = `${header}.${claim}`;
  try {
    const key = createPrivateKey(privateKey);
    const signature = cryptoSign('sha256', Buffer.from(unsigned), {
      key,
      dsaEncoding: 'ieee-p1363',
    });
    return `${unsigned}.${signature.toString('base64url')}`;
  } catch {
    return null;
  }
}

async function probe(label, jwt, appId) {
  if (!jwt) return { label, jwt: 'unavailable' };
  const url = `${API}/apps/${appId}/analyticsReportRequests?limit=5`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${jwt}`, Accept: 'application/json' },
  });
  let json = {};
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  const errors = (json.errors ?? []).map((e) => ({
    status: e.status,
    code: e.code,
    title: e.title,
  }));
  return {
    label,
    http_status: res.status,
    ok: res.ok,
    request_count: json.data?.length ?? 0,
    errors,
  };
}

(async () => {
  const issuer = process.env.APP_STORE_CONNECT_ISSUER_ID?.trim() ?? '';
  const appId = process.env.APPLE_APP_APPLE_ID?.trim() ?? '';
  const profiles = [
    {
      label: 'metrics_vars',
      issuerId: issuer,
      keyId: process.env.APP_STORE_CONNECT_KEY_ID?.trim(),
      privateKeyPem: process.env.APP_STORE_CONNECT_PRIVATE_KEY,
    },
    {
      label: 'apple_iap_vars',
      issuerId: issuer,
      keyId: process.env.APPLE_KEY_ID?.trim(),
      privateKeyPem: process.env.APPLE_PRIVATE_KEY,
    },
    {
      label: 'cross_metrics_key_apple_key',
      issuerId: issuer,
      keyId: process.env.APP_STORE_CONNECT_KEY_ID?.trim(),
      privateKeyPem: process.env.APPLE_PRIVATE_KEY,
    },
    {
      label: 'cross_apple_key_metrics_pem',
      issuerId: issuer,
      keyId: process.env.APPLE_KEY_ID?.trim(),
      privateKeyPem: process.env.APP_STORE_CONNECT_PRIVATE_KEY,
    },
    {
      label: 'team_id_as_issuer_apple_key',
      issuerId: process.env.APPLE_TEAM_ID?.trim(),
      keyId: process.env.APPLE_KEY_ID?.trim(),
      privateKeyPem: process.env.APPLE_PRIVATE_KEY,
    },
  ];

  const out = [];
  for (const p of profiles) {
    const jwt = jwtFor(p);
    out.push(await probe(p.label, jwt, appId));
  }
  console.log(JSON.stringify({ app_id: appId, issuer_set: Boolean(issuer), profiles: out }, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});