"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  resolveManualCityCandidate,
  type ManualCityResolutionResult,
  type ResolveManualCityOptions,
} from "@/frontend/services/manual-geocode.client";
import type {
  CitySearchCandidate,
  ManualUserLocation,
} from "@/shared/types/location";

export type ManualGeocodeStatus = "idle" | "loading" | "success" | "error";

export interface UseManualCityLocationOptions {
  resolveFn?: (
    candidate: CitySearchCandidate,
    options?: ResolveManualCityOptions
  ) => Promise<ManualCityResolutionResult>;
  onLocationResolved?: (location: ManualUserLocation) => void;
}

export interface UseManualCityLocationResult {
  status: ManualGeocodeStatus;
  resolvedLocation: ManualUserLocation | null;
  error: string | null;
  resolveCity: (candidate: CitySearchCandidate) => Promise<ManualUserLocation | null>;
  reset: () => void;
}

/**
 * Resolves a selected B4 candidate into a validated ManualUserLocation while preventing
 * duplicate concurrent requests and protecting active GPS state on errors.
 */
export function useManualCityLocation(
  options?: UseManualCityLocationOptions
): UseManualCityLocationResult {
  const [status, setStatus] = useState<ManualGeocodeStatus>("idle");
  const [resolvedLocation, setResolvedLocation] =
    useState<ManualUserLocation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const isMountedRef = useRef(true);
  const inFlightCandidateKeyRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestEpochRef = useRef(0);

  const cancelPending = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightCandidateKeyRef.current = null;
    requestEpochRef.current += 1;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelPending();
    };
  }, [cancelPending]);

  const resolveCity = useCallback(
    async (candidate: CitySearchCandidate): Promise<ManualUserLocation | null> => {
      const candidateKey = `${candidate.eLoc}::${candidate.cityName}`;
      if (inFlightCandidateKeyRef.current === candidateKey) {
        return null;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightCandidateKeyRef.current = candidateKey;

      const epoch = requestEpochRef.current + 1;
      requestEpochRef.current = epoch;

      setStatus("loading");
      setError(null);

      const resolveFn = optionsRef.current?.resolveFn ?? resolveManualCityCandidate;
      let result: ManualCityResolutionResult;
      try {
        result = await resolveFn(candidate, { signal: controller.signal });
      } catch {
        result = { ok: false, reason: "Unable to resolve city coordinates." };
      }

      if (!isMountedRef.current || requestEpochRef.current !== epoch) {
        return null;
      }

      inFlightCandidateKeyRef.current = null;
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      if (!result.ok) {
        if (result.aborted) {
          return null;
        }
        setStatus("error");
        setError(result.reason);
        return null;
      }

      setResolvedLocation(result.location);
      setStatus("success");
      setError(null);
      optionsRef.current?.onLocationResolved?.(result.location);
      return result.location;
    },
    []
  );

  const reset = useCallback(() => {
    cancelPending();
    setStatus("idle");
    setResolvedLocation(null);
    setError(null);
  }, [cancelPending]);

  return {
    status,
    resolvedLocation,
    error,
    resolveCity,
    reset,
  };
}
