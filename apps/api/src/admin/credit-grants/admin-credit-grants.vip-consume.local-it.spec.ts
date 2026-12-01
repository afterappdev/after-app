import { ConfigService } from '@nestjs/config';
import { PrismaClient, Role } from '@prisma/client';
import { BannersService } from '../../banners/banners.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminCreditGrantsService } from './admin-credit-grants.service';
import { VipCreditsService } from '../../credits/vip-credits.service';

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

suite('admin grant + VIP publication (local integration)', () => {
  const vipDay = '2099-12-15';

  let prisma: PrismaClient;
  let grants: AdminCreditGrantsService;
  let banners: BannersService;
  let adminId: string;
  let ownerId: string;
  let venueA: string;
  let venueB: string;
  let prefix: string;

  beforeAll(async () => {
    const url = process.env.ADMIN_CREDIT_GRANTS_IT_DATABASE_URL!.trim();
    prisma = new PrismaClient({ datasources: { db: { url } } });
    await prisma.$connect();
    const db = prisma as unknown as PrismaService;
    grants = new AdminCreditGrantsService(db, new VipCreditsService(db));
    banners = new BannersService(
      db,
      new ConfigService({ BANNER_CREDIT_PER_DISPLAY_DAY: '1' }),
      { createForVenue: jest.fn() } as unknown as NotificationsService,
    );
    prefix = `acg-vip-${Date.now()}`;
    adminId = (
      await prisma.user.create({
        data: {
          name: 'Admin VIP IT',
          email: `${prefix}-admin@after.local`,
          passwordHash: 'x',
          role: Role.ADMIN,
          state: 'SP',
          city: 'São Paulo',
        },
      })
    ).id;
    ownerId = (
      await prisma.user.create({
        data: {
          name: 'Owner VIP IT',
          email: `${prefix}-owner@after.local`,
          passwordHash: 'x',
          role: Role.VENUE,
          state: 'SP',
          city: 'São Paulo',
        },
      })
    ).id;
    venueA = (
      await prisma.venue.create({
        data: {
          ownerUserId: ownerId,
          name: 'VIP A',
          city: 'São Paulo',
          state: 'SP',
          ibgeCityId: 3550308,
        },
      })
    ).id;
    venueB = (
      await prisma.venue.create({
        data: {
          ownerUserId: ownerId,
          name: 'VIP B',
          city: 'São Paulo',
          state: 'SP',
          ibgeCityId: 3550308,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('consome VIP concedido via publicação real, sem compra', async () => {
    const purchasesBefore = await prisma.creditPurchase.count();
    await grants.grant(adminId, {
      venueId: venueA,
      commonCredits: 0,
      vipCredits: 2,
      reason: 'IT VIP consume',
      idempotencyKey: `${prefix}-grant-vip`,
    });

    const walletBefore = await prisma.creditWallet.findUnique({
      where: { venueId: venueA },
    });
    const otherBefore = await prisma.creditWallet.findUnique({
      where: { venueId: venueB },
    });

    await banners.create(
      ownerId,
      'https://cdn.example/it-vip.jpg',
      [],
      'IT VIP',
      'teste',
      undefined,
      [vipDay],
      venueA,
      `${prefix}-banner`,
      [{ date: vipDay, pushTiming: 'SLOT_11' }],
    );

    const walletAfter = await prisma.creditWallet.findUnique({
      where: { venueId: venueA },
    });
    const otherAfter = await prisma.creditWallet.findUnique({
      where: { venueId: venueB },
    });

    expect(walletBefore?.vipBalance).toBe(2);
    expect(walletAfter?.vipBalance).toBe(1);
    expect(otherBefore?.vipBalance ?? 0).toBe(otherAfter?.vipBalance ?? 0);

    const consume = await prisma.vipCreditEntry.findFirst({
      where: { venueId: venueA, kind: 'consume', operationKey: { startsWith: 'vip-consume:' } },
      orderBy: { createdAt: 'desc' },
    });
    expect(consume?.balanceDelta).toBe(-1);

    const grantRow = await prisma.adminCreditGrant.findUnique({
      where: { idempotencyKey: `${prefix}-grant-vip` },
    });
    expect(grantRow?.vipCredits).toBe(2);

    expect(await prisma.creditPurchase.count()).toBe(purchasesBefore);
  });
});