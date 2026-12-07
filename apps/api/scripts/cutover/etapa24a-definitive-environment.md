# Etapa 24A — Ambiente definitivo (plano, sem execução remota)

**Commit aprovado:** `0b18e67` · **Branch:** `release/after-v2-202610`  
**Restrição:** nenhuma criação/alteração Railway, DNS, MP ou produção nesta etapa.

---

## 1. Arquitetura Railway proposta

| Papel | Serviço **atual** | Serviço **definitivo (novo)** | Serviço **homolog (mantém)** |
|-------|-------------------|-------------------------------|------------------------------|
| API | `after-app` | **`after-api-definitive`** | `after-api-v2` |
| PostgreSQL | `Postgres` (prod, ~23 mig.) | **`after-db-definitive`** (PG **18**, limpo) | `after-api-v2-db` (35, contaminado homolog) |

**Projeto / ambiente (referência Etapa 23):** `miraculous-growth` · environment **`production`**.

### API `after-api-definitive`

| Item | Valor |
|------|--------|
| Repositório | `afterappdev/after-app` (GitHub) |
| Branch / commit deploy | `release/after-v2-202610` @ **`0b18e67`** |
| **Root directory** | `apps/api` |
| **Build** | `npm run build` → `prisma generate && nest build` |
| **Start** | `npx prisma migrate deploy && npm run start:prod` (`railway.toml`) |
| **Healthcheck** | Recomendado: `GET /locations/states` → 200 (configurar no painel Railway) |
| **Domínio temporário** | `*.up.railway.app` (gerado pelo Railway; ex. `after-api-definitive-production.up.railway.app`) |
| **Domínio final (cutover)** | `api.app-after.com.br` — **somente após autorização G** |
| **Ligação DB** | Variable `DATABASE_URL` = reference/inject do serviço `after-db-definitive` |

### Banco `after-db-definitive`

| Item | Valor |
|------|--------|
| Engine | **PostgreSQL 18** (template Railway Postgres ou imagem equivalente) |
| Dados iniciais | **Restore** dump T0 produção → **`prisma migrate deploy`** até **35** |
| Proibido | Restore de `after-api-v2-db` sem purge homolog |
| Backup | Railway snapshots + `pg_dump` pós-T1 e contínuo pós-cutover |
| Custos | **NÃO CONFIRMADO** nesta máquina — operador: Railway → Project → Usage / plano do serviço DB |

### O que **não** tocar na Etapa 24A

- `after-app`, `Postgres` (prod legado)
- `after-api-v2`, `after-api-v2-db` (homolog até decisão de descomissionar)

---

## 2. Matriz de variáveis (definitivo)

Legenda origem: **P** = copiar política de `after-app` (produção legada) · **N** = novo valor · **H** = homolog `after-api-v2` (referência apenas; **não** copiar MP sandbox).

| Variável | Obrig. | Origem sugerida | after-app (Et.23) | after-api-v2 (Et.23) | Definitivo |
|----------|--------|-----------------|---------------------|----------------------|------------|
| `DATABASE_URL` | Sim | **N** (ref `after-db-definitive`) | set | set | **N** |
| `JWT_SECRET` | Sim | **P** ou **N** (rotacionar opcional) | set | set | TBD |
| `NODE_ENV` | Sim | `production` | set | set | set |
| `WELCOME_CREDIT_HMAC_SECRET` | Sim | **N** (geração cofre) | **missing** | set | **N** ≥32 |
| `MERCADO_PAGO_ACCESS_TOKEN` | Sim | **P** | set | missing | **P** |
| `MERCADO_PAGO_PUBLIC_KEY` | Sim | **P** | set | missing | **P** |
| `MERCADO_PAGO_SANDBOX` | Sim | `false` | false | true | **false** |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Sim | **P** | set | missing | **P** |
| `GOOGLE_CLIENT_ID/SECRET` | Sim | **P** | set | set | **P** |
| `GOOGLE_CLIENT_IDS` | Se nativo | **P** | verificar | set | **P** |
| `GOOGLE_REDIRECT_URI` | Sim | **P** (URL definitiva temp/final) | set | set | ajustar host |
| `APPLE_*` Sign In | Sim | **P** | set | set | **P** |
| `GOOGLE_PLAY_*` | Sim | **P** | set | set | **P** |
| `APPLE_BUNDLE_ID` / `APPLE_APP_APPLE_ID` | Sim | **P** | set | set | **P** |
| `RESEND_*` | Sim | **P** | set | parcial | **P** |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Admin push | **P** | set | missing | **P** |
| `R2_*` | Sim | **P** | set | set | **P** |
| `PUBLIC_API_URL` | Sim | URL Railway temp → depois domínio | set | set | temp then final |
| `OAUTH_REDIRECT_ORIGINS` | Sim | incl. `https://app-after.com.br` | set | set | **P** |
| `PUBLIC_APP_URL` | Sim | **P** | set | set | **P** |
| `PROMO_PUSH_*` | Política | **P** | missing | set | decisão prod |
| `CARD_REFUND_RECONCILE_ENABLED` | Opcional | **P** | missing | set | **P** ou false |

