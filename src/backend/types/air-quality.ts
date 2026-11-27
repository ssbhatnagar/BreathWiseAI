import type {
  AirQualityResponse,
  AirQualityStationSummary,
  AqiMethod,
  AqiStatus,
  FreshnessStatus,
  MeasurementStatus,
  NormalizedPollutantReading,
  PollutantId,
  PollutantValueSemantic,
} from "@/shared/types/api";
import type { Coordinates } from "@/shared/types/location";

export type {
  AirQualityResponse,
  AirQualityStationSummary,
  AqiMethod,
  AqiStatus,
  Coordinates,
  FreshnessStatus,
  MeasurementStatus,
  NormalizedPollutantReading,
  PollutantId,
  PollutantValueSemantic,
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
