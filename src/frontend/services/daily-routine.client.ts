import { ROUTES } from "@/shared/constants/app";
import type { ApiResponse } from "@/shared/types/api";
import type {
  DailyRoutinePlanRequest,
  DailyRoutinePlanResponse,
} from "@/shared/types/routine";

export const DEFAULT_DAILY_ROUTINE_TIMEOUT_MS = 10000;

export interface FetchDailyRoutineOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type DailyRoutineFetchOutcome =
  | {
      ok: true;
      data: DailyRoutinePlanResponse;
    }
  | {
      ok: false;
      kind: "network_error" | "provider_error" | "aborted";
      reason: string;
    };

function isValidAiEnhancement(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const ai = value as Record<string, unknown>;
  if (ai.mode !== "ai_enhanced" && ai.mode !== "deterministic_fallback") {
    return false;
  }
  if (
    typeof ai.slotInsights !== "object" ||
    ai.slotInsights === null ||
    Array.isArray(ai.slotInsights)
  ) {
    return false;
  }
  return true;
}

function isValidIndoorGuidance(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const indoor = value as Record<string, unknown>;
  return (
    indoor.engineVersion === "p2-deterministic-v1" &&
    Array.isArray(indoor.recommendations)
  );
}

function isValidSustainabilityGuidance(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const sustainability = value as Record<string, unknown>;
  return (
    sustainability.engineVersion === "p3-deterministic-v1" &&
    Array.isArray(sustainability.recommendations) &&
    typeof sustainability.impactEstimate === "object" &&
    sustainability.impactEstimate !== null
  );
}

function isValidUnifiedPlan(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const unified = value as Record<string, unknown>;
  return (
    unified.engineVersion === "unified-mvp-v1" &&
    Array.isArray(unified.prioritizedActions)
  );
}

function isValidPlanResponse(value: unknown): value is DailyRoutinePlanResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Partial<DailyRoutinePlanResponse>;
  return (
    candidate.engineVersion === "p1c-deterministic-v1" &&
    typeof candidate.dailyPlan === "object" &&
    candidate.dailyPlan !== null &&
    Array.isArray(candidate.dailyPlan.slots) &&
    Array.isArray(candidate.contextualRecommendations) &&
    isValidAiEnhancement(candidate.aiEnhancement) &&
    isValidUnifiedPlan(candidate.unifiedPlan) &&
    isValidIndoorGuidance(candidate.indoorGuidance) &&
    isValidSustainabilityGuidance(candidate.sustainabilityGuidance)
  );
}

/**
 * Fetches the deterministic P1-C daily routine plan and contextual recommendations.
 */
export async function fetchDailyRoutinePlan(
  requestBody: DailyRoutinePlanRequest,
  options?: FetchDailyRoutineOptions
): Promise<DailyRoutineFetchOutcome> {
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const externalSignal = options?.signal;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_DAILY_ROUTINE_TIMEOUT_MS;

  if (externalSignal?.aborted) {
    return {
      ok: false,
      kind: "aborted",
      reason: "Daily routine lookup cancelled.",
    };
  }

  const controller = new AbortController();
  let didTimeout = false;

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const timeoutHandle = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn(ROUTES.DAILY_ROUTINE_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    let payload: ApiResponse<DailyRoutinePlanResponse> | null = null;
    try {
      payload = (await response.json()) as ApiResponse<DailyRoutinePlanResponse>;
    } catch {
      return {
        ok: false,
        kind: "provider_error",
        reason: "Daily routine service returned an unreadable response.",
      };
    }

    if (!response.ok || !payload || !payload.ok) {
      const errorMessage =
        payload &&
        !payload.ok &&
        typeof payload.error?.message === "string" &&
        payload.error.message.trim().length > 0
          ? payload.error.message
          : "Daily routine recommendation service is temporarily unavailable.";

      return {
        ok: false,
        kind: "provider_error",
        reason: errorMessage,
      };
    }

    if (!isValidPlanResponse(payload.data)) {
      return {
        ok: false,
        kind: "provider_error",
        reason: "Daily routine response payload was malformed.",
      };
    }

    return { ok: true, data: payload.data };
  } catch {
    if (externalSignal?.aborted) {
      return {
        ok: false,
        kind: "aborted",
        reason: "Daily routine lookup cancelled.",
      };
    }
    if (didTimeout) {
      return {
        ok: false,
        kind: "network_error",
        reason: "Daily routine request timed out.",
      };
    }
    return {
      ok: false,
      kind: "network_error",
      reason: "Unable to connect to daily routine service.",
    };
  } finally {
    clearTimeout(timeoutHandle);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
