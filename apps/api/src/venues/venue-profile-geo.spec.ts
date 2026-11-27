import { geocodeVenueProfile } from '../common/utils/geo';
import {
  geocodeProfileWhenMissing,
  profileGeoPending,
  resolveProfileGeoUpdate,
} from './venue-profile-geo';

jest.mock('../common/utils/geo', () => {
  const actual = jest.requireActual('../common/utils/geo');
  return {
    ...actual,
    geocodeVenueProfile: jest.fn(),
  };
});

const geocodeMock = geocodeVenueProfile as jest.MockedFunction<
  typeof geocodeVenueProfile
>;

const baseVenue = {
  lat: -20.81,
  lng: -49.37,
  city: 'São José do Rio Preto',
  state: 'SP',
  contacts: { address: 'Rua A, 1' },
};

describe('venue-profile-geo', () => {
  beforeEach(() => {
    geocodeMock.mockReset();
  });

  it('mantém coords quando endereço não mudou', async () => {
    const result = await resolveProfileGeoUpdate(
      baseVenue,
      {},
      baseVenue.contacts,
    );
    expect(result).toEqual({});
    expect(geocodeMock).not.toHaveBeenCalled();
  });

  it('zera coords quando endereço muda e geocode falha', async () => {
    geocodeMock.mockResolvedValue(null);
    const result = await resolveProfileGeoUpdate(
      baseVenue,
      {},
      { address: 'Rua B, 99' },
    );
    expect(result).toEqual({
      lat: null,
      lng: null,
      geoGeocodeFailed: true,
    });
  });

  it('aceita coordenadas manuais do Admin', async () => {
    const result = await resolveProfileGeoUpdate(
      baseVenue,
      { lat: -10, lng: -20 },
      baseVenue.contacts,
    );
    expect(result).toEqual({ lat: -10, lng: -20 });
    expect(geocodeMock).not.toHaveBeenCalled();
  });

  it('geocodeProfileWhenMissing ignora venue já geolocalizado', async () => {
    const point = await geocodeProfileWhenMissing(baseVenue);
    expect(point).toBeNull();
    expect(geocodeMock).not.toHaveBeenCalled();
  });

  it('profileGeoPending true sem coords mas com endereço', () => {
    expect(
      profileGeoPending({
        lat: null,
        lng: null,
        contacts: { address: 'Rua A' },
      }),
    ).toBe(true);
  });
});