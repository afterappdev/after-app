const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, 'cloudflare-upload-after-v2');
const LEGACY_PUBLIC_HASH =
  '8c94ee0c4f68313405884880da32d79a0b29d6b927256a3973f769bca00719c6';

const ROOT_ESSENTIAL = [
  'index.html',
  'main.dart.js',
  'flutter_bootstrap.js',
  'flutter.js',
  'version.json',
  'manifest.json',
  'favicon.png',
  'flutter_service_worker.js',
  '_redirects',
];

const BAIXAR_ESSENTIAL = ['baixar/index.html'];

const ADMIN_ESSENTIAL = [
  'admin/index.html',
  'admin/main.dart.js',
  'admin/flutter_bootstrap.js',
  'admin/flutter.js',
  'admin/manifest.json',
  'admin/version.json',
];

const SENSITIVE = /(\.env$|\.pem$|secret|password|credential|private_key|service_account|\.keystore$)/i;

const PUBLIC_MARKERS = [
  'https://api.app-after.com.br',
  'Selecione sua faixa',
  'Documento fiscal',
  'Consultar ou atualizar',
];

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

function baseHrefFromHtml(html) {
  const m = html.match(/<base\s+href=["']([^"']+)["']/i);
  return m ? m[1] : '/';
}

function resolveRef(ref, baseHref) {
  const clean = ref.split('?')[0].split('#')[0];
  if (!clean || clean.startsWith('data:')) return null;
  if (clean.startsWith('http://') || clean.startsWith('https://')) return null;
  if (clean.startsWith('/')) {
    return clean.replace(/^\//, '').replace(/\/$/, '') === ''
      ? 'index.html'
      : clean.replace(/^\//, '');
  }
  const base = baseHref.endsWith('/') ? baseHref : `${baseHref}/`;
  const combined = new URL(clean, `https://example.com${base}`).pathname;
  return combined.replace(/^\//, '');
}

function main() {
  const report = {
    ok: true,
    ready: false,
    blockers: [],
    warnings: [],
    checks: {},
    stats: {},
  };

  if (!fs.existsSync(ROOT)) {
    report.ok = false;
    report.blockers.push('missing upload folder');
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }

  for (const rel of [...ROOT_ESSENTIAL, ...BAIXAR_ESSENTIAL, ...ADMIN_ESSENTIAL]) {
    const p = path.join(ROOT, ...rel.split('/'));
    if (!fs.existsSync(p)) {
      report.ok = false;
      report.blockers.push(`missing: ${rel}`);
    } else if (fs.statSync(p).size === 0) {
      report.ok = false;
      report.blockers.push(`zero_bytes: ${rel}`);
    }
  }

  const files = walkFiles(ROOT);
  report.stats.fileCount = files.length;
  let totalBytes = 0;
  const sensitiveHits = [];
  for (const rel of files) {
    const p = path.join(ROOT, rel);
    totalBytes += fs.statSync(p).size;
    if (SENSITIVE.test(rel)) sensitiveHits.push(rel);
  }
  report.stats.totalBytes = totalBytes;
  report.stats.totalMiB = Math.round((totalBytes / (1024 * 1024)) * 100) / 100;
  if (sensitiveHits.length) {
    report.ok = false;
    report.blockers.push(`sensitive_files: ${sensitiveHits.join(', ')}`);
  }

  const publicHash = sha256File(path.join(ROOT, 'main.dart.js'));
  report.checks.public_main_sha256 = publicHash;
  report.checks.public_not_legacy =
    publicHash.toLowerCase() !== LEGACY_PUBLIC_HASH.toLowerCase();
  if (!report.checks.public_not_legacy) {
    report.ok = false;
    report.blockers.push('public main.dart.js still matches legacy hash');
  }

  const publicJs = fs.readFileSync(path.join(ROOT, 'main.dart.js'), 'utf8');
  for (const marker of PUBLIC_MARKERS) {
    const key = `public_marker_${marker.replace(/[^a-z0-9]+/gi, '_')}`;
    report.checks[key] = publicJs.includes(marker);
    if (!report.checks[key]) {
      report.ok = false;
      report.blockers.push(`public bundle missing marker: ${marker}`);
    }
  }

  const adminIndex = fs.readFileSync(path.join(ROOT, 'admin/index.html'), 'utf8');
  report.checks.admin_base_href = adminIndex.includes('<base href="/admin/">');
  if (!report.checks.admin_base_href) {
    report.ok = false;
    report.blockers.push('admin index missing base href /admin/');
  }

  const adminJs = fs.readFileSync(path.join(ROOT, 'admin/main.dart.js'), 'utf8');
  report.checks.admin_api_url = adminJs.includes('https://api.app-after.com.br');
  if (!report.checks.admin_api_url) {
    report.ok = false;
    report.blockers.push('admin main.dart.js missing api.app-after.com.br');
  }

  const redirects = fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8');
  report.checks.redirects_admin = redirects.includes('/admin /admin/ 301');
  report.checks.redirects_baixar = redirects.includes('/baixar /baixar/ 301');
  if (!report.checks.redirects_admin || !report.checks.redirects_baixar) {
    report.ok = false;
    report.blockers.push('_redirects incomplete');
  }

  const wasmCount = files.filter((f) => f.endsWith('.wasm')).length;
  report.stats.wasmFiles = wasmCount;
  if (wasmCount < 2) {
    report.warnings.push('expected multiple canvaskit wasm files');
  }

  const missingRefs = [];
  const refRe = /(?:src|href)=["']([^"']+)["']/g;
  for (const htmlRel of ['index.html', 'admin/index.html', 'baixar/index.html']) {
    const htmlPath = path.join(ROOT, htmlRel);
    if (!fs.existsSync(htmlPath)) continue;
    const html = fs.readFileSync(htmlPath, 'utf8');
    const baseHref = baseHrefFromHtml(html);
    let m;
    while ((m = refRe.exec(html))) {
      const resolved = resolveRef(m[1], baseHref);
      if (!resolved) continue;
      const target = path.join(ROOT, ...resolved.split('/'));
      if (!fs.existsSync(target)) missingRefs.push(`${htmlRel} -> ${resolved}`);
    }
  }
  if (missingRefs.length) {
    report.ok = false;
    report.blockers.push(...missingRefs.slice(0, 20));
    if (missingRefs.length > 20) {
      report.warnings.push(`+${missingRefs.length - 20} more missing html refs`);
    }
  }

  report.checks.workers_static_assets = {
    note: '_redirects parsed at deploy; not served as static file',
    manualUpload:
      'Upload entire folder as Worker static assets directory (Wrangler assets.directory or dashboard equivalent)',
    noGlobalSpaFallback: true,
  };

  report.ready = report.ok;
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

main();
