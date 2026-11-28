export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
}

export interface ApiErrorResponse {
  ok: false;
  error: ApiErrorDetail;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface HealthStatusData {
  status: "ok";
  service: string;
  timestamp: string;
}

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

export type FreshnessStatus = "FRESH" | "STALE" | "UNAVAILABLE";

export type AirQualitySource =
  | "CPCB (data.gov.in)"
  | "OpenAQ v3"
  | "CPCB (data.gov.in) + OpenAQ v3";

export interface SupplementaryPollutantConcentration {
  value: number;
  unit: string;
  source: "OpenAQ v3";
  observedAt: string;
  freshness: FreshnessStatus;
  ageHours: number;
  stationName: string;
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
  source?: string;
  observedAt?: string | null;
  freshness?: FreshnessStatus;
  ageHours?: number | null;
  stationName?: string;
  supplementaryConcentration?: SupplementaryPollutantConcentration;
}

export type AqiStatus =
  | "OFFICIAL"
  | "CALCULATED"
  | "SEVERE_THRESHOLD_EXCEEDED"
  | "UNAVAILABLE";

export type AqiMethod =
  | "official_cpcb"
  | "calculated_cpcb_breakpoints"
  | "cpcb_subindex_aggregation"
  | null;

export interface AirQualityStationSummary {
  name: string;
  city: string;
  state: string;
  distanceKm: number;
  latitude: number;
  longitude: number;
  observedAt: string | null;
}

export interface NearbyOpenAqSupplementarySummary {
  stationName: string;
  distanceKm: number;
  observedAt: string;
  freshness: FreshnessStatus;
  ageHours: number;
  source: "OpenAQ v3";
  pollutants: NormalizedPollutantReading[];
}

export interface AirQualityResponse {
  status: "fresh" | "stale" | "unavailable";
  freshness: FreshnessStatus;
  aqi: number | null;
  aqiCategory: string | null;
  aqiStatus: AqiStatus;
  aqiMethod: AqiMethod;
  aqiSource?: "CPCB (data.gov.in)" | "OpenAQ v3" | null;
  dominantPollutant: PollutantId | null;
  subIndices?: Partial<Record<PollutantId, number>>;
  severeThresholdPollutants?: PollutantId[];
  station: AirQualityStationSummary | null;
  pollutants: NormalizedPollutantReading[];
  nearbySupplementaryStation?: NearbyOpenAqSupplementarySummary;
  source: AirQualitySource;
  reason?: string;
}
