# ETAPA 24B.21 — Simulação EXECUTE T0

**Modo:** implementação local + mocks · **Sem operações remotas.**  
**Branch:** `release/after-v2-202610`

---

## A. Arquivos criados e modificados

| Arquivo | Ação |
|---------|------|
| `cutover/lib/t0-orchestrator.js` | `runExecuteSimulation`, `assertFreezeEvidence`, `createDefaultSimulationDeps` |
| `etapa24b20-t0-run.js` | Modo **`--mode simulate`**; EXECUTE remoto **exit 3** permanente |
| `etapa24b21-t0-simulation.test.js` | **Novo** — cenários sucesso/falha + CLI execute |
| `etapa24b20-t0-orchestrator.test.js` | Ajuste mensagem `runExecute` |
| `cutover/etapa24b21-t0-simulation-result.json` | Artefato gerado pela simulação |
| `cutover/etapa24b21-t0-simulation-report.md` | Este relatório |

---

## B. Arquitetura da simulação

```
--mode simulate  →  runExecuteSimulation(deps?)
                         │
         createDefaultSimulationDeps()  (mocks in-memory)
                         │
    PRECHECK → FREEZE → BACKUP → WIPE → RESTORE → MIGRATE → FINAL
                         │
              transitionState + guards existentes
```

**`--mode execute`:** valida 6 env `yes` → **exit 3** (`t0_execute_remote_disabled`) — **nunca** SSH/Railway.

**`--mode dry_run`:** inalterado (24B.20).

---

## C. Estados implementados

Sequência completa na simulação:

1. PRECHECK  
2. FREEZE_VERIFIED  
3. BACKUP_VERIFIED  
4. DESTINATION_CLEARED  
5. RESTORE_VERIFIED  
6. MIGRATIONS_VERIFIED  
7. FINAL_VALIDATED  

Falha → **STOPPED**, `lastValidated` = último marco OK, `completedPhases` + `operations` registrados.

---

## D. Guards (revalidados)

Origem backup `Postgres` + host prod; wipe/restore/migrate só `after-db-definitive`; bloqueio prod/homolog; dump D1 rejeitado; inventário T0 (23 mig., cmu757, homolog 0); freeze multi-flag + 2× inventário.

---

## E. Cenário de sucesso (simulação)

- fp simulado: `e5f6d4c2c5fbc833ff70d069ae41a94b`  
- Restore: **23** migrations  
- Migrate: **+12** → **35**, `migrations_failed: 0`  
- Resultado: `status: completed`, artefato JSON gerado

---

## F. Cenários de falha (testados)

| Cenário | Parada após | Erro |
|---------|-------------|------|
| Freeze incompleto | PRECHECK | `writeTrafficBlocked` |
| fp divergente | PRECHECK | fp_hash |
| Dump D1 | FREEZE_VERIFIED | dump D1 obsoleto |
| Restore sem wipe | DESTINATION_CLEARED | destino não limpo |
| Migrate inválida | RESTORE_VERIFIED | migrations / failed |
| EXECUTE real + env full | — | exit **3** CLI |

Sem retry automático; sem rollback destrutivo.

---

## G. Testes executados

```bash
cd apps/api
node --test scripts/etapa24b20-t0-orchestrator.test.js scripts/etapa24b21-t0-simulation.test.js
node scripts/etapa24b20-t0-run.js --mode simulate
node scripts/etapa24b20-t0-run.js --mode dry_run
```

**Resultado:** 22 testes, **22 pass** (após fix `assertPostMigrate` pós-migrate na simulação).

---

## H. Comportamento EXECUTE real

Mesmo com:

`T0_EXECUTE_AUTHORIZED`, `D2_T0_AUTHORIZED`, `T0_WINDOW_CONFIRMED`, `PROD_WRITES_FROZEN_CONFIRMED`, `WEBHOOKS_AND_PENDING_REVIEWED`, `WIPE_DEFINITIVE_AUTHORIZED` = `yes`

→ CLI **`--mode execute`** retorna **exit 3** e JSON `t0_execute_remote_disabled`.  
→ `runExecute()` lança erro **desabilitado** (testes).

**Não confundir com `--mode simulate`.**

---

## I. Pendências operacionais

- Ligar fases reais (`etapa24b7`/`8`) só em janela D2/T0 com flag futura explícita (fora 24B.21).  
- HOLD manual no painel.  
- Congelamento prod operacional.  
- Script backup T0 nomeado `after-producao-t0-*`.

---

## J. GO/NO-GO

| Item | Veredito |
|------|----------|
| Simulação + testes | **GO** |
| EXECUTE remoto | **NO-GO** (intencional) |
| Janela D2/T0 real | **NO-GO** até autorização operador + integração remota |

---

## K. Próxima etapa

1. GO operador **D2** / **T0** (checklist 24B.19).  
2. Implementar `runExecuteRemote` (opt-in `T0_REMOTE_EXECUTE_ENABLED=yes` + janela) reutilizando hooks da simulação.  
3. Smoke pós-T0 local/Railway antes de **G**.

---

*Fim 24B.21 — PARAR.*
