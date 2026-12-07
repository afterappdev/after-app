# ETAPA 24B.19 — Preflight final D2/T0

**Modo:** READ-ONLY / planejamento · **Nenhuma operação D2/T0 executada.**  
**Branch:** `release/after-v2-202610` · **Commit:** `0b18e67`  
**Gerado:** 2026-10-23 (pós 24B.18 Tier B apply)

**Referências:** `etapa24b14-cutover-consolidation.md`, `etapa24b18-tier-b-apply-result.json`, `etapa24b17-tier-b-apply-manifest.json`

---

## A. Estado atual Railway (metadados)

| Recurso | Nome | Estado observado |
|---------|------|------------------|
| Projeto | `miraculous-growth` (`ff593326-…`) | OK |
| Environment | `production` | OK |
| API prod | `after-app` | **Online** · `https://api.app-after.com.br` |
| DB prod | `Postgres` | **Online** · host `postgres.railway.internal` |
| API definitiva | `after-api-definitive` (`da9dc018-…`) | **Offline** |
| DB definitivo | `after-db-definitive` (`8ed47105-…`) | **Online** · host `postgres-d4a.railway.internal` |
| Deployments `after-api-definitive` | `deployment list --json` | **`[]` (0)** |

**Migrations (read-only SSH, 24B.19):**

| Banco | Serviço Railway | `_prisma_migrations` (finished) |
|-------|-----------------|----------------------------------|
| Prod | `Postgres` | **23** |
| Definitivo (ensaio D1+E) | `after-db-definitive` | **35** (= repo `prisma/migrations`) |

Prod permanece separado do definitivo. API prod continua em tráfego.

---

## B. HOLD confirmado ou pendente

| Check | Resultado |
|-------|-----------|
| Zero deployments | **Confirmado** via CLI |
| Serviço Offline | **Confirmado** via `railway status` |
| Start command `sleep infinity` / HOLD | **PENDENTE — verificação manual no painel** |

**Regra:** zero deployments **não** substitui confirmação do Custom Start Command no serviço `after-api-definitive`. Operador deve validar antes de autorizar T0 que o override ainda impede `prisma migrate deploy && npm run start:prod` (ver `etapa24b1-provisioning-plan.md`).

---

## C. Tier B (pós 24B.18)

| Check | Esperado | Observado |
|-------|----------|-----------|
| Custom keys definitivo | 36 | **36** |
| Custom keys prod | 40 | **40** |
| Só prod (omit Tier B) | 7 | **7** (`ADMIN_*`, `SMTP_*`) |
| Só def (Tier A extras) | 3 | **3** (`WELCOME_*`, flags promo/reconcile) |
| `DATABASE_URL` host | `postgres-d4a.railway.internal` | **OK** |
| `MERCADO_PAGO_SANDBOX` | `true` | **OK** |
| `PROMO_PUSH_ENABLED` | `false` | **OK** |
| `CARD_REFUND_RECONCILE_ENABLED` | `false` | **OK** |
| JWT fp vs 24B.18 | `931d04de…` | **Inalterado** |
| WELCOME fp vs 24B.18 | `c6591fc0…` | **Inalterado** |

Sem divergência detectada vs artefato `etapa24b18-tier-b-apply-result.json`.

---

## D. Inventário dos caminhos de escrita (prod `after-app`)

Todos passam pelo Postgres prod enquanto DNS aponta para `after-app`.

