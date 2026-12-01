import { ConflictException } from '@nestjs/common';
import { PrismaClient, Role } from '@prisma/client';
import { AdminCreditGrantsService } from './admin-credit-grants.service';
import { VipCreditsService } from '../../credits/vip-credits.service';
import { PrismaService } from '../../prisma/prisma.service';

function localItAuthorized(): boolean {
  if (process.env.ADMIN_CREDIT_GRANTS_IT !== 'authorized') return false;
  const raw = process.env.ADMIN_CREDIT_GRANTS_IT_DATABASE_URL?.trim().toLowerCase() ?? '';
  if (!raw) return false;
  if (!raw.includes('127.0.0.1') && !raw.includes('localhost')) return false;
  if (['railway', 'rlwy', 'amazonaws', 'production'].some((m) => raw.includes(m))) {
    return false;
  }
  return true;
}

const suite = localItAuthorized() ? describe : describe.skip;

jest.setTimeout(120_000);

suite('admin credit grants (local integration)', () => {
  let prisma: PrismaClient;
  let grants: AdminCreditGrantsService;
  let adminId: string;
  let venueA: string;
  let venueB: string;
  let prefix: string;

  beforeAll(async () => {
    const url = process.env.ADMIN_CREDIT_GRANTS_IT_DATABASE_URL!.trim();
    prisma = new PrismaClient({ datasources: { db: { url } } });
    await prisma.$connect();
    const db = prisma as unknown as PrismaService;
    grants = new AdminCreditGrantsService(db, new VipCreditsService(db));
    prefix = `acg-it-${Date.now()}`;
    const admin = await prisma.user.create({
      data: {
        name: 'Admin IT',
        email: `${prefix}-admin@after.local`,
        passwordHash: 'x',
        role: Role.ADMIN,
        state: 'SP',
        city: 'São Paulo',
      },
    });
    adminId = admin.id;
    const owner = await prisma.user.create({
      data: {
        name: 'Owner IT',
        email: `${prefix}-owner@after.local`,
        passwordHash: 'x',
        role: Role.VENUE,
        state: 'SP',
        city: 'São Paulo',
      },
    });
    venueA = (
      await prisma.venue.create({
        data: {
          ownerUserId: owner.id,
          name: 'Venue IT A',
          city: 'São Paulo',
          state: 'SP',
        },
      })
    ).id;
    venueB = (
      await prisma.venue.create({
        data: {
          ownerUserId: owner.id,
          name: 'Venue IT B',
          city: 'São Paulo',
          state: 'SP',
        },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('fluxo comum, VIP, combinado, idempotência e finanças', async () => {
    const purchasesBefore = await prisma.creditPurchase.count();
    const financeBefore = await prisma.adminFinanceEntry.count();

    const common = await grants.grant(adminId, {
      venueId: venueA,
      commonCredits: 1,
      vipCredits: 0,
      reason: 'IT comum',
      idempotencyKey: `${prefix}-common`,
    });
    expect(common.balanceAfter).toBe(common.balanceBefore + 1);

    const vip = await grants.grant(adminId, {
      venueId: venueA,
      commonCredits: 0,
      vipCredits: 1,
      reason: 'IT vip',
      idempotencyKey: `${prefix}-vip`,
    });
    expect(vip.vipBalanceAfter).toBe(vip.vipBalanceBefore + 1);

    const both = await grants.grant(adminId, {
      venueId: venueB,
      commonCredits: 1,
      vipCredits: 1,
      reason: 'IT ambos',
      idempotencyKey: `${prefix}-both`,
    });
    expect(both.commonCredits).toBe(1);
    expect(both.vipCredits).toBe(1);

    const replay = await grants.grant(adminId, {
      venueId: venueB,
      commonCredits: 1,
      vipCredits: 1,
      reason: 'IT ambos',
      idempotencyKey: `${prefix}-both`,
    });
    expect(replay.replayed).toBe(true);

    await expect(
      grants.grant(adminId, {
        venueId: venueB,
        commonCredits: 9,
        vipCredits: 0,
        reason: 'payload diferente',
        idempotencyKey: `${prefix}-both`,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const [race1, race2] = await Promise.all([
      grants.grant(adminId, {
        venueId: venueA,
        commonCredits: 1,
        vipCredits: 0,
        reason: 'race',
        idempotencyKey: `${prefix}-race`,
      }),
      grants.grant(adminId, {
        venueId: venueA,
        commonCredits: 1,
        vipCredits: 0,
        reason: 'race',
        idempotencyKey: `${prefix}-race`,
      }),
    ]);
    expect([race1.replayed, race2.replayed].filter((v) => v).length).toBe(1);

    const walletA = await prisma.creditWallet.findUnique({ where: { venueId: venueA } });
    const walletB = await prisma.creditWallet.findUnique({ where: { venueId: venueB } });
    expect(walletA?.balance).not.toBe(walletB?.balance);

    await prisma.creditWallet.update({
      where: { venueId: venueA },
      data: { balance: { decrement: 1 } },
    });

    expect(await prisma.creditPurchase.count()).toBe(purchasesBefore);
    expect(await prisma.adminFinanceEntry.count()).toBe(financeBefore);

    const vipEntry = await prisma.vipCreditEntry.findUnique({
      where: { operationKey: `admin-credit-grant:${prefix}-vip` },
    });
    expect(vipEntry?.balanceDelta).toBe(1);

    await expect(prisma.venue.delete({ where: { id: venueA } })).rejects.toThrow();
  });
});