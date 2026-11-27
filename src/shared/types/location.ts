export interface Coordinates {
  latitude: number;
  longitude: number;
}

export const LOCATION_SOURCES = ["GPS", "MANUAL"] as const;
export type LocationSource = (typeof LOCATION_SOURCES)[number];

export const LOCATION_GRANULARITIES = ["PRECISE", "CITY"] as const;
export type LocationGranularity = (typeof LOCATION_GRANULARITIES)[number];

export const MAX_GPS_ACCURACY_METERS = 5000;

interface BaseUserLocation extends Coordinates {
  city?: string;
  state?: string;
  country?: string;
}

export interface GpsUserLocation extends BaseUserLocation {
  source: "GPS";
  granularity: "PRECISE";
  accuracyMeters: number;
}

export interface ManualUserLocation extends BaseUserLocation {
  source: "MANUAL";
  granularity: "CITY";
  accuracyMeters: null;
  city: string;
}

export type UserLocation = GpsUserLocation | ManualUserLocation;

export type ReverseGeocodeResolutionStatus =
  | "resolved"
  | "partial"
  | "unavailable"
  | "invalid_response";

export interface ReverseGeocodeMetadata {
  city?: string;
  state?: string;
  district?: string;
}

export interface ReverseGeocodeResponseData {
  resolutionStatus: ReverseGeocodeResolutionStatus;
  source: "gps";
  coordinates: Coordinates;
  metadata: ReverseGeocodeMetadata | null;
  reason?: string;
}

export interface EnrichedGpsLocationContext {
  location: GpsUserLocation;
  resolutionStatus: ReverseGeocodeResolutionStatus;
  metadata: ReverseGeocodeMetadata | null;
  reason?: string;
}

export interface CitySearchCandidate {
  eLoc: string;
  cityName: string;
  state?: string;
  district?: string;
  displayAddress?: string;
  source: "manual";
}

export type CityAutosuggestStatus =
  | "ok"
  | "empty"
  | "unavailable"
  | "invalid_response";

export interface CityAutosuggestResponseData {
  query: string;
  status: CityAutosuggestStatus;
  candidates: CitySearchCandidate[];
  reason?: string;
}

export interface ManualGeocodeRequestInput {
  cityName: string;
  eLoc?: string;
  state?: string;
  district?: string;
}

export interface ManualGeocodeResponseData {
  source: "manual";
  granularity: "city_reference_point";
  accuracy: null;
  eLoc?: string;
  city: string;
  state?: string;
  district?: string;
  country: "India";
  coordinates: Coordinates;
  location: ManualUserLocation;
  attribution: "GeoNames";
}