| Domínio | Rotas / mecanismo | Escrita DB |
|---------|-------------------|------------|
| Cadastro / login | `auth/*` (`auth.controller.ts`) | User, Venue, tokens, welcome (prod **sem** `WELCOME_CREDIT_HMAC` hoje) |
| Perfil / avatar | `users/*`, `uploads/*` | User, R2 refs |
| Estabelecimentos | `venues/*`, `banners/*` | Venue, Banner |
| Créditos — catálogo / saldo | `credits/*` (GET + POST compra) | CreditPurchase, wallet |
| PIX / cartão | `credits/*` + MP Orders API | CreditPurchase PENDING→PAID |
| Webhooks MP | `POST credits/webhooks/mercadopago` (público) | CreditPurchase, ledger |
| Google Play | `credits/*` verify Play | CreditPurchase |
| App Store | `credits/*` StoreKit/JWS | CreditPurchase |
| Cupons | `credits/coupons/*` | Redemption |
| Denúncias | `reports/*` | Report |
| Admin | `admin/*` (auth JWT ADMIN) | accounts, coupons, reports, push, sales |
| Favoritos / home / locations | mostly read | baixo |
| Push promo | `promo-notifications/*` + scheduler | se `PROMO_PUSH_ENABLED` (prod ausente = off) |
| Reconcile cartão | `card-refund-reconcile.scheduler` | se flag true (prod/def **false**) |
| Account deletion / password reset | `users/*`, auth | e-mail + tokens |
| Notificações in-app | `notifications/*` | Notification rows |

**Workers:** `promo-push.scheduler.ts`, `card-refund-reconcile.scheduler.ts` — intervalos; **desligados** com flags atuais no definitivo; prod sem flags explícitas = promo off, reconcile off.

---

## E. Congelamento de produção (procedimento futuro — não executado)

### Objetivo T0

Parar **novas escritas** no Postgres prod no instante T0 para backup coerente com inventário estável.

### Camadas recomendadas (combinar)

1. **Comunicação:** manutenção programada; apps exibem indisponibilidade se possível.
2. **Tráfego API:** scale `after-app` to 0 **ou** maintenance mode (Cloudflare/nginx) **ou** deploy read-only flag (não existe no código hoje — **requer decisão operador**).
3. **Webhooks MP:** painel MP continua enviando para prod até H — durante congelamento, MP enfileira; **não alterar MP nesta etapa**; na janela T0 registrar timestamp T0 e reconciliar após G.
4. **IAP:** stores podem ainda enviar receipts — após congelamento HTTP, apps falham até H; fila de compras = reconciliação pós-cutover.
5. **Validação congelamento:** inventário SQL **duas vezes** seguidas (intervalo 30–60s) com **mesmo** `fp_hash` e counts críticos (`users`, `CreditPurchase` PENDING/PAID recentes).

### Critério de GO backup T0

- `fp_hash` estável entre amostras consecutivas.
- Contagem `CreditPurchase` com `status = 'PENDING'` anotada e aceita pelo operador (ver §F).

---

## F. Transações pendentes (verificações pré-T0 — read-only na janela)

Executar **somente leitura** no serviço `Postgres` antes do dump T0:

```sql
-- Compras abertas
SELECT status, provider, COUNT(*) FROM "CreditPurchase" GROUP BY 1,2 ORDER BY 1,2;
SELECT COUNT(*) FROM "CreditPurchase" WHERE status = 'PENDING';
SELECT id, "providerTxId", status, "createdAt" FROM "CreditPurchase"
  WHERE status = 'PENDING' ORDER BY "createdAt" DESC LIMIT 50;

-- Pagos sem confirmação recente (ajustar janela)
SELECT COUNT(*) FROM "CreditPurchase" WHERE status = 'PAID' AND "confirmedAt" > now() - interval '24 hours';

-- Estornos / auditoria
SELECT COUNT(*) FROM "CreditRefundAudit" WHERE "createdAt" > now() - interval '7 days';

-- Cupons / resgates em voo (baixo volume esperado)
SELECT COUNT(*) FROM "CreditCouponRedemption" WHERE "createdAt" > now() - interval '1 hour';
```

**Estratégia pós-T0 (sem executar agora):**

| Cenário | Ação |
|---------|------|
| PENDING na prod no T0 | Congelar antes de aprovar; ou aceitar e **não creditar** até reconciliar na API definitiva após G com mesmo `providerTxId` (unique) |
| Webhook atrasado (MP) | Replay MP + consulta Orders API; idempotência por `providerTxId` |
| IAP após T0 | Client retry; verify contra Google/Apple; insert idempotente |
| Duplo processamento prod+def | **Evitar:** prod online até H; webhook só um host ativo na H |
| Reconcile script | `observe-card-reconciliation.ts` / `welcome-credit-reconcile.ts` — só com GO explícito |

