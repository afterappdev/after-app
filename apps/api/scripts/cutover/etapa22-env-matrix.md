# Matriz de variáveis — serviço definitivo (Etapa 22)

**Não contém valores secretos.** Configurar somente após aprovação, no **novo** serviço API + PG18 limpo.

| Variável / grupo | Obrigatória | Momento | Critério GO | Risco se ausente/errada |
|------------------|-------------|---------|-------------|-------------------------|
| `DATABASE_URL` | Sim | T1 (pós-restore PG18) | Migrate 35 OK, preflight compare | API não sobe / dados errados |
| `JWT_SECRET` | Sim | T2 (antes do tráfego) | Login smoke | Sessões inválidas |
| `WELCOME_CREDIT_HMAC_SECRET` (≥32) | Sim | T2 **antes** cadastro venue | Venue signup smoke | Cadastro venue recusado; risco double-credit se rotacionar depois |
| `MERCADO_PAGO_ACCESS_TOKEN` | Sim (prod) | T2 | Webhook + order consult | Pagamentos PIX/cartão falham |
| `MERCADO_PAGO_PUBLIC_KEY` | Sim | T2 | Checkout web/card | Brick indisponível |
| `MERCADO_PAGO_SANDBOX` | Sim | T2 | `false` em produção | Cobrança em sandbox |
| Webhook secret MP (Orders) | Sim | T2 (URL apontada) | POST webhook 200 em homolog | 401 em webhooks reais |
| `GOOGLE_PLAY_PACKAGE_NAME` | Sim | T2 | `com.r2p.after.after_app` | IAP Android rejeitado |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Sim | T2 | Validação purchase token | Crédito Android não confirma |
| `APPLE_BUNDLE_ID` | Sim | T2 | `com.r2p.after.afterApp` | IAP iOS rejeitado |
| `APPLE_APP_APPLE_ID` | Sim (Production) | T2 | Lookup App Store | verifyReceipt prod falha |
| `APPLE_SHARED_SECRET` | Legado PKCS#7 | T2 se apps legados | StoreKit 1 only | JWS SK2 não depende |
| Apple Sign In (`APPLE_*`) | Se login Apple | T2 | OAuth smoke | Login Apple off |
| Google OAuth client | Se login Google | T2 | OAuth smoke | Login Google off |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Admin push | T2 | Admin push opcional | Sem push admin |
| Resend / e-mail | Se e-mail transacional | T2 | Envio teste interno | Sem e-mail |
| R2 (bucket, keys, public URL) | Mídia | T2 | Upload smoke interno | Sem imagens |
| `PROMO_PUSH_ENABLED` | Política | T2 | Conforme prod | Push promo |
| URLs públicas (`API_PUBLIC_URL`, CORS, admin bundle) | Sim | T2–T3 | Smoke 16/16 | CORS / admin quebrado |

## Webhooks e URLs

| Destino | Quando configurar | Aprovação |
|---------|-------------------|-----------|
| `POST /credits/webhooks/mercadopago` | Após API definitiva com TLS | MP painel → URL definitiva + secret |
| Google OAuth redirect | Com domínio final | Console Google |
| Apple redirect | Com domínio final | ASC |

## Ordem segura (resumo)

1. PG18 + restore + migrate (sem tráfego).
2. `DATABASE_URL` + migrate deploy.
3. `JWT_SECRET` + `WELCOME_CREDIT_HMAC_SECRET` (gerar **uma vez**, replicar em todas as instâncias).
4. Mercado Pago produção + webhook.
5. Store billing + OAuth.
6. Resend, Firebase, R2.
7. Smoke autenticado + monitoramento.
8. DNS / Cloudflare (somente após GO técnico).
