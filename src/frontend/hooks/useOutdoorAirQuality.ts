"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchOutdoorAirQuality,
  type FetchOutdoorAqiOptions,
  type OutdoorAqiFetchOutcome,
} from "@/frontend/services/outdoor-air-quality.client";
import type { AirQualityResponse } from "@/shared/types/api";
import type { UserLocation } from "@/shared/types/location";

export const AQI_AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000;

export type OutdoorAqiUiStatus =
  | "initial"
  | "loading"
  | "refreshing"
  | "fresh"
  | "stale"
  | "unavailable"
  | "no_station"
  | "network_error"
  | "provider_error";

export interface UseOutdoorAirQualityOptions {
  fetchAqiFn?: (
    location: UserLocation,
    options?: FetchOutdoorAqiOptions
  ) => Promise<OutdoorAqiFetchOutcome>;
  autoRefreshEnabled?: boolean;
}

export interface UseOutdoorAirQualityResult {
  aqiState: OutdoorAqiUiStatus;
  data: AirQualityResponse | null;
  errorReason: string | null;
  isRefreshing: boolean;
  lastUpdatedIso: string | null;
  refresh: () => Promise<void>;
}

interface InternalAqiState {
  forKey: string | null;
  status: OutdoorAqiUiStatus;
  data: AirQualityResponse | null;
  errorReason: string | null;
  lastUpdatedIso: string | null;
}

const INITIAL_INTERNAL_STATE: InternalAqiState = {
  forKey: null,
  status: "initial",
  data: null,
  errorReason: null,
  lastUpdatedIso: null,
};

function buildLocationKey(location: UserLocation | null): string | null {
  if (!location) {
    return null;
  }
  const baseParts = [
    location.source,
    location.granularity,
    location.latitude.toFixed(6),
    location.longitude.toFixed(6),
  ];
  if (location.source === "MANUAL") {
    baseParts.push(location.city, location.state ?? "");
  }
  return baseParts.join("::");
}

function classifySuccessStatus(data: AirQualityResponse): OutdoorAqiUiStatus {
  if (data.status === "unavailable" && data.station === null) {
    return "no_station";
  }
  if (data.status === "fresh") {
    return "fresh";
  }
  if (data.status === "stale") {
    return "stale";
  }
  return "unavailable";
}

/**
 * Coordinates P1-A outdoor AQI fetching, source-change invalidation,
 * concurrent/stale response guards, and visibility-aware 15-minute refresh.
 */
export function useOutdoorAirQuality(
  location: UserLocation | null,
  options?: UseOutdoorAirQualityOptions
): UseOutdoorAirQualityResult {
  const [internalState, setInternalState] = useState<InternalAqiState>(
    INITIAL_INTERNAL_STATE
  );

  const locationKey = buildLocationKey(location);
  const locationRef = useRef<UserLocation | null>(location);
  const locationKeyRef = useRef<string | null>(locationKey);
  const optionsRef = useRef(options);
  const isMountedRef = useRef(true);
  const epochRef = useRef(0);
  const inFlightKeyRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    locationRef.current = location;
    locationKeyRef.current = locationKey;
    optionsRef.current = options;
  });

  const abortActiveRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightKeyRef.current = null;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      epochRef.current += 1;
      abortActiveRequest();
    };
  }, [abortActiveRequest]);

  const executeLookup = useCallback(
    async (
      targetLocation: UserLocation,
      targetKey: string,
      mode: "initial" | "refresh"
    ): Promise<void> => {
      if (inFlightKeyRef.current === targetKey) {
        return;
      }

      abortActiveRequest();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightKeyRef.current = targetKey;

      const epoch = epochRef.current + 1;
      epochRef.current = epoch;

      if (mode === "refresh") {
        setInternalState((prev) => {
          const canKeepExisting =
            prev.forKey === targetKey && prev.data !== null;
          return {
            forKey: targetKey,
            status: canKeepExisting ? "refreshing" : "loading",
            data: canKeepExisting ? prev.data : null,
            errorReason: null,
            lastUpdatedIso: prev.lastUpdatedIso,
          };
        });
      }

      const fetchFn = optionsRef.current?.fetchAqiFn ?? fetchOutdoorAirQuality;
      let outcome: OutdoorAqiFetchOutcome;
      try {
        outcome = await fetchFn(targetLocation, { signal: controller.signal });
      } catch {
        outcome = {
          ok: false,
          kind: "network_error",
          reason: "Unable to connect to air-quality service.",
        };
      }

      if (!isMountedRef.current || epochRef.current !== epoch) {
        return;
      }

      inFlightKeyRef.current = null;
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      if (!outcome.ok) {
        if (outcome.kind === "aborted") {
          return;
        }
        setInternalState({
          forKey: targetKey,
          status: outcome.kind,
          data: null,
          errorReason: outcome.reason,
          lastUpdatedIso: null,
        });
        return;
      }

      setInternalState({
        forKey: targetKey,
        status: classifySuccessStatus(outcome.data),
        data: outcome.data,
        errorReason: outcome.data.reason ?? null,
        lastUpdatedIso: new Date().toISOString(),
      });
    },
    [abortActiveRequest]
  );

  // Trigger fresh lookup whenever active location changes or resets to null.
  useEffect(() => {
    const activeLocation = locationRef.current;
    if (!locationKey || !activeLocation) {
      epochRef.current += 1;
      abortActiveRequest();
      return;
    }

    void executeLookup(activeLocation, locationKey, "initial");
  }, [locationKey, abortActiveRequest, executeLookup]);

  const refresh = useCallback(async (): Promise<void> => {
    const activeLocation = locationRef.current;
    const activeKey = locationKeyRef.current;
    if (!activeLocation || !activeKey) {
      return;
    }
    await executeLookup(activeLocation, activeKey, "refresh");
  }, [executeLookup]);

  const autoRefreshEnabled = options?.autoRefreshEnabled !== false;

  // Auto-refresh every 15 minutes only while mounted, location exists, and page is visible.
  useEffect(() => {
    if (!locationKey || !autoRefreshEnabled) {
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
        const activeLocation = locationRef.current;
        const activeKey = locationKeyRef.current;
        if (activeLocation && activeKey) {
          void executeLookup(activeLocation, activeKey, "refresh");
        }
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
  }, [locationKey, autoRefreshEnabled, executeLookup]);

  const isKeySynced =
    locationKey !== null && internalState.forKey === locationKey;

  const aqiState: OutdoorAqiUiStatus =
    locationKey === null
      ? "initial"
      : isKeySynced
        ? internalState.status
        : "loading";

  const data = isKeySynced ? internalState.data : null;
  const errorReason = isKeySynced ? internalState.errorReason : null;
  const lastUpdatedIso = isKeySynced ? internalState.lastUpdatedIso : null;

  return {
    aqiState,
    data,
    errorReason,
    isRefreshing: aqiState === "refreshing",
    lastUpdatedIso,
    refresh,
  };
}
