import {
  geocodeCityWithGeoNames,
  type GeoNamesCityMatch,
  type GeoNamesLookupRequest,
  type GeoNamesSearchOptions,
} from "@/backend/providers/geonames.provider";
import type {
  ManualGeocodeResponseData,
  ManualUserLocation,
} from "@/shared/types/location";
import {
  validateManualGeocodeRequest,
  validateUserLocation,
} from "@/shared/validators/location.validator";

const MAX_CACHE_ENTRIES = 100;
const cityCoordinateCache = new Map<string, GeoNamesCityMatch>();

export interface GeoNamesProviderPort {
  geocodeCityWithGeoNames: (
    request: GeoNamesLookupRequest,
    options?: GeoNamesSearchOptions
  ) => Promise<GeoNamesCityMatch>;
}

export interface GeocodeManualCityOptions {
  provider?: GeoNamesProviderPort;
  timeoutMs?: number;
  bypassCache?: boolean;
}

function buildCacheKey(cityName: string, state?: string): string {
  return `${cityName.trim().toLowerCase()}::${(state ?? "").trim().toLowerCase()}`;
}

function writeCache(key: string, value: GeoNamesCityMatch): void {
  if (cityCoordinateCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cityCoordinateCache.keys().next().value;
    if (oldestKey !== undefined) {
      cityCoordinateCache.delete(oldestKey);
    }
  }
  cityCoordinateCache.set(key, value);
}

/**
 * Clears the bounded server-side in-memory GeoNames lookup cache.
 */
export function clearManualGeocodeCache(): void {
  cityCoordinateCache.clear();
}

/**
 * Resolves a selected B4 manual city candidate into validated coordinates and a canonical
 * B1 ManualUserLocation (`source: "MANUAL"`, `granularity: "CITY"`, `accuracyMeters: null`)
 * with bounded in-memory caching for identical city/state lookups.
 */
export async function geocodeManualCity(
  input: unknown,
  options?: GeocodeManualCityOptions
): Promise<ManualGeocodeResponseData> {
  const validatedRequest = validateManualGeocodeRequest(input);
  const cacheKey = buildCacheKey(validatedRequest.cityName, validatedRequest.state);

  let match = options?.bypassCache ? undefined : cityCoordinateCache.get(cacheKey);
  if (!match) {
    const provider: GeoNamesProviderPort = options?.provider ?? {
      geocodeCityWithGeoNames,
    };
    match = await provider.geocodeCityWithGeoNames(
      {
        cityName: validatedRequest.cityName,
        ...(validatedRequest.state !== undefined
          ? { state: validatedRequest.state }
          : {}),
      },
      { timeoutMs: options?.timeoutMs }
    );
    writeCache(cacheKey, match);
  }

  const resolvedCity = match.matchedCity;
  const resolvedState = match.matchedState ?? validatedRequest.state;
  const location = validateUserLocation({
    source: "MANUAL",
    granularity: "CITY",
    latitude: match.coordinates.latitude,
    longitude: match.coordinates.longitude,
    accuracyMeters: null,
    city: resolvedCity,
    ...(resolvedState !== undefined ? { state: resolvedState } : {}),
    country: "India",
  }) as ManualUserLocation;

  return {
    source: "manual",
    granularity: "city_reference_point",
    accuracy: null,
    ...(validatedRequest.eLoc !== undefined ? { eLoc: validatedRequest.eLoc } : {}),
    city: resolvedCity,
    ...(resolvedState !== undefined ? { state: resolvedState } : {}),
    ...(validatedRequest.district !== undefined
      ? { district: validatedRequest.district }
      : {}),
    country: "India",
    coordinates: match.coordinates,
    location,
    attribution: "GeoNames",
  };
}
