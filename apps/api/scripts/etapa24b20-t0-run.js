/**
 * ETAPA 24B.20+ — Orquestrador D2/T0.
 *
 * Modos:
 *   DRY_RUN (padrão): plano + guards locais, sem Railway de escrita.
 *   EXECUTE: exige env T0_* (não usar nesta etapa de preparação).
 *
 * Uso:
 *   node scripts/etapa24b20-t0-run.js
 *   node scripts/etapa24b20-t0-run.js --mode dry_run
 *   node scripts/etapa24b20-t0-run.js --mode execute  # sempre exit 3 (remoto desabilitado)
 *   node scripts/etapa24b20-t0-run.js --mode simulate # simulação local (24B.21)
 */
const fs = require('fs');
const path = require('path');
const {
  runDryRun,
  runExecuteSimulation,
  assertExecuteAuthorization,
  buildExecutionPlan,
} = require('./cutover/lib/t0-orchestrator');
const { EXECUTE_ENV_KEYS, REMOTE_EXECUTE_GATE } = require('./cutover/lib/t0-constants');

const API_ROOT = path.join(__dirname, '..');
const DEFAULT_OUT = path.join(__dirname, 'cutover', 'etapa24b20-t0-dryrun-plan.json');
const SIM_OUT = path.join(__dirname, 'cutover', 'etapa24b21-t0-simulation-result.json');

function parseMode(argv) {
  const i = argv.indexOf('--mode');
  if (i >= 0 && argv[i + 1]) return argv[i + 1].toLowerCase();
  return 'dry_run';
}

async function main() {
  const mode = parseMode(process.argv.slice(2));

  if (mode === 'simulate' || mode === 'simulation') {
    const result = await runExecuteSimulation();
    const payload = {
      section: 't0_simulation_24b21',
      generated_at: new Date().toISOString(),
      ...result,
    };
    fs.writeFileSync(SIM_OUT, JSON.stringify(payload, null, 2));
    console.log(
      JSON.stringify(
        {
          section: 't0_simulate_summary',
          ok: result.ok,
          status: result.status,
          lastValidated: result.lastValidated,
          out: path.relative(API_ROOT, SIM_OUT),
        },
        null,
        2,
      ),
    );
    process.exit(result.ok ? 0 : 1);
  }

  if (mode === 'remote_execute' || mode === 'remote-exec') {
    try {
      if (process.env[REMOTE_EXECUTE_GATE] !== 'yes') {
        throw new Error(`Defina ${REMOTE_EXECUTE_GATE}=yes`);
      }
      assertExecuteAuthorization(process.env);
    } catch (e) {
      console.log(JSON.stringify({ section: 't0_remote_execute_blocked', message: e.message, required: { ...EXECUTE_ENV_KEYS, [REMOTE_EXECUTE_GATE]: 'yes' } }, null, 2));
      process.exit(2);
    }
    const child = require('child_process').spawnSync(
      process.execPath,
      [path.join(__dirname, 'etapa24b22-t0-remote-run.js')],
      {
        cwd: API_ROOT,
        encoding: 'utf8',
        shell: false,
        env: process.env,
        stdio: 'inherit',
      },
    );
    process.exit(child.status ?? 1);
  }

  if (mode === 'execute' || mode === 'exec') {
    try {
      assertExecuteAuthorization(process.env);
    } catch (e) {
      console.log(
        JSON.stringify(
          {
            section: 't0_execute_blocked',
            message: e.message,
            required: EXECUTE_ENV_KEYS,
            note: 'EXECUTE não foi executado — apenas validação de gates',
          },
          null,
          2,
        ),
      );
      process.exit(2);
    }
    console.log(
      JSON.stringify(
        {
          section: 't0_execute_remote_disabled',
          message:
            'Autorizações presentes, porém EXECUTE remoto permanece desabilitado (24B.21). Use --mode simulate para testes locais.',
          exit_code: 3,
          plan: buildExecutionPlan(),
        },
        null,
        2,
      ),
    );
    process.exit(3);
  }

  if (mode !== 'dry_run' && mode !== 'dry-run') {
    console.error(JSON.stringify({ section: 't0_aborted', message: `modo desconhecido: ${mode}` }));
    process.exit(1);
  }

  const result = runDryRun({ outPath: DEFAULT_OUT });
  const payload = {
    section: 't0_dry_run',
    generated_at: new Date().toISOString(),
    cwd: API_ROOT,
    ...result,
  };
  delete payload.outPath;
  fs.writeFileSync(DEFAULT_OUT, JSON.stringify(payload, null, 2));
  console.log(JSON.stringify({ section: 't0_dry_run_summary', ok: result.ok, state: result.state, out: path.relative(API_ROOT, DEFAULT_OUT) }, null, 2));
  process.exit(result.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(JSON.stringify({ section: 't0_runner_failed', message: e.message }));
  process.exit(1);
});
