import { spawn } from 'child_process';
import { resolve } from 'path';
import {
  formatCardTestSummary,
  inspectCardTestEnv,
} from '../src/common/card-test-env';

process.env.AFTER_CARD_TEST = '1';

let summary;
try {
  const inspection = inspectCardTestEnv();
  summary = inspection.summary;
  console.log(`[card-test] ${formatCardTestSummary(summary)}`);
  if (inspection.problems.length > 0) {
    console.error(inspection.problems.join(' '));
    process.exit(1);
  }
} catch (error) {
  const message =
    error instanceof Error
      ? error.message
      : 'Falha ao carregar .env.card-test.';
  console.error(message);
  process.exit(1);
}

if (summary.webhookSecret === 'ausente' || summary.webhookUrl !== 'https') {
  console.log(
    '[card-test] Webhook HTTPS ainda pendente. A API sobe, mas o Mercado Pago não alcança localhost.',
  );
}

if (process.argv.includes('--check')) {
  process.exit(0);
}

const watch = !process.argv.includes('--no-watch');
if (!watch) {
  console.log(
    '[card-test] Modo estavel: a API nao reinicia quando um arquivo e salvo.',
  );
}
const nestBin = resolve(process.cwd(), 'node_modules/@nestjs/cli/bin/nest.js');
const nestArgs = [nestBin, 'start'];
if (watch) nestArgs.push('--watch');
const child = spawn(process.execPath, nestArgs, {
  cwd: process.cwd(),
  env: process.env,
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
