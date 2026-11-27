import { ROUTES } from "@/shared/constants/app";
import type { ApiResponse, AirQualityResponse } from "@/shared/types/api";
import type { UserLocation } from "@/shared/types/location";

export const DEFAULT_OUTDOOR_AQI_TIMEOUT_MS = 8000;

export interface FetchOutdoorAqiOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type OutdoorAqiFetchOutcome =
  | {
      ok: true;
      data: AirQualityResponse;
    }
  | {
      ok: false;
      kind: "network_error" | "provider_error" | "aborted";
      reason: string;
    };

function isValidAirQualityResponse(value: unknown): value is AirQualityResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Partial<AirQualityResponse>;
  return (
    (candidate.status === "fresh" ||
      candidate.status === "stale" ||
      candidate.status === "unavailable") &&
    Array.isArray(candidate.pollutants)
  );
}

/**
 * Fetches live P1-A CPCB outdoor air quality for a validated GPS or manual city location.
 */
export async function fetchOutdoorAirQuality(
  location: UserLocation,
  options?: FetchOutdoorAqiOptions
): Promise<OutdoorAqiFetchOutcome> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const externalSignal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_OUTDOOR_AQI_TIMEOUT_MS;

  if (externalSignal?.aborted) {
    return {
      ok: false,
      kind: "aborted",
      reason: "Air-quality lookup cancelled.",
    };
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onExternalAbort = () => {
    controller.abort();
  };
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const timeoutHandle = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn(ROUTES.AIR_QUALITY_OUTDOOR_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        latitude: location.latitude,
        longitude: location.longitude,
        ...(location.city ? { city: location.city } : {}),
        ...(location.state ? { state: location.state } : {}),
      }),
      signal: controller.signal,
    });

    let payload: ApiResponse<AirQualityResponse> | null = null;
    try {
      payload = (await response.json()) as ApiResponse<AirQualityResponse>;
    } catch {
      return {
        ok: false,
        kind: "provider_error",
        reason: "Air-quality service returned an unreadable response.",
      };
    }

    if (!response.ok || !payload || !payload.ok) {
      const errorMessage =
        payload &&
        !payload.ok &&
        typeof payload.error?.message === "string" &&
        payload.error.message.trim().length > 0
          ? payload.error.message
          : "Air-quality service is temporarily unavailable.";

      return {
        ok: false,
        kind: "provider_error",
        reason: errorMessage,
      };
    }

    if (!isValidAirQualityResponse(payload.data)) {
      return {
        ok: false,
        kind: "provider_error",
        reason: "Air-quality response payload was malformed.",
      };
    }

    return {
      ok: true,
      data: payload.data,
    };
  } catch {
    if (externalSignal?.aborted) {
      return {
        ok: false,
        kind: "aborted",
        reason: "Air-quality lookup cancelled.",
      };
    }
    if (didTimeout) {
      return {
        ok: false,
        kind: "network_error",
        reason: "Air-quality request timed out.",
      };
    }
    return {
      ok: false,
      kind: "network_error",
      reason: "Unable to connect to air-quality service.",
    };
  } finally {
    clearTimeout(timeoutHandle);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
