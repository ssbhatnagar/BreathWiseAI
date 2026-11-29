import { ROUTES } from "@/shared/constants/app";
import type { ApiResponse } from "@/shared/types/api";
import type {
  CoordinatedPillarBundleRequest,
  CoordinatedPillarBundleResponse,
  OptimizedFinalPlanRequest,
  OptimizedFinalPlanResponse,
} from "@/shared/types/routine";

const DEFAULT_GENERATION_TIMEOUT_MS = 25000;

export type PillarJourneyFetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "network_error" | "provider_error" | "aborted"; reason: string };

const inFlightRequests = new Map<string, Promise<PillarJourneyFetchResult<unknown>>>();

async function postJsonWithTimeout<T>(
  url: string,
  body: unknown,
  validator: (data: unknown) => data is T,
  signal?: AbortSignal,
  timeoutMs: number = DEFAULT_GENERATION_TIMEOUT_MS
): Promise<PillarJourneyFetchResult<T>> {
  if (signal?.aborted) {
    return { ok: false, kind: "aborted", reason: "Request cancelled." };
  }

  const controller = new AbortController();
  let didTimeout = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    let payload: ApiResponse<T> | null = null;
    try {
      payload = (await response.json()) as ApiResponse<T>;
    } catch {
      return {
        ok: false,
        kind: "provider_error",
        reason: "Recommendation service returned an unreadable response.",
      };
    }

    if (!response.ok || !payload || !payload.ok) {
      const msg =
        payload &&
        !payload.ok &&
        typeof payload.error?.message === "string" &&
        payload.error.message.trim().length > 0
          ? payload.error.message
          : "Unable to prepare personalized recommendations right now.";
      return { ok: false, kind: "provider_error", reason: msg };
    }

    if (!validator(payload.data)) {
      return {
        ok: false,
        kind: "provider_error",
        reason: "Recommendation response structure was incomplete.",
      };
    }

    return { ok: true, data: payload.data };
  } catch {
    if (signal?.aborted) {
      return { ok: false, kind: "aborted", reason: "Request cancelled." };
    }
    if (didTimeout) {
      return {
        ok: false,
        kind: "network_error",
        reason: "Request timed out while waiting for recommendations.",
      };
    }
    return {
      ok: false,
      kind: "network_error",
      reason: "Unable to reach the recommendation service.",
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

function runDeduplicatedPost<T>(
  cacheKey: string,
  url: string,
  body: unknown,
  validator: (data: unknown) => data is T,
  signal?: AbortSignal
): Promise<PillarJourneyFetchResult<T>> {
  const existing = inFlightRequests.get(cacheKey);
  if (existing) {
    return existing as Promise<PillarJourneyFetchResult<T>>;
  }

  const promise = postJsonWithTimeout(url, body, validator, signal).finally(() => {
    inFlightRequests.delete(cacheKey);
  });
  inFlightRequests.set(
    cacheKey,
    promise as Promise<PillarJourneyFetchResult<unknown>>
  );
  return promise;
}

function isCoordinatedBundle(
  value: unknown
): value is CoordinatedPillarBundleResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<CoordinatedPillarBundleResponse>;
  return (
    candidate.engineVersion === "pillar-bundle-v1" &&
    Array.isArray(candidate.p1Recommendations) &&
    Array.isArray(candidate.p2Recommendations) &&
    Array.isArray(candidate.p3Recommendations)
  );
}

function isOptimizedFinalPlan(
  value: unknown
): value is OptimizedFinalPlanResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<OptimizedFinalPlanResponse>;
  return (
    candidate.engineVersion === "final-plan-v1" &&
    Array.isArray(candidate.prioritizedActions) &&
    Array.isArray(candidate.dailySchedule)
  );
}

export function fetchCoordinatedPillarBundle(
  request: CoordinatedPillarBundleRequest,
  signal?: AbortSignal
): Promise<PillarJourneyFetchResult<CoordinatedPillarBundleResponse>> {
  const key = `stage1:${JSON.stringify(request)}`;
  return runDeduplicatedPost(
    key,
    ROUTES.GENERATE_PILLAR_BUNDLE_API,
    request,
    isCoordinatedBundle,
    signal
  );
}

export function fetchOptimizedFinalPlan(
  request: OptimizedFinalPlanRequest,
  signal?: AbortSignal
): Promise<PillarJourneyFetchResult<OptimizedFinalPlanResponse>> {
  const key = `stage2:${JSON.stringify(request)}`;
  return runDeduplicatedPost(
    key,
    ROUTES.FINAL_PLAN_API,
    request,
    isOptimizedFinalPlan,
    signal
  );
}
