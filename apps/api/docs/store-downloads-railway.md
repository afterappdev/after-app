# Downloads nas lojas — checklist Railway

Integração: `GET /admin/dashboard` → `storeDownloads.googlePlay` / `storeDownloads.appStore`.

---

## 1. Estado do `.env` local (dev)

| Variável | Local |
|----------|--------|
| `GOOGLE_PLAY_PACKAGE_NAME` | usar padrão `com.r2p.after.after_app` ou definir |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | **não está** no `.env` local |
| `GOOGLE_PLAY_STATS_BUCKET` | **não está** (novo) |
| `APPLE_BUNDLE_ID` | `com.r2p.after.afterApp` |
| `APPLE_APP_APPLE_ID` | **não está** no `.env` local |
| `APPLE_KEY_ID` / `APPLE_PRIVATE_KEY` | **não está** no `.env` local |
| `APP_STORE_CONNECT_ISSUER_ID` | **não está** (novo) |

Produção (`after-app` / `after-api-definitive`): matriz Etapa 23 indica `GOOGLE_PLAY_*` e `APPLE_APP_APPLE_ID` como **já setados** — **reutilizar no Railway**, não reinventar.

---

## 2. Variáveis no serviço **API** (Railway)

### Google Play (total de instalações)

| Variável | Ação | Onde achar |
|----------|------|------------|
| `GOOGLE_PLAY_PACKAGE_NAME` | Já na API prod → conferir `com.r2p.after.after_app` | Play Console → ID do app |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Já na API prod (IAP) → **mesma** conta | GCP / JSON já usado nas compras |
| `GOOGLE_PLAY_STATS_BUCKET` | **Adicionar** | Play Console → **Configurações** (conta) → **Download de relatórios** → copiar só o ID `pubsite_prod_rev_XXXXXXXXX` (sem `gs://`) |

**Play Console (mesma service account do IAP):**

1. **Usuários e permissões** → convidar e-mail da service account (se ainda não estiver).
2. Permissões: ver estatísticas / relatórios (acesso aos dumps no bucket).
3. **Configurações da conta** → vincular projeto Google Cloud (se o bucket ainda não existir).

### Apple App Store (downloads)

| Variável | Ação | Onde achar |
|----------|------|------------|
| `APPLE_APP_APPLE_ID` | Já na API prod → copiar valor existente | App Store Connect → app → **Informações gerais** → **Apple ID** (número) |
| `APPLE_KEY_ID` | Já na API prod (Sign In / loja) → mesma chave `.p8` | App Store Connect → **Usuários e acesso** → **Integrações** → **Chaves** |
| `APPLE_PRIVATE_KEY` | Já na API prod | conteúdo do `.p8` (com `\n` no Railway) |
| `APP_STORE_CONNECT_ISSUER_ID` | **Adicionar** | mesma tela **Integrações** → **Issuer ID** (UUID no topo) |

**App Store Connect:**

1. Chave API com permissão **Admin** (primeira criação do relatório Analytics) **ou** **Vendas e relatórios** (depois).
2. Na primeira requisição a API cria `analyticsReportRequests` com `ONGOING`. Pode levar **24–48 h** até o primeiro arquivo diário existir.
3. Dashboard mostra **—** até `available: true` no JSON.

4. **`401 NOT_AUTHORIZED`** em `diag-asc-report-requests.js`: o trio **Issuer ID + Key ID + conteúdo do `.p8`** no Railway não bate com a chave ativa no App Store Connect (Users and Access → Integrations). Chave precisa papel **Admin** ou **Vendas e relatórios**. `APPLE_KEY_ID` da loja/Sign In **não** substitui chave ASC até par testar 200 em `diag-asc-endpoints.js`.

---

## 3. Snapshot `after-api-definitive` (production)

| Variável | Status no Railway |
|----------|-------------------|
| `GOOGLE_PLAY_PACKAGE_NAME` | **definida** |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | **definida** |
| `GOOGLE_PLAY_STATS_BUCKET` | **falta** |
| `APPLE_APP_APPLE_ID` | **definida** |
| `APPLE_BUNDLE_ID` | **definida** |
| `APPLE_KEY_ID` | **definida** |
| `APPLE_PRIVATE_KEY` | **definida** |
| `APPLE_TEAM_ID` | **definida** (Sign In; não substitui Issuer ID) |
| `APP_STORE_CONNECT_ISSUER_ID` | **falta** (Pedro criou) |
| `CLOUDFLARE_ACCOUNT_ID` | **falta** |
| `CLOUDFLARE_WEB_ANALYTICS_SITE_TAG` | **falta** |
| `CLOUDFLARE_ANALYTICS_API_TOKEN` | **falta** |

