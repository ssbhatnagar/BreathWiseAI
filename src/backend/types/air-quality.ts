export type PollutantId =
  | "PM2.5"
  | "PM10"
  | "NO2"
  | "SO2"
  | "CO"
  | "OZONE"
  | "NH3"
  | "PB";

export type MeasurementStatus = "available" | "unavailable" | "invalid";

/**
 * Distinguishes verified concentration inputs (with validated averaging/units)
 * from raw data.gov.in snapshot values whose exact unit/averaging semantics are unverified.
 */
export type PollutantValueSemantic =
  | "verified_concentration"
  | "unverified_provider_snapshot";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface NormalizedPollutantReading {
  pollutantId: PollutantId;
  value: number | null;
  min: number | null;
  max: number | null;
  unit: string | null;
  status: MeasurementStatus;
  valueSemantic?: PollutantValueSemantic;
  averagingPeriodHours?: number | null;
  hourlyCoverageCount?: number | null;
}

export interface CpcbStationSnapshot {
  station: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  lastUpdateRaw: string;
  lastUpdateIso: string | null;
  officialAqi?: number | null;
  pollutants: NormalizedPollutantReading[];
}

export interface StationSelectionResult {
  station: CpcbStationSnapshot;
  distanceKm: number;
}

export type FreshnessStatus = "FRESH" | "STALE" | "UNAVAILABLE";

export interface FreshnessEvaluation {
  status: FreshnessStatus;
  ageHours: number | null;
  observedAtIso: string | null;
  reason?: string;
}

export type AqiStatus =
  | "OFFICIAL"
  | "CALCULATED"
  | "SEVERE_THRESHOLD_EXCEEDED"
  | "UNAVAILABLE";

export type AqiMethod = "official_cpcb" | "calculated_cpcb_breakpoints" | null;

export type PollutantSubIndexStatus =
  | "CALCULATED"
  | "SEVERE_THRESHOLD_EXCEEDED"
  | "UNSUPPORTED_PRECISION"
  | "UNSUPPORTED_AVERAGING_PERIOD"
  | "UNAVAILABLE";

export interface PollutantSubIndexEvaluation {
  pollutantId: PollutantId;
  subIndex: number | null;
  category: string | null;
  status: PollutantSubIndexStatus;
  severeThresholdExceeded: boolean;
  reason?: string;
}

export interface AqiResolution {
  aqi: number | null;
  aqiCategory: string | null;
  aqiStatus: AqiStatus;
  aqiMethod: AqiMethod;
  dominantPollutant: PollutantId | null;
  subIndices?: Partial<Record<PollutantId, number>>;
  severeThresholdPollutants?: PollutantId[];
  reason?: string;
}

export interface FetchCpcbOptions {
  city?: string;
  state?: string;
  limit?: number;
  offset?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface SensitiveGroupFlags {
  hasChildren?: boolean;
  hasSeniors?: boolean;
  hasAsthma?: boolean;
  hasCardiacOrAllergies?: boolean;
}

export interface AirQualityProviderPort {
  fetchCpcbObservations: (
    options?: FetchCpcbOptions
  ) => Promise<CpcbStationSnapshot[]>;
}

export interface AirQualityContextInput {
  latitude: number;
  longitude: number;
  city?: string;
  state?: string;
  sensitiveGroupFlags?: SensitiveGroupFlags;
  now?: () => Date;
  provider?: AirQualityProviderPort;
}

export interface AirQualityStationSummary {
  name: string;
  city: string;
  state: string;
  distanceKm: number;
  latitude: number;
  longitude: number;
  observedAt: string | null;
}

export interface AirQualityResponse {
  status: "fresh" | "stale" | "unavailable";
  freshness: FreshnessStatus;
  aqi: number | null;
  aqiCategory: string | null;
  aqiStatus: AqiStatus;
  aqiMethod: AqiMethod;
  dominantPollutant: PollutantId | null;
  station: AirQualityStationSummary | null;
  pollutants: NormalizedPollutantReading[];
  source: "CPCB (data.gov.in)";
  reason?: string;
}

/**
 * Controlled error thrown by P1-A scaffolding stubs during the RED phase.
 */
export class NotImplementedError extends Error {
  public readonly code = "NOT_IMPLEMENTED";

  constructor(featureName: string) {
    super(`${featureName} is not implemented yet.`);
    this.name = "NotImplementedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
