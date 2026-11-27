import { geocodeCity, geocodeVenueProfile } from '../common/utils/geo';
import { MediaCleanupService } from '../uploads/media-cleanup.service';
import { VenuesService } from './venues.service';
import { AccountLifecycleStatus, VenueProfileKind } from '@prisma/client';
import { BadRequestException, NotFoundException } from '@nestjs/common';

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

const OWNER_ID = 'owner-1';
const VENUE_ID = 'venue-1';
const SAVED_LAT = -23.5614;
const SAVED_LNG = -46.6559;

function venueRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: VENUE_ID,
    ownerUserId: OWNER_ID,
    name: 'Bar Central',
    description: 'Bar',
    category: 'Bar',
    logoUrl: null,
    coverUrl: null,
    city: 'São Paulo',
    state: 'SP',
    lat: SAVED_LAT,
    lng: SAVED_LNG,
    contacts: {
      address: 'Rua Augusta, 1500',
      phone: '11999999999',
    },
    hoursJson: { mon: { open: '10:00', close: '22:00' } },
    photos: [],
    banners: [],
    moderationHiddenAt: null,
    owner: { accountStatus: AccountLifecycleStatus.ACTIVE },
    ...overrides,
  };
}

function createPrisma() {
  return {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        accountStatus: AccountLifecycleStatus.ACTIVE,
      }),
    },
    venue: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    venuePhoto: {
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    review: {
      aggregate: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      groupBy: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    userVenueBlock: {
      findMany: jest.fn(),
    },
  };
}

function cleanupMock() {
  return {
    deleteStoredUpload: jest.fn().mockResolvedValue(undefined),
    deleteStoredUploads: jest.fn().mockResolvedValue(undefined),
  };
}

