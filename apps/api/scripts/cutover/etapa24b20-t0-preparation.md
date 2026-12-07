# ETAPA 24B.20 — Preparação do orquestrador D2/T0

**Modo:** implementação local + testes mock · **Sem escrita remota.**  
**Branch:** `release/after-v2-202610`

---

## A. Arquitetura do orquestrador

```
etapa24b20-t0-run.js          CLI (DRY_RUN default | EXECUTE gated)
        │
        ▼
cutover/lib/t0-orchestrator.js   Guards, estados, plano, runDryRun
        │
        ├── t0-constants.js        IDs Railway, hosts, schema 23→35
        ├── t0-inventory.js        SQL inventário + freeze 2×
        └── assert-definitive-db-host.js (existente)
```

**Modos:**

| Modo | Comportamento |
|------|----------------|
| **DRY_RUN** | Valida guards com URLs sintéticas; emite plano JSON; **sem** SSH/pg_dump/wipe/restore/migrate |
| **EXECUTE** | Exige 6 env `=yes`; **não** liga Railway neste runner — retorna exit 3 com plano (implementação remota na janela D2/T0) |

Artefato dry-run: `cutover/etapa24b20-t0-dryrun-plan.json`

---

## B. Dependências reutilizadas

| Componente | Origem |
|------------|--------|
| Backup prod | `etapa20-backup-prod.js`, `etapa24b7-d1-run.js` (`pg_dump` SSH `Postgres`, `-Fc`, SHA-256, `pg_restore --list`) |
| Restore stream | `etapa24b7-d1-run.js` → `pgRestoreToDefinitive` + `assertRestoreServiceCli` |
| Guard destino | `assert-definitive-db-host.js` |
| Migrate E | `etapa24b8-migrate-e-run.js` (`E_AUTHORIZED`, túnel, `prisma migrate deploy`) |
| Pós-E | `etapa24b8-post-e-validate.js` |
| Inventário / fp | `INVENTORY_SQL` em `t0-inventory.js` (extensão do D1) |

---

## C. Estados de execução

Sequência obrigatória (`transitionState`):

1. **PRECHECK** — projeto, serviços, Tier B, 0 deployments, HOLD manual  
2. **FREEZE_VERIFIED** — checklist congelamento + 2× inventário prod (fp estável = evidência auxiliar)  
3. **BACKUP_VERIFIED** — dump T0, SHA-256, TOC, inventário pré/pós, `cmu757…`  
4. **DESTINATION_CLEARED** — wipe definitivo (`WIPE_DEFINITIVE_AUTHORIZED=yes`)  
5. **RESTORE_VERIFIED** — 23 migrations, fp T0, homolog 0  
6. **MIGRATIONS_VERIFIED** — 35 migrations, 0 failed  
7. **FINAL_VALIDATED** — post-e-validate, baseline  
8. **STOPPED** — falha ou abort operador (sem retry automático)

---

## D. Guards

| Guard | Função |
|-------|--------|
| Backup source | `assertBackupSourceService('Postgres')` + host `postgres.railway.internal` |
| Wipe | `assertWipeTarget` — nega `Postgres`, `after-api-v2-db`; exige `after-db-definitive` + host d4a |
| Restore / migrate | `assertRestoreTarget` / `assertMigrateTarget` |
| Dump T0 | `assertBackupFileMeta` — rejeita `after-producao-d1-*.dump`; exige `after-producao-t0-*.dump` |
| EXECUTE | `assertExecuteAuthorization` — 6 variáveis `yes` |
| Identidade | Service IDs em `t0-constants.js` — não confiar só em input CLI |

---

## E. Estratégia de congelamento

Checklist (não executado em 24B.20):

- Bloquear tráfego escrita prod (scale/maintenance — decisão operador)
- Anotar PENDING MP/IAP (`purchases_pending` no inventário)
- Webhooks MP ainda na prod até H — reconciliar após G
- Jobs: `PROMO_PUSH_ENABLED`, `CARD_REFUND_RECONCILE_ENABLED` false
- **Duas leituras** inventário prod; `assertStableFreezeSamples`
- fp estável **não** prova ausência total de writes — combinar com bloqueio de tráfego

Env: `PROD_WRITES_FROZEN_CONFIRMED=yes`, `WEBHOOKS_AND_PENDING_REVIEWED=yes`

---

## F. Backup T0

Fluxo futuro (referência `etapa24b7` / `etapa20`):

1. FREEZE_VERIFIED  
2. Inventário pré  
3. `pg_dump` serviço **Postgres** only  
4. SHA-256 + TOC + bytes  
5. Inventário pós — comparar fp/counts críticos  
6. Abort se divergência material ou migrations ≠ 23  

---

## G. Wipe e restore

**Wipe:** `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` SSH **after-db-definitive** only; exige backup T0 verificado + `WIPE_DEFINITIVE_AUTHORIZED=yes` + API Offline + 0 deployments.

**Restore:** stream `pg_restore` como D1; validar `assertPostRestore` (23 mig., fp, homolog 0, cmu757).

**Anti-D1:** não restaurar dump `after-producao-d1-*` no pipeline T0.

---

## H. Migrations

Após restore: `E_AUTHORIZED=yes` + `etapa24b8-migrate-e-run.js` → **35** migrations, `assertPostMigrate`.

---

## I. Recuperação

| Falha | Ação |
|-------|------|
| Backup | Parar; prod segue; sem wipe |
| Wipe | Parar; analisar; prod intacto |
| Restore | Wipe + retry mesmo dump T0 |
| Migrate E | STOPPED; fix-forward; não downgrade 35→23 |
| Qualquer | Estado **STOPPED**; sem retry automático no orquestrador |

---

## J. Testes executados

```bash
cd apps/api
node --test scripts/etapa24b20-t0-orchestrator.test.js
node scripts/etapa24b20-t0-run.js
node scripts/etapa24b20-t0-run.js --mode execute   # exit 2, sem remoto
```

Cobertura mock: host/serviço errado, prod/homolog wipe, dump D1, backup inválido, freeze fp divergente, inventário, transições de estado, auth EXECUTE, dry-run ok.

**Sem conexões de escrita Railway.**

---

## K. Riscos remanescentes

- **EXECUTE** ainda delega passos remotos aos scripts 24b7/8 — runner unificado na janela é passo seguinte  
- HOLD não verificado via CLI  
- Congelamento prod sem automação no repo  
- Multiline secrets no `variable set` já resolvido em Tier B; T0 não altera vars  

---

## L. GO/NO-GO

| Item | Status |
|------|--------|
| Orquestrador + guards + testes | **GO** |
| Executar D2/T0 real | **NO-GO** até janela + env + HOLD manual + script EXECUTE integrado |

---

## M. Próxima etapa

1. Operador: confirmar HOLD no painel.  
2. GO **“D2”** / **“T0”** com checklist `etapa24b19-preflight-d2t0.md` §K.  
3. Opcional: estender `runExecute` chamando fases 24b7/8 com hooks de estado e baseline `etapa24b20-t0-result.json`.

---

*Fim 24B.20 — PARAR.*
