import { AccountLifecycleStatus } from '@prisma/client';
import { geocodeCity, geocodeVenueProfile } from '../common/utils/geo';
import { HomeService, businessCalendarDate } from './home.service';

jest.mock('../common/utils/geo', () => {
  const actual = jest.requireActual('../common/utils/geo');
  return {
    ...actual,
    geocodeCity: jest.fn(),
    geocodeVenueProfile: jest.fn(),
  };
});

const geocodeCityMock = geocodeCity as jest.MockedFunction<typeof geocodeCity>;
const geocodeVenueProfileMock = geocodeVenueProfile as jest.MockedFunction<
  typeof geocodeVenueProfile
>;

const SAVED_LAT = -23.5614;
const SAVED_LNG = -46.6559;
const USER_LAT = -23.55;
const USER_LNG = -46.63;

function venueRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'venue-1',
    ownerUserId: 'owner-1',
    moderationHiddenAt: null,
    name: 'Bar Central',
    logoUrl: 'https://cdn.example/logo.png',
    coverUrl: 'https://cdn.example/cover.png',
    contacts: { address: 'Av. Paulista 1000' },
    description: 'Bar',
    category: 'Bar',
    city: 'São Paulo',
    state: 'SP',
    lat: SAVED_LAT,
    lng: SAVED_LNG,
    hoursJson: {
      sun: { open: '00:00', close: '23:59' },
      mon: { open: '00:00', close: '23:59' },
      tue: { open: '00:00', close: '23:59' },
      wed: { open: '00:00', close: '23:59' },
      thu: { open: '00:00', close: '23:59' },
      fri: { open: '00:00', close: '23:59' },
      sat: { open: '00:00', close: '23:59' },
    },
    ...overrides,
  };
}

