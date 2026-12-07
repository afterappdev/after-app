# After V2 — Runbook de cutover (Etapa 21)

Referência: branch `release/after-v2-202610`, commit `0b18e67`.  
**Não executar cutover sem aprovação explícita.**

## Princípios

1. **Banco alvo:** PostgreSQL 18 novo e limpo (estratégia A). Sem dados `@after-homolog.invalid` nem venues de homologação.
2. **Schema:** migrations **1→35** após restore do backup T0 (congelamento de escritas).
3. **Recuperação:** manter **schema 35** + binário API **release/after-v2** (commit aprovado). **Não** reverter para `after-app` de 19/10 + schema 23.
4. **Rollback de schema:** **NÃO APROVADO** (VIP `vipBalance`, `WelcomeCreditClaim`, operações pós-cutover).

## Pré-cutover (T-7 a T-1)

| Item | Critério GO | Ferramenta |
|------|-------------|------------|
| Backup T0 | `pg_dump` PG18, SHA-256 registrado, inventário pré/pós inalterado | `etapa20-backup-prod.js` |
| Restore local | 35 migrations, 0 FK inválida, baseline compare OK | `etapa20-local-restore-migrate.js`, `preflight-compare-baseline.js` |
| Homolog no alvo | 0 usuários `@after-homolog.invalid` | `preflight-homolog-graph.js` |
| Conta preservada | `cmu757mou00052ivqxrkrl8yp` presente, passwordHash T0 | `preflight-readonly.js`, baseline |
| Ensaio delta | Sem dup `providerTxId`, fingerprints estáveis pós “recovery” | `etapa20-synthetic-delta.js`, `etapa21-recovery-drill.js` |
| Idempotência | Jest créditos/cupons/welcome OK | ver Etapa 21 matriz |
| Integrações prod | MP produção, HMAC welcome, FCM, R2, Resend conforme checklist | `preflight-env-keys.js` + Railway (somente leitura na homologação) |

## T0 — Congelamento

1. Anunciar janela; reduzir escritas (modo manutenção nos apps se disponível).
2. Backup final read-only → arquivo local com hash.
3. Validar inventário (users, purchases, wallets, coupons) igual ao baseline Etapa 20/21.

## T1 — Restore e migrate

1. Provisionar PG18 (Railway ou equivalente).
2. `pg_restore` / restore do dump T0.
3. `prisma migrate deploy` até migration **35**.
4. `preflight-readonly.js` + `preflight-compare-baseline.js` no novo `DATABASE_URL` (loopback ou via túnel read-only pós-restore).

## T2 — Configuração API definitiva

1. Deploy **only** serviço API v2 (mesmo artefato homologado Etapa 16).
2. Variáveis obrigatórias (ver `.env.example`):
   - `DATABASE_URL`, `JWT_SECRET`, `WELCOME_CREDIT_HMAC_SECRET` (≥32, **mesmo valor em todas as instâncias**)
   - Mercado Pago produção: `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_PUBLIC_KEY`, `MERCADO_PAGO_SANDBOX=false`, webhook secret
   - Store: `GOOGLE_PLAY_*`, `APPLE_*` conforme billing publicado
   - OAuth Apple/Google, Resend, Firebase (admin push), R2
3. **Não** copiar tokens de homolog para produção.

## T3 — Smoke autenticado

- `GET /locations/states` (público)
- Login usuário + venue (conta T0 incl. `cmu757…`)
- Admin 16/16 (bundle homologado)
- Leitura carteira COMMON/VIP; **sem** compra real na janela inicial

## T4 — Monitoramento (primeiras 24h)

- Taxa 5xx, latência, filas webhook MP
- Alertas: dup `providerTxId`, saldo negativo, obligation aberta anômala
- Logs webhook MP (200 + purchase já PAID = idempotente)

## Recuperação pós-falha (schema 35)

1. **Falha de boot / crash:** reiniciar instâncias API; banco **inalterado**; verificar fingerprints (purchases, wallets, refund audit).
2. **Falha de endpoint:** rollback de **deploy** para último commit v2 estável; **não** downgrade de schema.
3. **Corrupção parcial improvável:** restore backup T0 + replay manual de operações financeiras **somente** com trilha auditável (MP order id, `providerTxId`); webhooks idempotentes permitem replay seguro de confirmações **se** purchase ainda PENDING.
4. **Perda de dados pós-cutover:** restore último backup **após** cutover (obrigatório política de backup contínuo PG18); estratégia schema 23 **não** preserva VIP/welcome.

## Etapa 22 — evidências adicionais

- HTTP pós-recovery: `etapa22-local-harness.js` (porta **3022**, DB `after_etapa22_work`).
- Concorrência cupons: `SELECT … FOR UPDATE` na linha do cupom + cenários A–E no harness.
- Admin smoke: dashboard, contas, cidades, stats, vendas, cupons, denúncias (ADMIN sintético no clone).
- Rebuild `dist/` obrigatório antes do ensaio (rotas admin `cities`/`stats`).

## Critérios GO / NO-GO

### GO (todos obrigatórios)

- [ ] Backup T0 validado (hash + inventário)
- [ ] Restore 35/35 local ou ensaio equivalente aprovado
- [ ] 0 homolog no banco alvo
- [ ] `WELCOME_CREDIT_HMAC_SECRET` configurado no serviço **definitivo**
- [ ] Mercado Pago produção + webhook URL apontando para API definitiva
- [ ] Matriz idempotência: cenários PAID/refund/welcome/IAP **comprovados** (constraint ou CAS transacional)
- [ ] Ensaio recuperação schema 35: fingerprints inalterados, dup TX bloqueada
- [ ] Versões publicadas dos apps **confirmadas** compatíveis com endpoints VIP/welcome/billing **ou** plano de atualização forçada aceito

### NO-GO (qualquer um)

- Rollback dependente de schema 23 para operações financeiras novas
- Homologação no banco de produção
- Segredo welcome ausente no serviço definitivo
- Duplicação comprovada de crédito/compra em ensaio
- Impossibilidade de preservar operações financeiras pós-cutover na recuperação escolhida

## Responsáveis (preencher na janela)

| Integração | Responsável | Momento |
|------------|-------------|---------|
| Railway PG18 + API | Ops | T1–T2 |
| Mercado Pago webhook | Ops + Finance | T2 |
| Google Play / App Store | Mobile | Pré-T0 |
| Cloudflare Pages / DNS | Ops | Após smoke API |
| Firebase / Resend | Ops | T2 |
