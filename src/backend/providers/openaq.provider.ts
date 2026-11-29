import { evaluateSupplementaryObservationFreshness } from "@/backend/services/freshness.service";
import { calculateDistanceKm } from "@/backend/services/station-selector.service";
import { BoundedTtlCache } from "@/backend/utils/bounded-ttl-cache";
import type {
  OpenAqFetchResult,
  OpenAqPollutantObservation,
  OpenAqStationSnapshot,
  PollutantId,
} from "@/backend/types/air-quality";
import { getOpenAqApiKey } from "@/backend/validators/env";

const OPENAQ_BASE_URL = "https://api.openaq.org/v3";
const DEFAULT_OPENAQ_TIMEOUT_MS = 8000;
const DEFAULT_OPENAQ_RADIUS_METERS = 25000;
const OPENAQ_CACHE_TTL_MS = 15 * 60 * 1000; // Matches OpenAQ Cache-Control: max-age=900
const MAX_OPENAQ_CACHE_ENTRIES = 100;
const MAX_STATIONS_TO_INSPECT = 2;
const MAX_HOURS_SENSORS_PER_STATION = 4;

const VERIFIED_GOVT_PROVIDERS = new Set(["CPCB", "AirNow"]);
const VERIFIED_GOVT_OWNERS = new Set([
  "Central Pollution Control Board",
  "Delhi Pollution Control Committee",
  "India Meteorological Department",
  "Indian Institute of Tropical Meteorology",
  "Uttar Pradesh Pollution Control Board",
  "Haryana State Pollution Control Board",
  "Maharashtra Pollution Control Board",
  "Karnataka State Pollution Control Board",
  "Tamil Nadu Pollution Control Board",
  "West Bengal Pollution Control Board",
  "Rajasthan State Pollution Control Board",
]);

const OPENAQ_PARAM_MAP: Record<string, PollutantId> = {
  pm25: "PM2.5",
  pm10: "PM10",
  no2: "NO2",
  so2: "SO2",
  co: "CO",
  o3: "OZONE",
  nh3: "NH3",
  pb: "PB",
};

const ELIGIBLE_MASS_UNITS = new Set(["ug/m3", "ug/m³", "µg/m3", "µg/m³", "μg/m3", "μg/m³"]);
const ELIGIBLE_CO_UNITS = new Set(["mg/m3", "mg/m³"]);

export interface OpenAqRawSensor {
  id?: number;
  name?: string;
  parameter?: {
    id?: number;
    name?: string;
    units?: string;
  };
}

export interface OpenAqRawLocation {
  id?: number;
  name?: string;
  locality?: string | null;
  timezone?: string | null;
  distance?: number;
  owner?: { id?: number; name?: string } | null;
  provider?: { id?: number; name?: string } | null;
  coordinates?: { latitude?: number; longitude?: number } | null;
  datetimeLast?: { utc?: string; local?: string } | null;
  sensors?: OpenAqRawSensor[];
}

export interface OpenAqLatestItem {
  sensorsId?: number;
  value?: number;
  datetime?: { utc?: string; local?: string } | null;
}

export interface OpenAqHoursItem {
  value?: number;
  period?: {
    datetimeFrom?: { utc?: string; local?: string };
    datetimeTo?: { utc?: string; local?: string };
  };
}

const openAqCache = new BoundedTtlCache<OpenAqFetchResult>(
  MAX_OPENAQ_CACHE_ENTRIES,
  OPENAQ_CACHE_TTL_MS
);

/**
 * Clears in-memory OpenAQ response cache (for tests or manual resets).
 */
export function clearOpenAqCache(): void {
  openAqCache.clear();
}

/**
 * Verifies government monitoring provenance strictly from provider/owner metadata,
 * never assuming ownership merely because the station name includes CPCB or DPCC.
 */
