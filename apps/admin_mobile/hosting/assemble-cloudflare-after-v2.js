const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, 'cloudflare-upload-after-v2');
const MOBILE = path.join(__dirname, '../../mobile/build/web');
const ADMIN = path.join(__dirname, '../build/web');
const BAIXAR_SRC = path.join(__dirname, 'cloudflare-upload-final/baixar');
const LEGACY_PUBLIC_HASH =
  '8c94ee0c4f68313405884880da32d79a0b29d6b927256a3973f769bca00719c6';

const REDIRECTS = `/admin /admin/ 301
/baixar /baixar/ 301
`;

const SENSITIVE = /(\.env$|\.pem$|secret|password|credential|private_key|service_account|\.keystore$)/i;

function rmrf(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) rmrf(p);
    else fs.unlinkSync(p);
  }
  fs.rmdirSync(dir);
}

function copyDir(src, dest, { skipNames = new Set() } = {}) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipNames.has(ent.name)) continue;
    const from = path.join(src, ent.name);
    const to = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDir(from, to, { skipNames });
    else fs.copyFileSync(from, to);
  }
}

function walkFiles(dir, base = dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function main() {
  if (!fs.existsSync(MOBILE)) throw new Error('missing mobile build: ' + MOBILE);
  if (!fs.existsSync(ADMIN)) throw new Error('missing admin build: ' + ADMIN);
  if (!fs.existsSync(BAIXAR_SRC)) throw new Error('missing baixar source: ' + BAIXAR_SRC);

  if (fs.existsSync(ROOT)) rmrf(ROOT);
  fs.mkdirSync(ROOT, { recursive: true });

  copyDir(MOBILE, ROOT);
  copyDir(ADMIN, path.join(ROOT, 'admin'));
  copyDir(BAIXAR_SRC, path.join(ROOT, 'baixar'));
  fs.writeFileSync(path.join(ROOT, '_redirects'), REDIRECTS, 'utf8');

  console.log(JSON.stringify({ assembled: ROOT }, null, 2));
}

main();
