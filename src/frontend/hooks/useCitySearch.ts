"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchCitySuggestions,
  type CitySearchClientResult,
  type FetchCitySuggestionsOptions,
} from "@/frontend/services/city-search.client";
import type { CitySearchCandidate } from "@/shared/types/location";
import {
  MAX_CITY_SEARCH_QUERY_LENGTH,
  MIN_CITY_SEARCH_QUERY_LENGTH,
} from "@/shared/validators/location.validator";

export const CITY_SEARCH_DEBOUNCE_MS = 300;

export type CitySearchUiStatus =
  | "idle"
  | "validating"
  | "loading"
  | "success"
  | "empty"
  | "error";

export interface UseCitySearchOptions {
  searchFn?: (
    query: string,
    options?: FetchCitySuggestionsOptions
  ) => Promise<CitySearchClientResult>;
  debounceMs?: number;
  onCandidateSelected?: (candidate: CitySearchCandidate) => void;
}

export interface UseCitySearchResult {
  query: string;
  status: CitySearchUiStatus;
  candidates: CitySearchCandidate[];
  selectedCandidate: CitySearchCandidate | null;
  validationError: string | null;
  searchError: string | null;
  setQuery: (nextQuery: string) => void;
  selectCandidate: (candidate: CitySearchCandidate) => void;
  clearSearch: () => void;
}

function resolveDebounceMs(debounceMs?: number): number {
  return typeof debounceMs === "number" &&
    Number.isFinite(debounceMs) &&
    debounceMs >= 0
    ? debounceMs
    : CITY_SEARCH_DEBOUNCE_MS;
}

/**
 * Manages debounced city-only autosuggest, duplicate-call suppression,
 * cancellation of obsolete requests, and explicit intermediate candidate selection.
 */
export function useCitySearch(
  options?: UseCitySearchOptions
): UseCitySearchResult {
  const [query, setQueryState] = useState("");
  const [status, setStatus] = useState<CitySearchUiStatus>("idle");
  const [candidates, setCandidates] = useState<CitySearchCandidate[]>([]);
  const [selectedCandidate, setSelectedCandidate] =
    useState<CitySearchCandidate | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const isMountedRef = useRef(true);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightQueryRef = useRef<string | null>(null);
  const requestEpochRef = useRef(0);

  const cancelPendingWork = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightQueryRef.current = null;
    requestEpochRef.current += 1;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelPendingWork();
    };
  }, [cancelPendingWork]);

  const executeSearch = useCallback(async (normalizedQuery: string) => {
    const controller = new AbortController();
    abortControllerRef.current = controller;
    inFlightQueryRef.current = normalizedQuery;

    const requestEpoch = requestEpochRef.current + 1;
    requestEpochRef.current = requestEpoch;

    setStatus("loading");
    setValidationError(null);
    setSearchError(null);

    const searchFn = optionsRef.current?.searchFn ?? fetchCitySuggestions;
    let result: CitySearchClientResult;
    try {
      result = await searchFn(normalizedQuery, { signal: controller.signal });
    } catch {
      result = {
        status: "unavailable",
        candidates: [],
        reason: "Unable to complete city search.",
      };
    }

    if (!isMountedRef.current || requestEpochRef.current !== requestEpoch) {
      return;
    }

    inFlightQueryRef.current = null;
    if (abortControllerRef.current === controller) {
      abortControllerRef.current = null;
    }

    if (result.aborted) {
      return;
    }

    if (result.status === "ok" && result.candidates.length > 0) {
      setCandidates(result.candidates);
      setStatus("success");
      setSearchError(null);
      return;
    }

    if (result.status === "empty" || result.status === "ok") {
      setCandidates([]);
      setStatus("empty");
      setSearchError(null);
      return;
    }

    setCandidates([]);
    setStatus("error");
    setSearchError(
      result.reason ?? "Unable to load city suggestions right now."
    );
  }, []);

  const setQuery = useCallback(
    (nextQuery: string) => {
      setQueryState(nextQuery);
      const trimmed = nextQuery.trim();

      if (trimmed.length === 0) {
        cancelPendingWork();
        setCandidates([]);
        setStatus("idle");
        setValidationError(null);
        setSearchError(null);
        return;
      }

      if (trimmed.length < MIN_CITY_SEARCH_QUERY_LENGTH) {
        cancelPendingWork();
        setCandidates([]);
        setStatus("validating");
        setValidationError(
          `Enter at least ${MIN_CITY_SEARCH_QUERY_LENGTH} characters to search cities.`
        );
        setSearchError(null);
        return;
      }

      if (trimmed.length > MAX_CITY_SEARCH_QUERY_LENGTH) {
        cancelPendingWork();
        setCandidates([]);
        setStatus("validating");
        setValidationError(
          `City search query cannot exceed ${MAX_CITY_SEARCH_QUERY_LENGTH} characters.`
        );
        setSearchError(null);
        return;
      }

      setValidationError(null);

      // Avoid cancelling or duplicating an active request for the exact same normalized query.
      if (inFlightQueryRef.current === trimmed) {
        return;
      }

      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        inFlightQueryRef.current = null;
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void executeSearch(trimmed);
      }, resolveDebounceMs(optionsRef.current?.debounceMs));
    },
    [cancelPendingWork, executeSearch]
  );

  const selectCandidate = useCallback(
    (candidate: CitySearchCandidate) => {
      cancelPendingWork();
      setQueryState(candidate.cityName);
      setCandidates([]);
      setSelectedCandidate(candidate);
      setStatus("idle");
      setValidationError(null);
      setSearchError(null);
      optionsRef.current?.onCandidateSelected?.(candidate);
    },
    [cancelPendingWork]
  );

  const clearSearch = useCallback(() => {
    cancelPendingWork();
    setQueryState("");
    setCandidates([]);
    setStatus("idle");
    setValidationError(null);
    setSearchError(null);
  }, [cancelPendingWork]);

  return {
    query,
    status,
    candidates,
    selectedCandidate,
    validationError,
    searchError,
    setQuery,
    selectCandidate,
    clearSearch,
  };
}