export function isVerifiedGovernmentLocation(loc: OpenAqRawLocation): boolean {
  const providerName = loc.provider?.name?.trim() ?? "";
  const ownerName = loc.owner?.name?.trim() ?? "";

  if (VERIFIED_GOVT_OWNERS.has(ownerName)) {
    return true;
  }
  return (
    VERIFIED_GOVT_PROVIDERS.has(providerName) &&
    ownerName !== "OpenAQ admin" &&
    ownerName !== "Unknown Person"
  );
}

function isEligibleCpcbUnit(pollutantId: PollutantId, rawUnit: string): boolean {
  const normalized = rawUnit.trim().toLowerCase();
  if (pollutantId === "CO") {
    return ELIGIBLE_CO_UNITS.has(normalized);
  }
  return ELIGIBLE_MASS_UNITS.has(normalized);
}

/**
 * Selects only the freshest active sensor per pollutant within the 12-hour supplementary
 * horizon, excluding dormant historical sensors and unit-defective CO ppb entries.
 */
export function selectActiveSensorsFromLatest(
  loc: OpenAqRawLocation,
  latestItems: OpenAqLatestItem[],
  now: Date
): OpenAqPollutantObservation[] {
  const sensorMetaById = new Map<number, OpenAqRawSensor>();
  for (const sensor of loc.sensors ?? []) {
    if (typeof sensor.id === "number") {
      sensorMetaById.set(sensor.id, sensor);
    }
  }

  const bestByPollutant = new Map<PollutantId, OpenAqPollutantObservation>();

  for (const item of latestItems) {
    if (
      typeof item.sensorsId !== "number" ||
      typeof item.value !== "number" ||
      !Number.isFinite(item.value) ||
      item.value < 0
    ) {
      continue;
    }

    const sensorMeta = sensorMetaById.get(item.sensorsId);
    const paramKey = sensorMeta?.parameter?.name?.trim().toLowerCase() ?? "";
    const pollutantId = OPENAQ_PARAM_MAP[paramKey];
    const unit = sensorMeta?.parameter?.units?.trim() ?? "";

    if (!pollutantId || unit.length === 0) {
      continue;
    }

    // Live OpenAQ audit proved CPCB CO sensors (id: 102) emit mg/m3-scale numbers mislabeled as ppb.
    if (pollutantId === "CO" && unit.toLowerCase() === "ppb") {
      continue;
    }

    const rawTimestamp = item.datetime?.utc ?? item.datetime?.local ?? null;
    const freshness = evaluateSupplementaryObservationFreshness(rawTimestamp, now, 12);
    if (freshness.status === "UNAVAILABLE" || !freshness.observedAtIso) {
      continue;
    }

    const candidate: OpenAqPollutantObservation = {
      pollutantId,
      sensorId: item.sensorsId,
      value: Number(item.value.toFixed(2)),
      unit,
      observedAtIso: freshness.observedAtIso,
      averagingPeriodHours: null,
      hourlyCoverageCount: null,
      isCalculationEligibleUnit: isEligibleCpcbUnit(pollutantId, unit),
    };

    const existing = bestByPollutant.get(pollutantId);
    if (
      !existing ||
      (candidate.isCalculationEligibleUnit && !existing.isCalculationEligibleUnit) ||
      (candidate.isCalculationEligibleUnit === existing.isCalculationEligibleUnit &&
        candidate.observedAtIso > existing.observedAtIso)
    ) {
      bestByPollutant.set(pollutantId, candidate);
    }
  }

  return Array.from(bestByPollutant.values());
}

/**
 * Summarizes OpenAQ /sensors/{id}/hours buckets cleanly without inventing missing hours.
 */
export function parseOpenAqHourlyCoverage(
  items: OpenAqHoursItem[],
  windowHours: 8 | 24
): { averageValue: number | null; hourlyCoverageCount: number } {
  const validValues: number[] = [];
  for (const item of items.slice(-windowHours)) {
    if (typeof item.value === "number" && Number.isFinite(item.value) && item.value >= 0) {
      validValues.push(item.value);
    }
  }
  if (validValues.length === 0) {
    return { averageValue: null, hourlyCoverageCount: 0 };
  }
  const sum = validValues.reduce((acc, v) => acc + v, 0);
  return {
    averageValue: Number((sum / validValues.length).toFixed(2)),
    hourlyCoverageCount: validValues.length,
  };
}