---

## G. Plano de backup T0

**Base:** `apps/api/scripts/etapa20-backup-prod.js` e fluxo em `etapa24b7-d1-run.js` (backup leg).

| Requisito | Atendimento |
|-----------|-------------|
| Origem exclusiva | `railway ssh --service Postgres` + `pg_dump` — **nunca** `after-db-definitive` |
| Formato | `-Fc` custom |
| Cliente local | PostgreSQL **18** (`C:\Program Files\PostgreSQL\18\bin`) |
| SHA-256 | `crypto.createHash('sha256')` no arquivo local |
| Inventário | `INVENTORY_SQL` (users, fp_hash, migrations, `cmu757…`) pré **e** pós |
| Usuário canônico | `cmu757mou00052ivqxrkrl8yp` presente |
| Integridade | `pg_restore --list`, tamanho mínimo, TOC lines |
| Nome arquivo | `C:\After-Backups\after-producao-t0-<YYYYMMDD-HHMMSS>.dump` |

**Abortar backup T0 se:**

- Inventário pré instável durante congelamento (counts/fp mudam entre amostras).
- `pg_dump` exit ≠ 0 ou SHA/TOC inválido.
- `migrations` ≠ **23** no prod no momento T0.
- Serviço SSH ≠ `Postgres`.

**D1 dump obsoleto:** `after-producao-d1-20261023-121530.dump` — **não usar** para T0 (schema 23 mas dados **pré-E** + prod drift).

---

## H. Plano wipe / restore

**Guards existentes:** `cutover/lib/assert-definitive-db-host.js`

- Host permitido: `postgres-d4a.railway.internal`
- Serviço restore: **`after-db-definitive`** only (`8ed47105-…`)
- Proibido: `Postgres`, `after-api-v2-db`, hosts prod/homolog

**Restore stream:** `etapa24b7-d1-run.js` → `pgRestoreToDefinitive` via SSH `after-db-definitive`.

**D1 vs T0:**

| | D1 (executado) | T0 (futuro) |
|---|----------------|-------------|
| Definitivo antes | vazio | **wipe completo** (D1+E atual **35 mig.**) |
| Backup | prod online | prod **congelado** |
| Pós-restore mig. | 23 | 23 |
| Merge D1+T0 | **Proibido** | Restore T0 **substitui** tudo |

**Wipe (autorização D2 separada):** `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` **somente** via SSH `after-db-definitive`. Confirmar 0 tabelas antes de `pg_restore`.

**Script T0 dedicado:** **ainda não existe** (`etapa24b20-t0-run.js` recomendado). Reutilizar D1 exige:

1. `T0_AUTHORIZED=yes` + wipe explícito (D1 aborta se `public_tables > 0` sem wipe).
2. Backup filename T0, inventário **estável**.
3. Nunca restaurar dump D1.

**Falha restore:** limpar definitivo novamente; **prod intacto**; novo restore do **mesmo** dump T0 após análise.

---

## I. Plano de migrations (Operação E pós-T0)

**Script:** `etapa24b8-migrate-e-run.js` — requer `E_AUTHORIZED=yes`, guard host, túnel `railway connect after-db-definitive`.

| Etapa | Migrations |
|-------|------------|
| Pós-restore T0 | **23** |
| Pós-`prisma migrate deploy` | **35** (12 pendentes vs repo) |
| Falhas | `_prisma_migrations` failed = 0 |

**Validação:** `etapa24b8-post-e-validate.js` → baseline JSON; `fp_hash` T0 preservado; FK inválidas 0; homolog users 0.

**Não executar** migrate no serviço `Postgres` prod.

---

## J. Estratégia de recuperação

