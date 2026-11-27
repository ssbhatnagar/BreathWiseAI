import { fetchCpcbObservations } from "@/backend/providers/cpcb.provider";
import { resolveStationAqi } from "@/backend/services/aqi-calculator.service";
import { evaluateObservationFreshness } from "@/backend/services/freshness.service";
import { selectNearestEligibleStation } from "@/backend/services/station-selector.service";
import type {
  AirQualityContextInput,
  AirQualityProviderPort,
  AirQualityResponse,
  AirQualityStationSummary,
  CpcbStationSnapshot,
  FetchCpcbOptions,
  StationSelectionResult,
} from "@/backend/types/air-quality";
import { AppError, ValidationError, isAppError } from "@/shared/utils/errors";

const CPCB_SOURCE = "CPCB (data.gov.in)" as const;

function assertValidCoordinates(latitude: number, longitude: number): void {
  const valid =
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === "number" &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180;

  if (!valid) {
    throw new ValidationError(
      "Invalid latitude or longitude coordinates for air quality lookup."
    );
  }
}

function buildFetchOptions(
  input: AirQualityContextInput
): FetchCpcbOptions | undefined {
  const city = typeof input.city === "string" ? input.city.trim() : "";
  const state = typeof input.state === "string" ? input.state.trim() : "";

  if (city.length === 0 && state.length === 0) {
    return undefined;
  }

  return {
    ...(city.length > 0 ? { city } : {}),
    ...(state.length > 0 ? { state } : {}),
  };
}

async function loadStations(
  provider: AirQualityProviderPort,
  options?: FetchCpcbOptions
): Promise<CpcbStationSnapshot[]> {
  try {
    return await provider.fetchCpcbObservations(options);
  } catch (error) {
    if (isAppError(error)) {
      throw error;
    }
    throw new AppError(
      "CPCB_UPSTREAM_ERROR",
      "CPCB provider failed unexpectedly.",
      502
    );
  }
}

function buildStationSummary(
  selected: StationSelectionResult,
  observedAt: string | null
): AirQualityStationSummary {
  return {
    name: selected.station.station,
    city: selected.station.city,
    state: selected.station.state,
    distanceKm: selected.distanceKm,
    latitude: selected.station.latitude,
    longitude: selected.station.longitude,
    observedAt,
  };
}

/**
 * Orchestrates P1-A server-side CPCB air-quality resolution:
 * validates coordinates, fetches station observations, selects the nearest eligible station
 * within 25 km, validates observation freshness, and resolves CPCB-compliant AQI without
 * letting sensitive-group flags alter measured AQI or fabricating AQI from unverified snapshots.
 */
export async function getAirQualityContext(
  input: AirQualityContextInput
): Promise<AirQualityResponse> {
  assertValidCoordinates(input.latitude, input.longitude);

  const referenceNow = input.now ? input.now() : new Date();
  const provider: AirQualityProviderPort = input.provider ?? {
    fetchCpcbObservations,
  };
  const fetchOptions = buildFetchOptions(input);
  const stations = await loadStations(provider, fetchOptions);

  let selected = selectNearestEligibleStation(
    { latitude: input.latitude, longitude: input.longitude },
    stations
  );

  // Fall back to state-wide CPCB lookup when city labels diverge (e.g. "New Delhi" vs CPCB "Delhi").
  if (!selected && fetchOptions?.city && fetchOptions.state) {
    const stateStations = await loadStations(provider, {
      state: fetchOptions.state,
    });
    selected = selectNearestEligibleStation(
      { latitude: input.latitude, longitude: input.longitude },
      stateStations
    );
  }

  if (!selected) {
    return {
      status: "unavailable",
      freshness: "UNAVAILABLE",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      station: null,
      pollutants: [],
      source: CPCB_SOURCE,
      reason: "No eligible CPCB monitoring station found within 25 km.",
    };
  }

  const freshness = evaluateObservationFreshness(
    selected.station.lastUpdateIso ?? selected.station.lastUpdateRaw,
    referenceNow
  );
  const stationSummary = buildStationSummary(selected, freshness.observedAtIso);
  const pollutants = [...selected.station.pollutants];

  if (freshness.status === "UNAVAILABLE") {
    return {
      status: "unavailable",
      freshness: "UNAVAILABLE",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      station: stationSummary,
      pollutants,
      source: CPCB_SOURCE,
      reason: freshness.reason,
    };
  }

  const aqiResolution = resolveStationAqi(selected.station);

  return {
    status: freshness.status === "FRESH" ? "fresh" : "stale",
    freshness: freshness.status,
    aqi: aqiResolution.aqi,
    aqiCategory: aqiResolution.aqiCategory,
    aqiStatus: aqiResolution.aqiStatus,
    aqiMethod: aqiResolution.aqiMethod,
    dominantPollutant: aqiResolution.dominantPollutant,
    ...(aqiResolution.subIndices !== undefined
      ? { subIndices: aqiResolution.subIndices }
      : {}),
    ...(aqiResolution.severeThresholdPollutants !== undefined
      ? { severeThresholdPollutants: aqiResolution.severeThresholdPollutants }
      : {}),
    station: stationSummary,
    pollutants,
    source: CPCB_SOURCE,
    ...(aqiResolution.reason ? { reason: aqiResolution.reason } : {}),
  };
}
