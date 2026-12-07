# ETAPA 24B.16 — Tier B apply (dry-run)

**Modo:** READ-ONLY / planejamento · **Nenhuma alteração Railway executada nesta etapa.**  
**Projeto:** `miraculous-growth` · **Environment:** `production`  
**Branch:** `release/after-v2-202610` · **Commit:** `0b18e67`  
**Revalidação:** `2026-10-23T16:03:06Z` (`node scripts/etapa24b15-tier-b-audit.js`)

| Recurso | Nome | ID |
|---------|------|-----|
| API prod | `after-app` | `2b63b989-66a8-49ad-b10d-8602e9f90b69` |
| API definitiva | `after-api-definitive` | `da9dc018-2b77-408a-9318-52da8e0cb95c` |
| DB definitivo | `after-db-definitive` | `8ed47105-18d9-49b8-8855-1bd52ead9189` |

**Estado API definitiva:** HOLD (`sleep infinity`), **0 deployments**.  
**Schema definitivo (ensaio D1+E):** 35 migrations — **descartável** até D2/T0.

---

## A. Inventário reconciliado

### Contagens (variáveis customizadas, excl. `RAILWAY_*`)

| Métrica | Valor | Confirmado |
|---------|-------|------------|
| `after-app` | **40** | Sim |
| `after-api-definitive` | **7** (Tier A) | Sim |
| Só prod | **36** | Sim |
| Só definitivo | **3** | Sim |
| Nomes compartilhados | **4** | Sim |

**Compartilhadas:** `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`, `MERCADO_PAGO_SANDBOX`.

**Host DATABASE_URL (hostname only):**

| Serviço | Host |
|---------|------|
| `after-app` | `postgres.railway.internal` (prod legado) |
| `after-api-definitive` | `postgres-d4a.railway.internal` (definitivo) |

**Flags divergentes (valores não secretos):**

| Variável | `after-app` | `after-api-definitive` |
|----------|-------------|-------------------------|
| `MERCADO_PAGO_SANDBOX` | `false` | `true` |
| `PROMO_PUSH_ENABLED` | ausente (= off no código) | `false` |
| `CARD_REFUND_RECONCILE_ENABLED` | ausente (= off) | `false` |
| `WELCOME_CREDIT_HMAC_SECRET` | **ausente** | **set** (Tier A) |

### Reconciliação **36 chaves ausentes** vs **~33 candidatas à cópia**

| Conceito | Contagem | Explicação |
|----------|----------|------------|
| **36** | `only_on_prod` | Gap bruto entre serviços — tudo que prod tem e definitivo não tem. |
| **29** | cópia literal recomendada | 36 − **2** (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) − **5** (`SMTP_*` legado). |
| **4** | **adaptar**, não copiar cegamente | `PUBLIC_API_URL`, `PUBLIC_APP_URL`, `GOOGLE_REDIRECT_URI`, `APPLE_REDIRECT_URI` — prod aponta para host/DNS prod; na preparação usar placeholders ou URL Railway **temp**; valores finais na **G/H**. |
| **33 ações Tier B** (planejamento) | **29 + 4** | Número usado nos runbooks anteriores = integrações a replicar **mais** URLs/redirects a ajustar — **não** 33 `railway variables set` idênticos ao prod. |
| **7** | não copiar / decisão operador | 2 admin seed + 5 SMTP (Resend é caminho documentado; SMTP só se operador provar uso ativo). |
| **3** | nunca sobrescrever no definitivo | `WELCOME_CREDIT_HMAC_SECRET`, `PROMO_PUSH_ENABLED`, `CARD_REFUND_RECONCILE_ENABLED`. |
| **4 compartilhadas** | política, não “bulk copy” | `DATABASE_URL` manter definitivo; `JWT_SECRET` manter valor atual; `NODE_ENV` já `production`; `MERCADO_PAGO_SANDBOX` alinhar a `false` só na **G**. |

