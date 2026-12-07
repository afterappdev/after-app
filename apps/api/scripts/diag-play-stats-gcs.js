/**
 * Read-only Play stats GCS diagnostic (Railway prod env).
 * Prints no tokens or private keys.
 */
const {
  googleAccessToken,
  readGooglePlayServiceAccount,
} = require('../src/admin/store-metrics/google-service-account');

const GCS_SCOPE = 'https://www.googleapis.com/auth/devstorage.read_only';

function pickError(json) {
  const err = json?.error;
  return {
    message: err?.message ?? null,
    reasons: (err?.errors ?? []).map((e) => e.reason).filter(Boolean),
  };
}

async function gcsJson(url, token) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ...pickError(body), bodyKeys: Object.keys(body) };
}

async function gcsMediaHead(url, token) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* CSV success */
  }
  const err = pickError(json);
  return {
    status: res.status,
    message: err.message,
    reasons: err.reasons,
    contentType: res.headers.get('content-type'),
    bytes: res.ok ? text.length : 0,
    csvPreview: res.ok ? text.split(/\r?\n/).slice(0, 2).join(' | ') : null,
  };
}

function buildListUrl(bucket, prefix) {
  return (
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
    `/o?prefix=${encodeURIComponent(prefix)}&fields=items(name,updated)`
  );
}

function buildMediaUrl(bucket, objectName) {
  return (
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
    `/o/${encodeURIComponent(objectName)}?alt=media`
  );
}

async function main() {
  const sa = readGooglePlayServiceAccount();
  const bucket = process.env.GOOGLE_PLAY_STATS_BUCKET?.trim() ?? '';
  const packageName =
    process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() ?? 'com.r2p.after.after_app';
  const prefix = `stats/installs/installs_${packageName}_`;

  const token = await googleAccessToken([GCS_SCOPE]);

  const report = {
    runtime: {
      client_email: sa?.client_email ?? null,
      service_account_json_present: Boolean(sa?.client_email && sa?.private_key),
      oauth_scope: GCS_SCOPE,
      GOOGLE_PLAY_STATS_BUCKET: bucket || null,
      GOOGLE_PLAY_PACKAGE_NAME: packageName,
      code_list_prefix: prefix,
    },
    token_obtained: Boolean(token),
    tests: [],
  };

  if (!token || !bucket) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const bucketMetaUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}`;
  report.tests.push({
    name: 'buckets.get',
    url_pattern: `.../v1/b/{bucket}`,
    ...(await gcsJson(bucketMetaUrl, token)),
  });

  const listUrl = buildListUrl(bucket, prefix);
  const listResult = await gcsJson(listUrl, token);
  report.tests.push({
    name: 'objects.list (same as fetchGooglePlayTotalInstalls)',
    url_pattern: `.../v1/b/{bucket}/o?prefix=${prefix}`,
    listUrl,
    ...(await (async () => {
      const res = await fetch(listUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      return {
        status: res.status,
        ...pickError(body),
        itemCount: (body.items ?? []).length,
        overviewCsv: (body.items ?? [])
          .filter((o) => o.name?.endsWith('_overview.csv'))
          .map((o) => ({ name: o.name, updated: o.updated })),
      };
    })()),
  });

  // Paths Play Console typically exports (monthly overview).
  const candidateObjects = [
    `${prefix}overview.csv`,
    ...['202511', '202510', '202509', '202611', '202610'].map(
      (ym) => `${prefix}${ym}_overview.csv`,
    ),
  ];
  if (listResult.itemCount > 0) {
    // if list ever works, first overview from list would be code path
  }

  for (const objectName of candidateObjects) {
    const mediaUrl = buildMediaUrl(bucket, objectName);
    const media = await gcsMediaHead(mediaUrl, token);
    report.tests.push({
      name: 'objects.get media',
      objectName,
      code_media_url_same_as_test: true,
      code_build: `encodeURIComponent("${objectName}") in .../o/{object}?alt=media`,
      mediaUrl,
      ...media,
    });
    if (media.status === 200) break;
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ fatal: String(e) }));
  process.exit(1);
});
