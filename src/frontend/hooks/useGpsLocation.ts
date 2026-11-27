"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  acquireGpsLocation,
  isGeolocationSupported,
  type AcquireGpsLocationOptions,
  type GpsAcquisitionError,
} from "@/frontend/services/geolocation.client";
import type { UserLocation } from "@/shared/types/location";
import { validateUserLocation } from "@/shared/validators/location.validator";

export type GpsAcquisitionStatus = "idle" | "loading" | "success" | "error";

export interface UseGpsLocationOptions {
  acquisitionOptions?: AcquireGpsLocationOptions;
  initialManualLocation?: unknown;
  onLocationSelected?: (location: UserLocation) => void;
}

export interface UseGpsLocationResult {
  gpsStatus: GpsAcquisitionStatus;
  isSupported: boolean;
  selectedLocation: UserLocation | null;
  error: GpsAcquisitionError | null;
  canRetryGps: boolean;
  canUseManualFallback: boolean;
  requestGpsLocation: () => Promise<void>;
  selectManualLocation: (manualLocation: unknown) => UserLocation;
}

function resolveInitialLocation(initialManualLocation: unknown): UserLocation | null {
  if (initialManualLocation === undefined || initialManualLocation === null) {
    return null;
  }
  return validateUserLocation(initialManualLocation);
}

/**
 * Manages explicit browser GPS acquisition, retry safety, and manual fallback switching.
 */
export function useGpsLocation(
  options?: UseGpsLocationOptions
): UseGpsLocationResult {
  const isSupported = isGeolocationSupported(
    options?.acquisitionOptions?.geolocation
  );

  const [gpsStatus, setGpsStatus] = useState<GpsAcquisitionStatus>("idle");
  const [selectedLocation, setSelectedLocation] = useState<UserLocation | null>(
    () => resolveInitialLocation(options?.initialManualLocation)
  );
  const [error, setError] = useState<GpsAcquisitionError | null>(null);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const isMountedRef = useRef(true);
  const isRequestingRef = useRef(false);
  const requestEpochRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestEpochRef.current += 1;
    };
  }, []);

  const requestGpsLocation = useCallback(async () => {
    if (isRequestingRef.current) {
      return;
    }

    isRequestingRef.current = true;
    const requestEpoch = requestEpochRef.current + 1;
    requestEpochRef.current = requestEpoch;

    setGpsStatus("loading");
    setError(null);

    const result = await acquireGpsLocation(
      optionsRef.current?.acquisitionOptions
    );

    if (!isMountedRef.current || requestEpochRef.current !== requestEpoch) {
      return;
    }

    isRequestingRef.current = false;

    if (result.ok) {
      setSelectedLocation(result.location);
      setGpsStatus("success");
      setError(null);
      optionsRef.current?.onLocationSelected?.(result.location);
      return;
    }

    setGpsStatus("error");
    setError(result.error);
  }, []);

  const selectManualLocation = useCallback((manualLocation: unknown): UserLocation => {
    const validated = validateUserLocation(manualLocation);

    // Invalidate any in-flight GPS callback so stale results never overwrite manual choice.
    requestEpochRef.current += 1;
    isRequestingRef.current = false;

    setSelectedLocation(validated);
    setGpsStatus("idle");
    setError(null);
    optionsRef.current?.onLocationSelected?.(validated);

    return validated;
  }, []);

  return {
    gpsStatus,
    isSupported,
    selectedLocation,
    error,
    canRetryGps: isSupported && gpsStatus !== "loading",
    canUseManualFallback: true,
    requestGpsLocation,
    selectManualLocation,
  };
}
