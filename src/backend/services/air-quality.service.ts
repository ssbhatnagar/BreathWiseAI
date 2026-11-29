import { fetchCpcbObservations } from "@/backend/providers/cpcb.provider";
import { fetchOpenAqObservations } from "@/backend/providers/openaq.provider";
import {
  resolveCpcbSubIndexAqi,
  resolveStationAqi,
} from "@/backend/services/aqi-calculator.service";
import {
  evaluateObservationFreshness,
  evaluateSupplementaryObservationFreshness,
} from "@/backend/services/freshness.service";
import {
  calculateDistanceKm,
  selectNearestEligibleStation,
} from "@/backend/services/station-selector.service";
import type {
  AirQualityContextInput,
  AirQualityProviderPort,
  AirQualityResponse,
  AirQualitySource,
  AirQualityStationSummary,
  CpcbStationSnapshot,
  FetchCpcbOptions,
  NearbyOpenAqSupplementarySummary,
  NormalizedPollutantReading,
  OpenAqFetchResult,
  OpenAqPollutantObservation,
  OpenAqProviderPort,
  OpenAqStationSnapshot,
  PollutantId,
  StationSelectionResult,
} from "@/backend/types/air-quality";
import { AppError, ValidationError, isAppError } from "@/shared/utils/errors";

const CPCB_SOURCE = "CPCB (data.gov.in)" as const;
const OPENAQ_SOURCE = "OpenAQ v3" as const;
const HYBRID_SOURCE = "CPCB (data.gov.in) + OpenAQ v3" as const;
const STATION_MATCH_MAX_DISTANCE_KM = 0.5;
const NAME_MATCH_MAX_DISTANCE_KM = 2.0;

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

