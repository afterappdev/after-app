const { googleAccessToken } = require('../src/admin/store-metrics/google-service-account');
const { decodeCsvBytes } = require('../src/admin/store-metrics/google-play-install-stats');

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      quoted = !quoted;
      continue;
    }
    if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

async function readOverview(token, bucket, packageName, ym) {
  const obj = `stats/installs/installs_${packageName}_${ym}_overview.csv`;
  const url =
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
    `/o/${encodeURIComponent(obj)}?alt=media`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const csv = decodeCsvBytes(await res.arrayBuffer());
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const totalIdx = headers.findIndex((h) => h === 'total user installs');
  const dailyIdx = headers.findIndex((h) => h === 'daily user installs');
  const lastLine = lines[lines.length - 1];
  const cols = splitCsvLine(lastLine);
  const date = cols[0]?.trim();
  return {
    ym,
    date,
    totalUserInstalls: totalIdx >= 0 ? cols[totalIdx] : null,
    dailyUserInstalls: dailyIdx >= 0 ? cols[dailyIdx] : null,
    lastLine,
  };
}

(async () => {
  const token = await googleAccessToken([
    'https://www.googleapis.com/auth/devstorage.read_only',
  ]);
  const bucket = process.env.GOOGLE_PLAY_STATS_BUCKET?.trim();
  const packageName =
    process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() ?? 'com.r2p.after.after_app';
  const out = [];
  for (const ym of ['202609', '202610', '202611']) {
    const row = await readOverview(token, bucket, packageName, ym);
    if (row) out.push(row);
  }
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});