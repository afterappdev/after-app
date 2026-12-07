const { googleAccessToken } = require('../src/admin/store-metrics/google-service-account');

const GCS_SCOPE = 'https://www.googleapis.com/auth/devstorage.read_only';

(async () => {
  const token = await googleAccessToken([GCS_SCOPE]);
  const bucket = process.env.GOOGLE_PLAY_STATS_BUCKET?.trim();
  const packageName =
    process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() ?? 'com.r2p.after.after_app';
  const prefix = `stats/installs/installs_${packageName}_`;
  const url =
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
    `/o?prefix=${encodeURIComponent(prefix)}&fields=items(name,updated)&maxResults=200`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await res.json();
  const items = (j.items ?? []).map((i) => ({
    name: i.name,
    updated: i.updated,
  }));
  console.log(JSON.stringify({ count: items.length, items }, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});