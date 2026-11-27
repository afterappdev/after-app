import {
  contactsStreetAddress,
  geocodeVenueProfile,
  isValidLatLng,
} from '../common/utils/geo';
import { isUsableStoredCoord } from '../common/utils/geo-quality';

export type ProfileGeoSnapshot = {
  lat: number | null;
  lng: number | null;
  city: string;
  state: string;
  contacts: unknown;
};

export type ProfileGeoPatch = {
  lat?: number;
  lng?: number;
  city?: string;
  state?: string;
};

export type ResolvedProfileGeo = {
  lat?: number | null;
  lng?: number | null;
  /** Localização mudou e o geocode não devolveu coordenadas (coords antigas removidas). */
  geoGeocodeFailed?: boolean;
};

export function profileGeoPending(
  venue: Pick<ProfileGeoSnapshot, 'lat' | 'lng' | 'contacts'>,
): boolean {
  if (
    isUsableStoredCoord({
      lat: venue.lat ?? undefined,
      lng: venue.lng ?? undefined,
    })
  ) {
    return false;
  }
  return contactsStreetAddress(venue.contacts).length >= 2;
}

function locationFieldsChanged(
  venue: ProfileGeoSnapshot,
  nextContacts: unknown,
  patch: ProfileGeoPatch,
): boolean {
  return (
    contactsStreetAddress(nextContacts) !==
      contactsStreetAddress(venue.contacts) ||
    (patch.city !== undefined && patch.city.trim() !== venue.city.trim()) ||
    (patch.state !== undefined && patch.state.trim() !== venue.state.trim())
  );
}

/**
 * Resolve lat/lng para PATCH de perfil. Não geocodifica se o endereço não mudou.
 * Falha de geocode após mudança de local → zera coordenadas (não mantém ponto antigo).
 */
export async function resolveProfileGeoUpdate(
  venue: ProfileGeoSnapshot,
  patch: ProfileGeoPatch,
  nextContacts: unknown,
): Promise<ResolvedProfileGeo> {
  if (isUsableStoredCoord({ lat: patch.lat, lng: patch.lng })) {
    return { lat: patch.lat!, lng: patch.lng! };
  }

  if (!locationFieldsChanged(venue, nextContacts, patch)) {
    return {};
  }

  const nextCity = (patch.city ?? venue.city).trim();
  const nextState = (patch.state ?? venue.state).trim();
  const point = await geocodeVenueProfile({
    address: contactsStreetAddress(nextContacts),
    city: nextCity,
    state: nextState,
  });

  if (point) {
    return { lat: point.lat, lng: point.lng };
  }

  return { lat: null, lng: null, geoGeocodeFailed: true };
}

/** Geocode o perfil quando ainda não há coordenadas válidas (cadastro/publicação). */
export async function geocodeProfileWhenMissing(
  venue: ProfileGeoSnapshot,
): Promise<{ lat: number; lng: number } | null> {
  if (
    isUsableStoredCoord({
      lat: venue.lat ?? undefined,
      lng: venue.lng ?? undefined,
    })
  ) {
    return null;
  }
  const address = contactsStreetAddress(venue.contacts);
  if (address.length < 2) {
    return null;
  }
  return geocodeVenueProfile({
    address,
    city: venue.city,
    state: venue.state,
  });
}