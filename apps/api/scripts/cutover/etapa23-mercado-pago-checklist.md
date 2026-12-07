# Mercado Pago — checklist serviço definitivo (Etapa 23)

Sem tokens. Sem alterações no painel MP nesta etapa.

## 1. Credenciais (T2)

| Item | Produção (`after-app` hoje) | Homolog (`after-api-v2`) | Definitivo |
|------|----------------------------|--------------------------|------------|
| `MERCADO_PAGO_ACCESS_TOKEN` | set | **missing** | Copiar par **produção** |
| `MERCADO_PAGO_PUBLIC_KEY` | set | **missing** | Copiar **produção** |
| `MERCADO_PAGO_SANDBOX` | **false** | **true** | **false** |
| `MERCADO_PAGO_WEBHOOK_SECRET` | set | **missing** | Secret Orders produção |

## 2. URL webhook final

- Rota API: `POST /credits/webhooks/mercadopago` (alias PIX/cartão Orders).
- URL pública alvo: `https://api.app-after.com.br/credits/webhooks/mercadopago` (após DNS no serviço definitivo).
- **Momento:** configurar no painel MP **somente após** T2 (API no ar com secret já definido).
- Homolog v2 hoje: URL Railway separada — **não** apontar produção para v2.

## 3. Assinatura HMAC

- Validada no provider (query `data.id`, headers `x-signature`, etc.).
- Webhook sem assinatura → **401** (Etapa 22).
- **Teste pós-ativação:** payload fake sem HMAC → 401; payload de teste MP sandbox com HMAC válido → 200 (sem creditar se order inexistente).

## 4. Idempotência / duplicidade

| Fluxo | Proteção |
|-------|----------|
| PIX/cartão PAID | `confirmPendingPurchaseAtomic` (CAS PENDING→PAID) + `providerTxId` unique |
| Webhook repetido | Re-leitura purchase PAID; sem segundo incremento wallet |
| Reembolso | `CreditRefundAudit` unique `(purchaseId, kind)` + `insertOnce` |
| VIP web | `operationKey` unique |

## 5. Testes após ativação (sem pagamento real na janela inicial)

1. POST webhook inválido → 401.
2. Order sandbox de teste MP (Credenciais de teste) em ambiente **não prod** isolado.
3. Compra real: **somente** após GO e janela acordada.

## 6. PIX vs cartão

- Mesmo endpoint webhook Orders.
- Confirmação sempre via consulta API MP (não confiar só no body).
- Reconciliação cartão: `CARD_REFUND_RECONCILE_ENABLED` conforme prod (opcional missing em after-app hoje).
