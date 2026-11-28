import {
  type CpcbStationSnapshot,
  type FetchCpcbOptions,
  type MeasurementStatus,
  type NormalizedPollutantReading,
  type PollutantId,
} from "@/backend/types/air-quality";
import { AppError, ValidationError } from "@/shared/utils/errors";

const CPCB_RESOURCE_URL =
  "https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";
const DEFAULT_CPCB_LIMIT = 500;
const MAX_CPCB_LIMIT = 1000;
const DEFAULT_CPCB_OFFSET = 0;
const DEFAULT_CPCB_TIMEOUT_MS = 8000;
const CPCB_CACHE_TTL_MS = 10 * 60 * 1000;

interface CpcbCacheEntry {
  expiresAtMs: number;
  stations: CpcbStationSnapshot[];
}

const cpcbObservationCache = new Map<string, CpcbCacheEntry>();

/**
 * Clears in-memory CPCB response cache (for tests or manual resets).
 */
export function clearCpcbCache(): void {
  cpcbObservationCache.clear();
}

const VALID_POLLUTANT_IDS = new Set<PollutantId>([
  "PM2.5",
  "PM10",
  "NO2",
  "SO2",
  "CO",
  "OZONE",
  "NH3",
  "PB",
]);

interface ParsedMeasurement {
  value: number | null;
  status: MeasurementStatus;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseBoundedNumber(
  value: unknown,
  min: number,
  max: number
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= min && value <= max ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed.toUpperCase() === "NA") {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= min && parsed <= max
      ? parsed
      : null;
  }
  return null;
}

function parseMeasurementValue(value: unknown): ParsedMeasurement {
  if (value === null || value === undefined) {
    return { value: null, status: "unavailable" };
  }
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0
      ? { value, status: "available" }
      : { value: null, status: "invalid" };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed.toUpperCase() === "NA") {
      return { value: null, status: "unavailable" };
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0
      ? { value: parsed, status: "available" }
      : { value: null, status: "invalid" };
  }
  return { value: null, status: "invalid" };
}

function parsePollutantId(raw: unknown): PollutantId | null {
  const normalized = readTrimmedString(raw).toUpperCase();
  return VALID_POLLUTANT_IDS.has(normalized as PollutantId)
    ? (normalized as PollutantId)
    : null;
}

const CPCB_IST_DATETIME_PATTERN =
  /^(\d{2})-(\d{2})-(\d{4})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function parseCpcbIstTimestamp(raw: string): string | null {
  const match = CPCB_IST_DATETIME_PATTERN.exec(raw);
  if (!match) {
    return null;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  const istUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(istUtcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return new Date(istUtcMs - IST_OFFSET_MS).toISOString();
}

function parseIsoTimestamp(raw: string): string | null {
  if (raw.length === 0) {
    return null;
  }
  const cpcbIstIso = parseCpcbIstTimestamp(raw);
  if (cpcbIstIso !== null) {
    return cpcbIstIso;
  }
  const timestampMs = Date.parse(raw);
  return Number.isNaN(timestampMs) ? null : new Date(timestampMs).toISOString();
}

function buildPollutantReading(
  record: Record<string, unknown>,
  pollutantId: PollutantId
): NormalizedPollutantReading {
  const avgParsed = parseMeasurementValue(
    record.avg_value ?? record.pollutant_avg
  );
  const minParsed = parseMeasurementValue(
    record.min_value ?? record.pollutant_min
  );
  const maxParsed = parseMeasurementValue(
    record.max_value ?? record.pollutant_max
  );
  const rawUnit = readTrimmedString(record.pollutant_unit);

  return {
    pollutantId,
    value: avgParsed.value,
    min: minParsed.value,
    max: maxParsed.value,
    unit: rawUnit.length > 0 ? rawUnit : null,
    status: avgParsed.status,
    valueSemantic: "unverified_provider_snapshot",
  };
}

/**
 * Parses and normalizes raw CPCB data.gov.in JSON responses into station snapshots.
 * Treats pollutant_avg as unverified provider snapshot data without calculating AQI.
 */
export function parseCpcbResponse(rawPayload: unknown): CpcbStationSnapshot[] {
  if (!isPlainRecord(rawPayload) || !Array.isArray(rawPayload.records)) {
    throw new ValidationError(
      "Invalid CPCB response payload: missing records array."
    );
  }

  const stationsByKey = new Map<string, CpcbStationSnapshot>();

  for (const item of rawPayload.records) {
    if (!isPlainRecord(item)) {
      continue;
    }

    const stationName = readTrimmedString(item.station);
    const pollutantId = parsePollutantId(item.pollutant_id);
    const latitude = parseBoundedNumber(item.latitude, -90, 90);
    const longitude = parseBoundedNumber(item.longitude, -180, 180);

    if (
      stationName.length === 0 ||
      pollutantId === null ||
      latitude === null ||
      longitude === null
    ) {
      continue;
    }

    const parsedOfficialAqi = parseBoundedNumber(item.aqi, 0, 500);
    const stationKey = `${stationName}::${latitude}::${longitude}`;
    let snapshot = stationsByKey.get(stationKey);

    if (!snapshot) {
      const lastUpdateRaw = readTrimmedString(item.last_update);
      snapshot = {
        station: stationName,
        city: readTrimmedString(item.city),
        state: readTrimmedString(item.state),
        country: readTrimmedString(item.country),
        latitude,
        longitude,
        lastUpdateRaw,
        lastUpdateIso: parseIsoTimestamp(lastUpdateRaw),
        officialAqi: parsedOfficialAqi,
        pollutants: [],
      };
      stationsByKey.set(stationKey, snapshot);
    } else if (snapshot.officialAqi == null && parsedOfficialAqi !== null) {
      snapshot.officialAqi = parsedOfficialAqi;
    }

    snapshot.pollutants.push(buildPollutantReading(item, pollutantId));
  }

  return Array.from(stationsByKey.values());
}

function getCpcbApiKey(): string {
  const rawKey = process.env.DATA_GOV_IN_API_KEY;
  const trimmedKey = typeof rawKey === "string" ? rawKey.trim() : "";
  if (trimmedKey.length === 0) {
    throw new AppError(
      "CPCB_CONFIG_ERROR",
      "Server configuration for CPCB data provider is missing.",
      500
    );
  }
  return trimmedKey;
}

function buildCpcbRequestUrl(
  apiKey: string,
  options?: FetchCpcbOptions
): string {
  const url = new URL(CPCB_RESOURCE_URL);
  const limit =
    typeof options?.limit === "number" &&
    Number.isInteger(options.limit) &&
    options.limit > 0
      ? Math.min(options.limit, MAX_CPCB_LIMIT)
      : DEFAULT_CPCB_LIMIT;
  const offset =
    typeof options?.offset === "number" &&
    Number.isInteger(options.offset) &&
    options.offset >= 0
      ? options.offset
      : DEFAULT_CPCB_OFFSET;

  url.searchParams.set("api-key", apiKey);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));

  const city = readTrimmedString(options?.city);
  if (city.length > 0) {
    url.searchParams.set("filters[city]", city);
  }

  const state = readTrimmedString(options?.state);
  if (state.length > 0) {
    url.searchParams.set("filters[state]", state);
  }

  return url.toString();
}

