import type {
  AirQualityResponse,
  AirQualitySource,
  AirQualityStationSummary,
  AqiMethod,
  AqiStatus,
  FreshnessStatus,
  MeasurementStatus,
  NearbyOpenAqSupplementarySummary,
  NormalizedPollutantReading,
  PollutantId,
  PollutantValueSemantic,
  SupplementaryPollutantConcentration,
} from "@/shared/types/api";
import type { Coordinates } from "@/shared/types/location";

export type {
  AirQualityResponse,
  AirQualitySource,
  AirQualityStationSummary,
  AqiMethod,
  AqiStatus,
  Coordinates,
  FreshnessStatus,
  MeasurementStatus,
  NearbyOpenAqSupplementarySummary,
  NormalizedPollutantReading,
  PollutantId,
  PollutantValueSemantic,
  SupplementaryPollutantConcentration,
};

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

export interface FreshnessEvaluation {
  status: FreshnessStatus;
  ageHours: number | null;
  observedAtIso: string | null;
  reason?: string;
}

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
  bypassCache?: boolean;
}

export interface OpenAqPollutantObservation {
  pollutantId: PollutantId;
  sensorId: number;
  value: number;
  unit: string;
  observedAtIso: string;
  averagingPeriodHours: number | null;
  hourlyCoverageCount: number | null;
  isCalculationEligibleUnit: boolean;
}

export interface OpenAqStationSnapshot {
  locationId: number;
  station: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  observedAtIso: string;
  isVerifiedGovernment: boolean;
  pollutants: OpenAqPollutantObservation[];
}

export interface OpenAqFetchResult {
  status: "ok" | "unconfigured" | "error";
  stations: OpenAqStationSnapshot[];
  reason?: string;
}

export interface OpenAqProviderPort {
  fetchOpenAqObservations: (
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
  ) => Promise<OpenAqFetchResult>;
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
  openAqProvider?: OpenAqProviderPort;
}
