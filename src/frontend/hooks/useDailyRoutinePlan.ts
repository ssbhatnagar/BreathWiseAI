"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AQI_AUTO_REFRESH_INTERVAL_MS } from "@/frontend/hooks/useOutdoorAirQuality";
import {
  fetchDailyRoutinePlan,
  type DailyRoutineFetchOutcome,
  type FetchDailyRoutineOptions,
} from "@/frontend/services/daily-routine.client";
import {
  buildConfirmedRoutineProfileInput,
  useOnboardingSession,
} from "@/frontend/services/onboarding-context.client";
import type {
  DailyRoutinePlanRequest,
  DailyRoutinePlanResponse,
  SustainabilityInput,
} from "@/shared/types/routine";

export type DailyRoutineUiStatus = "loading" | "refreshing" | "ready" | "error";

export interface UseDailyRoutinePlanOptions {
  fetchPlanFn?: (
    request: DailyRoutinePlanRequest,
    options?: FetchDailyRoutineOptions
  ) => Promise<DailyRoutineFetchOutcome>;
  autoRefreshEnabled?: boolean;
}

export interface UseDailyRoutinePlanResult {
  status: DailyRoutineUiStatus;
  data: DailyRoutinePlanResponse | null;
  errorReason: string | null;
  refresh: () => Promise<void>;
  sustainabilityInput: SustainabilityInput | undefined;
  updateSustainabilityInput: (nextInput: SustainabilityInput | undefined) => void;
}

/**
 * Coordinates fetching the deterministic P1-C daily routine plan from the current
 * in-memory onboarding session (location + strictly confirmed/modified preferences).
 */
export function useDailyRoutinePlan(
  options?: UseDailyRoutinePlanOptions
): UseDailyRoutinePlanResult {
  const session = useOnboardingSession();
  const [status, setStatus] = useState<DailyRoutineUiStatus>("loading");
  const [data, setData] = useState<DailyRoutinePlanResponse | null>(null);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [sustainabilityInput, setSustainabilityInput] = useState<
    SustainabilityInput | undefined
  >(undefined);

  const optionsRef = useRef(options);
  const isMountedRef = useRef(true);
  const epochRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      epochRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, []);

  const confirmedProfile = buildConfirmedRoutineProfileInput(session);
  const requestPayload: DailyRoutinePlanRequest = {
    location: session.selectedLocation,
    profile: confirmedProfile,
    ...(sustainabilityInput ? { sustainabilityInput } : {}),
  };
  const requestKey = JSON.stringify(requestPayload);
  const requestRef = useRef(requestPayload);
  const dataRef = useRef(data);

  useEffect(() => {
    requestRef.current = requestPayload;
    dataRef.current = data;
  });

  const executeFetch = useCallback(async (mode: "initial" | "refresh") => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const epoch = epochRef.current + 1;
    epochRef.current = epoch;

    setStatus(mode === "refresh" && dataRef.current ? "refreshing" : "loading");
    setErrorReason(null);

    const fetchFn = optionsRef.current?.fetchPlanFn ?? fetchDailyRoutinePlan;
    let outcome: DailyRoutineFetchOutcome;
    try {
      outcome = await fetchFn(requestRef.current, { signal: controller.signal });
    } catch {
      outcome = {
        ok: false,
        kind: "network_error",
        reason: "Unable to connect to daily routine service.",
      };
    }

    if (!isMountedRef.current || epochRef.current !== epoch) {
      return;
    }

    if (!outcome.ok) {
      if (outcome.kind === "aborted") {
        return;
      }
      setStatus("error");
      setErrorReason(outcome.reason);
      return;
    }

    setData(outcome.data);
    setErrorReason(null);
    setStatus("ready");
  }, []);

  useEffect(() => {
    void executeFetch("initial");
  }, [requestKey, executeFetch]);

  const hasSelectedLocation = session.selectedLocation !== null;
  const autoRefreshEnabled = options?.autoRefreshEnabled !== false;

  // Auto-refresh Daily Plan & live CPCB telemetry every 15 minutes while active location exists and tab is visible.
  useEffect(() => {
    if (!hasSelectedLocation || !autoRefreshEnabled) {
      return;
    }

    let timerId: ReturnType<typeof setInterval> | null = null;

    const clearAutoTimer = () => {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const startAutoTimerIfVisible = () => {
      clearAutoTimer();
      if (document.visibilityState === "hidden") {
        return;
      }
      timerId = setInterval(() => {
        if (!isMountedRef.current || document.visibilityState === "hidden") {
          return;
        }
        void executeFetch("refresh");
      }, AQI_AUTO_REFRESH_INTERVAL_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        clearAutoTimer();
      } else {
        startAutoTimerIfVisible();
      }
    };

    startAutoTimerIfVisible();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearAutoTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasSelectedLocation, autoRefreshEnabled, executeFetch]);

  const refresh = useCallback(async () => {
    await executeFetch("refresh");
  }, [executeFetch]);

  return {
    status,
    data,
    errorReason,
    refresh,
    sustainabilityInput,
    updateSustainabilityInput: setSustainabilityInput,
  };
}
