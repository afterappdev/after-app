# Etapa 24B.6 — Plano D1 (backup + restore preparatório) vs D2/T0

**Read-only nesta etapa.** Execução somente após *“Autorizo Operação D1”*.

---

## D1 vs D2/T0

| | **D1 — Preparatório (prod online)** | **D2/T0 — Cutover** |
|---|--------------------------------------|------------------------|
| Escritas prod | **Continuam** | **Congeladas** |
| Backup | `pg_dump` **consistente** (snapshot PG); inventário pré/pós **pode divergir** | Backup **T0** com inventário **estável** |
| Restore alvo | **`after-db-definitive` only** | **Mesmo banco**, após **limpeza total** |
| Substituir D1 | Dados D1 **descartados** antes do restore T0 (não merge) | Restore T0 **sobrescreve** clone D1 |
| Migrations v2 | **Não** em D1 (restore traz **23**) | **E** após T0 → **35** |
| API | Permanece **HOLD** | HOLD até **E** validado |

**Regra anti-duplicação:** antes do restore **T0**, executar **reset completo** do `after-db-definitive` (ver § Limpeza). **Nunca** restaurar T0 por cima de D1 sem wipe.

---

## 1. Backup D1 (prod online)

**Script base:** `apps/api/scripts/etapa20-backup-prod.js`  
**Adaptar nome:** `C:\After-Backups\after-producao-d1-<YYYYMMDD-HHMM>.dump`

### Passos

1. `railway whoami` + projeto `miraculous-growth` / `production`.
2. Inventário **READ ONLY** serviço **`Postgres`** (JSON em `INVENTORY_SQL` do script).
3. Remoto: `railway ssh --service Postgres -- pg_dump -U postgres -d railway -Fc --no-owner --no-acl` → arquivo local.
4. Local: `pg_dump` cliente **18.6** (validar TOC: `pg_restore --list`).
5. SHA-256 + bytes + timestamp UTC-3.
6. Inventário READ ONLY **pós** (referência; **não falhar** se counts mudaram vs pré).
7. **Não** alterar serviço `Postgres`.

### Consistência

- Formato **custom (`-Fc`)** — snapshot lógico consistente no instante do dump.
- Com prod online, rows podem mudar **entre** pré e pós inventário — **aceitável** em D1.

---

## 2. Restore D1 → `after-db-definitive`

### Proteção de alvo (obrigatório antes de `pg_restore`)

```javascript
// assert-database-url.js — usar em qualquer script Node
// HOST deve ser postgres-d4a.railway.internal (definitivo)
// REJEITAR: postgres.railway.internal, postgres-cdw.railway.internal, railway.app hosts
```

### Procedimento proposto

1. Confirmar banco definitivo **vazio** (0 tables public) ou executar **limpeza** (§ abaixo) se re-run D1.
2. Stream restore:
   - `pg_restore --no-owner --no-acl --dbname=railway` via  
     `railway ssh --service after-db-definitive -- …`
   - Ou: upload dump para volume efêmero + restore (ops).
3. **Nunca** passar `DATABASE_URL` de prod no comando.
4. Pós-restore: inventário READ ONLY no **definitivo** (mesmo SQL de inventário).
5. Esperado: **23** migrations, **0** `@after-homolog.invalid`, `cmu757…` presente.
6. **Não** rodar `prisma migrate deploy` (Operação **E**).
7. API **permanece HOLD** (sem deploy).

### Falha durante restore

- Definitivo pode ficar parcial → **limpeza completa** (§) e repetir D1.
- **Prod não é tocado.**

---

## 3. Validação pós-restore D1

| Check | Ferramenta / SQL |
|-------|------------------|
| Contagens | Inventário JSON (users, venues, purchases, coupons, redemptions, reports, wallets) |
| Migrations | `COUNT(*)` em `_prisma_migrations` = **23** |
| Homolog | `email LIKE '%@after-homolog.invalid'` = **0** |
| Conta T0 | `cmu757mou00052ivqxrkrl8yp` EXISTS |
| Fingerprint users | `md5(string_agg(id\|\|passwordHash…))` vs snapshot anotado no backup D1 |
| Preflight | `preflight-readonly.js` + `preflight-homolog-graph.js` (túnel/`DATABASE_URL` **só** definitivo) |

Baseline comparável: registrar snapshot D1 em `cutover/etapa24b6-d1-baseline.json` (gerado na execução D1).

---

## 4. Limpeza do definitivo (pré D2/T0 ou re-run D1)

**Somente** serviço `after-db-definitive` — **nunca** `Postgres` prod.

Opções (escolher uma na autorização D2):

1. **SQL:** `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` (+ extensões se necessário).
2. **Railway:** recriar volume / serviço DB (extremo; perde ID de serviço — **evitar** se possível).
3. **`dropdb`/`createdb`** no mesmo serviço (via ssh postgres superuser).

Após limpeza: confirmar 0 tabelas antes do restore T0.

---

## 5. Ferramentas (checklist)

| Item | Status preparação |
|------|-------------------|
| Railway CLI + auth | OK (sessão ativa) |
| `pg_dump` / `pg_restore` 18.6 local | OK |
| `C:\After-Backups` | OK (~19 GB livres em C:) |
| Scripts | `etapa20-backup-prod.js`, `assert-database-url.js`, preflights |
| Ensaio local PG18 | Etapas 18–20 |
