import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { BannersService } from '../../banners/banners.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ROLES_KEY } from '../guards/roles.decorator';
import { AdminVenuePublicationsController } from './admin-venue-publications.controller';

const KEY = 'admin-pub-key-0001';

function setup() {
  const stored = new Map<string, { requestHash: string; status: 'PROCESSING' | 'COMPLETED'; bannerId: string | null }>();
  const banners = new Map<string, { id: string; schedules: unknown[] }>();
  const prisma = {
    venue: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'venue-1',
        name: 'Bar',
        city: 'São Paulo',
        state: 'SP',
        ibgeCityId: 3550308,
        logoUrl: 'https://cdn.example/logo.png',
        owner: { email: 'bar@after.local', name: 'Bar' },
      }),
      update: jest.fn(),
    },
    creditWallet: {
      findUnique: jest.fn().mockResolvedValue({ balance: 5, vipBalance: 3 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    banner: {
      create: jest.fn(async ({ data }: { data: { schedules: { create: Array<Record<string, unknown>> }; venueId: string } }) => {
        const banner = {
          id: 'banner-1',
          venueId: data.venueId,
          schedules: data.schedules.create.map((row, index) => ({
            id: `sch-${index}`,
            vipCreditEntryId: null,
            ...row,
          })),
        };
        banners.set(banner.id, banner);
        return banner;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => banners.get(where.id) ?? null),
    },
    bannerSchedule: { update: jest.fn().mockResolvedValue({}) },
    vipCreditEntry: {
      create: jest.fn(async ({ data }: { data: { kind: string } }) => ({ id: `entry-${data.kind}` })),
    },
    bannerPublicationIdempotency: {
      create: jest.fn(async ({ data }: { data: { venueId: string; idempotencyKey: string; requestHash: string } }) => {
        const key = `${data.venueId}:${data.idempotencyKey}`;
        if (stored.has(key)) {
          const error = new Error('unique') as Error & { code: string };
          error.code = 'P2002';
          throw error;
        }
        stored.set(key, { requestHash: data.requestHash, status: 'PROCESSING', bannerId: null });
      }),
      findUnique: jest.fn(async ({ where }: { where: { venueId_idempotencyKey: { venueId: string; idempotencyKey: string } } }) => {
        const id = where.venueId_idempotencyKey;
        return stored.get(`${id.venueId}:${id.idempotencyKey}`) ?? null;
      }),
      update: jest.fn(async ({ where, data }: { where: { venueId_idempotencyKey: { venueId: string; idempotencyKey: string } }; data: { status: 'COMPLETED'; bannerId: string } }) => {
        const id = where.venueId_idempotencyKey;
        const row = stored.get(`${id.venueId}:${id.idempotencyKey}`);
        if (row) {
          row.status = data.status;
          row.bannerId = data.bannerId;
        }
      }),
    },
    $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  const promo = {
    resolveVenueCity: jest.fn().mockResolvedValue(3550308),
    recordSchedules: jest.fn().mockResolvedValue(undefined),
    skipBanner: jest.fn(),
  };
  const notifications = {
    notifyFavoriteFollowers: jest.fn().mockResolvedValue(undefined),
  } as unknown as NotificationsService;
  const config = { get: jest.fn().mockReturnValue('1') } as unknown as ConfigService;
  const service = new BannersService(prisma as never, config, notifications, promo as never);
  return { prisma, promo, service };
}

const base = {
  title: 'Chopp',
  description: 'Na noite',
  dates: ['2099-06-10'],
  idempotencyKey: KEY,
};

describe('publicação admin em nome do estabelecimento', () => {
  it('exige role ADMIN', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminVenuePublicationsController)).toEqual([
      Role.ADMIN,
    ]);
  });

  it('comum cortesia não debita e não agenda push', async () => {
    const { prisma, promo, service } = setup();
    await service.createForAdmin('admin-1', 'venue-1', {
      ...base,
      tier: 'COMMON',
      pushEnabled: false,
      creditMode: 'COURTESY',
    });
    expect(prisma.creditWallet.updateMany).not.toHaveBeenCalled();
    expect(prisma.banner.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          venueId: 'venue-1',
          imageUrl: 'https://cdn.example/logo.png',
          creditMode: 'COURTESY',
          createdByAdminId: 'admin-1',
          creditsCost: 0,
        }),
      }),
    );
    expect(promo.recordSchedules).not.toHaveBeenCalled();
  });

  it('comum com crédito do estabelecimento debita uma vez', async () => {
    const { prisma, service } = setup();
    await service.createForAdmin('admin-1', 'venue-1', {
      ...base,
      tier: 'COMMON',
      pushEnabled: false,
      creditMode: 'VENUE',
    });
    expect(prisma.creditWallet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { balance: { decrement: 1 } },
      }),
    );
  });

  it('saldo insuficiente não cria publicação', async () => {
    const { prisma, service } = setup();
    prisma.creditWallet.findUnique.mockResolvedValue({ balance: 0, vipBalance: 0 });
    await expect(
      service.createForAdmin('admin-1', 'venue-1', {
        ...base,
        tier: 'COMMON',
        pushEnabled: false,
        creditMode: 'VENUE',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.banner.create).not.toHaveBeenCalled();
  });

  it('VIP com push debita e agenda o horário escolhido', async () => {
    const { prisma, promo, service } = setup();
    await service.createForAdmin('admin-1', 'venue-1', {
      ...base,
      tier: 'VIP',
      pushEnabled: true,
      creditMode: 'VENUE',
      vipPublications: [{ date: '2099-06-10', pushTiming: 'SLOT_11' }],
    });
    expect(prisma.creditWallet.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { vipBalance: { decrement: 1 } },
      }),
    );
    expect(prisma.vipCreditEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'consume', balanceDelta: -1 }),
      }),
    );
    expect(promo.recordSchedules).toHaveBeenCalledTimes(1);
    const schedules = promo.recordSchedules.mock.calls[0][1].schedules;
    expect(schedules[0].pushTiming).toBe('SLOT_11');
  });

  it('VIP cortesia com push não debita e ainda agenda', async () => {
    const { prisma, promo, service } = setup();
    await service.createForAdmin('admin-1', 'venue-1', {
      ...base,
      tier: 'VIP',
      pushEnabled: true,
      creditMode: 'COURTESY',
      vipPublications: [{ date: '2099-06-10', pushTiming: 'SLOT_17' }],
    });
    expect(prisma.creditWallet.updateMany).not.toHaveBeenCalled();
    expect(prisma.vipCreditEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'courtesy', balanceDelta: 0 }),
      }),
    );
    expect(promo.recordSchedules).toHaveBeenCalledTimes(1);
  });

  it('VIP sem push debita e não agenda aviso', async () => {
    const { prisma, promo, service } = setup();
    await service.createForAdmin('admin-1', 'venue-1', {
      ...base,
      tier: 'VIP',
      pushEnabled: false,
      creditMode: 'VENUE',
    });
    expect(prisma.creditWallet.updateMany).toHaveBeenCalled();
    expect(promo.recordSchedules).not.toHaveBeenCalled();
  });

  it('usa a imagem enviada no lugar do logo', async () => {
    const { prisma, service } = setup();
    await service.createForAdmin('admin-1', 'venue-1', {
      ...base,
      tier: 'COMMON',
      pushEnabled: false,
      creditMode: 'COURTESY',
      imageUrl: 'https://cdn.example/promo.jpg',
    });
    expect(prisma.banner.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          imageUrl: 'https://cdn.example/promo.jpg',
        }),
      }),
    );
  });

  it('reenvio da mesma chave não duplica débito nem push', async () => {
    const { prisma, promo, service } = setup();
    const input = {
      ...base,
      tier: 'VIP' as const,
      pushEnabled: true,
      creditMode: 'VENUE' as const,
      vipPublications: [{ date: '2099-06-10', pushTiming: 'SLOT_11' as const }],
    };
    const first = await service.createForAdmin('admin-1', 'venue-1', input);
    const second = await service.createForAdmin('admin-1', 'venue-1', input);
    expect(second.id).toBe(first.id);
    expect(prisma.creditWallet.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.banner.create).toHaveBeenCalledTimes(1);
    expect(promo.recordSchedules).toHaveBeenCalledTimes(1);
  });
});