Diretório `apps/api` linkado ao serviço **`after-api-definitive`**.

---

## 4. Comandos Railway (PowerShell)

Trocar para o serviço da API (ex.: `after-api-definitive` ou `after-app`):

```powershell
cd "d:\ARQUIVOS PEPE\AFTER\codigo\AFTER\apps\api"
railway link   # escolher projeto miraculous-growth → serviço API
railway variables
```

Só **adicionar** o que falta (não colar segredos no chat):

```powershell
railway variables set GOOGLE_PLAY_STATS_BUCKET="pubsite_prod_rev_XXXXXXXXX"
railway variables set APP_STORE_CONNECT_ISSUER_ID="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

Redeploy:

```powershell
railway up
```

---

## 5. Validar

1. Login admin → **Dashboard**.
2. DevTools → rede → `GET .../admin/dashboard` → corpo:

```json
"storeDownloads": {
  "googlePlay": { "total": 1234, "available": true, "fetchedAt": "..." },
  "appStore": { "total": 567, "available": true, "fetchedAt": "..." }
}
```

3. `available: false` e `total: null` → ver logs Railway:
   - `GOOGLE_PLAY_STATS_BUCKET ausente`
   - `GCS list falhou` → bucket errado ou service account sem permissão
   - `APP_STORE_CONNECT_ISSUER_ID` / Apple → relatório ainda não gerado

4. Cache API: **6 h** entre buscas nas lojas.

---

## 6. Visitas ao site (Cloudflare Web Analytics)

Card **Visitas ao site**: `GET /admin/dashboard` → `siteTraffic` (`rumPageloadEventsAdaptiveGroups` → `sum.visits`, **desde `CLOUDFLARE_WEB_ANALYTICS_SINCE` ou 2020-01-01**, sem `/admin` e `/admin/*`). Cloudflare só mantém alguns meses na API — não há “eterno” literal.

### Variáveis no serviço **API** (Railway)

| Variável | Onde achar |
|----------|------------|
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → qualquer zona → barra direita → **ID da conta** (também `R2_ACCOUNT_ID` costuma ser o mesmo) |
| `CLOUDFLARE_WEB_ANALYTICS_SITE_TAG` | HTML do beacon `data-cf-beacon` ou URL/analytics do site no painel Web Analytics |
| `CLOUDFLARE_ANALYTICS_API_TOKEN` | Token com **Account → Account Analytics → Read** |
| `CLOUDFLARE_WEB_ANALYTICS_SINCE` | (opcional) primeira data `YYYY-MM-DD` do site no beacon, ex. dia do go-live |

```powershell
railway variables set CLOUDFLARE_ACCOUNT_ID="..."
railway variables set CLOUDFLARE_WEB_ANALYTICS_SITE_TAG="..."
railway variables set CLOUDFLARE_ANALYTICS_API_TOKEN="..."
```

**Conferir 24h** (antes do card 30d): no painel Web Analytics escolha *Últimas 24 horas*; rode localmente o mesmo filtro com `fetchCloudflareWebAnalyticsVisits({ kind: 'lastHours', hours: 24 })` (testes em `cloudflare-web-analytics-visits.spec.ts` documentam o filtro).

**JSON esperado:**

```json
"siteTraffic": {
  "total": 128,
  "available": true,
  "metric": "visits",
  "periodDays": 30,
  "fetchedAt": "..."
}
```

Falta config ou erro GraphQL → `available: false`, card mostra **Indisponível** (não confundir com zero).

Cache API: **6 h**.

---

## 7. Deploy admin (Flutter)

Após API em produção:

```powershell
cd "d:\ARQUIVOS PEPE\AFTER\codigo\AFTER\apps\admin_mobile"
flutter build web --dart-define=API_BASE_URL=https://api.app-after.com.br
```

Publicar build em `/admin/` (Cloudflare).
