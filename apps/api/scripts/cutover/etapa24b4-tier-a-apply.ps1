# ETAPA 24B.4 — Tier A (EXECUTAR SOMENTE COM AUTORIZAÇÃO EXPLÍCITA "Operação C")
# Serviço alvo: after-api-definitive (da9dc018-2b77-408a-9318-52da8e0cb95c)
# NÃO executar este script sem GO do operador.

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")

Write-Host "Tier A — comandos preparados (comentados)." -ForegroundColor Yellow

# 1) DATABASE_URL — referência ao banco definitivo (não prod / não v2-db)
# npx @railway/cli variables --service after-api-definitive `
#   set DATABASE_URL='${{after-db-definitive.DATABASE_URL}}'

# 2) NODE_ENV
# npx @railway/cli variables --service after-api-definitive set NODE_ENV=production

# 3) JWT_SECRET — operador cola valor do cofre (≥32). Política: ver etapa24b4 report.
# npx @railway/cli variables --service after-api-definitive set JWT_SECRET='<COFRE>'

# 4) WELCOME_CREDIT_HMAC_SECRET — NOVO CSPRNG (≥32), não homolog, não git
# npx @railway/cli variables --service after-api-definitive set WELCOME_CREDIT_HMAC_SECRET='<COFRE>'

# 5) Flags seguras (nomes confirmados no código)
# npx @railway/cli variables --service after-api-definitive set MERCADO_PAGO_SANDBOX=true
# npx @railway/cli variables --service after-api-definitive set CARD_REFUND_RECONCILE_ENABLED=false
# npx @railway/cli variables --service after-api-definitive set PROMO_PUSH_ENABLED=false

# Validação pós-set (sem valores):
# npx @railway/cli variables --service after-api-definitive --json | node scripts/cutover/preflight-env-keys.js --keys-only

# Confirmar host DB (hostname only):
# node scripts/etapa24b4-verify-db-ref.js

Write-Host "Nenhuma variável foi alterada por este script." -ForegroundColor Green