**Preflight (`preflight-env-keys.js`):** 37 chaves de integração **missing** no definitivo = 36 de prod + `PROMO_PUSH_ALLOWLIST_USER_IDS` (ausente em **ambos** no Railway — opcional no código).

**Chaves usadas pelo código mas ausentes no Railway (ambos):** `MERCADO_PAGO_WEBHOOK_URL` (só painel MP / `.env.example`), `PROMO_PUSH_*` tuning (defaults no código).

---

## B. Matriz variável por variável

Legenda: **P** = presente · **—** = ausente · **Obr** = obrigatória para feature · **Fase** = preparação (Tier B write em HOLD), **G**, **H** · **Risco** = alto/med/baixo se API sair de HOLD cedo.

### Core e Tier A

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. serviço | Pendência operador |
|----------|------|-----|--------|-----|------------|------|-------|---------------|--------------|-------------------|
| `DATABASE_URL` | P | P | Sim | Sim | **Manter** definitivo (`postgres-d4a…`); **nunca** copiar prod | preparação | Alto se trocado | `etapa24b4-verify-db-ref.js` / hostname | `after-db-definitive` | — |
| `JWT_SECRET` | P | P | Sim | Sim | **Manter** (fp SHA256 prefixo `931d04de…` **igual** prod — continuidade de sessão); **não** usar `${{after-app.JWT_SECRET}}` (acoplamento ao serviço a descomissionar) | preparação | Alto se rotacionar antes de H | presença + fp match cofre; smoke login pós-G | nenhum | Rotação pós-H? |
| `NODE_ENV` | P | P | Sim | Sim | **Manter** `production` | preparação | Baixo | valor `production` | — | — |
| `WELCOME_CREDIT_HMAC_SECRET` | — | P | Sim | Sim (venue signup) | **Manter** Tier A; **não** copiar de prod (prod não tem) | preparação | **Crítico** se alterar | presença; fp estável `c6591fc0…`; cadastro venue smoke | — | Prod ganhará secret só se operador quiser paridade pré-cutover |
| `MERCADO_PAGO_SANDBOX` | P (`false`) | P (`true`) | Sim | Sim | **Adaptar** → `false` na **G** (não copiar cegamente na preparação) | **G** | Alto se `false` com API exposta antes de T0 | `isMercadoPagoSandbox()` + smoke card/PIX | MP | Confirmar par prod vs teste no cofre |

### Mercado Pago

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `MERCADO_PAGO_ACCESS_TOKEN` | P | — | Sim | Sim (card/PIX prod) | **Copiar** do cofre prod (mesmo valor que prod enquanto mesma conta MP) | preparação* | Med se deploy + sandbox false | presença; prefixo classificado no log interno (sem exportar) | MP | *Seguro em HOLD |
| `MERCADO_PAGO_PUBLIC_KEY` | P | — | Sim | Sim | **Copiar** | preparação* | Baixo em HOLD | presença | MP | — |
| `MERCADO_PAGO_WEBHOOK_SECRET` | P | — | Sim | Sim (HMAC webhook) | **Copiar** (mesmo secret até H; depois pode manter se URL única) | preparação* | Med após G se URL temp registrada no MP | presença; diagnose script local only | MP painel | **Não** alterar URL MP nesta etapa |
| `MERCADO_PAGO_WEBHOOK_URL` | — | — | Doc/card-test | Não (painel) | **Gerar** na G (URL `*.up.railway.app`) / **H** (`api.app-after.com.br/.../mercadopago`) | G/H | Alto | POST teste sandbox only após GO | MP | Registrar só com GO |