describe('VenuesService geolocation', () => {
  let prisma: ReturnType<typeof createPrisma>;
  let mediaCleanup: ReturnType<typeof cleanupMock>;
  let service: VenuesService;

  beforeEach(() => {
    prisma = createPrisma();
    mediaCleanup = cleanupMock();
    service = new VenuesService(
      prisma as never,
      mediaCleanup as unknown as MediaCleanupService,
    );
    geocodeCityMock.mockReset();
    geocodeVenueProfileMock.mockReset();
    geocodeCityMock.mockResolvedValue({ lat: -23.5505, lng: -46.6333 });
    geocodeVenueProfileMock.mockResolvedValue({ lat: -10, lng: -20 });
    prisma.review.aggregate.mockResolvedValue({
      _avg: { rating: null },
      _count: { _all: 0 },
    });
    prisma.review.findMany.mockResolvedValue([]);
    prisma.venue.update.mockImplementation(async ({ data }: { data: object }) => ({
      ...venueRecord(),
      ...data,
    }));
  });

  describe('getPublic', () => {
    it('does not geocode or update saved lat/lng', async () => {
      const venue = venueRecord();
      prisma.venue.findUnique.mockResolvedValue(venue);

      const result = await service.getPublic(VENUE_ID, '-23.55', '-46.63');

      expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
      expect(prisma.venue.update).not.toHaveBeenCalled();
      expect(result.lat).toBe(SAVED_LAT);
      expect(result.lng).toBe(SAVED_LNG);
      expect(result.isOwner).toBe(false);
    });

    it('marca isOwner para a conta VENUE dona do local', async () => {
      prisma.venue.findUnique.mockResolvedValue(venueRecord());

      const result = await service.getPublic(
        VENUE_ID,
        undefined,
        undefined,
        undefined,
        { userId: OWNER_ID, email: 'owner@after.local', role: 'VENUE' },
      );

      expect(result.isOwner).toBe(true);
    });

    it('perfil padrão geocodifica pelo endereço e calcula distância', async () => {
      const geocoded = { lat: -20.81, lng: -49.37 };
      geocodeVenueProfileMock.mockResolvedValue(geocoded);
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({
          profileKind: VenueProfileKind.STANDARD,
          standardProfileStatus: 'PUBLISHED',
          lat: 0,
          lng: 0,
          contacts: { address: 'Rua Mário Andreazza, 201' },
          city: 'São José do Rio Preto',
          state: 'SP',
        }),
      );

      const result = await service.getPublic(VENUE_ID, '-20.82', '-49.38');

      expect(geocodeVenueProfileMock).toHaveBeenCalledWith({
        address: 'Rua Mário Andreazza, 201',
        city: 'São José do Rio Preto',
        state: 'SP',
      });
      expect(result.lat).toBe(geocoded.lat);
      expect(result.lng).toBe(geocoded.lng);
      expect(result.distanceKm).toEqual(expect.any(Number));
    });
  });

  describe('getPublic block and moderation hide', () => {
    const blocker = {
      userId: 'user-blocker',
      email: 'blocker@after.local',
      role: 'USER' as const,
    };
    const otherUser = {
      userId: 'user-other',
      email: 'other@after.local',
      role: 'USER' as const,
    };

    beforeEach(() => {
      prisma.userVenueBlock.findMany.mockResolvedValue([]);
    });

    it('USER que bloqueou o VENUE não acessa o estabelecimento', async () => {
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({ moderationHiddenAt: null }),
      );
      prisma.userVenueBlock.findMany.mockResolvedValue([{ venueId: VENUE_ID }]);

      await expect(
        service.getPublic(VENUE_ID, undefined, undefined, undefined, blocker),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('outro USER continua acessando', async () => {
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({ moderationHiddenAt: null }),
      );
      prisma.userVenueBlock.findMany.mockResolvedValue([]);

      const result = await service.getPublic(
        VENUE_ID,
        undefined,
        undefined,
        undefined,
        otherUser,
      );
      expect(result.id).toBe(VENUE_ID);
    });

    it('anônimo mantém o acesso público previsto', async () => {
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({ moderationHiddenAt: null }),
      );

      const result = await service.getPublic(VENUE_ID);
      expect(result.id).toBe(VENUE_ID);
      expect(prisma.userVenueBlock.findMany).not.toHaveBeenCalled();
    });

    it('USER que desbloqueia volta a acessar', async () => {
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({ moderationHiddenAt: null }),
      );
      prisma.userVenueBlock.findMany
        .mockResolvedValueOnce([{ venueId: VENUE_ID }])
        .mockResolvedValueOnce([]);

      await expect(
        service.getPublic(VENUE_ID, undefined, undefined, undefined, blocker),
      ).rejects.toBeInstanceOf(NotFoundException);

      const result = await service.getPublic(
        VENUE_ID,
        undefined,
        undefined,
        undefined,
        blocker,
      );
      expect(result.id).toBe(VENUE_ID);
    });

    it('VENUE ocultado por moderação não aparece no acesso direto', async () => {
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({ moderationHiddenAt: new Date('2026-09-22T12:00:00.000Z') }),
      );

      await expect(service.getPublic(VENUE_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.getPublic(VENUE_ID, undefined, undefined, undefined, otherUser),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('estabelecimento com owner PENDING_DELETION não aparece no acesso direto', async () => {
      prisma.venue.findUnique.mockResolvedValue(
        venueRecord({
          owner: { accountStatus: AccountLifecycleStatus.PENDING_DELETION },
        }),
      );

      await expect(service.getPublic(VENUE_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateOwned', () => {
    beforeEach(() => {
      prisma.venue.findUnique.mockResolvedValue(venueRecord());
    });

    it('persists a catalog music style and clears a blank one', async () => {
      await service.updateOwned(OWNER_ID, VENUE_ID, { musicStyle: ' Sertanejo ' });
      expect(prisma.venue.update.mock.calls[0][0].data.musicStyle).toBe(
        'Sertanejo',
      );

      await service.updateOwned(OWNER_ID, VENUE_ID, { musicStyle: '  ' });
      expect(prisma.venue.update.mock.calls[1][0].data.musicStyle).toBeNull();
    });

    it('rejects a music style outside the catalog', async () => {
      await expect(
        service.updateOwned(OWNER_ID, VENUE_ID, { musicStyle: 'Ópera' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });

    it('does not geocode when only hours change and preserves lat/lng', async () => {
      const hoursJson = { mon: { open: '18:00', close: '23:00' } };

      await service.updateOwned(OWNER_ID, VENUE_ID, { hoursJson });

      expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
      expect(prisma.venue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: VENUE_ID },
          data: expect.not.objectContaining({
            lat: expect.anything(),
            lng: expect.anything(),
          }),
        }),
      );
      const payload = prisma.venue.update.mock.calls[0][0].data;
      expect(payload.lat).toBeUndefined();
      expect(payload.lng).toBeUndefined();
      expect(payload.hoursJson).toEqual(hoursJson);
    });

    it('geocodes once when address changes and saves the new point', async () => {
      const point = { lat: -23.57, lng: -46.64 };
      geocodeVenueProfileMock.mockResolvedValue(point);

      await service.updateOwned(OWNER_ID, VENUE_ID, {
        contacts: { address: 'Rua Oscar Freire, 100' },
      });

      expect(geocodeVenueProfileMock).toHaveBeenCalledTimes(1);
      expect(geocodeVenueProfileMock).toHaveBeenCalledWith({
        address: 'Rua Oscar Freire, 100',
        city: 'São Paulo',
        state: 'SP',
      });
      const payload = prisma.venue.update.mock.calls[0][0].data;
      expect(payload.lat).toBe(point.lat);
      expect(payload.lng).toBe(point.lng);
    });

    it('limpa lat/lng quando endereço muda e geocoding falha', async () => {
      geocodeVenueProfileMock.mockResolvedValue(null);

      const result = await service.updateOwned(OWNER_ID, VENUE_ID, {
        contacts: { address: 'Endereço inexistente 99999' },
      });

      expect(geocodeVenueProfileMock).toHaveBeenCalledTimes(1);
      const payload = prisma.venue.update.mock.calls[0][0].data;
      expect(payload.lat).toBeNull();
      expect(payload.lng).toBeNull();
      expect('geoGeocodeFailed' in result && result.geoGeocodeFailed).toBe(true);
    });

    it('saves manual lat/lng without geocoding', async () => {
      const manualLat = -23.5489;
      const manualLng = -46.6388;

      await service.updateOwned(OWNER_ID, VENUE_ID, {
        contacts: { address: 'Rua Augusta, 2000' },
        lat: manualLat,
        lng: manualLng,
      });

      expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
      const payload = prisma.venue.update.mock.calls[0][0].data;
      expect(payload.lat).toBe(manualLat);
      expect(payload.lng).toBe(manualLng);
    });

    it('persists exact lat/lng when address changes and coords are sent', async () => {
      const lat = -20.811234567;
      const lng = -49.375678901;

      await service.updateOwned(OWNER_ID, VENUE_ID, {
        city: 'São José do Rio Preto',
        state: 'SP',
        contacts: { address: 'Rua Nova, 10' },
        lat,
        lng,
      });

      expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
      const payload = prisma.venue.update.mock.calls[0][0].data;
      expect(payload.lat).toBe(lat);
      expect(payload.lng).toBe(lng);
      expect(payload.city).toBe('São José do Rio Preto');
    });

    it('resolves IBGE when the city changes and clears it when the pair is ambiguous', async () => {
      const locations = {
        resolveMunicipalityId: jest.fn(async () => 3549805),
      };
      const local = new VenuesService(
        prisma as never,
        mediaCleanup as unknown as MediaCleanupService,
        locations as never,
      );
      prisma.venue.findUnique.mockResolvedValue(venueRecord({ ibgeCityId: 3550308 }));

      await local.updateOwned(OWNER_ID, VENUE_ID, {
        city: 'São José do Rio Preto',
        state: 'SP',
      });
      expect(locations.resolveMunicipalityId).toHaveBeenCalledWith(
        'São José do Rio Preto',
        'SP',
      );
      expect(prisma.venue.update.mock.calls.at(-1)?.[0].data.ibgeCityId).toBe(3549805);

      locations.resolveMunicipalityId.mockResolvedValueOnce(null);
      await local.updateOwned(OWNER_ID, VENUE_ID, { city: 'Bom Jesus' });
      expect(prisma.venue.update.mock.calls.at(-1)?.[0].data.ibgeCityId).toBeNull();
    });

    it('does not touch IBGE when only hours change', async () => {
      await service.updateOwned(OWNER_ID, VENUE_ID, {
        hoursJson: { mon: { open: '18:00', close: '23:00' } },
      });
      expect(prisma.venue.update.mock.calls.at(-1)?.[0].data.ibgeCityId).toBeUndefined();
    });

    it('does not overwrite a saved pair when only one coordinate is sent', async () => {
      await service.updateOwned(OWNER_ID, VENUE_ID, {
        lat: -23.5,
      });

      expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
      const payload = prisma.venue.update.mock.calls[0][0].data;
      expect(payload.lat).toBeUndefined();
      expect(payload.lng).toBeUndefined();
    });
  });

  describe('geocodeLookup', () => {
    it('returns lat/lng without writing to the database', async () => {
      geocodeVenueProfileMock.mockResolvedValue({
        lat: -20.811234,
        lng: -49.375678,
      });

      const result = await service.geocodeLookup({
        address: 'Rua das Flores, 100',
        city: 'São José do Rio Preto',
        state: 'SP',
      });

      expect(result).toEqual({ lat: -20.811234, lng: -49.375678 });
      expect(geocodeVenueProfileMock).toHaveBeenCalledWith({
        address: 'Rua das Flores, 100',
        city: 'São José do Rio Preto',
        state: 'SP',
      });
      expect(prisma.venue.update).not.toHaveBeenCalled();
      expect(prisma.venue.findUnique).not.toHaveBeenCalled();
    });

    it('throws when Nominatim finds nothing', async () => {
      geocodeVenueProfileMock.mockResolvedValue(null);
      await expect(
        service.geocodeLookup({
          address: 'Endereço inexistente 99999',
          city: 'São Paulo',
          state: 'SP',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.venue.update).not.toHaveBeenCalled();
    });

    it('rejects empty address', async () => {
      await expect(
        service.geocodeLookup({ address: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(geocodeVenueProfileMock).not.toHaveBeenCalled();
    });

    it('rejects invalid coordinates from geocoding', async () => {
      geocodeVenueProfileMock.mockResolvedValue({ lat: 999, lng: -46.63 });
      await expect(
        service.geocodeLookup({ address: 'Rua X', city: 'São Paulo' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('VenuesService media cleanup', () => {
  let prisma: ReturnType<typeof createPrisma>;
  let mediaCleanup: ReturnType<typeof cleanupMock>;
  let service: VenuesService;

  beforeEach(() => {
    prisma = createPrisma();
    mediaCleanup = cleanupMock();
    service = new VenuesService(
      prisma as never,
      mediaCleanup as unknown as MediaCleanupService,
    );
    prisma.venue.update.mockImplementation(async ({ data }: { data: object }) => ({
      ...venueRecord(),
      ...data,
    }));
  });

  it('removePhoto apaga o banco antes do cleanup', async () => {
    const order: string[] = [];
    const photoUrl = 'https://media.app-after.com.br/uploads/old.jpg';
    prisma.venue.findUnique.mockResolvedValue(venueRecord());
    prisma.venuePhoto.findFirst.mockResolvedValue({
      id: 'photo-1',
      venueId: VENUE_ID,
      url: photoUrl,
    });
    prisma.venuePhoto.delete.mockImplementation(async () => {
      order.push('db');
      return { id: 'photo-1' };
    });
    mediaCleanup.deleteStoredUpload.mockImplementation(async () => {
      order.push('cleanup');
    });

    await service.removePhoto(OWNER_ID, VENUE_ID, 'photo-1');

    expect(prisma.venuePhoto.delete).toHaveBeenCalledWith({
      where: { id: 'photo-1' },
    });
    expect(mediaCleanup.deleteStoredUpload).toHaveBeenCalledWith(photoUrl);
    expect(order).toEqual(['db', 'cleanup']);
  });

  it('troca logo apaga apenas a logo antiga', async () => {
    const oldLogo = 'https://media.app-after.com.br/uploads/logo-old.jpg';
    const oldCover = 'https://media.app-after.com.br/uploads/cover-old.jpg';
    prisma.venue.findUnique.mockResolvedValue(
      venueRecord({ logoUrl: oldLogo, coverUrl: oldCover }),
    );

    await service.updateOwned(OWNER_ID, VENUE_ID, {
      logoUrl: 'https://media.app-after.com.br/uploads/logo-new.jpg',
    });

    expect(mediaCleanup.deleteStoredUploads).toHaveBeenCalledWith([oldLogo]);
  });

  it('troca capa apaga apenas a capa antiga', async () => {
    const oldLogo = 'https://media.app-after.com.br/uploads/logo-old.jpg';
    const oldCover = 'https://media.app-after.com.br/uploads/cover-old.jpg';
    prisma.venue.findUnique.mockResolvedValue(
      venueRecord({ logoUrl: oldLogo, coverUrl: oldCover }),
    );

    await service.updateOwned(OWNER_ID, VENUE_ID, {
      coverUrl: 'https://media.app-after.com.br/uploads/cover-new.jpg',
    });

    expect(mediaCleanup.deleteStoredUploads).toHaveBeenCalledWith([oldCover]);
  });

  it('valor igual não apaga', async () => {
    const logo = 'https://media.app-after.com.br/uploads/logo.jpg';
    prisma.venue.findUnique.mockResolvedValue(venueRecord({ logoUrl: logo }));

    await service.updateOwned(OWNER_ID, VENUE_ID, { logoUrl: logo });

    expect(mediaCleanup.deleteStoredUploads).not.toHaveBeenCalled();
  });

  it('não apaga logo antiga se ela continuar na capa', async () => {
    const shared = 'https://media.app-after.com.br/uploads/shared.jpg';
    prisma.venue.findUnique.mockResolvedValue(
      venueRecord({ logoUrl: shared, coverUrl: shared }),
    );

    await service.updateOwned(OWNER_ID, VENUE_ID, {
      logoUrl: 'https://media.app-after.com.br/uploads/logo-new.jpg',
    });

    expect(mediaCleanup.deleteStoredUploads).not.toHaveBeenCalled();
  });

  it('falha de update não executa cleanup', async () => {
    prisma.venue.findUnique.mockResolvedValue(
      venueRecord({
        logoUrl: 'https://media.app-after.com.br/uploads/logo-old.jpg',
      }),
    );
    prisma.venue.update.mockRejectedValue(new Error('db down'));

    await expect(
      service.updateOwned(OWNER_ID, VENUE_ID, {
        logoUrl: 'https://media.app-after.com.br/uploads/logo-new.jpg',
      }),
    ).rejects.toThrow('db down');
    expect(mediaCleanup.deleteStoredUploads).not.toHaveBeenCalled();
  });
});
