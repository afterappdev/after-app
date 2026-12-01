import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AccountLifecycleStatus, Role } from '@prisma/client';
import { VipCreditsService } from '../../credits/vip-credits.service';
import { AdminCreditGrantsService } from './admin-credit-grants.service';

describe('AdminCreditGrantsService', () => {
  const prisma = {
    adminCreditGrant: {
      findUnique: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      aggregate: jest.fn(),
      create: jest.fn(),
    },
    venue: {
      findUnique: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
    },
    creditWallet: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const vipCredits = {
    grant: jest.fn(),
  };
  const service = new AdminCreditGrantsService(
    prisma as never,
    vipCredits as unknown as VipCreditsService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(async (fn: (tx: typeof prisma) => unknown) =>
      fn(prisma),
    );
  });

  it('rejeita concessão sem créditos', async () => {
    await expect(
      service.grant('admin-1', {
        venueId: 'v1',
        commonCredits: 0,
        vipCredits: 0,
        reason: 'motivo ok',
        idempotencyKey: 'key-12345678',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejeita motivo curto', async () => {
    await expect(
      service.grant('admin-1', {
        venueId: 'v1',
        commonCredits: 1,
        vipCredits: 0,
        reason: 'ab',
        idempotencyKey: 'key-12345678',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('replay por idempotência não toca carteira', async () => {
    prisma.adminCreditGrant.findUnique.mockResolvedValue({
      id: 'g1',
      idempotencyKey: 'key-12345678',
      venueId: 'v1',
      adminId: 'admin-1',
      commonCredits: 2,
      vipCredits: 0,
      reason: 'suporte',
      balanceBefore: 0,
      balanceAfter: 2,
      vipBalanceBefore: 0,
      vipBalanceAfter: 0,
      createdAt: new Date(),
      venue: { id: 'v1', name: 'Bar', city: 'X', state: 'SP' },
      admin: { id: 'admin-1', name: 'Admin', email: 'a@after.local' },
    });
    const result = await service.grant('admin-1', {
      venueId: 'v1',
      commonCredits: 2,
      vipCredits: 0,
      reason: 'suporte',
      idempotencyKey: 'key-12345678',
    });
    expect(result.replayed).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('bloqueia estabelecimento arquivado', async () => {
    prisma.adminCreditGrant.findUnique.mockResolvedValue(null);
    prisma.venue.findUnique.mockResolvedValue({
      id: 'v1',
      name: 'Bar',
      city: 'X',
      state: 'SP',
      ownerArchivedAt: new Date(),
      owner: { role: Role.VENUE, accountStatus: AccountLifecycleStatus.ACTIVE },
    });
    await expect(
      service.grant('admin-1', {
        venueId: 'v1',
        commonCredits: 1,
        vipCredits: 0,
        reason: 'suporte',
        idempotencyKey: 'key-12345678',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('falha se estabelecimento não existe', async () => {
    prisma.adminCreditGrant.findUnique.mockResolvedValue(null);
    prisma.venue.findUnique.mockResolvedValue(null);
    await expect(
      service.grant('admin-1', {
        venueId: 'missing',
        commonCredits: 1,
        vipCredits: 0,
        reason: 'suporte',
        idempotencyKey: 'key-12345678',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});