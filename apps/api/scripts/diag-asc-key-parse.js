const { createAppStoreConnectJwt } = require('../src/admin/store-metrics/app-store-connect-jwt');
const { createPrivateKey } = require('crypto');
const { normalizeApplePrivateKey } = require('../src/auth/apple-web.util');

function parseOk(pem) {
  try {
    createPrivateKey(normalizeApplePrivateKey(pem));
    return true;
  } catch {
    return false;
  }
}

const jwt = createAppStoreConnectJwt();
const head = jwt
  ? JSON.parse(Buffer.from(jwt.split('.')[0], 'base64url').toString())
  : null;

console.log(
  JSON.stringify(
    {
      metrics_pem_parses: parseOk(process.env.APP_STORE_CONNECT_PRIVATE_KEY),
      apple_pem_parses: parseOk(process.env.APPLE_PRIVATE_KEY),
      metrics_kid: head?.kid ?? null,
      metrics_key_id_env: process.env.APP_STORE_CONNECT_KEY_ID?.trim() ?? null,
      apple_key_id_env: process.env.APPLE_KEY_ID?.trim() ?? null,
      kid_matches_metrics_env:
        head?.kid === process.env.APP_STORE_CONNECT_KEY_ID?.trim(),
    },
    null,
    2,
  ),
);