function mapHttpErrorStatus(status: number): AppError {
  if (status === 401 || status === 403) {
    return new AppError(
      "CPCB_AUTH_ERROR",
      "CPCB provider authentication or access configuration failed.",
      502
    );
  }
  if (status === 429) {
    return new AppError(
      "CPCB_RATE_LIMIT",
      "CPCB provider rate limit exceeded.",
      503
    );
  }
  return new AppError(
    "CPCB_UPSTREAM_ERROR",
    "CPCB provider returned an error response.",
    502
  );
}

/**
 * Fetches CPCB observations from data.gov.in server-side with timeout and error normalization.
 */
export async function fetchCpcbObservations(
  options?: FetchCpcbOptions
): Promise<CpcbStationSnapshot[]> {
  if (typeof window !== "undefined") {
    throw new AppError(
      "CPCB_CONFIG_ERROR",
      "CPCB provider can only be invoked on the server.",
      500
    );
  }

  const apiKey = getCpcbApiKey();
  const requestUrl = buildCpcbRequestUrl(apiKey, options);
  const canUseCache = !options?.fetchImpl && !options?.bypassCache;
  const cacheKey = requestUrl.replace(/api-key=[^&]+/, "api-key=[REDACTED]");
  if (canUseCache) {
    const cached = cpcbObservationCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.stations;
    }
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs =
    typeof options?.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_CPCB_TIMEOUT_MS;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(requestUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new AppError(
        "CPCB_TIMEOUT",
        "CPCB provider request timed out.",
        504
      );
    }
    throw new AppError(
      "CPCB_UPSTREAM_ERROR",
      "Unable to reach CPCB data provider.",
      502
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw mapHttpErrorStatus(response.status);
  }

  let rawPayload: unknown;
  try {
    rawPayload = await response.json();
  } catch {
    throw new AppError(
      "CPCB_INVALID_JSON",
      "CPCB provider returned invalid JSON.",
      502
    );
  }

  if (!isPlainRecord(rawPayload) || !Array.isArray(rawPayload.records)) {
    throw new AppError(
      "CPCB_PARSE_ERROR",
      "CPCB provider returned an unexpected response structure.",
      502
    );
  }

  const stations = parseCpcbResponse(rawPayload);
  if (canUseCache) {
    cpcbObservationCache.set(cacheKey, {
      expiresAtMs: Date.now() + CPCB_CACHE_TTL_MS,
      stations,
    });
  }
  return stations;
}