| Falha | Ação |
|-------|------|
| Backup T0 falha | Estender congelamento ou abortar janela; prod permanece; definitivo inalterado até wipe autorizado |
| Wipe falha | Abortar; não restore |
| Restore falha | Wipe definitivo; repetir restore **mesmo** dump T0; prod intacto |
| Migration E falha | **Não** ativar G; API definitiva HOLD; fix-forward schema @ `0b18e67`; rollback = restore PG backup **pós-restore-T0** (não prod 23) |
| Antes de H | Prod `after-app` ainda serve tráfego; reverter = não tocar DNS |
| Escritas após T0 em prod | Drift — por isso congelamento + backup único T0; se leak, comparar inventário T0 dump vs prod live |
| Financeiro pós-G | Reconcile MP + IAP; scripts observe/reconcile com GO |
| Downgrade 35→23 | **NO-GO** — perda welcome/VIP/ledger; fix-forward only |

---

## K. Checklist da janela operacional (sem data/hora)

Preencher na autorização D2:

| # | Item | Resp. | OK |
|---|------|-------|-----|
| 1 | GO operador **D2** (preparação) | Operador | ☐ |
| 2 | GO operador **T0** (congelamento+backup+restore+E) | Operador | ☐ |
| 3 | Responsável técnico nomeado | | ☐ |
| 4 | Comunicação indisponibilidade | | ☐ |
| 5 | HOLD painel confirmado | | ☐ |
| 6 | Tier B 36 vars confirmado | | ☐ |
| 7 | Congelamento prod (método escolhido) | | ☐ |
| 8 | SQL transações pendentes | | ☐ |
| 9 | Inventário estável (2× fp) | | ☐ |
| 10 | Backup T0 + SHA-256 + TOC | | ☐ |
| 11 | Wipe definitivo + confirmação vazio | | ☐ |
| 12 | Restore T0 → 23 mig. | | ☐ |
| 13 | Operação E → 35 mig. | | ☐ |
| 14 | `etapa24b8-post-e-validate` | | ☐ |
| 15 | Smoke F Railway (fase posterior, GO **G**) | | ☐ |
| 16 | Critérios parada revisados | | ☐ |
| 17 | **G** e **H** — autorizações **separadas** | | ☐ |

---

## L. Bloqueadores

| ID | Bloqueador | Severidade |
|----|------------|------------|
| B1 | **HOLD start command** não confirmado via CLI | Médio — verificação manual obrigatória |
| B2 | **Script T0 orquestrado** (wipe + backup estável + restore) ainda não versionado como `etapa24b20-*` | Médio — D1 script **rejeita** DB não vazio |
| B3 | Definitivo contém **ensaio D1+E (35 mig.)** — wipe destrutivo necessário antes restore T0 | Esperado — requer GO explícito wipe |
| B4 | **Congelamento prod** sem flag única no código — procedimento operacional a definir | Alto na janela |
| B5 | Webhooks MP ainda apontam **prod** — janela T0–H exige plano reconciliação | Médio |
| B6 | Prod **sem** `WELCOME_CREDIT_HMAC_SECRET`; definitivo **tem** — comportamento venue signup difere até H | Baixo (prod até desligar) |

---

## M. GO/NO-GO para **solicitar autorização** D2/T0

| Dimensão | Veredito |
|----------|----------|
| Readiness técnica (Tier B, guards, runbooks, scripts E/D1) | **GO** para **solicitar** janela |
| Readiness operacional (HOLD manual, congelamento, script T0, horário) | **NO-GO** até B1, B2, B4 resolvidos |
| Execução D2/T0 agora | **NO-GO** — esta etapa é só preflight |

**Autorização a pedir ao operador (duas etapas):**

1. **D2** — preparação + checklist + script T0 + confirm HOLD.  
2. **T0** — congelamento, backup, wipe, restore, E (single window).

---

## N. Próxima etapa recomendada

1. Operador: confirmar **HOLD** no painel Railway (`after-api-definitive`).  
2. Implementar **`etapa24b20-t0-run.js`** (wipe guard + backup T0 + restore + hook E) a partir de `etapa24b7-d1-run.js` + runbook 24B.14.  
3. Definir método de **congelamento** prod (scale-to-zero vs maintenance).  
4. GO explícito: **“Autorizo D2”** then **“Autorizo T0”** com checklist §K preenchido.

---

*Fim 24B.19 — PARAR. Nenhuma alteração remota, backup, wipe, restore ou migration executada.*
