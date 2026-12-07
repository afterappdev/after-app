const { googleAccessToken } = require('../src/admin/store-metrics/google-service-account');
const {
  decodeCsvBytes,
  ingestDailyUserInstalls,
} = require('../src/admin/store-metrics/google-play-install-stats');

(async () => {
  const token = await googleAccessToken([
    'https://www.googleapis.com/auth/devstorage.read_only',
  ]);
  const bucket = process.env.GOOGLE_PLAY_STATS_BUCKET?.trim();
  const packageName =
    process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() ?? 'com.r2p.after.after_app';
  const obj = `stats/installs/installs_${packageName}_202611_overview.csv`;
  const url =
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
    `/o/${encodeURIComponent(obj)}?alt=media`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const csv = decodeCsvBytes(await res.arrayBuffer());
  const map = new Map();
  ingestDailyUserInstalls(csv, map);
  const dates = [...map.keys()].sort();
  const tail = dates.slice(-10).map((d) => ({ date: d, daily: map.get(d) }));
  console.log(JSON.stringify({ rowCount: dates.length, tail, last: dates.at(-1) }, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});