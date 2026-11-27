"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCitySearch } from "@/frontend/hooks/useCitySearch";
import type {
  CitySearchClientResult,
  FetchCitySuggestionsOptions,
} from "@/frontend/services/city-search.client";
import {
  acquireGpsLocation,
  isGeolocationSupported,
  type AcquireGpsLocationOptions,
  type GpsAcquisitionError,
  type GpsAcquisitionResult,
} from "@/frontend/services/geolocation.client";
import {
  resolveManualCityCandidate,
  type ManualCityResolutionResult,
  type ResolveManualCityOptions,
} from "@/frontend/services/manual-geocode.client";
import { enrichGpsLocationWithMetadata } from "@/frontend/services/reverse-geocode.client";
import type {
  CitySearchCandidate,
  EnrichedGpsLocationContext,
  GpsUserLocation,
  ReverseGeocodeMetadata,
  UserLocation,
} from "@/shared/types/location";

export type LocationOrigin = "gps" | "manual_city_reference";

export type LocationWorkflowStatus =
  | "idle"
  | "acquiring_gps"
  | "resolving_city"
  | "ready"
  | "error";

export interface UseLocationSelectionOptions {
  acquisitionOptions?: AcquireGpsLocationOptions;
  acquireGpsFn?: (
    options?: AcquireGpsLocationOptions
  ) => Promise<GpsAcquisitionResult>;
  enrichGpsFn?: (
    location: GpsUserLocation
  ) => Promise<EnrichedGpsLocationContext>;
  searchCitiesFn?: (
    query: string,
    options?: FetchCitySuggestionsOptions
  ) => Promise<CitySearchClientResult>;
  resolveManualCityFn?: (
    candidate: CitySearchCandidate,
    options?: ResolveManualCityOptions
  ) => Promise<ManualCityResolutionResult>;
  debounceMs?: number;
}

export interface UseLocationSelectionResult {
  selectedLocation: UserLocation | null;
  locationOrigin: LocationOrigin | null;
  locationMetadata: ReverseGeocodeMetadata | null;
  selectedCandidate: CitySearchCandidate | null;
  workflowStatus: LocationWorkflowStatus;
  isGpsSupported: boolean;
  gpsError: GpsAcquisitionError | null;
  manualError: string | null;
  searchQuery: string;
  searchStatus: "idle" | "validating" | "loading" | "success" | "empty" | "error";
  candidates: CitySearchCandidate[];
  searchValidationError: string | null;
  searchError: string | null;
  requestGpsLocation: () => Promise<UserLocation | null>;
  setSearchQuery: (query: string) => void;
  clearCitySearch: () => void;
  selectCityCandidate: (candidate: CitySearchCandidate) => Promise<UserLocation | null>;
  clearErrors: () => void;
}

/**
 * Coordinates B2 GPS acquisition, B3 optional reverse-geocoding enrichment, B4 Mappls
 * city search, and B5 GeoNames city resolution in memory without erasing valid selections on failure.
 */