### Google OAuth

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `GOOGLE_CLIENT_ID` | P | — | Sim | Sim | **Copiar** | preparação | Baixo em HOLD | presença | Google Cloud | Conferir console vs app publicado |
| `GOOGLE_CLIENT_SECRET` | P | — | Sim | Sim | **Copiar** | preparação | Med | presença | Google Cloud | — |
| `GOOGLE_CLIENT_IDS` | P | — | Sim | Opc (nativo) | **Copiar** | preparação | Baixo | presença | Play/App IDs | Validar IDs dos binários store |
| `GOOGLE_REDIRECT_URI` | P | — | Sim | Sim | **Adaptar** (temp Railway ou prod até H) | G/H | Med | OAuth callback 302 | Google console | URIs autorizadas no console |
| `OAUTH_REDIRECT_ORIGINS` | P | — | Sim | Sim | **Copiar** (origens web) | preparação | Baixo | parse allowlist | — | — |
| `PUBLIC_API_URL` | P | — | Sim | Sim | **Adaptar** G temp / H final | G/H | Med | links e uploads | DNS | — |

### Apple Sign-In (web)

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `APPLE_SERVICE_ID` | P | — | Sim | Sim | **Copiar** | preparação | Baixo | presença | Apple Dev | — |
| `APPLE_TEAM_ID` | P | — | Sim | Sim | **Copiar** | preparação | Baixo | presença | Apple Dev | — |
| `APPLE_KEY_ID` | P | — | Sim | Sim | **Copiar** | preparação | Baixo | presença | Apple Dev | — |
| `APPLE_PRIVATE_KEY` | P | — | Sim | Sim | **Copiar** | preparação | Med | presença | Apple Dev | — |
| `APPLE_REDIRECT_URI` | P | — | Sim | Sim | **Adaptar** G/H | G/H | Med | callback Apple | Apple Dev | Return URLs |
| `APPLE_TOKEN_ENCRYPTION_KEY` | P | — | Sim | Sim se Apple cfg | **Copiar** (32 bytes B64 — **mesmo** valor prod para tokens já cifrados no DB T0) | preparação | **Alto** se valor diferente | decrypt smoke Apple web | — | Nunca rotacionar no cutover |

