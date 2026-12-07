const { createAppStoreConnectJwt } = require('../src/admin/store-metrics/app-store-connect-jwt');
const {
  createAppStoreReviewConnectJwt,
} = require('../src/app-store-reviews/app-store-review-connect-jwt');

const API = 'https://api.appstoreconnect.apple.com/v1';

async function get(url, jwt) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${jwt}`, Accept: 'application/json' },
  });
  let json = {};
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  return {
    url,
    http_status: res.status,
    ok: res.ok,
    errors: (json.errors ?? []).slice(0, 2).map((e) => ({
      code: e.code,
      title: e.title,
    })),
    data_count: Array.isArray(json.data) ? json.data.length : null,
  };
}

(async () => {
  const appId = process.env.APPLE_APP_APPLE_ID?.trim() ?? '';
  const metricsJwt = createAppStoreConnectJwt();
  const reviewJwt = createAppStoreReviewConnectJwt();
  const endpoints = [
    `${API}/apps/${appId}`,
    `${API}/apps/${appId}/analyticsReportRequests?limit=5`,
    `${API}/apps/${appId}/customerReviews?limit=1`,
  ];

  const out = {
    app_id: appId,
    probes: [],
  };

  for (const url of endpoints) {
    out.probes.push({
      jwt: 'metrics',
      ...(await get(url, metricsJwt)),
    });
    if (reviewJwt && reviewJwt !== metricsJwt) {
      out.probes.push({
        jwt: 'reviews',
        ...(await get(url, reviewJwt)),
      });
    }
  }

  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});