async function fetchOpenAqJson<T>(
  pathWithQuery: string,
  apiKey: string,
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<{ ok: true; data: T } | { ok: false; reason: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(`${OPENAQ_BASE_URL}${pathWithQuery}`, {
      method: "GET",
      headers: {
        "X-API-Key": apiKey,
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 429) {
        return { ok: false, reason: "OpenAQ rate limit reached; using primary provider." };
      }
      if (response.status === 401 || response.status === 403) {
        return { ok: false, reason: "OpenAQ server credentials rejected." };
      }
      return { ok: false, reason: `OpenAQ upstream returned HTTP ${response.status}.` };
    }

    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, reason: "OpenAQ request timed out." };
    }
    return { ok: false, reason: "Unable to reach OpenAQ API." };
  } finally {
    clearTimeout(timeoutId);
  }
}

function getAveragingWindowHours(pollutantId: PollutantId): 8 | 24 {
  return pollutantId === "CO" || pollutantId === "OZONE" ? 8 : 24;
}

function extractCityAndState(
  locName: string,
  fallbackCity?: string,
  fallbackState?: string
): { city: string; state: string } {
  const lower = locName.toLowerCase();
  if (lower.includes("delhi")) {
    return { city: fallbackCity || "Delhi", state: fallbackState || "Delhi" };
  }
  return { city: fallbackCity || "", state: fallbackState || "" };
}

/**
 * Fetches verified government station readings from OpenAQ v3 server-side with 15-minute
 * in-memory caching, strict unit validation, and non-fatal degradation when unconfigured.
 */