export function useLocationSelection(
  options?: UseLocationSelectionOptions
): UseLocationSelectionResult {
  const isGpsSupported =
    options?.acquisitionOptions?.geolocation === undefined &&
    Boolean(options?.acquireGpsFn)
      ? true
      : isGeolocationSupported(options?.acquisitionOptions?.geolocation);

  const [selectedLocation, setSelectedLocation] = useState<UserLocation | null>(
    null
  );
  const [locationOrigin, setLocationOrigin] = useState<LocationOrigin | null>(
    null
  );
  const [locationMetadata, setLocationMetadata] =
    useState<ReverseGeocodeMetadata | null>(null);
  const [selectedCandidate, setSelectedCandidate] =
    useState<CitySearchCandidate | null>(null);
  const [workflowStatus, setWorkflowStatus] =
    useState<LocationWorkflowStatus>("idle");
  const [gpsError, setGpsError] = useState<GpsAcquisitionError | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const isMountedRef = useRef(true);
  const selectionEpochRef = useRef(0);
  const isGpsInFlightRef = useRef(false);
  const inFlightManualKeyRef = useRef<string | null>(null);
  const manualAbortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      selectionEpochRef.current += 1;
      manualAbortControllerRef.current?.abort();
    };
  }, []);

  const citySearch = useCitySearch({
    searchFn: options?.searchCitiesFn,
    debounceMs: options?.debounceMs,
  });
  const { selectCandidate: selectSearchCandidate } = citySearch;

  const abortPendingManualLookup = useCallback(() => {
    if (manualAbortControllerRef.current) {
      manualAbortControllerRef.current.abort();
      manualAbortControllerRef.current = null;
    }
    inFlightManualKeyRef.current = null;
  }, []);

  const requestGpsLocation = useCallback(async (): Promise<UserLocation | null> => {
    if (isGpsInFlightRef.current) {
      return null;
    }

    abortPendingManualLookup();
    isGpsInFlightRef.current = true;
    const epoch = selectionEpochRef.current + 1;
    selectionEpochRef.current = epoch;

    setWorkflowStatus("acquiring_gps");
    setGpsError(null);
    setManualError(null);

    const acquireFn = optionsRef.current?.acquireGpsFn ?? acquireGpsLocation;
    const gpsResult = await acquireFn(optionsRef.current?.acquisitionOptions);

    if (!isMountedRef.current || selectionEpochRef.current !== epoch) {
      return null;
    }

    isGpsInFlightRef.current = false;

    if (!gpsResult.ok) {
      setGpsError(gpsResult.error);
      setWorkflowStatus("error");
      return null;
    }

    setSelectedLocation(gpsResult.location);
    setLocationOrigin("gps");
    setLocationMetadata(null);
    setSelectedCandidate(null);
    setGpsError(null);
    setWorkflowStatus("ready");

    const enrichFn =
      optionsRef.current?.enrichGpsFn ?? enrichGpsLocationWithMetadata;
    try {
      const enriched = await enrichFn(gpsResult.location);
      if (isMountedRef.current && selectionEpochRef.current === epoch) {
        setSelectedLocation(enriched.location);
        setLocationMetadata(enriched.metadata);
      }
    } catch {
      // Metadata enrichment is optional; valid GPS coordinates remain intact.
    }

    return gpsResult.location;
  }, [abortPendingManualLookup]);

  const selectCityCandidate = useCallback(
    async (candidate: CitySearchCandidate): Promise<UserLocation | null> => {
      const candidateKey = `${candidate.eLoc}::${candidate.cityName}`;
      if (inFlightManualKeyRef.current === candidateKey) {
        return null;
      }

      abortPendingManualLookup();
      isGpsInFlightRef.current = false;
      const controller = new AbortController();
      manualAbortControllerRef.current = controller;
      inFlightManualKeyRef.current = candidateKey;

      const epoch = selectionEpochRef.current + 1;
      selectionEpochRef.current = epoch;

      selectSearchCandidate(candidate);
      setWorkflowStatus("resolving_city");
      setManualError(null);
      setGpsError(null);

      const resolveFn =
        optionsRef.current?.resolveManualCityFn ?? resolveManualCityCandidate;
      let resolution: ManualCityResolutionResult;
      try {
        resolution = await resolveFn(candidate, { signal: controller.signal });
      } catch {
        resolution = { ok: false, reason: "Unable to resolve city coordinates." };
      }

      if (!isMountedRef.current || selectionEpochRef.current !== epoch) {
        return null;
      }

      inFlightManualKeyRef.current = null;
      if (manualAbortControllerRef.current === controller) {
        manualAbortControllerRef.current = null;
      }

      if (!resolution.ok) {
        if (resolution.aborted) {
          return null;
        }
        setManualError(resolution.reason);
        setWorkflowStatus("error");
        return null;
      }

      setSelectedLocation(resolution.location);
      setLocationOrigin("manual_city_reference");
      setSelectedCandidate(candidate);
      setLocationMetadata({
        city: resolution.location.city,
        ...(resolution.location.state
          ? { state: resolution.location.state }
          : {}),
        ...(candidate.district ? { district: candidate.district } : {}),
      });
      setManualError(null);
      setWorkflowStatus("ready");
      return resolution.location;
    },
    [abortPendingManualLookup, selectSearchCandidate]
  );

  const clearErrors = useCallback(() => {
    setGpsError(null);
    setManualError(null);
  }, []);

  return {
    selectedLocation,
    locationOrigin,
    locationMetadata,
    selectedCandidate,
    workflowStatus,
    isGpsSupported,
    gpsError,
    manualError,
    searchQuery: citySearch.query,
    searchStatus: citySearch.status,
    candidates: citySearch.candidates,
    searchValidationError: citySearch.validationError,
    searchError: citySearch.searchError,
    requestGpsLocation,
    setSearchQuery: citySearch.setQuery,
    clearCitySearch: citySearch.clearSearch,
    selectCityCandidate,
    clearErrors,
  };
}
