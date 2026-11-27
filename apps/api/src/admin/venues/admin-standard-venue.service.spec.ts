import { StandardProfileStatus, VenueProfileKind } from '@prisma/client';
import { geocodeVenueProfile } from '../../common/utils/geo';
import { AdminStandardVenueService } from './admin-standard-venue.service';

jest.mock('../../common/utils/geo', () => {
  const actual = jest.requireActual('../../common/utils/geo');
  return {
    ...actual,
    geocodeVenueProfile: jest.fn(),
  };
});

const geocodeMock = geocodeVenueProfile as jest.MockedFunction<
  typeof geocodeVenueProfile
>;

describe('AdminStandardVenueService', () => {
  const prisma = {
    venue: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: { findUnique: jest.fn() },
    venueClaim: { updateMany: jest.fn() },
  };

  const service = new AdminStandardVenueService(prisma as never);

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.user.findUnique.mockResolvedValue({
      id: 'after_standard_venue_owner',
      systemAccount: true,
    });
  });

  it('publicar geocodifica quando faltam coords', async () => {
    geocodeMock.mockResolvedValue({ lat: -20.82, lng: -49.38 });
    prisma.venue.findUnique.mockResolvedValue({
      id: 'v1',
      profileKind: VenueProfileKind.STANDARD,
      standardProfileStatus: StandardProfileStatus.DRAFT,
      name: 'Mirai',
      city: 'São José do Rio Preto',
      state: 'SP',
      category: 'Rest',
      logoUrl: 'x',
      coverUrl: null,
      menuUrl: null,
      lat: null,
      lng: null,
      contacts: { address: 'Rua Cila, 3251' },
      hoursJson: { fri: { open: '18:00', close: '23:00' } },
    });
    prisma.venue.update.mockResolvedValue({
      id: 'v1',
      profileKind: VenueProfileKind.STANDARD,
      standardProfileStatus: StandardProfileStatus.PUBLISHED,
      name: 'Mirai',
      city: 'São José do Rio Preto',
      state: 'SP',
      category: 'Rest',
      logoUrl: 'x',
      coverUrl: null,
      menuUrl: null,
      lat: -20.82,
      lng: -49.38,
      contacts: { address: 'Rua Cila, 3251' },
      hoursJson: { fri: { open: '18:00', close: '23:00' } },
      standardPublishedAt: new Date(),
      standardUnpublishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.publish('v1');
    expect(geocodeMock).toHaveBeenCalled();
    expect(result.lat).toBe(-20.82);
    expect(result.geoGeocodeFailed).toBeUndefined();
  });

  it('publicar sinaliza geoGeocodeFailed quando geocode falha', async () => {
    geocodeMock.mockResolvedValue(null);
    prisma.venue.findUnique.mockResolvedValue({
      id: 'v1',
      profileKind: VenueProfileKind.STANDARD,
      standardProfileStatus: StandardProfileStatus.DRAFT,
      name: 'Mirai',
      city: 'São José do Rio Preto',
      state: 'SP',
      category: 'Rest',
      logoUrl: 'x',
      coverUrl: null,
      menuUrl: null,
      lat: null,
      lng: null,
      contacts: { address: 'Rua Cila, 3251' },
      hoursJson: { fri: { open: '18:00', close: '23:00' } },
    });
    prisma.venue.update.mockResolvedValue({
      id: 'v1',
      profileKind: VenueProfileKind.STANDARD,
      standardProfileStatus: StandardProfileStatus.PUBLISHED,
      name: 'Mirai',
      city: 'São José do Rio Preto',
      state: 'SP',
      category: 'Rest',
      logoUrl: 'x',
      coverUrl: null,
      menuUrl: null,
      lat: null,
      lng: null,
      contacts: { address: 'Rua Cila, 3251' },
      hoursJson: { fri: { open: '18:00', close: '23:00' } },
      standardPublishedAt: new Date(),
      standardUnpublishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await service.publish('v1');
    expect(result.geoGeocodeFailed).toBe(true);
    expect(result.geoPending).toBe(true);
  });
});