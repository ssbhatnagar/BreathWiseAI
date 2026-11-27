import { getMapplsRestKey } from "@/backend/validators/env";
import type {
  Coordinates,
  ReverseGeocodeMetadata,
  ReverseGeocodeResolutionStatus,
} from "@/shared/types/location";

const MAPPLS_REVERSE_GEOCODE_URL =
  "https://search.mappls.com/search/address/rev-geocode";

export const DEFAULT_MAPPLS_TIMEOUT_MS = 5000;

export interface MapplsReverseGeocodeOutcome {
  status: ReverseGeocodeResolutionStatus;
  metadata: ReverseGeocodeMetadata | null;
  reason?: string;
}

export interface ReverseGeocodeWithMapplsOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  apiKey?: string | null;
}

interface AdminFieldExtraction {
  value?: string;
  invalidType: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractAdminField(
  record: Record<string, unknown>,
  field: "city" | "state" | "district"
): AdminFieldExtraction {
  const raw = record[field];
  if (raw === undefined || raw === null) {
    return { invalidType: false };
  }
  if (typeof raw !== "string") {
    return { invalidType: true };
  }
  const trimmed = raw.trim();
  return trimmed.length > 0
    ? { value: trimmed, invalidType: false }
    : { invalidType: false };
}

function resolveApiKey(explicitKey?: string | null): string | null {
  if (explicitKey !== undefined) {
    if (typeof explicitKey !== "string") {
      return null;
    }
    const trimmed = explicitKey.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return getMapplsRestKey();
}

function resolveTimeoutMs(timeoutMs?: number): number {
  return typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
    ? timeoutMs
    : DEFAULT_MAPPLS_TIMEOUT_MS;
}

function buildMapplsReverseGeocodeUrl(
  coordinates: Coordinates,
  apiKey: string
): string {
  const url = new URL(MAPPLS_REVERSE_GEOCODE_URL);
  url.searchParams.set("lat", String(coordinates.latitude));
  url.searchParams.set("lng", String(coordinates.longitude));
  url.searchParams.set("access_token", apiKey);
  return url.toString();
}

function mapHttpFailure(status: number): MapplsReverseGeocodeOutcome {
  if (status === 204) {
    return {
      status: "unavailable",
      metadata: null,
      reason: "No reverse geocoding results found.",
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: "unavailable",
      metadata: null,
      reason: "Mappls authentication or access authorization failed.",
    };
  }
  return {
    status: "unavailable",
    metadata: null,
    reason: `Mappls reverse geocoding failed with status ${status}.`,
  };
}

/**
 * Parses and validates documented Mappls administrative metadata fields
 * (`city`, `state`, `district`) without substituting rural or unstructured fields.
 */
export function parseMapplsReverseGeocodePayload(
  rawPayload: unknown
): MapplsReverseGeocodeOutcome {
  if (!isPlainRecord(rawPayload)) {
    return {
      status: "invalid_response",
      metadata: null,
      reason: "Mappls response payload is not an object.",
    };
  }

  if ("responseCode" in rawPayload && rawPayload.responseCode !== undefined) {
    if (rawPayload.responseCode === 204) {
      return {
        status: "unavailable",
        metadata: null,
        reason: "No reverse geocoding results found.",
      };
    }
    if (rawPayload.responseCode !== 200) {
      return {
        status: "invalid_response",
        metadata: null,
        reason: "Mappls response contained a non-success responseCode.",
      };
    }
  }

  if (!Array.isArray(rawPayload.results)) {
    return {
      status: "invalid_response",
      metadata: null,
      reason: "Mappls response is missing a results array.",
    };
  }

  if (rawPayload.results.length === 0) {
    return {
      status: "unavailable",
      metadata: null,
      reason: "No reverse geocoding results found.",
    };
  }

  const primary = rawPayload.results[0];
  if (!isPlainRecord(primary)) {
    return {
      status: "invalid_response",
      metadata: null,
      reason: "Mappls primary result entry is malformed.",
    };
  }

  const cityResult = extractAdminField(primary, "city");
  const stateResult = extractAdminField(primary, "state");
  const districtResult = extractAdminField(primary, "district");

  const metadata: ReverseGeocodeMetadata = {
    ...(cityResult.value !== undefined ? { city: cityResult.value } : {}),
    ...(stateResult.value !== undefined ? { state: stateResult.value } : {}),
    ...(districtResult.value !== undefined
      ? { district: districtResult.value }
      : {}),
  };

  const presentCount = Object.keys(metadata).length;
  const anyInvalidType =
    cityResult.invalidType || stateResult.invalidType || districtResult.invalidType;

  if (presentCount === 3) {
    return { status: "resolved", metadata };
  }
  if (presentCount > 0) {
    return { status: "partial", metadata };
  }
  if (anyInvalidType) {
    return {
      status: "invalid_response",
      metadata: null,
      reason: "Mappls administrative fields had invalid types.",
    };
  }

  return {
    status: "unavailable",
    metadata: null,
    reason: "No administrative metadata fields present in Mappls response.",
  };
}

/**
 * Calls the server-only Mappls reverse geocoding endpoint with bounded timeout and sanitized errors.
 */
export async function reverseGeocodeWithMappls(
  coordinates: Coordinates,
  options?: ReverseGeocodeWithMapplsOptions
): Promise<MapplsReverseGeocodeOutcome> {
  if (typeof window !== "undefined") {
    return {
      status: "unavailable",
      metadata: null,
      reason: "Mappls reverse geocoding can only run on the server.",
    };
  }

  const apiKey = resolveApiKey(options?.apiKey);
  if (!apiKey) {
    return {
      status: "unavailable",
      metadata: null,
      reason: "Missing server configuration: MAPPLS_REST_KEY is not set.",
    };
  }

  const requestUrl = buildMapplsReverseGeocodeUrl(coordinates, apiKey);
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
      return {
        status: "unavailable",
        metadata: null,
        reason: "Mappls reverse geocoding request timed out.",
      };
    }
    return {
      status: "unavailable",
      metadata: null,
      reason: "Unable to reach Mappls reverse geocoding service.",
    };
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok || response.status === 204) {
    return mapHttpFailure(response.status);
  }

  let rawPayload: unknown;
  try {
    rawPayload = await response.json();
  } catch {
    return {
      status: "invalid_response",
      metadata: null,
      reason: "Mappls returned malformed JSON.",
    };
  }

  return parseMapplsReverseGeocodePayload(rawPayload);
}
