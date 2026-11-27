import {
  autosuggestCitiesWithMappls,
  type AutosuggestCitiesWithMapplsOptions,
  type MapplsAutosuggestOutcome,
} from "@/backend/providers/mappls-autosuggest.provider";
import type { CityAutosuggestResponseData } from "@/shared/types/location";
import { validateCitySearchQuery } from "@/shared/validators/location.validator";

export interface CitySearchProviderPort {
  autosuggestCitiesWithMappls: (
    query: string,
    options?: AutosuggestCitiesWithMapplsOptions
  ) => Promise<MapplsAutosuggestOutcome>;
}

export interface SearchCitiesOptions {
  provider?: CitySearchProviderPort;
  timeoutMs?: number;
}

/**
 * Validates search query text before invoking Mappls city-only autosuggest,
 * keeping failures safe and sanitized.
 */
export async function searchCitiesByQuery(
  rawQuery: unknown,
  options?: SearchCitiesOptions
): Promise<CityAutosuggestResponseData> {
  const query = validateCitySearchQuery(rawQuery);
  const provider: CitySearchProviderPort = options?.provider ?? {
    autosuggestCitiesWithMappls,
  };

  let outcome: MapplsAutosuggestOutcome;
  try {
    outcome = await provider.autosuggestCitiesWithMappls(query, {
      timeoutMs: options?.timeoutMs,
    });
  } catch {
    return {
      query,
      status: "unavailable",
      candidates: [],
      reason: "City search service is temporarily unavailable.",
    };
  }

  return {
    query,
    status: outcome.status,
    candidates: outcome.candidates,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
  };
}