export async function fetchOpenAqObservations(
  query: {
    latitude: number;
    longitude: number;
    city?: string;
    state?: string;
    preferredStationName?: string;
    now?: () => Date;
    bypassCache?: boolean;
  },
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<OpenAqFetchResult> {
  if (typeof window !== "undefined") {
    return {
      status: "error",
      stations: [],
      reason: "OpenAQ provider can only be invoked on the server.",
    };
  }

  const apiKey = getOpenAqApiKey();
  if (!apiKey) {
    return {
      status: "unconfigured",
      stations: [],
      reason: "OpenAQ API key is not configured.",
    };
  }

  const referenceNow = query.now ? query.now() : new Date();
  const cacheKey = `${query.latitude.toFixed(2)}:${query.longitude.toFixed(2)}:${
    query.preferredStationName?.trim().toLowerCase() ?? ""
  }`;
  if (!query.bypassCache) {
    const cached = openAqCache.get(cacheKey, referenceNow.getTime());
    if (cached) {
      return cached;
    }
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_OPENAQ_TIMEOUT_MS;
  const locPath = `/locations?coordinates=${query.latitude.toFixed(4)},${query.longitude.toFixed(
    4
  )}&radius=${DEFAULT_OPENAQ_RADIUS_METERS}&limit=100`;

  const locRes = await fetchOpenAqJson<{ results?: OpenAqRawLocation[] }>(
    locPath,
    apiKey,
    fetchFn,
    timeoutMs
  );
  if (!locRes.ok) {
    return { status: "error", stations: [], reason: locRes.reason };
  }

  const preferredNorm = query.preferredStationName?.trim().toLowerCase() ?? "";
  const verifiedLocations = (locRes.data.results ?? [])
    .flatMap((loc) => {
      const id = loc.id;
      const name = loc.name;
      const latitude = loc.coordinates?.latitude;
      const longitude = loc.coordinates?.longitude;
      if (
        typeof id !== "number" ||
        typeof name !== "string" ||
        typeof latitude !== "number" ||
        typeof longitude !== "number" ||
        !isVerifiedGovernmentLocation(loc)
      ) {
        return [];
      }
      const distKm = calculateDistanceKm(
        { latitude: query.latitude, longitude: query.longitude },
        { latitude, longitude }
      );
      const lastTs = loc.datetimeLast?.utc ?? loc.datetimeLast?.local ?? null;
      const freshEval = evaluateSupplementaryObservationFreshness(lastTs, referenceNow, 12);
      if (freshEval.status === "UNAVAILABLE" || distKm > 25) {
        return [];
      }
      const sensorCount = loc.sensors?.length ?? 0;
      const nameBonus =
        preferredNorm.length > 0 &&
        name.toLowerCase().includes(preferredNorm.split(",")[0].trim())
          ? -100
          : 0;
      return [
        {
          id,
          name,
          latitude,
          longitude,
          loc,
          distKm,
          score: distKm + nameBonus + (sensorCount <= 1 ? 30 : 0),
        },
      ];
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_STATIONS_TO_INSPECT);

  const fromIso = new Date(referenceNow.getTime() - 25 * 3_600_000).toISOString();
  const toIso = referenceNow.toISOString();

  const inspectStation = async (
    entry: (typeof verifiedLocations)[number]
  ): Promise<OpenAqStationSnapshot | null> => {
    const { id, name, latitude, longitude, loc } = entry;
    const latestRes = await fetchOpenAqJson<{ results?: OpenAqLatestItem[] }>(
      `/locations/${id}/latest`,
      apiKey,
      fetchFn,
      timeoutMs
    );
    if (!latestRes.ok) {
      return null;
    }

    const activeSensors = selectActiveSensorsFromLatest(
      loc,
      latestRes.data.results ?? [],
      referenceNow
    );
    if (activeSensors.length === 0) {
      return null;
    }

    let hoursFetched = 0;
    const enrichedPollutants = await Promise.all(
      activeSensors.map(async (obs): Promise<OpenAqPollutantObservation> => {
        if (!obs.isCalculationEligibleUnit || hoursFetched >= MAX_HOURS_SENSORS_PER_STATION) {
          return obs;
        }
        hoursFetched += 1;
        const windowHours = getAveragingWindowHours(obs.pollutantId);
        const hoursRes = await fetchOpenAqJson<{ results?: OpenAqHoursItem[] }>(
          `/sensors/${obs.sensorId}/hours?datetime_from=${encodeURIComponent(
            fromIso
          )}&datetime_to=${encodeURIComponent(toIso)}&limit=100`,
          apiKey,
          fetchFn,
          timeoutMs
        );
        if (hoursRes.ok && Array.isArray(hoursRes.data.results)) {
          const coverage = parseOpenAqHourlyCoverage(hoursRes.data.results, windowHours);
          if (coverage.averageValue !== null && coverage.hourlyCoverageCount >= 16) {
            return {
              ...obs,
              value: coverage.averageValue,
              averagingPeriodHours: windowHours,
              hourlyCoverageCount: coverage.hourlyCoverageCount,
            };
          }
          return {
            ...obs,
            hourlyCoverageCount: coverage.hourlyCoverageCount,
          };
        }
        return obs;
      })
    );

    const freshestIso = enrichedPollutants.reduce(
      (latest, cur) => (cur.observedAtIso > latest ? cur.observedAtIso : latest),
      enrichedPollutants[0].observedAtIso
    );
    const { city, state } = extractCityAndState(name, query.city, query.state);

    return {
      locationId: id,
      station: name,
      city,
      state,
      latitude,
      longitude,
      observedAtIso: freshestIso,
      isVerifiedGovernment: true,
      pollutants: enrichedPollutants,
    };
  };

  const inspected = await Promise.all(
    verifiedLocations.map((entry) => inspectStation(entry))
  );
  const stations = inspected.filter(
    (station): station is OpenAqStationSnapshot => station !== null
  );

  const result: OpenAqFetchResult = { status: "ok", stations };
  if (!query.bypassCache) {
    openAqCache.set(cacheKey, result, referenceNow.getTime());
  }
  return result;
}
