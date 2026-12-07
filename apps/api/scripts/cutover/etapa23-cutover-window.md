# Plano de janela — cutover After V2 (Etapa 23)

**Referência:** commit `0b18e67`, branch `release/after-v2-202610`.  
**Não executar** até aprovação explícita pós-relatório Etapa 23.

## T-7 … T-1 (preparação)

| Atividade | Responsável | Evidência |
|-----------|-------------|-----------|
| Confirmar backup Etapa 20 (SHA-256) | Ops | `after-producao-etapa20-20261023.dump` |
| Ensaio local 35/35 + harness Etapa 22 | Eng | `etapa22-local-harness.js` exit 0 |
| Matriz de variáveis definitivo | Ops | `etapa22-env-matrix.md` |
| versionCode Android (Play Console) | Mobile | Captura / export |
| Gerar `WELCOME_CREDIT_HMAC_SECRET` (≥32) **uma vez** | Ops | Cofre; **não** versionar |
| Provisionar **novo** PG18 (não promover v2-db contaminado) | Ops | Railway ou host aprovado |

## T0 — Congelamento

1. Comunicação de janela; apps em manutenção leve se possível.
2. `pg_dump` produção (read-only) → arquivo + hash + inventário (`etapa20-backup-prod.js`).
3. Parar escritas no serviço **definitivo** (ainda não público) até restore concluído.

## T1 — Banco definitivo (PG18 limpo)

1. Restore dump T0 no PG18 novo.
2. `prisma migrate deploy` → **35** migrations.
3. `preflight-readonly.js` + `preflight-compare-baseline.js` + `preflight-homolog-graph.js` (0 homolog).
4. Conta `cmu757mou00052ivqxrkrl8yp` presente; passwordHash T0.

**Critério de parada:** homolog no alvo, FK inválida, migration < 35, baseline divergente.

## T2 — Serviço API definitivo (schema 35)

1. Deploy artefato **`0b18e67`** (mesmo de `after-api-v2` homologado).
2. Root directory: `apps/api`.
3. Variáveis: copiar **política prod** de `after-app` **exceto**:
   - `DATABASE_URL` → PG18 novo
   - `WELCOME_CREDIT_HMAC_SECRET` → valor novo único (todas instâncias)
   - `MERCADO_PAGO_*` → produção (`SANDBOX=false`)
   - **Não** copiar tokens de homolog v2-db
4. Webhook MP → URL **definitiva** + secret de produção.

## T3 — Smoke (sem pagamento real)

- Público: `GET /locations/states`
- Admin 401 sem token; 200 autenticado (8+ rotas Etapa 22)
- Login OAuth smoke (opcional)
- MP webhook teste **sandbox** ou assinatura inválida → 401 (não 500)

## T4 — Go-live

1. DNS `api.app-after.com.br` → serviço definitivo (após GO).
2. Monitoramento 24h: 5xx, webhook dup, saldos.
3. Backup contínuo PG18 pós-cutover.

## Recuperação (schema 35 only)

- Reinício / redeploy **`0b18e67`** — **não** downgrade schema 23.
- Replay webhook MP idempotente (purchase PENDING → PAID).
- Restore PG18 último backup se corrupção.
