import {
  reverseGeocodeWithMappls,
  type MapplsReverseGeocodeOutcome,
  type ReverseGeocodeWithMapplsOptions,
} from "@/backend/providers/mappls.provider";
import type {
  Coordinates,
  ReverseGeocodeResponseData,
} from "@/shared/types/location";
import { validateCoordinatesInput } from "@/shared/validators/location.validator";

export interface LocationMetadataProviderPort {
  reverseGeocodeWithMappls: (
    coordinates: Coordinates,
    options?: ReverseGeocodeWithMapplsOptions
  ) => Promise<MapplsReverseGeocodeOutcome>;
}

export interface ResolveGpsLocationMetadataOptions {
  provider?: LocationMetadataProviderPort;
  timeoutMs?: number;
}

/**
 * Validates input coordinates and optionally enriches them with administrative metadata
 * while guaranteeing request coordinates are never overwritten or invalidated by provider failure.
 */
export async function resolveGpsLocationMetadata(
  input: unknown,
  options?: ResolveGpsLocationMetadataOptions
): Promise<ReverseGeocodeResponseData> {
  const coordinates = validateCoordinatesInput(input);
  const provider: LocationMetadataProviderPort = options?.provider ?? {
    reverseGeocodeWithMappls,
  };

  let outcome: MapplsReverseGeocodeOutcome;
  try {
    outcome = await provider.reverseGeocodeWithMappls(coordinates, {
      timeoutMs: options?.timeoutMs,
    });
  } catch {
    return {
      resolutionStatus: "unavailable",
      source: "gps",
      coordinates,
      metadata: null,
      reason: "Location metadata resolution is temporarily unavailable.",
    };
  }

  return {
    resolutionStatus: outcome.status,
    source: "gps",
    coordinates,
    metadata: outcome.metadata,
    ...(outcome.reason ? { reason: outcome.reason } : {}),
  };
}