async function loadCpcbStations(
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

async function resolveCpcbSelection(
  input: AirQualityContextInput,
  provider: AirQualityProviderPort
): Promise<
  { ok: true; selected: StationSelectionResult | null } | { ok: false; error: AppError }
> {
  const fetchOptions = buildFetchOptions(input);
  try {
    const stations = await loadCpcbStations(provider, fetchOptions);
    let selected = selectNearestEligibleStation(
      { latitude: input.latitude, longitude: input.longitude },
      stations
    );

    // Fall back to state-wide CPCB lookup when city labels diverge (e.g. "New Delhi" vs CPCB "Delhi").
    if (!selected && fetchOptions?.city && fetchOptions.state) {
      const stateStations = await loadCpcbStations(provider, {
        state: fetchOptions.state,
      });
      selected = selectNearestEligibleStation(
        { latitude: input.latitude, longitude: input.longitude },
        stateStations
      );
    }

    // When an unfiltered GPS lookup (limit=500 across all India) slices a station's rows (<3 pollutants),
    // re-fetch with the selected station's city/state so all pollutants for that station arrive cleanly.
    if (
      !fetchOptions &&
      selected &&
      selected.station.pollutants.length < 3 &&
      selected.station.city.length > 0
    ) {
      try {
        const refinedStations = await loadCpcbStations(provider, {
          city: selected.station.city,
          ...(selected.station.state.length > 0 ? { state: selected.station.state } : {}),
        });
        const refinedSelected = selectNearestEligibleStation(
          { latitude: input.latitude, longitude: input.longitude },
          refinedStations
        );
        if (refinedSelected) {
          selected = refinedSelected;
        }
      } catch {
        // Keep the initial matched station when secondary refinement fails or mocked Response streams cannot replay.
      }
    }

    return { ok: true, selected };
  } catch (error) {
    return {
      ok: false,
      error: error as AppError,
    };
  }
}

async function resolveOpenAqSafe(
  port: OpenAqProviderPort,
  input: AirQualityContextInput,
  referenceNow: Date
): Promise<OpenAqFetchResult> {
  try {
    return await port.fetchOpenAqObservations({
      latitude: input.latitude,
      longitude: input.longitude,
      city: input.city,
      state: input.state,
      now: () => referenceNow,
    });
  } catch {
    return {
      status: "error",
      stations: [],
      reason: "OpenAQ lookup failed; using available CPCB observations.",
    };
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

function normalizeStationStem(name: string): string {
  return name.split(",")[0].split("-")[0].trim().toLowerCase();
}

function findMatchedOpenAqStation(
  cpcbStation: CpcbStationSnapshot,
  openAqStations: OpenAqStationSnapshot[]
): OpenAqStationSnapshot | null {
  const cpcbStem = normalizeStationStem(cpcbStation.station);
  let bestMatch: { station: OpenAqStationSnapshot; distKm: number } | null = null;

  for (const candidate of openAqStations) {
    if (!candidate.isVerifiedGovernment || candidate.pollutants.length === 0) {
      continue;
    }
    const distKm = calculateDistanceKm(
      { latitude: cpcbStation.latitude, longitude: cpcbStation.longitude },
      { latitude: candidate.latitude, longitude: candidate.longitude }
    );
    const sameStem = normalizeStationStem(candidate.station) === cpcbStem;
    const isMatched =
      distKm <= STATION_MATCH_MAX_DISTANCE_KM ||
      (sameStem && distKm <= NAME_MATCH_MAX_DISTANCE_KM);

    if (isMatched && (!bestMatch || distKm < bestMatch.distKm)) {
      bestMatch = { station: candidate, distKm };
    }
  }

  return bestMatch?.station ?? null;
}

function buildOpenAqNormalizedReading(
  obs: OpenAqPollutantObservation,
  stationName: string,
  referenceNow: Date
): NormalizedPollutantReading | null {
  const evalFresh = evaluateSupplementaryObservationFreshness(
    obs.observedAtIso,
    referenceNow,
    12
  );
  if (evalFresh.status === "UNAVAILABLE" || !evalFresh.observedAtIso) {
    return null;
  }

  return {
    pollutantId: obs.pollutantId,
    value: obs.value,
    min: null,
    max: null,
    unit: obs.unit,
    status: "available",
    valueSemantic: obs.isCalculationEligibleUnit
      ? "verified_concentration"
      : "unverified_provider_snapshot",
    ...(obs.averagingPeriodHours !== null
      ? { averagingPeriodHours: obs.averagingPeriodHours }
      : {}),
    ...(obs.hourlyCoverageCount !== null
      ? { hourlyCoverageCount: obs.hourlyCoverageCount }
      : {}),
    source: OPENAQ_SOURCE,
    observedAt: evalFresh.observedAtIso,
    freshness: evalFresh.status,
    ageHours: evalFresh.ageHours !== null ? Number(evalFresh.ageHours.toFixed(2)) : null,
    stationName,
  };
}

function mergeDualSourcePollutants(
  cpcbPollutants: NormalizedPollutantReading[],
  cpcbObservedAt: string | null,
  cpcbFreshness: AirQualityResponse["freshness"],
  cpcbAgeHours: number | null,
  matchedOpenAq: OpenAqStationSnapshot | null,
  referenceNow: Date
): { pollutants: NormalizedPollutantReading[]; openAqUsed: boolean } {
  const openAqMap = new Map<PollutantId, NormalizedPollutantReading>();
  if (matchedOpenAq) {
    for (const obs of matchedOpenAq.pollutants) {
      const converted = buildOpenAqNormalizedReading(
        obs,
        matchedOpenAq.station,
        referenceNow
      );
      if (converted) {
        openAqMap.set(obs.pollutantId, converted);
      }
    }
  }

  let openAqUsed = false;
  const seen = new Set<PollutantId>();

  const merged = cpcbPollutants.map((cpcbReading): NormalizedPollutantReading => {
    seen.add(cpcbReading.pollutantId);
    const taggedCpcb: NormalizedPollutantReading = {
      ...cpcbReading,
      source: CPCB_SOURCE,
      observedAt: cpcbObservedAt,
      freshness: cpcbFreshness,
      ageHours: cpcbAgeHours !== null ? Number(cpcbAgeHours.toFixed(2)) : null,
    };

    const openAqCounterpart = openAqMap.get(cpcbReading.pollutantId);
    if (!openAqCounterpart || openAqCounterpart.value === null) {
      return taggedCpcb;
    }

    openAqUsed = true;
    // If CPCB omitted this pollutant or marked it unavailable, promote OpenAQ reading directly.
    if (cpcbReading.status !== "available" || cpcbReading.value === null) {
      return openAqCounterpart;
    }

    // Attach OpenAQ verified physical concentration separately without overwriting CPCB sub-index.
    return {
      ...taggedCpcb,
      supplementaryConcentration: {
        value: openAqCounterpart.value,
        unit: openAqCounterpart.unit ?? "",
        source: OPENAQ_SOURCE,
        observedAt: openAqCounterpart.observedAt ?? "",
        freshness: openAqCounterpart.freshness ?? "STALE",
        ageHours: openAqCounterpart.ageHours ?? 0,
        stationName:
          openAqCounterpart.stationName ?? matchedOpenAq?.station ?? "",
      },
    };
  });

  // Include any additional OpenAQ pollutants missing from CPCB for the same station.
  for (const [pollutantId, openAqReading] of openAqMap.entries()) {
    if (!seen.has(pollutantId)) {
      openAqUsed = true;
      merged.push(openAqReading);
    }
  }

  return { pollutants: merged, openAqUsed };
}

function buildNearbySupplementaryStation(
  coords: { latitude: number; longitude: number },
  openAqStations: OpenAqStationSnapshot[],
  referenceNow: Date
): NearbyOpenAqSupplementarySummary | undefined {
  const candidates = openAqStations
    .filter((s) => s.isVerifiedGovernment && s.pollutants.length > 0)
    .map((s) => ({
      station: s,
      distanceKm: calculateDistanceKm(coords, {
        latitude: s.latitude,
        longitude: s.longitude,
      }),
    }))
    .filter((entry) => entry.distanceKm <= 25)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  for (const candidate of candidates) {
    const freshEval = evaluateSupplementaryObservationFreshness(
      candidate.station.observedAtIso,
      referenceNow,
      12
    );
    if (freshEval.status === "UNAVAILABLE" || !freshEval.observedAtIso) {
      continue;
    }
    const pollutants = candidate.station.pollutants
      .map((obs) =>
        buildOpenAqNormalizedReading(obs, candidate.station.station, referenceNow)
      )
      .filter((item): item is NormalizedPollutantReading => item !== null);
    if (pollutants.length === 0) {
      continue;
    }

    return {
      stationName: candidate.station.station,
      distanceKm: Number(candidate.distanceKm.toFixed(2)),
      observedAt: freshEval.observedAtIso,
      freshness: freshEval.status,
      ageHours:
        freshEval.ageHours !== null ? Number(freshEval.ageHours.toFixed(1)) : 0,
      source: OPENAQ_SOURCE,
      pollutants,
    };
  }

  return undefined;
}

function buildOpenAqOnlyResponse(
  coords: { latitude: number; longitude: number },
  openAqStations: OpenAqStationSnapshot[],
  referenceNow: Date,
  cpcbUnavailableReason?: string
): AirQualityResponse | null {
  const usableStations = openAqStations
    .filter((s) => s.isVerifiedGovernment && s.pollutants.length > 0)
    .map((s) => {
      const distanceKm = calculateDistanceKm(coords, {
        latitude: s.latitude,
        longitude: s.longitude,
      });
      return { station: s, distanceKm };
    })
    .filter((item) => item.distanceKm <= 25)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (usableStations.length === 0) {
    return null;
  }

  const chosen = usableStations[0];
  const suppFreshness = evaluateSupplementaryObservationFreshness(
    chosen.station.observedAtIso,
    referenceNow,
    12
  );
  if (suppFreshness.status === "UNAVAILABLE" || !suppFreshness.observedAtIso) {
    return null;
  }

  const pollutants = chosen.station.pollutants
    .map((obs) => buildOpenAqNormalizedReading(obs, chosen.station.station, referenceNow))
    .filter((item): item is NormalizedPollutantReading => item !== null);

  if (pollutants.length === 0) {
    return null;
  }

  // Only allow OpenAQ to derive a CPCB AQI if it satisfies the strict <= 3h freshness gate
  // AND complete CPCB Table 3.11 concentration/averaging/16h-coverage criteria.
  const strictFreshness = evaluateObservationFreshness(
    chosen.station.observedAtIso,
    referenceNow
  );

  let aqiResolution = null;
  if (strictFreshness.status !== "UNAVAILABLE") {
    const candidateSnapshot: CpcbStationSnapshot = {
      station: chosen.station.station,
      city: chosen.station.city || "Delhi",
      state: chosen.station.state || "Delhi",
      country: "India",
      latitude: chosen.station.latitude,
      longitude: chosen.station.longitude,
      lastUpdateRaw: chosen.station.observedAtIso,
      lastUpdateIso: chosen.station.observedAtIso,
      officialAqi: null,
      pollutants,
    };
    const evaluated = resolveStationAqi(candidateSnapshot);
    if (evaluated.aqiStatus !== "UNAVAILABLE") {
      aqiResolution = evaluated;
    }
  }

  const summary: AirQualityStationSummary = {
    name: chosen.station.station,
    city: chosen.station.city || "Delhi",
    state: chosen.station.state || "Delhi",
    distanceKm: chosen.distanceKm,
    latitude: chosen.station.latitude,
    longitude: chosen.station.longitude,
    observedAt: suppFreshness.observedAtIso,
  };

  if (aqiResolution) {
    return {
      status: strictFreshness.status === "FRESH" ? "fresh" : "stale",
      freshness: strictFreshness.status,
      aqi: aqiResolution.aqi,
      aqiCategory: aqiResolution.aqiCategory,
      aqiStatus: aqiResolution.aqiStatus,
      aqiMethod: aqiResolution.aqiMethod,
      aqiSource: OPENAQ_SOURCE,
      dominantPollutant: aqiResolution.dominantPollutant,
      ...(aqiResolution.subIndices !== undefined
        ? { subIndices: aqiResolution.subIndices }
        : {}),
      ...(aqiResolution.severeThresholdPollutants !== undefined
        ? { severeThresholdPollutants: aqiResolution.severeThresholdPollutants }
        : {}),
      station: summary,
      pollutants,
      source: OPENAQ_SOURCE,
      ...(aqiResolution.reason ? { reason: aqiResolution.reason } : {}),
    };
  }

  const ageDisplay =
    suppFreshness.ageHours !== null ? `${suppFreshness.ageHours.toFixed(1)}h` : "lagged";
  const prefix = cpcbUnavailableReason ? `${cpcbUnavailableReason} ` : "";

  return {
    status: suppFreshness.status === "FRESH" ? "fresh" : "stale",
    freshness: suppFreshness.status,
    aqi: null,
    aqiCategory: null,
    aqiStatus: "UNAVAILABLE",
    aqiMethod: null,
    aqiSource: null,
    dominantPollutant: null,
    station: summary,
    pollutants,
    source: OPENAQ_SOURCE,
    reason:
      strictFreshness.status === "UNAVAILABLE"
        ? `${prefix}Showing latest OpenAQ station readings (${ageDisplay} old); overall CPCB AQI withheld because OpenAQ feed exceeds the 3-hour real-time freshness window.`
        : `${prefix}Showing latest OpenAQ station readings; overall CPCB AQI unavailable until >= 3 pollutants satisfy 16-hour CPCB Table 3.11 concentration requirements.`,
  };
}

/**
 * Orchestrates hybrid server-side CPCB (data.gov.in) + OpenAQ v3 air-quality resolution:
 * runs providers in parallel, preserves independent provenance/timestamps per pollutant,
 * derives CPCB overall AQI from verified sub-indices or compliant concentrations without
 * inventing numbers, and degrades gracefully if either source fails or lags.
 */
export async function getAirQualityContext(
  input: AirQualityContextInput
): Promise<AirQualityResponse> {
  assertValidCoordinates(input.latitude, input.longitude);

  const referenceNow = input.now ? input.now() : new Date();
  const cpcbProvider: AirQualityProviderPort = input.provider ?? {
    fetchCpcbObservations,
  };
  // When an isolated test injects a custom CPCB provider without an OpenAQ port, keep OpenAQ unconfigured
  // so unit tests remain hermetically sealed from external env/network side effects.
  const openAqProvider: OpenAqProviderPort =
    input.openAqProvider ??
    (input.provider
      ? {
          fetchOpenAqObservations: async () => ({
            status: "unconfigured",
            stations: [],
          }),
        }
      : { fetchOpenAqObservations });

  const [cpcbOutcome, openAqOutcome] = await Promise.all([
    resolveCpcbSelection(input, cpcbProvider),
    resolveOpenAqSafe(openAqProvider, input, referenceNow),
  ]);

  if (!cpcbOutcome.ok) {
    const fallback = buildOpenAqOnlyResponse(
      { latitude: input.latitude, longitude: input.longitude },
      openAqOutcome.stations,
      referenceNow,
      "CPCB provider is temporarily unavailable."
    );
    if (fallback) {
      return fallback;
    }
    throw cpcbOutcome.error;
  }

  const selected = cpcbOutcome.selected;
  if (!selected) {
    const fallback = buildOpenAqOnlyResponse(
      { latitude: input.latitude, longitude: input.longitude },
      openAqOutcome.stations,
      referenceNow,
      "No CPCB station found within 25 km."
    );
    if (fallback) {
      return fallback;
    }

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
  const matchedOpenAq = findMatchedOpenAqStation(
    selected.station,
    openAqOutcome.stations
  );

  const { pollutants, openAqUsed } = openAqOutcome.stations.length > 0
    ? mergeDualSourcePollutants(
        selected.station.pollutants,
        freshness.observedAtIso,
        freshness.status,
        freshness.ageHours,
        matchedOpenAq,
        referenceNow
      )
    : {
        pollutants: [...selected.station.pollutants],
        openAqUsed: false,
      };

  const nearbySupplementary = !matchedOpenAq
    ? buildNearbySupplementaryStation(
        { latitude: input.latitude, longitude: input.longitude },
        openAqOutcome.stations,
        referenceNow
      )
    : undefined;

  const combinedSource: AirQualitySource =
    openAqUsed || nearbySupplementary ? HYBRID_SOURCE : CPCB_SOURCE;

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
      ...(nearbySupplementary ? { nearbySupplementaryStation: nearbySupplementary } : {}),
      source: combinedSource,
      reason: freshness.reason,
    };
  }

  let aqiResolution = resolveStationAqi(selected.station);
  if (aqiResolution.aqiStatus === "UNAVAILABLE") {
    const subIndexResolution = resolveCpcbSubIndexAqi(selected.station);
    if (subIndexResolution.aqiStatus !== "UNAVAILABLE") {
      aqiResolution = subIndexResolution;
    }
  }

  const aqiSource = aqiResolution.aqi !== null ? CPCB_SOURCE : undefined;

  return {
    status: freshness.status === "FRESH" ? "fresh" : "stale",
    freshness: freshness.status,
    aqi: aqiResolution.aqi,
    aqiCategory: aqiResolution.aqiCategory,
    aqiStatus: aqiResolution.aqiStatus,
    aqiMethod: aqiResolution.aqiMethod,
    ...(aqiSource !== undefined ? { aqiSource } : {}),
    dominantPollutant: aqiResolution.dominantPollutant,
    ...(aqiResolution.subIndices !== undefined
      ? { subIndices: aqiResolution.subIndices }
      : {}),
    ...(aqiResolution.severeThresholdPollutants !== undefined
      ? { severeThresholdPollutants: aqiResolution.severeThresholdPollutants }
      : {}),
    station: stationSummary,
    pollutants,
    ...(nearbySupplementary ? { nearbySupplementaryStation: nearbySupplementary } : {}),
    source: combinedSource,
    ...(aqiResolution.reason ? { reason: aqiResolution.reason } : {}),
  };
}
