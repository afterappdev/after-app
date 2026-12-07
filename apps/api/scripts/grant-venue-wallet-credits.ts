/**
 * Credita 1 comum + 1 VIP na carteira de um estabelecimento (uso operacional).
 *
 *   npx ts-node scripts/grant-venue-wallet-credits.ts <venueId>
 *
 * Requer DATABASE_URL do banco de produção (Railway Shell ou URL pública).
 */
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();
const DEFAULT_VENUE_ID = 'cmw9xhzq7004yo2mec30teg8a';

async function main() {
  const venueId = (process.argv[2] ?? DEFAULT_VENUE_ID).trim();
  const venue = await prisma.venue.findUnique({
    where: { id: venueId },
    select: { id: true, name: true, wallet: true },
  });
  if (!venue) {
    throw new Error(`Estabelecimento não encontrado: ${venueId}`);
  }

  const vipKey = `manual:grant:${venueId}:${Date.now()}:${randomBytes(4).toString('hex')}`;

  await prisma.$transaction(async (tx) => {
    await tx.creditWallet.upsert({
      where: { venueId },
      create: { venueId, balance: 1, vipBalance: 0 },
      update: { balance: { increment: 1 } },
    });
    const dup = await tx.vipCreditEntry.findUnique({ where: { operationKey: vipKey } });
    if (!dup) {
      await tx.vipCreditEntry.create({
        data: {
          venueId,
          operationKey: vipKey,
          kind: 'grant',
          credits: 1,
          balanceDelta: 1,
        },
      });
      await tx.creditWallet.update({
        where: { venueId },
        data: { vipBalance: { increment: 1 } },
      });
    }
  });

  const wallet = await prisma.creditWallet.findUnique({ where: { venueId } });
  console.log(
    JSON.stringify(
      {
        venueId,
        name: venue.name,
        balance: wallet?.balance ?? 0,
        vipBalance: wallet?.vipBalance ?? 0,
        vipOperationKey: vipKey,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());