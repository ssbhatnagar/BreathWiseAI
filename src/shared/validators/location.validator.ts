import {
  MAX_GPS_ACCURACY_METERS,
  type Coordinates,
  type GpsUserLocation,
  type LocationGranularity,
  type LocationSource,
  type ManualGeocodeRequestInput,
  type ManualUserLocation,
  type UserLocation,
} from "@/shared/types/location";
import { ValidationError } from "@/shared/utils/errors";

const EXPECTED_GRANULARITY_BY_SOURCE: Readonly<
  Record<LocationSource, LocationGranularity>
> = {
  GPS: "PRECISE",
  MANUAL: "CITY",
};

interface OptionalLocationMetadata {
  state?: string;
  country?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateSource(value: unknown): LocationSource {
  if (value === "GPS" || value === "MANUAL") {
    return value;
  }
  throw new ValidationError(
    "Invalid location source. Expected 'GPS' or 'MANUAL'.",
    { field: "source" }
  );
}

function validateGranularity(value: unknown): LocationGranularity {
  if (value === "PRECISE" || value === "CITY") {
    return value;
  }
  throw new ValidationError(
    "Invalid location granularity. Expected 'PRECISE' or 'CITY'.",
    { field: "granularity" }
  );
}

function validateCoordinate(
  value: unknown,
  field: "latitude" | "longitude",
  min: number,
  max: number
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  ) {
    throw new ValidationError(
      `Invalid ${field}. Expected a finite number between ${min} and ${max}.`,
      { field }
    );
  }
  return value;
}

function validateGpsAccuracy(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    value > MAX_GPS_ACCURACY_METERS
  ) {
    throw new ValidationError(
      `Invalid GPS accuracy. Expected a finite number > 0 and <= ${MAX_GPS_ACCURACY_METERS} metres.`,
      { field: "accuracyMeters" }
    );
  }
  return value;
}

function validateNonEmptyString(
  value: unknown,
  field: "city" | "state" | "country"
): string {
  if (typeof value !== "string") {
    throw new ValidationError(`Invalid ${field}. Expected a non-empty string.`, {
      field,
    });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`Invalid ${field}. Expected a non-empty string.`, {
      field,
    });
  }
  return trimmed;
}

function validateOptionalMetadata(
  value: unknown,
  field: "city" | "state" | "country"
): string | undefined {
  return value === undefined ? undefined : validateNonEmptyString(value, field);
}

function buildGpsLocation(
  input: Record<string, unknown>,
  latitude: number,
  longitude: number,
  optionalRegion: OptionalLocationMetadata
): GpsUserLocation {
  const accuracyMeters = validateGpsAccuracy(input.accuracyMeters);
  const city = validateOptionalMetadata(input.city, "city");

  return {
    source: "GPS",
    granularity: "PRECISE",
    latitude,
    longitude,
    accuracyMeters,
    ...(city !== undefined ? { city } : {}),
    ...optionalRegion,
  };
}

function buildManualLocation(
  input: Record<string, unknown>,
  latitude: number,
  longitude: number,
  optionalRegion: OptionalLocationMetadata
): ManualUserLocation {
  if (input.accuracyMeters !== null) {
    throw new ValidationError(
      "Manual location accuracyMeters must be strictly null.",
      { field: "accuracyMeters" }
    );
  }
  const city = validateNonEmptyString(input.city, "city");

  return {
    source: "MANUAL",
    granularity: "CITY",
    latitude,
    longitude,
    accuracyMeters: null,
    city,
    ...optionalRegion,
  };
}

/**
 * Validates and normalizes an untrusted location payload into the typed UserLocation
 * discriminated union (GPS/PRECISE or MANUAL/CITY), throwing ValidationError on contract violations.
 */
