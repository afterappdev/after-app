# ETAPA 24B.17 — Preflight final Tier B apply

**Modo:** READ-ONLY · **Nenhuma variável Railway alterada.**  
**Branch:** `release/after-v2-202610` · **Commit:** `0b18e67`  
**Revalidação inventário:** `2026-10-23` (`etapa24b15-tier-b-audit.js`)

**Manifesto (sem segredos):** [`etapa24b17-tier-b-apply-manifest.json`](etapa24b17-tier-b-apply-manifest.json)

---

## A. Inventário reconciliado

| Métrica | Esperado | Observado | OK |
|---------|----------|-----------|-----|
| Custom `after-app` | 40 | 40 | Sim |
| Custom `after-api-definitive` | 7 | 7 | Sim |
| Exclusivas prod | 36 | 36 | Sim |
| Exclusivas definitivo | 3 | 3 | Sim |
| Compartilhadas | 4 | 4 | Sim |

**Compartilhadas:** `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`, `MERCADO_PAGO_SANDBOX`.

**Sobreposição entre grupos (36 exclusivas prod):** resolvida com **uma ação principal por chave**. As 4 URLs aparecem no manifesto histórico “29 integrações” como chaves a preencher, mas a **classificação oficial** aqui é **ADAPTAR** (não **COPIAR_LITERAL**), evitando contagem dupla: **25 + 4 + 7 = 36**.

| Grupo | Qtd | Soma parcial |
|-------|-----|--------------|
| COPIAR_LITERAL | 25 | 25 |
| ADAPTAR | 4 | 29 |
| OMITIR | 7 | **36** |

**Inconsistências:** nenhuma (`missing_from_partition` e `extra_in_partition` vazios).

---

## B. Classificação exata das 36 chaves (uma linha cada)