function createPrisma() {
  return {
    venue: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
    bannerSchedule: {
      findMany: jest.fn(),
    },
    userVenueBlock: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

describe('HomeService geolocation', () => {
  let prisma: ReturnType<typeof createPrisma>;
  let venuesService: { reviewStatsForVenueIds: jest.Mock };
  let service: HomeService;

  beforeEach(() => {
    prisma = createPrisma();
    venuesService = {
      reviewStatsForVenueIds: jest.fn().mockResolvedValue(new Map()),
    };
    service = new HomeService(prisma as never, venuesService as never);
    geocodeCityMock.mockReset();
    geocodeVenueProfileMock.mockReset();
    geocodeCityMock.mockResolvedValue({ lat: -23.5505, lng: -46.6333 });
    geocodeVenueProfileMock.mockResolvedValue({ lat: -10, lng: -20 });
  });

  it('venues with saved lat/lng does not geocode or update coordinates', async () => {
    prisma.venue.findMany.mockResolvedValue([venueRow()]);

    const result = await service.venues(
      'São Paulo',
      String(USER_LAT),
      String(USER_LNG),
    );

    expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
    expect(geocodeCityMock).not.toHaveBeenCalled();
    expect(prisma.venue.update).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0].lat).toBe(SAVED_LAT);
    expect(result[0].lng).toBe(SAVED_LNG);
    expect(result[0].distanceKm).toEqual(expect.any(Number));
    expect(result[0].distanceKm).not.toBeNull();
  });

  it('venues without lat/lng geocodes address and returns distanceKm', async () => {
    prisma.venue.findMany.mockResolvedValue([
      venueRow({ lat: null, lng: null }),
    ]);
    geocodeVenueProfileMock.mockResolvedValue({ lat: -20.81, lng: -49.37 });

    const result = await service.venues(
      'São Paulo',
      String(USER_LAT),
      String(USER_LNG),
    );

    expect(geocodeVenueProfileMock).toHaveBeenCalledWith({
      address: 'Av. Paulista 1000',
      city: 'São Paulo',
      state: 'SP',
    });
    expect(prisma.venue.update).not.toHaveBeenCalled();
    expect(result[0].lat).toBe(-20.81);
    expect(result[0].lng).toBe(-49.37);
    expect(result[0].distanceKm).toEqual(expect.any(Number));
    expect(result[0].distanceKm).not.toBeNull();
  });

  it('promotions with saved lat/lng does not geocode or update coordinates', async () => {
    prisma.bannerSchedule.findMany.mockResolvedValue([
      {
        banner: {
          id: 'banner-1',
          imageUrl: 'https://example.com/banner.jpg',
          title: 'Promo',
          description: 'Happy hour',
          venue: venueRow(),
        },
        id: 'schedule-1',
        tier: 'COMMON',
        displayDate: new Date('2026-09-14T00:00:00.000Z'),
      },
    ]);

    const result = await service.promotions(
      'São Paulo',
      '2026-09-14',
      String(USER_LAT),
      String(USER_LNG),
    );

    expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
    expect(prisma.venue.update).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0].venue.lat).toBe(SAVED_LAT);
    expect(result[0].venue.lng).toBe(SAVED_LNG);
    expect(result[0].distanceKm).toEqual(expect.any(Number));
    expect(result[0].tier).toBe('COMMON');
    expect(result[0].featured).toBe(false);
    expect(result[0].scheduleId).toBe('schedule-1');
  });

  it('venues autenticado omite estabelecimentos bloqueados', async () => {
    prisma.userVenueBlock.findMany.mockResolvedValue([{ venueId: 'blocked-1' }]);
    prisma.venue.findMany.mockResolvedValue([venueRow()]);

    await service.venues('São Paulo', String(USER_LAT), String(USER_LNG), {
      userId: 'user-1',
      email: 'user@after.local',
      role: 'USER',
    });

    expect(prisma.venue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          moderationHiddenAt: null,
          owner: { accountStatus: AccountLifecycleStatus.ACTIVE },
          id: { notIn: ['blocked-1'] },
        }),
      }),
    );
  });

  it('venues sem autenticação mantém listagem pública', async () => {
    prisma.venue.findMany.mockResolvedValue([venueRow()]);

    await service.venues('São Paulo', String(USER_LAT), String(USER_LNG));

    expect(prisma.userVenueBlock.findMany).not.toHaveBeenCalled();
    expect(prisma.venue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          moderationHiddenAt: null,
          owner: { accountStatus: AccountLifecycleStatus.ACTIVE },
        }),
      }),
    );
    const where = prisma.venue.findMany.mock.calls[0][0].where;
    expect(where.id).toBeUndefined();
  });

  it('promotions autenticado filtra venue bloqueado', async () => {
    prisma.userVenueBlock.findMany.mockResolvedValue([{ venueId: 'blocked-1' }]);
    prisma.bannerSchedule.findMany.mockResolvedValue([]);

    await service.promotions(
      'São Paulo',
      '2026-09-14',
      String(USER_LAT),
      String(USER_LNG),
      {
        userId: 'user-1',
        email: 'user@after.local',
        role: 'USER',
      },
    );

    expect(prisma.bannerSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          banner: expect.objectContaining({
            status: 'ACTIVE',
            venue: expect.objectContaining({
              moderationHiddenAt: null,
              owner: { accountStatus: AccountLifecycleStatus.ACTIVE },
              id: { notIn: ['blocked-1'] },
            }),
          }),
        }),
      }),
    );
  });

  it('sem date usa o dia civil de America/Sao_Paulo', async () => {
    const stillTheSixth = new Date('2026-10-07T02:30:00.000Z');
    const alreadyTheSeventh = new Date('2026-10-07T03:00:00.000Z');
    expect(businessCalendarDate(stillTheSixth)).toEqual(new Date(Date.UTC(2026, 9, 6)));
    expect(businessCalendarDate(alreadyTheSeventh)).toEqual(new Date(Date.UTC(2026, 9, 7)));

    prisma.bannerSchedule.findMany.mockResolvedValue([]);
    await service.promotions('São Paulo', undefined, undefined, undefined, null, stillTheSixth);

    expect(prisma.bannerSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          displayDate: new Date(Date.UTC(2026, 9, 6)),
        }),
      }),
    );
  });

  it('com date mantém exatamente a data solicitada', async () => {
    prisma.bannerSchedule.findMany.mockResolvedValue([]);
    await service.promotions(
      'São Paulo',
      '2026-11-02',
      undefined,
      undefined,
      null,
      new Date('2026-10-07T02:30:00.000Z'),
    );

    expect(prisma.bannerSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          displayDate: new Date(Date.UTC(2026, 10, 2)),
        }),
      }),
    );
  });

  it('venues expõe avgRating e reviewCount do batch', async () => {
    prisma.venue.findMany.mockResolvedValue([venueRow()]);
    venuesService.reviewStatsForVenueIds.mockResolvedValue(
      new Map([
        [
          'venue-1',
          { avgRating: 4.5, reviewCount: 3 },
        ],
      ]),
    );

    const result = await service.venues('São Paulo');

    expect(result[0].avgRating).toBe(4.5);
    expect(result[0].reviewCount).toBe(3);
  });

  it('venues omite Divulgador de Eventos em locais próximos', async () => {
    prisma.venue.findMany.mockResolvedValue([
      venueRow({ id: 'venue-bar', category: '🍻 Bares e Botecos' }),
      venueRow({
        id: 'venue-event',
        name: 'Agenda Shows',
        category: '🎭 Entretenimento e Eventos',
      }),
    ]);

    const result = await service.venues('São Paulo');

    expect(result.map((item) => item.id)).toEqual(['venue-bar']);
  });

  it('venues de locais próximos devolve só os abertos', async () => {
    const noonMonday = new Date('2026-12-07T15:00:00.000Z');
    prisma.venue.findMany.mockResolvedValue([
      venueRow({
        id: 'open',
        hoursJson: { mon: { open: '10:00', close: '22:00' } },
      }),
      venueRow({
        id: 'closed',
        name: 'Fechado',
        hoursJson: { mon: { closed: true } },
      }),
      venueRow({
        id: 'unknown',
        name: 'Sem horário',
        hoursJson: null,
      }),
    ]);

    const result = await service.venues(
      'São Paulo',
      undefined,
      undefined,
      null,
      noonMonday,
    );

    expect(result.map((item) => item.id)).toEqual(['open']);
  });
});
