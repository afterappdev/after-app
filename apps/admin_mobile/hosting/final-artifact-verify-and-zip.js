const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const { execSync } = require('child_process');

const ARTIFACT = path.join(__dirname, 'cloudflare-artifact-20261023');
const ORIGIN = 'https://app-after.com.br';
const ZIP_OUT = path.join(__dirname, 'after-cloudflare-pages-20261023.zip');

const EXCLUDE_FROM_ZIP = new Set([
  'ARTIFACT_MANIFEST.json',
  'ARTIFACT_README.md',
  'mirror-manifest.json',
  'finish-public-mirror-summary.json',
  'expand-mirror-summary.json',
]);

const SENSITIVE_NAME = /(\.env$|\.pem$|secret|password|credential|private_key|service_account)/i;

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

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function walkFiles(dir, base = dir) {
  const out = [];
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) out.push(...walkFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`${url} ${res.statusCode}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

async function main() {
  const report = { ok: true, blockers: [], warnings: [], checks: {} };

  for (const rel of [...ROOT_ESSENTIAL, ...BAIXAR_ESSENTIAL, ...ADMIN_ESSENTIAL]) {
    const p = path.join(ARTIFACT, ...rel.split('/'));
    if (!fs.existsSync(p)) {
      report.ok = false;
      report.blockers.push(`missing: ${rel}`);
    } else if (fs.statSync(p).size === 0) {
      report.ok = false;
      report.blockers.push(`zero_bytes: ${rel}`);
    }
  }

  const adminIndex = fs.readFileSync(path.join(ARTIFACT, 'admin/index.html'), 'utf8');
  report.checks.admin_base_href = adminIndex.includes('<base href="/admin/">');
  if (!report.checks.admin_base_href) {
    report.ok = false;
    report.blockers.push('admin index missing base href /admin/');
  }

  const adminJs = fs.readFileSync(path.join(ARTIFACT, 'admin/main.dart.js'), 'utf8');
  report.checks.admin_api_url = adminJs.includes('https://api.app-after.com.br');
  if (!report.checks.admin_api_url) {
    report.ok = false;
    report.blockers.push('admin main.dart.js missing api.app-after.com.br');
  }

  const redirects = fs.readFileSync(path.join(ARTIFACT, '_redirects'), 'utf8');
  report.checks.redirects = redirects.trim();
  const globalFallback = /\/\*|\s+\/\s+/m.test(redirects) && redirects.includes('index.html');
  report.checks.global_spa_fallback = globalFallback;
  if (globalFallback) {
    report.ok = false;
    report.blockers.push('_redirects appears to contain global index.html fallback');
  }

  const finish = JSON.parse(
    fs.readFileSync(path.join(ARTIFACT, 'finish-public-mirror-summary.json'), 'utf8'),
  );
  if (finish.failed > 0) {
    report.ok = false;
    report.blockers.push(`mirror failures: ${finish.failed}`);
  }

  const allFiles = walkFiles(ARTIFACT);
  const zeroFiles = allFiles.filter((rel) => fs.statSync(path.join(ARTIFACT, rel)).size === 0);
  if (zeroFiles.length) {
    report.ok = false;
    report.blockers.push(`zero_byte_files: ${zeroFiles.join(', ')}`);
  }

  const junk = allFiles.filter((rel) => /^assets\/\d+$/.test(rel));
  if (junk.length) {
    report.ok = false;
    report.blockers.push(`junk_numeric_assets: ${junk.length} files`);
  }

  const sensitive = allFiles.filter((rel) => SENSITIVE_NAME.test(rel));
  if (sensitive.length) {
    report.ok = false;
    report.blockers.push(`sensitive_names: ${sensitive.join(', ')}`);
  }

  const prodMainHash = '8c94ee0c4f68313405884880da32d79a0b29d6b927256a3973f769bca00719c6';
  const localMain = sha256File(path.join(ARTIFACT, 'main.dart.js'));
  report.checks.public_main_sha256 = localMain;
  report.checks.public_main_matches_prod = localMain === prodMainHash;
  if (!report.checks.public_main_matches_prod) {
    report.ok = false;
    report.blockers.push('public main.dart.js hash mismatch vs live production');
  }

  try {
    const prodVersion = JSON.parse((await httpsGet(`${ORIGIN}/version.json`)).toString());
    const localVersion = JSON.parse(fs.readFileSync(path.join(ARTIFACT, 'version.json'), 'utf8'));
    report.checks.version_json_match =
      prodVersion.version === localVersion.version &&
      prodVersion.build_number === localVersion.build_number;
    if (!report.checks.version_json_match) report.warnings.push('version.json differs from live');
  } catch (e) {
    report.warnings.push(`live version check: ${e.message}`);
  }

  const zipList = allFiles.filter((rel) => !EXCLUDE_FROM_ZIP.has(path.basename(rel)));
  report.publish_file_count = zipList.length;

  if (!report.ok) {
    console.log(JSON.stringify({ status: 'BLOCKED', report }, null, 2));
    process.exit(2);
  }

  if (fs.existsSync(ZIP_OUT)) fs.unlinkSync(ZIP_OUT);

  const staging = path.join(__dirname, '_zip_staging_20261023');
  if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });

  for (const rel of zipList) {
    const src = path.join(ARTIFACT, rel);
    const dest = path.join(staging, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }

  execSync(`tar -acf "${ZIP_OUT}" -C "${staging}" .`, { stdio: 'inherit' });
  fs.rmSync(staging, { recursive: true, force: true });

  const zipHash = sha256File(ZIP_OUT);
  const zipSize = fs.statSync(ZIP_OUT).size;

  console.log(
    JSON.stringify(
      {
        status: 'READY',
        zip_path: ZIP_OUT,
        zip_bytes: zipSize,
        zip_sha256: zipHash,
        publish_file_count: zipList.length,
        excluded_from_zip: [...EXCLUDE_FROM_ZIP],
        report,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
