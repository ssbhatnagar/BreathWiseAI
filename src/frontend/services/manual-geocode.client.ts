import { ROUTES } from "@/shared/constants/app";
import type {
  CitySearchCandidate,
  ManualGeocodeResponseData,
  ManualUserLocation,
} from "@/shared/types/location";
import {
  validateManualGeocodeRequest,
  validateUserLocation,
} from "@/shared/validators/location.validator";

export const DEFAULT_MANUAL_GEOCODE_TIMEOUT_MS = 6000;

export interface ResolveManualCityOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type ManualCityResolutionResult =
  | {
      ok: true;
      location: ManualUserLocation;
      data: ManualGeocodeResponseData;
      aborted?: false;
    }
  | {
      ok: false;
      reason: string;
      aborted?: boolean;
    };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveTimeoutMs(timeoutMs?: number): number {
  return typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0
    ? timeoutMs
    : DEFAULT_MANUAL_GEOCODE_TIMEOUT_MS;
}

/**
 * Calls `/api/location/manual-geocode` for a selected B4 candidate and validates the
 * returned B1 ManualUserLocation without fabricating coordinates or exposing provider credentials.
 */
export async function resolveManualCityCandidate(
  candidate: CitySearchCandidate,
  options?: ResolveManualCityOptions
): Promise<ManualCityResolutionResult> {
  const requestPayload = validateManualGeocodeRequest({
    cityName: candidate.cityName,
    eLoc: candidate.eLoc,
    ...(candidate.state !== undefined ? { state: candidate.state } : {}),
    ...(candidate.district !== undefined ? { district: candidate.district } : {}),
  });

  const externalSignal = options?.signal;
  if (externalSignal?.aborted) {
    return { ok: false, reason: "Request aborted.", aborted: true };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const timeoutId = setTimeout(
    () => controller.abort(),
    resolveTimeoutMs(options?.timeoutMs)
  );

  let response: Response;
  try {
    response = await fetchFn(ROUTES.LOCATION_MANUAL_GEOCODE_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestPayload),
      signal: controller.signal,
    });
  } catch (error) {
    if (externalSignal?.aborted) {
      return { ok: false, reason: "Request aborted.", aborted: true };
    }
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, reason: "City coordinate lookup timed out." };
    }
    return { ok: false, reason: "Unable to resolve city coordinates." };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, reason: "Received malformed response from city geocoder." };
  }

  if (!response.ok) {
    const errMsg =
      isPlainRecord(body) &&
      isPlainRecord(body.error) &&
      typeof body.error.message === "string"
        ? body.error.message
        : "Unable to resolve coordinates for the selected city.";
    return { ok: false, reason: errMsg };
  }

  if (!isPlainRecord(body) || body.ok !== true || !isPlainRecord(body.data)) {
    return { ok: false, reason: "Unexpected response from city geocoder." };
  }

  try {
    const validatedLocation = validateUserLocation(body.data.location);
    if (validatedLocation.source !== "MANUAL") {
      return { ok: false, reason: "Resolved location did not match manual contract." };
    }
    const data = body.data as unknown as ManualGeocodeResponseData;
    return { ok: true, location: validatedLocation, data };
  } catch {
    return { ok: false, reason: "Resolved coordinates failed location validation." };
  }
}
