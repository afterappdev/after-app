/** Compara visitas 30d por siteTag (não imprime segredos). */
const {
  buildWebAnalyticsVisitsFilter,
} = require('../src/admin/store-metrics/cloudflare-web-analytics-visits');

const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';
const QUERY = `
query WebAnalyticsVisits($accountTag: String!, $filter: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      total: rumPageloadEventsAdaptiveGroups(filter: $filter, limit: 1) {
        sum { visits }
      }
    }
  }
}`;

const BEACON_SITE_TOKEN = '9b9620675089445bb266aac971a2688a';

async function visitsForSiteTag(accountId, token, siteTag) {
  const filter = buildWebAnalyticsVisitsFilter(siteTag, {
    kind: 'lastDays',
    days: 30,
  });
  const res = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { accountTag: accountId, filter },
    }),
  });
  const json = await res.json();
  const visits = json.data?.viewer?.accounts?.[0]?.total?.[0]?.sum?.visits;
  return {
    http: res.status,
    errors: (json.errors ?? []).map((e) => e.message).slice(0, 2),
    visits: typeof visits === 'number' ? Math.trunc(visits) : null,
  };
}

(async () => {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_ANALYTICS_API_TOKEN?.trim();
  const configured = process.env.CLOUDFLARE_WEB_ANALYTICS_SITE_TAG?.trim();
  if (!accountId || !token || !configured) {
    console.log(JSON.stringify({ error: 'cloudflare env incompleto' }));
    return;
  }
  const noAdminFilter = buildWebAnalyticsVisitsFilter(configured, {
    kind: 'lastDays',
    days: 30,
  });
  delete noAdminFilter.AND;

  const base = await visitsForSiteTag(accountId, token, configured);
  const beacon = await visitsForSiteTag(accountId, token, BEACON_SITE_TOKEN);
  const accountAsTag = await visitsForSiteTag(accountId, token, accountId);

  const resNoAdmin = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { accountTag: accountId, filter: noAdminFilter },
    }),
  });
  const j = await resNoAdmin.json();
  const noAdminVisits =
    j.data?.viewer?.accounts?.[0]?.total?.[0]?.sum?.visits ?? null;

  console.log(
    JSON.stringify(
      {
        configured_site_tag: base,
        beacon_html_token_as_tag: beacon,
        account_id_as_site_tag: accountAsTag,
        configured_without_admin_filter: {
          http: resNoAdmin.status,
          visits:
            typeof noAdminVisits === 'number'
              ? Math.trunc(noAdminVisits)
              : null,
        },
      },
      null,
      2,
    ),
  );
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});