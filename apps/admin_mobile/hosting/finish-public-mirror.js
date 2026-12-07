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

function urlCandidates(rel) {
  if (rel.startsWith('assets/assets/') || rel.startsWith('assets/packages/')) {
    return [rel];
  }
  if (rel.startsWith('assets/')) return [`assets/assets/${rel.slice('assets/'.length)}`, rel];
  if (rel.startsWith('packages/') || rel.startsWith('fonts/')) return [`assets/${rel}`];
  return [rel];
}

async function downloadRel(rel) {
  let lastErr;
  for (const candidate of urlCandidates(rel)) {
    try {
      const buf = await get(`${ORIGIN}/${candidate}`);
      const dest = path.join(OUT, ...candidate.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      return candidate;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function main() {
  const js = (await get(`${ORIGIN}/main.dart.js`)).toString();
  const fromJs = new Set();
  for (const m of js.matchAll(/assets\/[A-Za-z0-9_./-]+/g)) fromJs.add(m[0]);

  const fontManifest = JSON.parse((await get(`${ORIGIN}/assets/FontManifest.json`)).toString());
  for (const entry of fontManifest) {
    for (const f of entry.fonts || []) {
      if (f.asset) fromJs.add(f.asset);
    }
  }

  const staticExtra = [
    'assets/FontManifest.json',
    'assets/NOTICES',
    'assets/AssetManifest.bin.json',
    'assets/AssetManifest.bin',
    'icons/Icon-192.png',
    'icons/Icon-512.png',
    'icons/Icon-maskable-192.png',
    'icons/Icon-maskable-512.png',
  ];
  staticExtra.forEach((p) => fromJs.add(p));

  const canvaskit = [
    'canvaskit/canvaskit.js',
    'canvaskit/canvaskit.wasm',
    'canvaskit/canvaskit.js.symbols',
    'canvaskit/chromium/canvaskit.js',
    'canvaskit/chromium/canvaskit.wasm',
    'canvaskit/chromium/canvaskit.js.symbols',
    'canvaskit/skwasm.js',
    'canvaskit/skwasm.wasm',
    'canvaskit/skwasm.js.symbols',
    'canvaskit/skwasm_heavy.js',
    'canvaskit/skwasm_heavy.wasm',
    'canvaskit/skwasm_heavy.js.symbols',
  ];
  canvaskit.forEach((p) => fromJs.add(p));

  const ok = [];
  const fail = [];
  for (const rel of [...fromJs].sort()) {
    try {
      await downloadRel(rel);
      ok.push(rel);
    } catch (e) {
      fail.push({ rel, error: e.message });
    }
  }

  const baixarHtml = (await get(`${ORIGIN}/baixar/index.html`)).toString();
  fs.mkdirSync(path.join(OUT, 'baixar'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'baixar', 'index.html'), baixarHtml);
  for (const m of baixarHtml.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const ref = m[1];
    if (ref.startsWith('http') || ref === '/' || ref.endsWith('/')) continue;
    const rel = ref.startsWith('/') ? ref.slice(1) : `baixar/${ref}`;
    try {
      await downloadRel(rel);
      ok.push(rel);
    } catch (e) {
      fail.push({ rel, error: e.message });
    }
  }

  const summary = {
    downloaded: ok.length,
    failed: fail.length,
    failures: fail.slice(0, 30),
  };
  fs.writeFileSync(path.join(OUT, 'finish-public-mirror-summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (fail.length > 0) process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
