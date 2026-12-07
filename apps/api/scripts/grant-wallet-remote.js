/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require('@prisma/client');
const { randomBytes } = require('crypto');

const venueId = (process.argv[2] || 'cmw9xhzq7004yo2mec30teg8a').trim();
const prisma = new PrismaClient();

async function main() {
  const venue = await prisma.venue.findUnique({
    where: { id: venueId },
    select: { id: true, name: true },
  });
  if (!venue) throw new Error(`venue not found: ${venueId}`);

  const vipKey = `manual:grant:${venueId}:${Date.now()}:${randomBytes(4).toString('hex')}`;

  await prisma.$transaction(async (tx) => {
    await tx.creditWallet.upsert({
      where: { venueId },
      create: { venueId, balance: 1, vipBalance: 0 },
      update: { balance: { increment: 1 } },
    });
    const dup = await tx.vipCreditEntry.findUnique({
      where: { operationKey: vipKey },
    });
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
    JSON.stringify({
      ok: true,
      name: venue.name,
      venueId,
      balance: wallet?.balance ?? 0,
      vipBalance: wallet?.vipBalance ?? 0,
      vipOperationKey: vipKey,
    }),
  );
}

main()
  .catch((e) => {
    console.error(e?.message || e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());