Detalhe: `apps/api/scripts/cutover/etapa22-env-matrix.md` · auditoria: `preflight-env-keys.js`.

**CORS:** definido em código a partir de `OAUTH_REDIRECT_ORIGINS` / `PUBLIC_APP_URL` — alinhar antes do smoke OAuth.

---

## 3. Welcome — segredo definitivo

### Geração (operador, máquina local)

PowerShell (não salvar em git):

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```

Requisitos API: ≥ **32** caracteres; chave `WELCOME_CREDIT_HMAC_SECRET`; **mesmo valor** em todas as réplicas.

### Persistência

- Cofre (1Password / Bitwarden / Railway Variables **somente após autorização C**).
- **Proibido:** `.env` commitado, README, chat, relatório.

### Não reutilizar homolog automaticamente

- `after-api-v2` possui secret **set** (homolog).
- Backup T0 prod tem **0 venues** → sem `WelcomeCreditClaim` prod no T0.
- **Recomendação:** secret **novo** no definitivo; homolog permanece isolado.

### Rotação pós-cutover

- Alterar secret invalida `documentKey` v1 → risco de **segundo** crédito welcome.
- Rotação só com migração de claims documentada (fora do escopo cutover inicial).

### Recuperação

- Perda do secret: **não** recuperável dos hashes; novo secret + procedimento manual de suporte (sem regrant automático).

---

## 4. Mercado Pago — sequência de ativação

Ordem **após** API definitiva no ar (domínio temp):

1. Variables **P** (tokens prod, `SANDBOX=false`, webhook secret) — autorização **C**.
2. Smoke: `POST …/mercadopago` sem HMAC → **401**.
3. Painel MP: URL webhook = `https://<dominio-temp-ou-final>/credits/webhooks/mercadopago` — autorização **G**.
4. Evento teste MP (sandbox **não** em prod) ou order inexistente → **200** sem duplicar wallet.
5. Primeira compra real: **somente** após GO cutover.

Ver: `etapa23-mercado-pago-checklist.md`.

---

## 5. Restore e migrations (comandos)

### T0 — Backup (autorização futura; read-only no Postgres prod)

Referência implementada: `apps/api/scripts/etapa20-backup-prod.js`

```text
# Pré: inventário READ ONLY via railway ssh Postgres
# pg_dump 18 → C:\After-Backups\after-producao-T0-<data>.dump
# Registrar SHA-256 e tamanho; inventário idêntico pré/pós
```

### Validação local (já ensaiado)

```text
docker PG18 @ 127.0.0.1:55435  # after-cutover-dryrun-pg
node scripts/etapa20-local-restore-migrate.js
node scripts/cutover/preflight-readonly.js
node scripts/cutover/preflight-compare-baseline.js
node scripts/cutover/preflight-homolog-graph.js
```

### Remoto no `after-db-definitive` (somente após autorização D+E)

```text
# 1) Upload dump seguro para ambiente ops (não commitar)
# 2) railway ssh --service after-db-definitive -- pg_restore ... (ou restore via Railway volume)
# 3) railway run --service after-api-definitive -- npx prisma migrate deploy
# 4) preflight scripts apontando DATABASE_URL via túnel read-only OU ssh psql inventário
```

**Parada:** homolog `@after-homolog.invalid` > 0 · migrations ≠ 35 · baseline mismatch · `cmu757…` ausente.

### Smoke definitivo (autorização F)

```text
node scripts/etapa22-local-harness.js   # adaptar DATABASE_URL/work DB clone
# ou manual: GET /locations/states, admin 401, admin login sintético → 8 rotas
```

---

## 6. Recuperação (schema 35)

| Falha | Ação |
|-------|------|
| Deploy API | Redeploy commit **`0b18e67`**; **não** voltar `3e3ebc81` |
| API crash | Restart Railway; DB intacto |
| DB | Restore último `pg_dump` PG18; replay webhooks MP idempotente |
| Integração MP | Corrigir secret/URL; webhooks pendentes reprocessam orders PENDING |
| Finanças pendentes | Não usar schema 23; auditar `CreditPurchase` + MP dashboard |

Binário **`after-app` @ 3e3ebc81** + DB 35 = **incompatível**.

Pós-cutover: backup PG18 **horário** + retenção ≥ 7 dias (política ops).

---

## 7. Lojas — onde o operador confirma (console)

### Google Play Console

App: **`com.r2p.after.after_app`**  
Caminho: **Play Console → After → Release → Production** (ou faixa ativa)

Confirmar: **versionName**, **versionCode**, países, **Monetize → Products → In-app products**  
IDs esperados no código mobile: `after.credits.1`, `after.credits.5`, `after.credits.10`

### App Store Connect

App: **`com.r2p.after.afterApp`** (Apple ID **6812746791**)  
Caminho: **Apps → After → App Store** (versão) · **TestFlight** · **Monetization → In-App Purchases**

Confirmar: **Version**, **Build**, status IAP, produtos ativos.
