/** One-shot Play GCS diag — bucket from gs:// URI, read-only. */
const {
  googleAccessToken,
  readGooglePlayServiceAccount,
} = require('../src/admin/store-metrics/google-service-account');

const GCS_SCOPE = 'https://www.googleapis.com/auth/devstorage.read_only';
const GS_URI =
  process.env.PLAY_GS_URI ||
  'gs://pubsite_prod_5200942396652379336/stats/installs/';
const PREFIX = 'stats/installs/installs_com.r2p.after.after_app_';

function bucketFromGsUri(uri) {
  const rest = uri.trim().replace(/^gs:\/\//, '');
  const slash = rest.indexOf('/');
  return slash < 0 ? rest : rest.slice(0, slash);
}

function errBody(json) {
  const e = json?.error;
  return {
    google_message: e?.message ?? null,
    reasons: (e?.errors ?? []).map((x) => x.reason).filter(Boolean),
  };
}

(async () => {
  const bucket = bucketFromGsUri(GS_URI);
  const sa = readGooglePlayServiceAccount();
  const token = await googleAccessToken([GCS_SCOPE]);

  const out = {
    gs_uri: GS_URI,
    bucket_effective: bucket,
    prefix: PREFIX,
    client_email: sa?.client_email ?? null,
    oauth_scope: GCS_SCOPE,
    token_obtained: Boolean(token),
    objects_list: null,
    objects_get_media: null,
  };

  if (!token) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  const listUrl =
    `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
    `/o?prefix=${encodeURIComponent(PREFIX)}&fields=items(name,updated)`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const listJson = await listRes.json().catch(() => ({}));
  const overview = (listJson.items ?? []).filter((o) =>
    o.name?.endsWith('_overview.csv'),
  );

  out.objects_list = {
    http_status: listRes.status,
    ...errBody(listJson),
    overview_csv_count: overview.length,
    object_names: overview.slice(0, 8).map((i) => i.name),
  };

  if (overview.length > 0) {
    overview.sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));
    const objectName = overview[0].name;
    const mediaUrl =
      `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}` +
      `/o/${encodeURIComponent(objectName)}?alt=media`;

    const mediaRes = await fetch(mediaUrl, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    const txt = await mediaRes.text();
    let parsed = null;
    try {
      parsed = JSON.parse(txt);
    } catch {
      /* csv */
    }

    out.objects_get_media = {
      object_name: objectName,
      http_status: mediaRes.status,
      ...(parsed?.error
        ? errBody(parsed)
        : { google_message: null, reasons: [] }),
      response_kind: parsed?.error ? 'json_error' : mediaRes.ok ? 'csv' : 'other',
      csv_first_line: mediaRes.ok ? txt.split(/\r?\n/)[0] ?? null : null,
    };
  }

  console.log(JSON.stringify(out, null, 2));
})().catch((e) => {
  console.error(JSON.stringify({ fatal: String(e) }));
  process.exit(1);
});
