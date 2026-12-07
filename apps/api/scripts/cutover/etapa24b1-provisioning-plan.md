# Etapa 24B.1 — Pré-provisionamento Railway (plano executável)

**Commit:** `0b18e67` · **Branch:** `release/after-v2-202610`  
**Status:** comandos preparados; **nenhuma criação executada**.

---

## Fase 1 — Inventário Railway (read-only)

| Serviço | Tipo | ID (ref.) | Imagem / repo | Região | URL / volume |
|---------|------|-----------|---------------|--------|--------------|
| **after-app** | API prod | `2b63b989-…` | `afterappdev/after-app` | ams | `https://api.app-after.com.br` |
| **Postgres** | DB prod | `2346f2b6-…` | `postgres-ssl:**18**` | ams | vol. **117 MB / 500 MB** |
| **after-api-v2** | API homolog | `42ac154a-…` | mesmo repo | EU West | `after-api-v2-production.up.railway.app` |
| **after-api-v2-db** | DB homolog | `602095e7-…` | `postgres-ssl:**18**` | ams | vol. **0 / 4.9 GB** |

- **Projeto:** `miraculous-growth` (`ff593326-2f49-40e0-8bed-b5c76df0c8a0`)
- **Environment:** `production` (`801b8662-cd4c-4a4c-966e-ccce208e0980`)
- **Nomes planejados:** `after-db-definitive`, `after-api-definitive` → **disponíveis** (não listados)

**Produção intocada:** nenhum comando deste plano referencia deploy em `after-app` / `Postgres`.

---

## Fase 2 — PostgreSQL `after-db-definitive`

### Objetivo

Serviço Postgres **novo**, volume **novo**, `DATABASE_URL` **própria**, **zero** restore nesta sub-etapa.

### Comando preparado (autorização **A**)

```bash
cd apps/api
npx @railway/cli environment production
npx @railway/cli add --database postgres --service after-db-definitive --json
```

### Identificadores a confirmar após create

| Item | Como verificar |
|------|----------------|
| `serviceId` | saída JSON do `add` ou `railway service list` |
| Host interno | variável `DATABASE_URL` / `RAILWAY_PRIVATE_DOMAIN` |
| Versão PG | `railway ssh --service after-db-definitive -- psql -U postgres -d railway -tAc "SHOW server_version;"` → esperado **18.x** (template `postgres-ssl:18` como v2-db) |
| Volume | painel → volume dedicado, **≠** `postgres-volume` prod |

### Isolamento (checklist pós-A)

- [ ] `DATABASE_URL` do definitivo **não** contém `postgres.railway.internal` do serviço **Postgres** prod (host do **novo** serviço).
- [ ] Nenhum **Variable Reference** de `after-app` → `Postgres` no definitivo.
- [ ] Banco vazio: `\dt` → só schema default ou vazio (sem tabelas After).
- [ ] **Não** restaurar `after-api-v2-db`.

### Recursos / custo

- Template observado: **Postgres SSL 18**, volume Railway (homolog: até **~5 GB** plano).
- **Custo mensal exato:** **NÃO CONFIRMADO** — operador: Railway → Project → **Usage** / invoice.
- Estimativa qualitativa: +1 serviço DB ≈ mesmo tier do `after-api-v2-db`.

---

## Fase 3 — API `after-api-definitive`

### Requisitos de deploy (pós-autorização **B**)

| Setting | Valor |
|---------|--------|
| Repo | `afterappdev/after-app` |
| Branch | `release/after-v2-202610` |
| Commit alvo | **`0b18e67`** (pin ou deploy manual) |
| Root directory | **`apps/api`** |
| Build | `npm run build` (Nixpacks / package.json) |
| Domínio prod | **não** associar `api.app-after.com.br` |
| Webhooks MP | **não** apontar painel MP para esta URL |

### CRÍTICO — bloquear `prisma migrate deploy` antes do restore

O repositório compartilha `railway.toml`:

```toml
startCommand = "npx prisma migrate deploy && npm run start:prod"
```

**Não alterar** este arquivo (afeta interpretação futura de prod/homolog).

**Override apenas no serviço `after-api-definitive`** (Railway Dashboard → Service → Settings → **Custom Start Command**):

```sh
sh -c 'echo "HOLD: T0 restore not applied — no migrate" && exec sleep infinity'
```

