# ETAPA 24B.1 — Comandos PREPARADOS (NÃO EXECUTAR sem autorização A/B/C)
# Executar somente após GO explícito do operador, um bloco por vez.
# Projeto: miraculous-growth · environment: production

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")  # apps/api

Write-Host "=== REFERÊNCIA ONLY — descomente após autorização ===" -ForegroundColor Yellow

# ---------------------------------------------------------------------------
# AUTORIZAÇÃO A — Criar PostgreSQL definitivo (PG18 — confirmar versão pós-create)
# ---------------------------------------------------------------------------
# npx @railway/cli link   # se necessário; selecionar projeto miraculous-growth
# npx @railway/cli environment production
# npx @railway/cli add --database postgres --service after-db-definitive --json

# Verificações pós-create (read-only):
# npx @railway/cli variables --service after-db-definitive --json | node scripts/cutover/preflight-env-keys.js --keys-only
# npx @railway/cli ssh --service after-db-definitive -- psql -U postgres -d railway -tAc "SHOW server_version;"

# Isolamento: DATABASE_URL interna deve conter host do NOVO serviço, NÃO postgres.railway.internal do Postgres prod
# npx @railway/cli ssh --service after-db-definitive -- psql -U postgres -d railway -tAc "SELECT 1"

# ---------------------------------------------------------------------------
# AUTORIZAÇÃO B — Criar serviço API vazio + repo
# ---------------------------------------------------------------------------
# npx @railway/cli add --service after-api-definitive --json
# Painel Railway → after-api-definitive → Settings:
#   - Root Directory: apps/api
#   - Branch: release/after-v2-202610
#   - **Custom Start Command (OVERRIDE — não altera railway.toml do repo):**
#     sh -c 'echo "HOLD: restore T0 not applied" && exec sleep infinity'
#   - Healthcheck: DESLIGADO ou path inexistente até smoke (evita restart loop)

# Deploy inicial (build only validation) — opcional após override de start:
# npx @railway/cli up --service after-api-definitive --detach
# Confirmar: build SUCCESS, runtime em hold (sem migrate)

# ---------------------------------------------------------------------------
# AUTORIZAÇÃO C — Variáveis mínimas (sem segredos prod MP / sem webhooks)
# -------------------------------------------------------------------
# Referência de chaves: node scripts/cutover/preflight-env-keys.js
# Exemplo de SET (substituir valores no painel ou CLI — NÃO commitar):
# npx @railway/cli variables --service after-api-definitive set NODE_ENV=production
# npx @railway/cli variables --service after-api-definitive set DATABASE_URL='${{after-db-definitive.DATABASE_URL}}'
# npx @railway/cli variables --service after-api-definitive set JWT_SECRET='<gerado-localmente-32+>'
# npx @railway/cli variables --service after-api-definitive set WELCOME_CREDIT_HMAC_SECRET='<gerado-cofre-32+>'
# npx @railway/cli variables --service after-api-definitive set MERCADO_PAGO_SANDBOX=true
# npx @railway/cli variables --service after-api-definitive set CARD_REFUND_RECONCILE_ENABLED=false
# npx @railway/cli variables --service after-api-definitive set PROMO_PUSH_ENABLED=false
# PUBLIC_API_URL = URL *.up.railway.app do definitivo (após primeiro deploy)

# NÃO setar ainda: MERCADO_PAGO_ACCESS_TOKEN prod, MERCADO_PAGO_WEBHOOK_SECRET prod

# ---------------------------------------------------------------------------
# NÃO AUTORIZADO nesta fase — D restore, E migrate, F smoke ativo, G DNS/MP, H CF
# ---------------------------------------------------------------------------
# Após D+E autorizados, trocar Custom Start Command para (override por serviço):
#   npx prisma migrate deploy && npm run start:prod
# Ou remover override para usar railway.toml do commit 0b18e67

Write-Host "Nenhum comando remoto foi executado por este script." -ForegroundColor Green
