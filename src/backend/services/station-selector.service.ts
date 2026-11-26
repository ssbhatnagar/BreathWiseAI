import type {
  Coordinates,
  CpcbStationSnapshot,
  StationSelectionResult,
} from "@/backend/types/air-quality";
import { ValidationError } from "@/shared/utils/errors";

const EARTH_RADIUS_KM = 6371;
const DEFAULT_MAX_DISTANCE_KM = 25;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function isValidCoordinates(coords: Coordinates): boolean {
  return (
    Number.isFinite(coords.latitude) &&
    coords.latitude >= -90 &&
    coords.latitude <= 90 &&
    Number.isFinite(coords.longitude) &&
    coords.longitude >= -180 &&
    coords.longitude <= 180
  );
}

function hasEligibleReadings(station: CpcbStationSnapshot): boolean {
  if (
    typeof station.officialAqi === "number" &&
    Number.isFinite(station.officialAqi) &&
    station.officialAqi >= 0
  ) {
    return true;
  }

  return station.pollutants.some(
    (pollutant) =>
      pollutant.status === "available" &&
      typeof pollutant.value === "number" &&
      Number.isFinite(pollutant.value) &&
      pollutant.value >= 0
  );
}

function isBetterCandidate(
  candidate: StationSelectionResult,
  currentBest: StationSelectionResult | null
): boolean {
  if (currentBest === null) {
    return true;
  }
  if (candidate.distanceKm !== currentBest.distanceKm) {
    return candidate.distanceKm < currentBest.distanceKm;
  }
  const nameOrder = candidate.station.station.localeCompare(
    currentBest.station.station
  );
  if (nameOrder !== 0) {
    return nameOrder < 0;
  }
  return candidate.station.city.localeCompare(currentBest.station.city) < 0;
}

/**
 * Computes great-circle distance in kilometres using the Haversine formula.
 */
export function calculateDistanceKm(
  origin: Coordinates,
  target: Coordinates
): number {
  if (!isValidCoordinates(origin) || !isValidCoordinates(target)) {
    throw new ValidationError(
      "Invalid latitude or longitude coordinates for distance calculation."
    );
  }

  const dLat = toRadians(target.latitude - origin.latitude);
  const dLon = toRadians(target.longitude - origin.longitude);
  const originLatRad = toRadians(origin.latitude);
  const targetLatRad = toRadians(target.latitude);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLon = Math.sin(dLon / 2);

  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(originLatRad) *
      Math.cos(targetLatRad) *
      sinHalfLon *
      sinHalfLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

/**
 * Selects the nearest eligible station within maxDistanceKm using a deterministic tie-breaker.
 */
export function selectNearestEligibleStation(
  target: Coordinates,
  stations: CpcbStationSnapshot[],
  maxDistanceKm: number = DEFAULT_MAX_DISTANCE_KM
): StationSelectionResult | null {
  if (!isValidCoordinates(target)) {
    throw new ValidationError(
      "Invalid target coordinates for station selection."
    );
  }
  if (!Number.isFinite(maxDistanceKm) || maxDistanceKm <= 0) {
    return null;
  }

  let best: StationSelectionResult | null = null;

  for (const station of stations) {
    const stationCoords: Coordinates = {
      latitude: station.latitude,
      longitude: station.longitude,
    };

    if (!isValidCoordinates(stationCoords) || !hasEligibleReadings(station)) {
      continue;
    }

    const distanceKm = calculateDistanceKm(target, stationCoords);
    if (distanceKm > maxDistanceKm) {
      continue;
    }

    const candidate: StationSelectionResult = { station, distanceKm };
    if (isBetterCandidate(candidate, best)) {
      best = candidate;
    }
  }

  return best;
}
