/** Mirror live app-after.com.br static root into sibling artifact folder (no /admin). */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ORIGIN = 'https://app-after.com.br';
const OUT = path.join(__dirname, 'cloudflare-artifact-20261023');

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'after-artifact-mirror/1' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const next = new URL(res.headers.location, url).href;
          res.resume();
          return resolve(fetchBuffer(next));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`${url} -> ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

async function fetchText(url) {
  return (await fetchBuffer(url)).toString('utf8');
}

function extractResourceKeys(sw) {
  const keys = new Set();
  const re = /"([^"]+)":\s*"/g;
  let m;
  while ((m = re.exec(sw))) keys.add(m[1]);
  return [...keys];
}

async function downloadTo(urlPath) {
  const url = `${ORIGIN}/${urlPath.replace(/^\//, '')}`;
  const dest = path.join(OUT, urlPath.replace(/^\//, '').split('/').join(path.sep));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const buf = await fetchBuffer(url);
  fs.writeFileSync(dest, buf);
  return { path: urlPath, bytes: buf.length };
}

async function mirrorBaixar() {
  const html = await fetchText(`${ORIGIN}/baixar/index.html`);
  fs.mkdirSync(path.join(OUT, 'baixar'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'baixar', 'index.html'), html);
  const assetRe = /(?:src|href)="(\/baixar\/[^"]+)"/g;
  const extras = new Set();
  let m;
  while ((m = assetRe.exec(html))) extras.add(m[1].replace(/^\//, ''));
  const results = [];
  for (const p of extras) results.push(await downloadTo(p));
  return results;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const manifest = { origin: ORIGIN, mirrored_at: new Date().toISOString(), files: [] };

  const sw = await fetchText(`${ORIGIN}/flutter_service_worker.js`);
  const keys = extractResourceKeys(sw);
  manifest.service_worker_keys = keys.length;

  const rootExtras = [
    'index.html',
    'flutter_bootstrap.js',
    'flutter.js',
    'main.dart.js',
    'manifest.json',
    'favicon.png',
    'version.json',
    'flutter_service_worker.js',
  ];
  const all = new Set([...rootExtras, ...keys]);

  for (const p of all) {
    if (!p || p.includes('..')) continue;
    try {
      manifest.files.push(await downloadTo(p));
    } catch (e) {
      manifest.errors = manifest.errors || [];
      manifest.errors.push({ path: p, error: e.message });
    }
  }

  manifest.baixar = await mirrorBaixar();

  const mainPath = path.join(OUT, 'main.dart.js');
  if (fs.existsSync(mainPath)) {
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256').update(fs.readFileSync(mainPath)).digest('hex');
    manifest.main_dart_js = { bytes: fs.statSync(mainPath).size, sha256: hash };
    manifest.production_reference_sha256 = '8c94ee0c4f68313405884880da32d79a0b29d6b927256a3973f769bca00719c6';
    manifest.public_matches_live = hash === manifest.production_reference_sha256;
  }

  fs.writeFileSync(path.join(OUT, 'mirror-manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify({ out: OUT, public_matches_live: manifest.public_matches_live, file_count: manifest.files.length }, null, 2));
  if (!manifest.public_matches_live) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
