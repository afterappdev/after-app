/**
 * Links old venues that already have a CPF/CNPJ and a welcome purchase.
 * Does not grant credits or change balances.
 * Refuses production. Not called by API startup or by a migration.
 *
 * Process env, all required:
 *   WELCOME_CREDIT_RECONCILE=authorized
 *   WELCOME_CREDIT_RECONCILE_DATABASE_URL=postgresql://...@127.0.0.1:55432/after_credit_ledger_test
 *   WELCOME_CREDIT_HMAC_SECRET=<the stable backend secret, at least 32 characters>
 * NODE_ENV must not be production.
 */
import { PrismaClient } from '@prisma/client';
import {
  assertWelcomeReconcileAuthorized,
  readWelcomeCreditSecret,
  reconcileHistoricalWelcomeClaims,
} from '../src/credits/welcome-credit';

async function main(): Promise<void> {
  const url = assertWelcomeReconcileAuthorized(process.env);
  const secret = readWelcomeCreditSecret({
    get: (key: string) => process.env[key],
  });
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const report = await reconcileHistoricalWelcomeClaims(prisma, secret);
    console.log(JSON.stringify(report));
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'reconciliação recusada';
  console.error(message);
  process.exit(1);
});
