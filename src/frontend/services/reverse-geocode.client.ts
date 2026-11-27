import { ROUTES } from "@/shared/constants/app";
import type {
  EnrichedGpsLocationContext,
  GpsUserLocation,
  ReverseGeocodeMetadata,
  ReverseGeocodeResolutionStatus,
} from "@/shared/types/location";
import { ValidationError } from "@/shared/utils/errors";
import { validateUserLocation } from "@/shared/validators/location.validator";

export const DEFAULT_REVERSE_GEOCODE_TIMEOUT_MS = 6000;

export interface EnrichGpsLocationOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const VALID_STATUSES = new Set<ReverseGeocodeResolutionStatus>([
  "resolved",
  "partial",
  "unavailable",
  "invalid_response",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOptionalAdminString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseMetadataFromResponse(raw: unknown): ReverseGeocodeMetadata | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const city = readOptionalAdminString(raw.city);
  const state = readOptionalAdminString(raw.state);
  const district = readOptionalAdminString(raw.district);
  if (!city && !state && !district) {
    return null;
  }
  return {
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(district ? { district } : {}),
  };
}

function resolveTimeoutMs(timeoutMs?: number): number {
  return typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
    ? timeoutMs
    : DEFAULT_REVERSE_GEOCODE_TIMEOUT_MS;
}

/**
 * Enriches a validated B2 GPS location via the server reverse-geocoding endpoint.
 * Always preserves exact GPS coordinates, accuracyMeters, and source on any failure.
 */
export async function enrichGpsLocationWithMetadata(
  gpsLocation: GpsUserLocation,
  options?: EnrichGpsLocationOptions
): Promise<EnrichedGpsLocationContext> {
  const validated = validateUserLocation(gpsLocation);
  if (validated.source !== "GPS") {
    throw new ValidationError("Reverse geocoding enrichment requires a GPS location.");
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    resolveTimeoutMs(options?.timeoutMs)
  );

  let response: Response;
  try {
    response = await fetchFn(ROUTES.LOCATION_REVERSE_GEOCODE_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        latitude: validated.latitude,
        longitude: validated.longitude,
      }),
      signal: controller.signal,
    });
  } catch {
    return {
      location: validated,
      resolutionStatus: "unavailable",
      metadata: null,
      reason: "Unable to request location metadata enrichment.",
    };
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    return {
      location: validated,
      resolutionStatus: "unavailable",
      metadata: null,
      reason: "Location metadata endpoint unavailable.",
    };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return {
      location: validated,
      resolutionStatus: "invalid_response",
      metadata: null,
      reason: "Invalid response from location metadata endpoint.",
    };
  }

  if (!isPlainRecord(body) || body.ok !== true || !isPlainRecord(body.data)) {
    return {
      location: validated,
      resolutionStatus: "invalid_response",
      metadata: null,
      reason: "Unexpected response shape from location metadata endpoint.",
    };
  }

  const rawStatus = body.data.resolutionStatus;
  const resolutionStatus: ReverseGeocodeResolutionStatus =
    typeof rawStatus === "string" &&
    VALID_STATUSES.has(rawStatus as ReverseGeocodeResolutionStatus)
      ? (rawStatus as ReverseGeocodeResolutionStatus)
      : "invalid_response";

  const metadata = parseMetadataFromResponse(body.data.metadata);
  const reason =
    typeof body.data.reason === "string" && body.data.reason.trim().length > 0
      ? body.data.reason.trim()
      : undefined;

  const enrichedLocation: GpsUserLocation = {
    ...validated,
    ...(metadata?.city ? { city: metadata.city } : {}),
    ...(metadata?.state ? { state: metadata.state } : {}),
  };

  return {
    location: enrichedLocation,
    resolutionStatus,
    metadata,
    ...(reason ? { reason } : {}),
  };
}