| # | Variável | Ação principal | Fase write | Nota |
|---|----------|----------------|------------|------|
| 1 | `ADMIN_EMAIL` | OMITIR | — | Seed only |
| 2 | `ADMIN_PASSWORD` | OMITIR | — | Seed only |
| 3 | `APPLE_APP_APPLE_ID` | COPIAR_LITERAL | prep | IAP Production |
| 4 | `APPLE_BUNDLE_ID` | COPIAR_LITERAL | prep | |
| 5 | `APPLE_KEY_ID` | COPIAR_LITERAL | prep | Sign in with Apple |
| 6 | `APPLE_PRIVATE_KEY` | COPIAR_LITERAL | prep | |
| 7 | `APPLE_REDIRECT_URI` | ADAPTAR | prep→G/H | Console Apple |
| 8 | `APPLE_SERVICE_ID` | COPIAR_LITERAL | prep | |
| 9 | `APPLE_SHARED_SECRET` | COPIAR_LITERAL | prep | Legacy receipts |
| 10 | `APPLE_TEAM_ID` | COPIAR_LITERAL | prep | |
| 11 | `APPLE_TOKEN_ENCRYPTION_KEY` | COPIAR_LITERAL | prep | **Idêntico prod** |
| 12 | `FIREBASE_SERVICE_ACCOUNT_JSON` | COPIAR_LITERAL | prep | FCM admin |
| 13 | `GOOGLE_CLIENT_ID` | COPIAR_LITERAL | prep | |
| 14 | `GOOGLE_CLIENT_IDS` | COPIAR_LITERAL | prep | Mobile idToken |
| 15 | `GOOGLE_CLIENT_SECRET` | COPIAR_LITERAL | prep | |
| 16 | `GOOGLE_PLAY_PACKAGE_NAME` | COPIAR_LITERAL | prep | |
| 17 | `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | COPIAR_LITERAL | prep | |
| 18 | `GOOGLE_REDIRECT_URI` | ADAPTAR | prep→G/H | Google Cloud |
| 19 | `MERCADO_PAGO_ACCESS_TOKEN` | COPIAR_LITERAL | prep | Prod cred; sandbox true |
| 20 | `MERCADO_PAGO_PUBLIC_KEY` | COPIAR_LITERAL | prep | |
| 21 | `MERCADO_PAGO_WEBHOOK_SECRET` | COPIAR_LITERAL | prep | Sem alterar URL MP |
| 22 | `OAUTH_REDIRECT_ORIGINS` | COPIAR_LITERAL | prep | |
| 23 | `PUBLIC_API_URL` | ADAPTAR | prep→G/H | DNS / Railway temp |
| 24 | `PUBLIC_APP_URL` | ADAPTAR | prep→G | Links e-mail |
| 25 | `R2_ACCESS_KEY_ID` | COPIAR_LITERAL | prep | |
| 26 | `R2_ACCOUNT_ID` | COPIAR_LITERAL | prep | |
| 27 | `R2_BUCKET` | COPIAR_LITERAL | prep | Mesmo bucket T0 |
| 28 | `R2_PUBLIC_URL` | COPIAR_LITERAL | prep | CDN existente |
| 29 | `R2_SECRET_ACCESS_KEY` | COPIAR_LITERAL | prep | |
| 30 | `RESEND_API_KEY` | COPIAR_LITERAL | prep | |
| 31 | `RESEND_FROM` | COPIAR_LITERAL | prep | |
| 32 | `SMTP_FROM` | OMITIR | — | Legado |
| 33 | `SMTP_HOST` | OMITIR | — | Legado |
| 34 | `SMTP_PASSWORD` | OMITIR | — | Legado |
| 35 | `SMTP_PORT` | OMITIR | — | Legado |
| 36 | `SMTP_USER` | OMITIR | — | Legado |

---

## C. Proteção Tier A (7 variáveis no definitivo)

| Variável | Presente def | Preservar | Verificação 24B.17 |
|----------|--------------|-----------|---------------------|
| `DATABASE_URL` | Sim | **Sim** — host `postgres-d4a.railway.internal` | OK |
| `JWT_SECRET` | Sim | **Sim** — não rotacionar no Tier B | OK |
| `NODE_ENV` | Sim | **Sim** — `production` | OK |
| `MERCADO_PAGO_SANDBOX` | Sim | **Sim** — manter `true` até **G** | OK |
| `WELCOME_CREDIT_HMAC_SECRET` | Sim | **Sim** — não copiar de prod (prod ausente) | OK |
| `PROMO_PUSH_ENABLED` | Sim | **Sim** — `false` | OK |
| `CARD_REFUND_RECONCILE_ENABLED` | Sim | **Sim** — `false` | OK |

**JWT:** literal duplicado prod/def (fp SHA256 prefixo `931d04debb270de6`); **não** referência `${{after-app.*}}` (`prod_ref`/`def_ref` false).

**WELCOME:** fp prefixo `c6591fc0d8b3f1fb` — baseline para guard pós-apply.

**Tier B apply:** nenhum `set` nas 7 chaves acima.

---

## D. Apple e segredos criptográficos

| Segredo | Ação Tier B | Compatibilidade T0 |
|---------|-------------|-------------------|
| `APPLE_TOKEN_ENCRYPTION_KEY` | COPIAR_LITERAL **idêntico** | Refresh tokens Apple cifrados no DB |
| `APPLE_PRIVATE_KEY` | COPIAR_LITERAL | Sign in with Apple |
| `WELCOME_CREDIT_HMAC_SECRET` | **Preservar Tier A** | Claims `WelcomeCreditClaim` — alterar = risco double credit |
| `JWT_SECRET` | **Preservar** | Sessões JWT existentes |
| `MERCADO_PAGO_WEBHOOK_SECRET` | COPIAR_LITERAL | HMAC webhooks (URL MP inalterada nesta fase) |

Nenhum outro segredo de repouso além de Apple encryption + welcome HMAC exige paridade byte-a-byte com prod no dump T0.

---

## E. Mercado Pago

| Item | Prep (HOLD + Tier B) | Fase G | Fase H |
|------|----------------------|--------|--------|
| Access / Public / Webhook secret | COPIAR_LITERAL | Usar com `SANDBOX=false` só após GO | Webhook URL definitiva |
| `MERCADO_PAGO_SANDBOX` | **Manter `true`** | Set `false` com GO | — |
| Painel webhook | **Não alterar** | URL temp `*.up.railway.app` opcional | `api.app-after.com.br` |
| Pagamentos prod | **Bloqueados** (sandbox true + HOLD) | Smoke controlado | Tráfego real |
| Idempotência / PENDING T0 | — | Reconcile + fila MP | Desligar webhook prod |

---

## F. OAuth / Firebase / Resend / R2

Todas as chaves abaixo têm nome exato alinhado ao Railway prod e estratégia no manifesto.

| Variável | Estratégia | Fase | Dependência | Risco prep | Validação pós-apply |
|----------|------------|------|-------------|------------|---------------------|
| `GOOGLE_CLIENT_ID` | COPIAR_LITERAL | prep | Google Cloud | Baixo HOLD | presença |
| `GOOGLE_CLIENT_SECRET` | COPIAR_LITERAL | prep | Google Cloud | Baixo | presença |
| `GOOGLE_CLIENT_IDS` | COPIAR_LITERAL | prep | Apps publicados | Baixo | presença |
| `GOOGLE_REDIRECT_URI` | ADAPTAR | G/H | Google console | Med pós-deploy | callback 302 |
| `OAUTH_REDIRECT_ORIGINS` | COPIAR_LITERAL | prep | — | Baixo | presença |
| `PUBLIC_API_URL` | ADAPTAR | G/H | DNS/Railway | Med | GET público |
| `PUBLIC_APP_URL` | ADAPTAR | G | Web app | Baixo | link exclusão |
| `APPLE_*` (exc. redirect) | COPIAR_LITERAL | prep | Apple Dev | Med | presença |
| `APPLE_REDIRECT_URI` | ADAPTAR | G/H | Apple Dev | Med | callback |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | COPIAR_LITERAL | prep | Firebase | Med pós-G | log FCM |
| `RESEND_API_KEY` | COPIAR_LITERAL | prep | Resend | Med pós-G | configured flag |
| `RESEND_FROM` | COPIAR_LITERAL | prep | Resend | Baixo | presença |
| `R2_*` (5) | COPIAR_LITERAL | prep | Cloudflare | Med | presença; HEAD mídia na G |

**Chamadas externas:** nenhuma executada em 24B.17.

---

## G. Garantia de ausência de deploy

| Evidência | Resultado |
|-----------|-----------|
| `deployment list --service after-api-definitive --json` | **`[]`** (0 deployments) |
| `railway status` (recursos) | `after-api-definitive`: **Offline** |
| Start command esperado | HOLD `sleep infinity` (override serviço — confirmar painel antes do write) |

**Mecanismo para apply sem deploy:**

- CLI (doc Railway): `railway variable set ... --skip-deploys` — variáveis commitadas sem redeploy.
- Dashboard: staged changes; **Alt+Deploy** commit sem redeploy.

**Veredito:** **GO condicional** — Tier B apply autorizável **somente** se operador usar **`--skip-deploys`** (ou equivalente staged sem deploy) **e** revalidar `deployment list` vazio após cada lote.

**NO-GO** se: apply via CLI sem `--skip-deploys`, ou surgir deployment ativo sem GO, ou HOLD removido.

**Nota operacional:** preferir `variables --json` + scripts locais; evitar `railway variables` em modo tabela (pode exibir valores no terminal).

---

## H. Manifesto de aplicação

Ver JSON [`etapa24b17-tier-b-apply-manifest.json`](etapa24b17-tier-b-apply-manifest.json):

- **COPIAR_LITERAL:** 25 nomes
- **ADAPTAR:** 4 nomes
- **OMITIR:** 7 nomes
- **Tier A preservadas:** 7 nomes
- Ordem, guards, parada, pós-validação, recuperação

---

## I. Riscos

| Risco | Mitigação |
|-------|-----------|
| Redeploy acidental ao set var | `--skip-deploys` + checklist pós |
| Sobrescrever Tier A | Allowlist skip no script apply |
| MP prod com sandbox false cedo | Guard `MERCADO_PAGO_SANDBOX=true` |
| JWT/welcome fp drift | Snapshot hash pré/pós |
| Webhook duplo (futuro H) | Uma URL MP ativa |
| CLI vaza segredo no TTY | `--json` + audit keys-only |

---

## J. GO / NO-GO — Tier B Apply (write)

| Critério | Status |
|----------|--------|
| Partição 36 sem buracos/duplicatas | **GO** |
| Tier A validado | **GO** |
| Manifesto + dry-run 24B.16 | **GO** |
| 0 deployments + Offline | **GO** |
| Compromisso `--skip-deploys` | **GO condicional** |
| HOLD confirmado no painel | **Pendente operador** (não verificado via API nesta etapa) |
| Cofre com 25+4 valores | **Pendente operador** |

**Veredito:** **GO técnico** para iniciar **24B.18 Tier B Apply** com guards do manifesto. **NO-GO operacional** até operador confirmar HOLD + cofre + procedimento skip-deploy.

---

## K. Próxima operação recomendada

1. Operador: confirmar start command HOLD no painel `after-api-definitive`.
2. GO explícito: **“Tier B Apply 24B.18”**.
3. Executar writes com `--skip-deploys`, manifesto JSON, guards fp/host.
4. Parar; **não** D2/T0 / G / H sem autorização separada.

---

*Fim 24B.17 — PARAR. Nenhuma alteração remota.*
