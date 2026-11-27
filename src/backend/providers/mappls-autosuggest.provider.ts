import { getMapplsRestKey } from "@/backend/validators/env";
import type {
  CityAutosuggestStatus,
  CitySearchCandidate,
} from "@/shared/types/location";

const MAPPLS_AUTOSUGGEST_URL =
  "https://search.mappls.com/search/places/autosuggest/json";
const VALID_ELOC_PATTERN = /^[A-Za-z0-9]{6}$/;

export const DEFAULT_MAPPLS_AUTOSUGGEST_TIMEOUT_MS = 5000;

export interface MapplsAutosuggestOutcome {
  status: CityAutosuggestStatus;
  candidates: CitySearchCandidate[];
  reason?: string;
}

export interface AutosuggestCitiesWithMapplsOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  apiKey?: string | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTrimmedNonEmpty(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveApiKey(explicitKey?: string | null): string | null {
  if (explicitKey !== undefined) {
    return readTrimmedNonEmpty(explicitKey) ?? null;
  }
  return getMapplsRestKey();
}

function resolveTimeoutMs(timeoutMs?: number): number {
  return typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
    ? timeoutMs
    : DEFAULT_MAPPLS_AUTOSUGGEST_TIMEOUT_MS;
}

function buildMapplsAutosuggestUrl(query: string, apiKey: string): string {
  const url = new URL(MAPPLS_AUTOSUGGEST_URL);
  url.searchParams.set("query", query);
  url.searchParams.set("pod", "CITY");
  url.searchParams.set("region", "IND");
  url.searchParams.set("access_token", apiKey);
  return url.toString();
}

function parseCandidate(item: Record<string, unknown>): CitySearchCandidate | null {
  const placeType = readTrimmedNonEmpty(item.type);
  if (!placeType || placeType.toLowerCase() !== "city") {
    return null;
  }

  const eLoc = readTrimmedNonEmpty(item.eLoc);
  if (!eLoc || !VALID_ELOC_PATTERN.test(eLoc)) {
    return null;
  }

  const tokens = isPlainRecord(item.addressTokens) ? item.addressTokens : null;
  const cityName =
    readTrimmedNonEmpty(item.placeName) ??
    (tokens ? readTrimmedNonEmpty(tokens.city) : undefined);

  if (!cityName) {
    return null;
  }

  const state = tokens ? readTrimmedNonEmpty(tokens.state) : undefined;
  const district = tokens ? readTrimmedNonEmpty(tokens.district) : undefined;
  const displayAddress = readTrimmedNonEmpty(item.placeAddress);

  return {
    eLoc,
    cityName,
    ...(state !== undefined ? { state } : {}),
    ...(district !== undefined ? { district } : {}),
    ...(displayAddress !== undefined ? { displayAddress } : {}),
    source: "manual",
  };
}

function mapHttpFailure(status: number): MapplsAutosuggestOutcome {
  if (status === 204) {
    return {
      status: "unavailable",
      candidates: [],
      reason: "No city suggestions returned by Mappls.",
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: "unavailable",
      candidates: [],
      reason: "Mappls authentication or access authorization failed.",
    };
  }
  return {
    status: "unavailable",
    candidates: [],
    reason: `Mappls city search failed with status ${status}.`,
  };
}

/**
 * Parses and validates documented Mappls `suggestedLocations` into strict city-only candidates.
 */
export function parseMapplsAutosuggestPayload(
  rawPayload: unknown
): MapplsAutosuggestOutcome {
  if (
    !isPlainRecord(rawPayload) ||
    !Array.isArray(rawPayload.suggestedLocations)
  ) {
    return {
      status: "invalid_response",
      candidates: [],
      reason: "Mappls autosuggest response is missing suggestedLocations.",
    };
  }

  if (rawPayload.suggestedLocations.length === 0) {
    return { status: "empty", candidates: [] };
  }

  const seenElocs = new Set<string>();
  const candidates: CitySearchCandidate[] = [];
  let sawMalformedEntry = false;

  for (const item of rawPayload.suggestedLocations) {
    if (!isPlainRecord(item)) {
      sawMalformedEntry = true;
      continue;
    }

    const parsed = parseCandidate(item);
    if (!parsed || seenElocs.has(parsed.eLoc)) {
      continue;
    }

    seenElocs.add(parsed.eLoc);
    candidates.push(parsed);
  }

  if (candidates.length === 0 && sawMalformedEntry) {
    return {
      status: "invalid_response",
      candidates: [],
      reason: "Mappls autosuggest response contained malformed candidate entries.",
    };
  }

  if (candidates.length === 0) {
    return { status: "empty", candidates: [] };
  }

  return { status: "ok", candidates };
}

/**
 * Calls the server-only Mappls Autosuggest REST API (`pod=CITY`, `region=IND`)
 * with bounded timeout and sanitized error normalization.
 */
export async function autosuggestCitiesWithMappls(
  query: string,
  options?: AutosuggestCitiesWithMapplsOptions
): Promise<MapplsAutosuggestOutcome> {
  if (typeof window !== "undefined") {
    return {
      status: "unavailable",
      candidates: [],
      reason: "Mappls city autosuggest can only run on the server.",
    };
  }

  const apiKey = resolveApiKey(options?.apiKey);
  if (!apiKey) {
    return {
      status: "unavailable",
      candidates: [],
      reason: "Missing server configuration: MAPPLS_REST_KEY is not set.",
    };
  }

  const requestUrl = buildMapplsAutosuggestUrl(query, apiKey);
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
        candidates: [],
        reason: "Mappls city search request timed out.",
      };
    }
    return {
      status: "unavailable",
      candidates: [],
      reason: "Unable to reach Mappls city search service.",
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
      candidates: [],
      reason: "Mappls city search returned malformed JSON.",
    };
  }

  return parseMapplsAutosuggestPayload(rawPayload);
}
