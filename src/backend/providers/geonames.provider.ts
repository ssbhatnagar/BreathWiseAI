import { getGeoNamesUsername } from "@/backend/validators/env";
import type { Coordinates } from "@/shared/types/location";
import { AppError } from "@/shared/utils/errors";

const GEONAMES_SEARCH_URL = "https://secure.geonames.org/searchJSON";
const GEONAMES_MAX_ROWS = "5";

export const DEFAULT_GEONAMES_TIMEOUT_MS = 5000;

export interface GeoNamesLookupRequest {
  cityName: string;
  state?: string;
}

export interface GeoNamesCityMatch {
  coordinates: Coordinates;
  matchedCity: string;
  matchedState?: string;
  countryCode: "IN";
}

export interface GeoNamesSearchOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  username?: string | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeGeoName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function readTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseBoundedGeoCoordinate(
  value: unknown,
  min: number,
  max: number
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= min && value <= max ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= min && parsed <= max
      ? parsed
      : null;
  }
  return null;
}

function resolveUsername(explicitUsername?: string | null): string {
  const candidate =
    explicitUsername !== undefined
      ? readTrimmedString(explicitUsername) ?? null
      : getGeoNamesUsername();

  if (!candidate) {
    throw new AppError(
      "GEONAMES_CONFIG_ERROR",
      "Server configuration for GEONAMES_USERNAME is missing.",
      500
    );
  }
  return candidate;
}

function resolveTimeoutMs(timeoutMs?: number): number {
  return typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
    ? timeoutMs
    : DEFAULT_GEONAMES_TIMEOUT_MS;
}

function buildGeoNamesUrl(cityName: string, username: string): string {
  const url = new URL(GEONAMES_SEARCH_URL);
  url.searchParams.set("q", cityName);
  url.searchParams.set("country", "IN");
  url.searchParams.set("featureClass", "P");
  url.searchParams.set("maxRows", GEONAMES_MAX_ROWS);
  url.searchParams.set("username", username);
  return url.toString();
}

function mapHttpError(status: number): AppError {
  if (status === 401 || status === 403) {
    return new AppError(
      "GEONAMES_AUTH_ERROR",
      "GeoNames authentication or access authorization failed.",
      502
    );
  }
  if (status === 429) {
    return new AppError(
      "GEONAMES_RATE_LIMIT",
      "GeoNames rate limit exceeded.",
      503
    );
  }
  return new AppError(
    "GEONAMES_UPSTREAM_ERROR",
    "GeoNames service returned an upstream error.",
    502
  );
}

function assertNoGeoNamesStatusError(rawPayload: Record<string, unknown>): void {
  if (!isPlainRecord(rawPayload.status)) {
    return;
  }
  const errorValue = rawPayload.status.value;
  if (errorValue === 10) {
    throw new AppError(
      "GEONAMES_AUTH_ERROR",
      "GeoNames account authorization or service enablement failed.",
      502
    );
  }
  if (errorValue === 18 || errorValue === 19 || errorValue === 20) {
    throw new AppError(
      "GEONAMES_RATE_LIMIT",
      "GeoNames service usage limit exceeded.",
      503
    );
  }
  throw new AppError(
    "GEONAMES_UPSTREAM_ERROR",
    "GeoNames rejected the city lookup request.",
    502
  );
}

/**
 * Validates GeoNames searchJSON responses with strict Indian country matching,
 * explicit state validation, ambiguity rejection, and finite coordinate parsing.
 */
export function parseGeoNamesSearchPayload(
  rawPayload: unknown,
  request: GeoNamesLookupRequest
): GeoNamesCityMatch {
  if (!isPlainRecord(rawPayload)) {
    throw new AppError(
      "GEONAMES_PARSE_ERROR",
      "GeoNames returned an unexpected response structure.",
      502
    );
  }

  assertNoGeoNamesStatusError(rawPayload);

  if (!Array.isArray(rawPayload.geonames)) {
    throw new AppError(
      "GEONAMES_PARSE_ERROR",
      "GeoNames response is missing a geonames array.",
      502
    );
  }

  const targetCity = normalizeGeoName(request.cityName);
  const indianCityMatches: Array<{
    item: Record<string, unknown>;
    name: string;
  }> = [];

  for (const item of rawPayload.geonames) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const countryCode = readTrimmedString(item.countryCode)?.toUpperCase();
    const entryName = readTrimmedString(item.name);
    if (countryCode !== "IN" || !entryName) {
      continue;
    }
    if (normalizeGeoName(entryName) === targetCity) {
      indianCityMatches.push({ item, name: entryName });
    }
  }

  if (indianCityMatches.length === 0) {
    throw new AppError(
      "GEONAMES_CITY_NOT_FOUND",
      "No matching Indian city found in GeoNames.",
      404
    );
  }

  let selectedMatches = indianCityMatches;
  if (request.state) {
    const targetState = normalizeGeoName(request.state);
    selectedMatches = indianCityMatches.filter((entry) => {
      const adminState = readTrimmedString(entry.item.adminName1);
      return adminState !== undefined && normalizeGeoName(adminState) === targetState;
    });

    if (selectedMatches.length === 0) {
      throw new AppError(
        "GEONAMES_STATE_MISMATCH",
        "No GeoNames match found in the specified state.",
        422
      );
    }
  }

  if (selectedMatches.length > 1) {
    throw new AppError(
      "GEONAMES_AMBIGUOUS",
      "Multiple matching Indian cities found in GeoNames; selection is ambiguous.",
      422
    );
  }

  const chosen = selectedMatches[0];
  const latitude = parseBoundedGeoCoordinate(chosen.item.lat, -90, 90);
  const longitude = parseBoundedGeoCoordinate(chosen.item.lng, -180, 180);

  if (latitude === null || longitude === null) {
    throw new AppError(
      "GEONAMES_INVALID_COORDINATES",
      "GeoNames returned missing or invalid coordinates for the selected city.",
      502
    );
  }

  const matchedCity = chosen.name;
  const matchedState = readTrimmedString(chosen.item.adminName1);

  return {
    coordinates: { latitude, longitude },
    matchedCity,
    ...(matchedState !== undefined ? { matchedState } : {}),
    countryCode: "IN",
  };
}

/**
 * Queries GeoNames searchJSON server-side using GEONAMES_USERNAME with bounded timeout
 * and sanitized errors.
 */
export async function geocodeCityWithGeoNames(
  request: GeoNamesLookupRequest,
  options?: GeoNamesSearchOptions
): Promise<GeoNamesCityMatch> {
  if (typeof window !== "undefined") {
    throw new AppError(
      "GEONAMES_CONFIG_ERROR",
      "GeoNames provider can only be invoked on the server.",
      500
    );
  }

  const username = resolveUsername(options?.username);
  const requestUrl = buildGeoNamesUrl(request.cityName, username);
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = resolveTimeoutMs(options?.timeoutMs);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(requestUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new AppError(
        "GEONAMES_TIMEOUT",
        "GeoNames lookup request timed out.",
        504
      );
    }
    throw new AppError(
      "GEONAMES_UPSTREAM_ERROR",
      "Unable to reach GeoNames city geocoding service.",
      502
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw mapHttpError(response.status);
  }

  let rawPayload: unknown;
  try {
    rawPayload = await response.json();
  } catch {
    throw new AppError(
      "GEONAMES_INVALID_JSON",
      "GeoNames returned malformed JSON.",
      502
    );
  }

  return parseGeoNamesSearchPayload(rawPayload, request);
}
