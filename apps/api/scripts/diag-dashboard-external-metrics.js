/**
 * Espelha storeDownloads + siteTraffic do GET /admin/dashboard (métricas externas).
 */
const {
  fetchGooglePlayInstallAggregate,
} = require('../src/admin/store-metrics/google-play-install-stats');
const {
  fetchAppleAppInstallAggregate,
} = require('../src/admin/store-metrics/apple-app-download-stats');
const {
  fetchCloudflareWebAnalyticsVisits,
  dashboardSiteTrafficRange,
  effectiveWebAnalyticsSinceDate,
} = require('../src/admin/store-metrics/cloudflare-web-analytics-visits');

async function playMetric() {
  try {
    const agg = await fetchGooglePlayInstallAggregate();
    if (!agg) {
      return {
        total: null,
        lastDataDate: null,
        available: false,
        source: 'google_play',
        fetchedAt: new Date().toISOString(),
      };
    }
    return {
      total: agg.total,
      lastDataDate: agg.lastDataDate,
      available: true,
      source: 'google_play',
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      total: null,
      lastDataDate: null,
      available: false,
      source: 'google_play',
      fetchedAt: new Date().toISOString(),
      error: String(err),
    };
  }
}

async function appleMetric() {
  try {
    const agg = await fetchAppleAppInstallAggregate();
    if (!agg) {
      return {
        total: null,
        lastDataDate: null,
        available: false,
        source: 'app_store',
        fetchedAt: new Date().toISOString(),
      };
    }
    return {
      total: agg.total,
      lastDataDate: agg.lastDataDate,
      available: true,
      source: 'app_store',
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      total: null,
      lastDataDate: null,
      available: false,
      source: 'app_store',
      fetchedAt: new Date().toISOString(),
      error: String(err),
    };
  }
}

async function siteMetric() {
  try {
    const result = await fetchCloudflareWebAnalyticsVisits(
      dashboardSiteTrafficRange,
    );
    if (!result) {
      return {
        total: null,
        available: false,
        metric: 'visits',
        periodDays: null,
        periodSince: effectiveWebAnalyticsSinceDate(),
        periodScope: 'sinceLaunch',
        fetchedAt: new Date().toISOString(),
      };
    }
    return {
      total: result.total,
      available: true,
      metric: 'visits',
      periodDays: result.periodDays,
      periodSince: result.periodSince,
      periodScope: result.periodScope,
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      total: null,
      available: false,
      metric: 'visits',
      periodDays: null,
      periodSince: effectiveWebAnalyticsSinceDate(),
      periodScope: 'sinceLaunch',
      fetchedAt: new Date().toISOString(),
      error: String(err),
    };
  }
}

(async () => {
  const [googlePlay, appStore, siteTraffic] = await Promise.all([
    playMetric(),
    appleMetric(),
    siteMetric(),
  ]);
  console.log(
    JSON.stringify(
      {
        storeDownloads: { googlePlay, appStore },
        siteTraffic,
      },
      null,
      2,
    ),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});