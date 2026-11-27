import { ROUTES } from "@/shared/constants/app";
import type {
  CityAutosuggestStatus,
  CitySearchCandidate,
} from "@/shared/types/location";
import { validateCitySearchQuery } from "@/shared/validators/location.validator";

export const DEFAULT_CITY_SEARCH_TIMEOUT_MS = 6000;

export interface FetchCitySuggestionsOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface CitySearchClientResult {
  status: CityAutosuggestStatus;
  candidates: CitySearchCandidate[];
  reason?: string;
  aborted?: boolean;
}

const VALID_STATUSES = new Set<CityAutosuggestStatus>([
  "ok",
  "empty",
  "unavailable",
  "invalid_response",
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveTimeoutMs(timeoutMs?: number): number {
  return typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
    ? timeoutMs
    : DEFAULT_CITY_SEARCH_TIMEOUT_MS;
}

function parseCandidateList(rawList: unknown): CitySearchCandidate[] {
  if (!Array.isArray(rawList)) {
    return [];
  }

  const parsed: CitySearchCandidate[] = [];
  for (const entry of rawList) {
    if (!isPlainRecord(entry)) {
      continue;
    }
    const eLoc = readOptionalString(entry.eLoc);
    const cityName = readOptionalString(entry.cityName);
    if (!eLoc || !cityName || entry.source !== "manual") {
      continue;
    }
    const state = readOptionalString(entry.state);
    const district = readOptionalString(entry.district);
    const displayAddress = readOptionalString(entry.displayAddress);
    parsed.push({
      eLoc,
      cityName,
      ...(state !== undefined ? { state } : {}),
      ...(district !== undefined ? { district } : {}),
      ...(displayAddress !== undefined ? { displayAddress } : {}),
      source: "manual",
    });
  }
  return parsed;
}

/**
 * Validates query text client-side and calls `/api/location/autosuggest` with cancellation and timeout safety.
 */
export async function fetchCitySuggestions(
  rawQuery: unknown,
  options?: FetchCitySuggestionsOptions
): Promise<CitySearchClientResult> {
  const query = validateCitySearchQuery(rawQuery);
  const fetchFn = options?.fetchImpl ?? fetch;
  const externalSignal = options?.signal;

  if (externalSignal?.aborted) {
    return { status: "unavailable", candidates: [], aborted: true };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const timeoutId = setTimeout(
    () => controller.abort(),
    resolveTimeoutMs(options?.timeoutMs)
  );

  let response: Response;
  try {
    const requestUrl = `${ROUTES.LOCATION_AUTOSUGGEST_API}?query=${encodeURIComponent(query)}`;
    response = await fetchFn(requestUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (error) {
    if (externalSignal?.aborted) {
      return { status: "unavailable", candidates: [], aborted: true };
    }
    if (error instanceof Error && error.name === "AbortError") {
      return {
        status: "unavailable",
        candidates: [],
        reason: "City search request timed out.",
      };
    }
    return {
      status: "unavailable",
      candidates: [],
      reason: "Unable to reach city search service.",
    };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }

  if (!response.ok) {
    return {
      status: "unavailable",
      candidates: [],
      reason: "City search service is temporarily unavailable.",
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      status: "invalid_response",
      candidates: [],
      reason: "Received malformed JSON from city search endpoint.",
    };
  }

  if (!isPlainRecord(payload) || payload.ok !== true || !isPlainRecord(payload.data)) {
    return {
      status: "invalid_response",
      candidates: [],
      reason: "Unexpected response format from city search endpoint.",
    };
  }

  const rawStatus = payload.data.status;
  const status: CityAutosuggestStatus =
    typeof rawStatus === "string" &&
    VALID_STATUSES.has(rawStatus as CityAutosuggestStatus)
      ? (rawStatus as CityAutosuggestStatus)
      : "invalid_response";

  const candidates = parseCandidateList(payload.data.candidates);
  const reason = readOptionalString(payload.data.reason);

  return {
    status,
    candidates,
    ...(reason !== undefined ? { reason } : {}),
  };
}