### Store billing (IAP)

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `GOOGLE_PLAY_PACKAGE_NAME` | P | — | Sim | Sim | **Copiar** | preparação | Baixo | presença | Play Console | Confirmar `com.r2p.after.after_app` no APK/AAB live |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | P | — | Sim | Sim | **Copiar** | preparação | Med | presença | Google Play | API access ativo |
| `APPLE_BUNDLE_ID` | P | — | Sim | Sim | **Copiar** | preparação | Baixo | presença | App Store Connect | Confirmar bundle live |
| `APPLE_SHARED_SECRET` | P | — | Sim | Opc (legacy PKCS#7) | **Copiar** | preparação | Baixo | presença | ASC | StoreKit2 não depende |
| `APPLE_APP_APPLE_ID` | P | — | Sim | Sim (Production IAP) | **Copiar** | preparação | Baixo | presença | ASC | ID numérico do app |

### E-mail

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `RESEND_API_KEY` | P | — | Sim | Opc* | **Copiar** | preparação | Med se API live + fluxo exclusão | presença; `isResendConfigured()` | Resend | *Obrigatório se exclusão conta em prod |
| `RESEND_FROM` | P | — | Sim | Opc | **Copiar** | preparação | Baixo | presença | Resend | Domínio verificado |
| `SMTP_HOST` | P | — | Legado | Opc | **Omitir** (default Resend) ou copiar se operador confirmar SMTP ativo | E / nunca | Baixo | N/A | — | **Decisão:** SMTP ainda usado? |
| `SMTP_USER` | P | — | Legado | Opc | **Omitir** | E | Baixo | — | — | idem |
| `SMTP_PASSWORD` | P | — | Fallback Resend parse | Opc | **Omitir** | E | Baixo | — | — | idem |
| `SMTP_PORT` | P | — | Legado | Opc | **Omitir** | E | Baixo | — | — | idem |
| `SMTP_FROM` | P | — | Legado | Opc | **Omitir** | E | Baixo | — | — | idem |

### Firebase / push

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | P | — | Sim | Opc | **Copiar**; push só quando API live + chamada admin | preparação | Med pós-G | presença; log “FCM desabilitado” se inválido | Firebase | Projeto FCM admin |
| `PROMO_PUSH_ENABLED` | — | P (`false`) | Sim | Opc | **Manter** `false` | preparação | **Alto** se `true` | flag exact `true` only | FCM | — |
| `PROMO_PUSH_ALLOWLIST_USER_IDS` | — | — | Sim | Opc | **Omitir** ou set allowlist restrita antes de teste | G | Alto | allowlist parse | — | Só testes controlados |

### R2

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `R2_ACCOUNT_ID` | P | — | Sim | Sim (uploads) | **Copiar** | preparação | Baixo em HOLD | presença | Cloudflare R2 | — |
| `R2_ACCESS_KEY_ID` | P | — | Sim | Sim | **Copiar** | preparação | Med | presença | R2 | — |
| `R2_SECRET_ACCESS_KEY` | P | — | Sim | Sim | **Copiar** | preparação | Med | presença | R2 | — |
| `R2_BUCKET` | P | — | Sim | Sim | **Copiar** (mesmo bucket = mídias existentes) | preparação | Baixo | presença | R2 | — |
| `R2_PUBLIC_URL` | P | — | Sim | Sim | **Copiar** (`media.app-after.com.br` — **H** se CDN mudar) | preparação / H | Med | URL pública resolve | CDN | Mídias legadas |

### Público / admin seed / flags

| Variável | Prod | Def | Código | Obr | Estratégia | Fase | Risco | Pós-validação | Dep. | Pendência |
|----------|------|-----|--------|-----|------------|------|-------|---------------|------|-----------|
| `PUBLIC_APP_URL` | P | — | Sim | Sim | **Adaptar** (links e-mail; prod `app-after.com.br`) | preparação/G | Baixo | link exclusão conta | Web app | — |
| `ADMIN_EMAIL` | P | — | Seed only | Opc | **Não copiar** para runtime; usar só `create-admin` local/pós-T0 se necessário | E | Baixo | N/A | — | Seed pós-restore? |
| `ADMIN_PASSWORD` | P | — | Seed only | Opc | **Não copiar** | E | Baixo | N/A | — | idem |
| `CARD_REFUND_RECONCILE_ENABLED` | — | P (`false`) | Sim | Opc | **Manter** `false` | preparação | Med se `true` | flag | MP | Ligar só após estabilização |

---

## C. Variáveis que não devem ser copiadas

| Variável | Motivo |
|----------|--------|
| `DATABASE_URL` (de prod) | Quebraria isolamento do banco definitivo. |
| `WELCOME_CREDIT_HMAC_SECRET` (de prod) | Prod não possui; definitivo já tem secret Tier A — alteração permite double welcome credit. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Bootstrap Prisma, não variáveis de runtime Nest em Railway. |
| `SMTP_*` (default) | `.env.example` documenta Resend; copiar SMTP duplica superfície sem benefício provado. |
| `MERCADO_PAGO_SANDBOX` (valor prod na prep) | Manter `true` até **G** para bloquear cobrança produtiva acidental. |
| `PROMO_PUSH_ENABLED`, `CARD_REFUND_RECONCILE_ENABLED` | Tier A já seguro — não sobrescrever com ausência prod. |
| Qualquer `${{after-app.*}}` | Desacoplamento: serviço prod será removido na H. |

---

## D. Dependências e segredos

### DATABASE_URL

- Definitivo **deve** permanecer em `postgres-d4a.railway.internal` / serviço `after-db-definitive`.
- Tier A aplicou URL **inline** (97 chars), não `${{after-db-definitive.DATABASE_URL}}` — funcionalmente correto; apply Tier B **não** deve substituir.

### JWT_SECRET

- **Estado auditado:** valor **literal duplicado** prod/def (fp SHA256 prefixo idêntico) — **não** referência Railway `${{after-app.JWT_SECRET}}`.
- **Objetivo cutover:** tokens emitidos por prod válidos na API definitiva no T0.
- **Risco:** enquanto **ambas** APIs aceitarem tráfego com o mesmo secret, token vaza entre hosts.
- **Plano futuro desacoplamento (não executar agora):**
  1. Após **H** e tráfego 100% definitivo, desligar `after-app`.
  2. Migrar secret para **variável compartilhada de projeto** ou cofre (valor igual — sem invalidar sessões).
  3. Rotação opcional: novo `JWT_SECRET` + logout forçado / TTL natural (`JWT_EXPIRES_IN` default 7d) — **janela operador**.

### WELCOME_CREDIT_HMAC_SECRET

- **Preservar** valor Tier A no definitivo.
- Prod sem secret: novos cadastros venue em prod podem falhar ou usar comportamento legado — **fora do escopo** deste cutover até prod ser desligada.

### Apple `APPLE_TOKEN_ENCRYPTION_KEY`

- Deve ser **byte-a-byte** o mesmo de prod para refresh tokens Apple já persistidos no dump T0.

### Mercado Pago

- Access token, public key, webhook secret: **copiar** para definitivo; **nunca** logar, commitar ou incluir neste relatório.
- **Não** registrar webhook novo até G/H autorizados.

### Dependência de serviços a remover

- Evitar referências Railway de variáveis **de** `after-app` ou Postgres prod.
- R2/Firebase/Resend/MP/Google/Apple são **externos** — permanecem válidos após desligar `after-app`.

---

## E. Plano Mercado Pago (sequência futura — não executar)

1. **Tier B (HOLD):** copiar `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_PUBLIC_KEY`, `MERCADO_PAGO_WEBHOOK_SECRET`; manter `MERCADO_PAGO_SANDBOX=true`.
2. **Pré-G:** confirmar no cofre que credenciais são **produção** (par consistente; código recusa `TEST-` com `NODE_ENV=production`).
3. **G — URL temporária:** obter host `https://<service>.up.railway.app`; path fixo `POST /credits/webhooks/mercadopago` (alias `/pix`).
4. **G — sandbox off:** `MERCADO_PAGO_SANDBOX=false` **somente** com GO explícito e smoke interno Railway (sem DNS público ainda).
5. **H — URL definitiva:** `https://api.app-after.com.br/credits/webhooks/mercadopago`; atualizar painel MP **uma** URL por app Orders.
6. **Webhook secret:** manter o mesmo secret se MP permitir na troca de URL; senão gerar novo no painel e atualizar variável **sincronizado** com registro MP.
7. **Idempotência:** processamento via order id / purchase rows — webhooks repetidos devem no-op (código Orders + estado `PurchaseStatus`).
8. **Notificações atrasadas:** após T0, reconciliar PENDING via consulta Orders API + script `observe-card-reconciliation` (read-only até autorizado).
9. **PENDING durante T0:** congelar novas compras na janela; fila MP redeliver — processar só na definitiva **uma vez** (desligar webhook prod na H **antes** ou **immediately after** DNS para evitar duplo processamento).
10. **Duplicidade:** **NO-GO H** se prod e definitiva ambas registradas no MP com mesmo secret e URLs ativas.

**Proibido nesta etapa:** alterar webhooks MP, `MERCADO_PAGO_SANDBOX=false` em serviço deployável público, criar compras teste produtivas.

---

## F. Plano OAuth / IAP

### Google OAuth

- Copiar client id/secret/ids; **redirect** e `PUBLIC_API_URL` alinhados ao host que receberá callback.
- **Console externo:** Authorized redirect URIs devem incluir temp (G) e final (H).
- **Apps publicados:** validar `GOOGLE_CLIENT_IDS` contra SHA/package dos builds Play e iOS (não assumir repo = store).

### Apple Sign-In web

- Copiar service id, team, key, private key, **encryption key**.
- **Console:** Return URLs = `APPLE_REDIRECT_URI` por fase.

### Google Play Billing

- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` + package name — verificar assinatura app live vs nome package.

### Apple StoreKit 2

- JWS validation com roots embutidos; `APPLE_APP_APPLE_ID` para Production; TestFlight sandbox.
- `APPLE_SHARED_SECRET` só legacy — copiar por paridade.

### Compatibilidade binários

- Checklist operador: versão mínima publicada, bundle IDs, deep links OAuth no mobile **sem** alterar `apps/mobile` nesta etapa.

---

## G. Firebase, e-mail e R2

| Área | Config necessária | Flags off | Validação pós-G |
|------|-------------------|-----------|-----------------|
| **FCM admin** | `FIREBASE_SERVICE_ACCOUNT_JSON` | — | push test só conta admin allowlist |
| **Promo push** | allowlist opcional | `PROMO_PUSH_ENABLED=false` | nenhum envio em massa |
| **Resend** | `RESEND_API_KEY`, `RESEND_FROM` | — | não disparar e-mail real até smoke autorizado |
| **SMTP** | omitir | — | — |
| **R2** | 5 variáveis | — | HEAD objeto existente via `R2_PUBLIC_URL` |

- **Mídias:** mesmo bucket + `R2_PUBLIC_URL` preserva URLs já gravadas no banco T0.
- **Não executar:** envio push, e-mail, upload destrutivo.

---

## H. Classificação por fase (A–E)

| Classe | Significado | Variáveis (resumo) |
|--------|-------------|-------------------|
| **A** | Set em HOLD, sem efeito externo (API não escuta) | MP tokens/keys/secret (com sandbox true), OAuth secrets, R2, Firebase JSON, Resend, IAP JSON, `OAUTH_REDIRECT_ORIGINS`, `PUBLIC_APP_URL` (sem tráfego) |
| **B** | Antes de G, exige cuidado extra | Copiar MP credenciais prod (guardar sandbox true); copiar `APPLE_TOKEN_ENCRYPTION_KEY`; JWT igual prod |
| **C** | Só **G** (T0+E validado, deploy autorizado) | `MERCADO_PAGO_SANDBOX=false`; `PUBLIC_API_URL` temp Railway; redirects OAuth temp; remover HOLD; smoke MP sandbox→prod read-only |
| **D** | Só **H** | DNS `api.app-after.com.br`; webhook MP URL final; `PUBLIC_*`/redirects finais; desligar webhook prod |
| **E** | Não copiar | `ADMIN_*`, `SMTP_*` (default), `DATABASE_URL` prod, sobrescrever Tier A flags/secrets |

**Nenhuma classe executada em 24B.16.**

---

## I. Procedimento futuro de aplicação Tier B (write — requer GO)

### Pré-checks

1. Confirmar projeto `miraculous-growth`, environment **production**, service **`after-api-definitive`**.
2. Confirmar start command ainda **HOLD** (`sleep infinity`).
3. Confirmar **0 deployments** ou nenhum deploy automático ligado (sem `railway up` / sem push branch).
4. Snapshot metadados: `node scripts/etapa24b15-tier-b-audit.js` → JSON keys-only.
5. Guard script (criar/usar): abort se `DATABASE_URL` hostname ≠ `postgres-d4a.railway.internal`.

### Ordem sugerida (write)

1. Copiar **29** integrações (lista seção A) via cofre — **não** colar de logs.
2. **Não** tocar 7 Tier A / def-only / shared policy (seção C).
3. **Não** setar `MERCADO_PAGO_SANDBOX=false`.
4. Re-run audit + `preflight-env-keys.js --keys-only`.
5. Verificar fp JWT inalterado e WELCOME fp inalterado.

### Critérios de parada

- Qualquer tentativa de alterar `DATABASE_URL` host.
- `WELCOME_CREDIT_HMAC_SECRET` ausente ou fp mudou.
- Deploy acidental / HOLD removido.
- Contagem de chaves definitivo ≠ esperado (~36 após Tier B = 7 + 29).

### Recuperação

- Railway variable history / snapshot JSON pré-apply.
- Restaurar 7 variáveis Tier A a partir de fp snapshot (operador + cofre).
- **Não** redeploy prod.

### Scripts

- **Read-only:** `etapa24b15-tier-b-audit.js`, `preflight-env-keys.js`.
- **Write:** ainda **não** autorizado — preparar `etapa24b17-tier-b-apply.ps1` (futuro) espelhando guards de Tier A.

---

## J. Riscos e critérios de parada

| Risco | Mitigação |
|-------|-----------|
| Deploy com sandbox false + credenciais prod | HOLD até G; sandbox true na prep |
| JWT compartilhado entre APIs | Tráfego só definitiva após H; desligar prod |
| Webhook duplo MP | Uma URL ativa por vez |
| Rotação `APPLE_TOKEN_ENCRYPTION_KEY` | Copiar prod exato |
| Alteração `WELCOME_*` | Blocker GO |
| Tier B antes T0 | Permitido **só** em HOLD; dados ensaio D1+E não são prod T0 |

**Parada imediata:** hostname DB errado, secret welcome alterado, MP sandbox false sem GO, webhook MP alterado sem GO.

---

## K. GO / NO-GO

### Autorizar aplicação Tier B (write vars, ainda HOLD)

| GO | NO-GO |
|----|-------|
| 24B.16 revisado; operador assina matriz | Dúvidas em SMTP/admin |
| HOLD confirmado | Deploy pipeline armado |
| Snapshot 24B.15 salvo | Falta cofre para alguma integração |

### Autorizar D2/T0

| GO | NO-GO |
|----|-------|
| Tier B aplicado ou plano aceito aplicar Tier B antes G | Tier A inválido |
| Backup T0 script testado | Janela não agendada |
| Runbook 24B.14 aceito | MP PENDING críticos sem plano |

### Autorizar G

| GO | NO-GO |
|----|-------|
| T0 restore + E 35/35 + fp T0 | Clone D1+E ainda tratado como prod |
| Tier B completo (29+URLs) | `MERCADO_PAGO_SANDBOX` ainda true **e** GO prod não dado |
| Smoke local F repetível | HOLD removido sem checklist |

### Autorizar H

| GO | NO-GO |
|----|-------|
| G smoke OK 24h interno Railway | Webhook prod ainda ativo |
| DNS rollback plan | Duplo processamento MP |

**Readiness técnica** ≠ **autorização operacional** — ambas necessárias.

---

## L. Próxima etapa recomendada

1. **Operador:** GO explícito **“Tier B apply”** (write Railway, serviço permanece HOLD).
2. Implementar script apply com guards (`assert-definitive-db-host`, fp snapshot JWT/WELCOME).
3. Em paralelo planejar janela **D2/T0** (wipe + restore T0 + E) — **não** misturar com ensaio D1 atual.
4. Após Tier B + T0 + E: repetir **F** contra URL Railway (JWT prod, não efêmero).
5. Só então **G** → **H**.

---

## Artefatos

| Arquivo | Papel |
|---------|--------|
| `cutover/etapa24b15-tier-b-audit.json` | Snapshot keys (atualizado 24B.16) |
| `cutover/etapa24b14-cutover-consolidation.md` | Runbook D2/T0/G/H |
| `cutover/etapa24b16-tier-b-apply-dryrun.md` | Este relatório |

**Fingerprints (sem valores):** JWT prod/def `931d04debb270de6`; WELCOME def `c6591fc0d8b3f1fb`.

---

*Fim 24B.16 — PARAR. Nenhuma escrita Railway, deploy, migration ou cutover executado.*