Efeito:

- Build pode completar (artefato `dist/` validado).
- Runtime **não** executa migrate nem `main.js`.
- **Não** conecta jobs financeiros / HTTP real.

**Healthcheck:** desabilitado ou ignorado até fase **F** (evitar kill do container em hold).

### Comandos preparados (autorização **B**)

```bash
npx @railway/cli add --service after-api-definitive --json
# Configurar root, branch, start override (painel)
# Opcional: railway up --service after-api-definitive --detach  # valida build only
```

### Após restore + autorização **E**

Substituir Custom Start Command por:

```sh
npx prisma migrate deploy && npm run start:prod
```

(igual `railway.toml` @ `0b18e67`, sem editar o repo.)

---

## Fase 4 — Variáveis (tiers)

### A — Provisionamento mínimo (autorização **C**, serviço em **HOLD**)

| Variável | Necessidade | Fonte |
|----------|-------------|--------|
| `DATABASE_URL` | Ref. **`${{after-db-definitive.DATABASE_URL}}`** | Railway reference |
| `NODE_ENV` | `production` | literal |
| `JWT_SECRET` | placeholder ≥32 (smoke futuro) | **N** gerado local |
| `WELCOME_CREDIT_HMAC_SECRET` | ≥32 | **N** cofre (não homolog) |

Opcional hold-safe:

| Variável | Valor hold |
|----------|------------|
| `MERCADO_PAGO_SANDBOX` | `true` (até janela; sem tokens) |
| `CARD_REFUND_RECONCILE_ENABLED` | `false` |
| `PROMO_PUSH_ENABLED` | `false` |

**Não setar na tier A:** tokens MP prod, `MERCADO_PAGO_WEBHOOK_SECRET`, Resend, Firebase (evita side effects se hold falhar).

### B — Smoke remoto (autorização **F**, após **D+E**)

Adicionar: `PUBLIC_API_URL` (URL `*.up.railway.app`), OAuth/R2/Store **copiar política after-app** (presença Et.23), Resend + Firebase se admin push no smoke.

Start command **normal** (migrate + prod). Smoke: `GET /locations/states`, admin 401, harness adaptado.

### C — Janela produção (autorização **G**)

| Variável | Ação |
|----------|------|
| `MERCADO_PAGO_*` | tokens **prod**, `SANDBOX=false`, webhook secret |
| `PUBLIC_API_URL` | `https://api.app-after.com.br` |
| DNS + MP painel | URL definitiva |
| `PROMO_PUSH_*` | conforme política prod |

---

## Fase 5 — Plano de segurança

| Controle | Como |
|----------|------|
| Prod API/DB | Nenhum deploy/vars em `after-app` / `Postgres` |
| Homolog | Não redeploy forçado v2 / v2-db |
| DB novo isolado | Serviço + volume novos |
| API sem tráfego | Start `sleep infinity`; sem domínio prod |
| Webhooks | MP continua prod URL atual; definitivo **fora** do painel MP |
| Pagamentos | Sem tokens MP prod no definitivo até tier C |
| Jobs financeiros | `CARD_REFUND_RECONCILE=false`; API não sobe |
| E-mail / push | Sem Resend/Firebase até smoke acordado |
| R2 | Sem upload; vars R2 só leitura se necessário smoke mídia existente |

### Critérios de interrupção (abortar bloco A/B/C)

- Qualquer comando acidental em `after-app` ou `Postgres` prod.
- Start command sem hold aplicando migrate em DB vazio/errado.
- `DATABASE_URL` apontando para prod ou v2-db homolog.
- Deploy definitivo associado a domínio prod ou webhook MP.
- Migrate deploy executado **antes** restore T0 (**E** antes de **D**).

---

## Fase 6 — Autorizações

Ver `etapa24a-authorization-checklist.md`. **24B.1:** apenas preparar **A, B, C** — **não executar**.

| ID | Autorizado agora? |
|----|-------------------|
| A Criar DB | **Não** — aguarda operador |
| B Criar API | **Não** |
| C Vars mínimas | **Não** |
| D–H | **Não** |

---

## Artefatos

- Comentários executáveis: `etapa24b1-provisioning-commands.ps1`
- Plano completo: este arquivo
- Runbooks anteriores: `etapa24a-definitive-environment.md`, `etapa24a-authorization-checklist.md`
