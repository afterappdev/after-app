# ETAPA 24B.14 — Consolidação D1+E+F e runbook de cutover

**Modo:** planejamento · **Commit:** `0b18e67` · **Branch:** `release/after-v2-202610`  
**Não executar D2/T0, G ou H sem autorização explícita.**

## Evidências (artefatos — não alterar)

| Op | Arquivo | Veredito |
|----|---------|----------|
| D1 | `etapa24b7-d1-baseline.json` | Restore prod → definitivo; 23 mig.; fp `e5f6d4c2…` |
| E | `etapa24b8-e-baseline.json` | 35 mig.; fp preservado; prod 23 intacto |
| F1 | `etapa24b11-f-onda1-result.json` | 4/4 HTTP; localhost |
| F2 | `etapa24b12-f-onda2-result.json` | 8/8 admin GET; JWT efêmero |

**Fingerprint canônico T0/D1/E/F:** `e5f6d4c2c5fbc833ff70d069ae41a94b`  
**Contagens:** 16 users (1 ADMIN) · 1 cupom · 2 resgates · 10 denúncias · 0 homolog

**Backup D1:** `C:\After-Backups\after-producao-d1-20261023-121530.dump` · SHA-256 `c6b2b2bd…`

## Estado Railway (referência)

| Serviço | Papel | Schema / estado |
|---------|--------|-----------------|
| `Postgres` | Prod legado | 23 mig. · `postgres.railway.internal` |
| `after-db-definitive` | Alvo cutover | **35 mig.** · clone D1+E (**descartável** até T0) |
| `after-api-definitive` | API v2 | **HOLD** · **0 deployments** |
| `after-app` | Prod API | Inalterado na trilha 24B |

## Aviso crítico — clone D1+E ≠ produção

O banco definitivo atual é **ensaio**. Na janela **D2/T0**: **wipe completo** → restore backup **T0** (prod congelada) → **reaplicar E** (12 mig.) → smoke → só então G/H.

---

## Plano D2/T0 (não executar)

### D2 — Preparação janela

1. GO/NO-GO operador + checklist Tier B abaixo.
2. Comunicação de manutenção; apps mobile/web se aplicável.
3. Confirmar `after-api-definitive` ainda sem tráfego público.

### T0 — Congelamento e backup

1. Parar novas escritas prod (modo manutenção / scale API read-only se disponível).
2. Confirmar ausência de transações PENDING críticas (MP orders, purchases PENDING) — consulta read-only.
3. `pg_dump -Fc` via `etapa20-backup-prod.js` adaptado → `after-producao-t0-<ts>.dump`.
4. SHA-256 + TOC + inventário SQL (users, fp, coupons, migrations=23).
5. **Critério parada:** inventário instável durante dump → estender congelamento.

### T0 — Reset definitivo e restore

1. Guard: `assertDefinitiveRestoreTarget` + service `after-db-definitive` only.
2. **Wipe** schema public (autorização D2): `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` **somente** definitivo.
3. `pg_restore` T0 → definitivo (modelo D1: túnel ou SSH stream).
4. Inventário: deve bater T0 (fp esperado do snapshot T0, não assumir igual D1 se houve drift).

### T0 — Operação E (reapply)

1. `etapa24b8-migrate-e-run.js` ou `prisma migrate deploy` com túnel + guard.
2. Validar 35 mig., fp T0 preservado, 0 homolog.

### T0 — Validação

- `preflight-readonly.js` / SSH inventário equivalente
- FK inválidas = 0
- `cmu757mou00052ivqxrkrl8yp` presente

---

## Plano G/H — Ativação (não executar)

### G — Tier B + deploy controlado

1. Copiar variáveis **prod** `after-app` → `after-api-definitive` (lista em § Pendências).
2. Manter `DATABASE_URL` → `after-db-definitive`.
3. `MERCADO_PAGO_SANDBOX=false`; webhook URL apontando host **temp** Railway ou final.
4. Remover HOLD: start command `prisma migrate deploy && npm run start:prod` **somente** após DB T0+E validado (migrate deve no-op 35/35).
5. Health: `GET /locations/states`.
6. Smoke Railway URL (não DNS): público + admin (login real ou JWT **prod** secret — não efêmero).

### H — Cutover tráfego

1. Cloudflare/DNS: `api.app-after.com.br` → `after-api-definitive`.
2. MP: webhook produção → URL final + secret.
3. Monitor 24h: 5xx, webhooks, saldos.
4. Manter `Postgres` + `after-app` **offline** ou read-only archive — **não** rollback schema 23.

---

## Recuperação

| Cenário | Ação |
|---------|------|
| Antes DNS (G sem H) | Redeploy/offline API definitiva; prod intacta |
| Após H com escritas schema 35 | **Não** restore schema 23; fix-forward @ `0b18e67`; restore PG **backup pós-T0** se corrupção |
| Webhook perdido na janela | Replay idempotente MP + reconcile manual |
| Rollback app antiga | **NO-GO** se dados VIP/welcome no definitivo |

---

## Checklist resumido

Ver relatório Etapa 24B.14 seção H (matriz operacional).
