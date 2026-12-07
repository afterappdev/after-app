# Etapa 24A — Checklist de autorizações (escrita remota)

**Nenhum item abaixo está autorizado na Etapa 24A.**  
Marcar GO humano antes de executar cada bloco.

| ID | Ação | Pré-requisitos | Evidência esperada | Responsável |
|----|------|----------------|-------------------|-------------|
| **A** | Criar serviço **`after-db-definitive`** (PostgreSQL 18) | Plano Railway; naming aprovado | Serviço visível no projeto; PG 18 | Ops |
| **B** | Criar serviço **`after-api-definitive`** | Repo linkado; root `apps/api` | Serviço vazio deployável | Ops |
| **C** | Configurar **variáveis** no definitivo (sem DNS) | Matriz 24A; welcome gerado em cofre | `preflight-env-keys.js` audit set/missing OK | Ops |
| **D** | **Restore** dump T0 no `after-db-definitive` | Backup T0 hash; janela congelamento | Inventário = baseline; 0 homolog | Ops |
| **E** | **Migrations** remotas (`migrate deploy` → 35) | Restore OK | `_prisma_migrations` count 35 | Eng/Ops |
| **F** | **Testes** ambiente definitivo (HTTP, admin, 401 MP) | C+E OK | Harness / smoke log | Eng |
| **G** | **DNS** `api.app-after.com.br` + **webhook MP** produção | F OK; GO cutover | DNS propaga; MP 200 test | Ops + Finance |
| **H** | **Cloudflare Pages** Web/Admin → API definitiva | G ou URL temp acordada | 16/16 admin; web smoke | Ops |

### Ordem recomendada

`A → B → C → D → E → F → (pausa aprovação) → G → H`

### Rollback de autorização

- Antes de **G**: descartar definitivo sem impacto prod (DNS ainda no `after-app`).
- Após **G**: rollback = repontar DNS + manter PG18 backup; **não** downgrade schema 23.
