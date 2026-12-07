const fs = require('fs');
const path = require('path');
const https = require('https');

const OUT = path.join(__dirname, 'cloudflare-artifact-20261023');
const ORIGIN = 'https://app-after.com.br';

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(get(new URL(res.headers.location, url).href));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`${url} -> ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

async function downloadPath(rel) {
  const url = `${ORIGIN}/${rel.split('/').map(encodeURIComponent).join('/').replace(/%2F/g, '/')}`;
  const buf = await get(`${ORIGIN}/${rel}`);
  const dest = path.join(OUT, ...rel.split('/'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  return rel;
}

async function main() {
  const manifest = JSON.parse((await get(`${ORIGIN}/assets/AssetManifest.bin.json`)).toString());
  const keys = Object.keys(manifest);
  const ok = [];
  const fail = [];
  for (const k of keys) {
    try {
      ok.push(await downloadPath(`assets/${k}`));
    } catch (e) {
      fail.push({ path: `assets/${k}`, error: e.message });
    }
  }
  const extra = [
    'assets/FontManifest.json',
    'assets/NOTICES',
    'icons/Icon-192.png',
    'icons/Icon-512.png',
    'icons/Icon-maskable-192.png',
    'icons/Icon-maskable-512.png',
    'canvaskit/canvaskit.js',
    'canvaskit/canvaskit.wasm',
    'canvaskit/chromium/canvaskit.js',
    'canvaskit/chromium/canvaskit.wasm',
  ];
  for (const p of extra) {
    try {
      ok.push(await downloadPath(p));
    } catch (e) {
      fail.push({ path: p, error: e.message });
    }
  }
  const baixarHtml = (await get(`${ORIGIN}/baixar/index.html`)).toString();
  fs.mkdirSync(path.join(OUT, 'baixar'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'baixar', 'index.html'), baixarHtml);
  const refs = [...baixarHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (ref.startsWith('http')) continue;
    const rel = ref.startsWith('/') ? ref.slice(1) : `baixar/${ref}`;
    try {
      ok.push(await downloadPath(rel));
    } catch (e) {
      fail.push({ path: rel, error: e.message });
    }
  }
  const summary = { ok: ok.length, fail: fail.length, failures: fail.slice(0, 20) };
  fs.writeFileSync(path.join(OUT, 'expand-mirror-summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (fail.length > 0) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