export function validateUserLocation(input: unknown): UserLocation {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Invalid location payload. Expected an object.");
  }

  const source = validateSource(input.source);
  const granularity = validateGranularity(input.granularity);

  if (EXPECTED_GRANULARITY_BY_SOURCE[source] !== granularity) {
    throw new ValidationError(
      `${source} location requires ${EXPECTED_GRANULARITY_BY_SOURCE[source]} granularity.`,
      { field: "granularity" }
    );
  }

  const latitude = validateCoordinate(input.latitude, "latitude", -90, 90);
  const longitude = validateCoordinate(input.longitude, "longitude", -180, 180);
  const state = validateOptionalMetadata(input.state, "state");
  const country = validateOptionalMetadata(input.country, "country");

  const optionalRegion: OptionalLocationMetadata = {
    ...(state !== undefined ? { state } : {}),
    ...(country !== undefined ? { country } : {}),
  };

  return source === "GPS"
    ? buildGpsLocation(input, latitude, longitude, optionalRegion)
    : buildManualLocation(input, latitude, longitude, optionalRegion);
}

export const MIN_CITY_SEARCH_QUERY_LENGTH = 2;
export const MAX_CITY_SEARCH_QUERY_LENGTH = 45;

/**
 * Validates and trims a manual city search query (2-45 characters).
 */
export function validateCitySearchQuery(rawQuery: unknown): string {
  if (typeof rawQuery !== "string") {
    throw new ValidationError("Search query must be a non-empty string.", {
      field: "query",
    });
  }

  const trimmed = rawQuery.trim();
  if (trimmed.length === 0) {
    throw new ValidationError("Search query cannot be empty.", {
      field: "query",
    });
  }

  if (trimmed.length < MIN_CITY_SEARCH_QUERY_LENGTH) {
    throw new ValidationError(
      `Search query must be at least ${MIN_CITY_SEARCH_QUERY_LENGTH} characters.`,
      { field: "query" }
    );
  }

  if (trimmed.length > MAX_CITY_SEARCH_QUERY_LENGTH) {
    throw new ValidationError(
      `Search query cannot exceed ${MAX_CITY_SEARCH_QUERY_LENGTH} characters.`,
      { field: "query" }
    );
  }

  return trimmed;
}

/**
 * Validates raw coordinate objects ({ latitude, longitude }) before provider or route processing.
 */
export function validateCoordinatesInput(input: unknown): Coordinates {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Invalid coordinates payload. Expected an object.");
  }

  return {
    latitude: validateCoordinate(input.latitude, "latitude", -90, 90),
    longitude: validateCoordinate(input.longitude, "longitude", -180, 180),
  };
}

const SIX_CHAR_ELOC_PATTERN = /^[A-Za-z0-9]{6}$/;

function validateOptionalTrimmedText(
  value: unknown,
  field: "state" | "district"
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new ValidationError(`Invalid ${field}. Expected a non-empty string.`, {
      field,
    });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`Invalid ${field}. Expected a non-empty string.`, {
      field,
    });
  }
  return trimmed;
}

/**
 * Validates B5 manual city geocode input payload without accepting client-supplied coordinates.
 */
export function validateManualGeocodeRequest(
  input: unknown
): ManualGeocodeRequestInput {
  if (!isPlainRecord(input)) {
    throw new ValidationError("Invalid manual geocode payload. Expected an object.");
  }

  const cityName = validateNonEmptyString(input.cityName, "city");
  let eLoc: string | undefined;
  if (input.eLoc !== undefined) {
    if (typeof input.eLoc !== "string") {
      throw new ValidationError("Invalid eLoc. Expected a 6-character alphanumeric code.", {
        field: "eLoc",
      });
    }
    const trimmedEloc = input.eLoc.trim();
    if (!SIX_CHAR_ELOC_PATTERN.test(trimmedEloc)) {
      throw new ValidationError("Invalid eLoc. Expected a 6-character alphanumeric code.", {
        field: "eLoc",
      });
    }
    eLoc = trimmedEloc;
  }

  const state = validateOptionalTrimmedText(input.state, "state");
  const district = validateOptionalTrimmedText(input.district, "district");

  return {
    cityName,
    ...(eLoc !== undefined ? { eLoc } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(district !== undefined ? { district } : {}),
  };
}
