import {
  calculateDistanceKm,
  selectNearestEligibleStation,
} from "@/backend/services/station-selector.service";
import { ValidationError } from "@/shared/utils/errors";
import { createSyntheticStationSnapshot } from "../fixtures/cpcb.fixtures";

describe("P1-A Section B: Station Selection", () => {
  const userLocation = { latitude: 28.6139, longitude: 77.209 }; // New Delhi center

  it("B01: selects the nearest eligible station when multiple stations exist", () => {
    const farStation = createSyntheticStationSnapshot({
      station: "Far Station",
      latitude: 28.7041,
      longitude: 77.1025, // ~14.4 km
    });
    const nearStation = createSyntheticStationSnapshot({
      station: "Near Station",
      latitude: 28.6364,
      longitude: 77.201, // ~2.6 km
    });

    const selected = selectNearestEligibleStation(userLocation, [
      farStation,
      nearStation,
    ]);

    expect(selected).not.toBeNull();
    expect(selected?.station.station).toBe("Near Station");
    expect(selected?.distanceKm).toBeLessThan(5);
  });

  it("B02: accepts a station located exactly 25 km away", () => {
    // ~25.000 km north of 28.6139, 77.2090 (1 deg lat ≈ 111.195 km -> +0.22483 deg)
    const boundaryStation = createSyntheticStationSnapshot({
      station: "Boundary 25km Station",
      latitude: 28.83873,
      longitude: 77.209,
    });

    const selected = selectNearestEligibleStation(
      userLocation,
      [boundaryStation],
      25
    );

    expect(selected).not.toBeNull();
    expect(selected?.station.station).toBe("Boundary 25km Station");
    expect(selected?.distanceKm).toBeCloseTo(25, 1);
  });

  it("B03: rejects a station beyond 25 km", () => {
    const distantStation = createSyntheticStationSnapshot({
      station: "Distant 26km Station",
      latitude: 28.848,
      longitude: 77.209, // ~26 km
    });

    const selected = selectNearestEligibleStation(
      userLocation,
      [distantStation],
      25
    );
    expect(selected).toBeNull();
  });

  it("B04: returns null/unavailable when no station lies within 25 km", () => {
    const mumbaiStation = createSyntheticStationSnapshot({
      station: "Mumbai Station",
      latitude: 19.076,
      longitude: 72.8777,
    });

    expect(selectNearestEligibleStation(userLocation, [mumbaiStation])).toBeNull();
  });

  it("B05: excludes stations with invalid coordinates", () => {
    const invalidCoordStation = createSyntheticStationSnapshot({
      station: "Invalid Coords",
      latitude: Number.NaN,
      longitude: 77.2,
    });
    const outOfRangeStation = createSyntheticStationSnapshot({
      station: "Out of Range Coords",
      latitude: 120,
      longitude: 77.2,
    });
    const validStation = createSyntheticStationSnapshot({
      station: "Valid Fallback",
      latitude: 28.64,
      longitude: 77.21,
    });

    const selected = selectNearestEligibleStation(userLocation, [
      invalidCoordStation,
      outOfRangeStation,
      validStation,
    ]);
    expect(selected?.station.station).toBe("Valid Fallback");
  });

  it("B06: skips nearest station when all of its pollutant readings are invalid/unavailable and selects next eligible station", () => {
    const emptyNearest = createSyntheticStationSnapshot({
      station: "Broken Nearest Station",
      latitude: 28.614,
      longitude: 77.2091,
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: null,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "unavailable",
        },
      ],
    });
    const healthyNext = createSyntheticStationSnapshot({
      station: "Healthy Next Station",
      latitude: 28.65,
      longitude: 77.22,
    });

    const selected = selectNearestEligibleStation(userLocation, [
      emptyNearest,
      healthyNext,
    ]);
    expect(selected?.station.station).toBe("Healthy Next Station");
  });

  it("B07: uses a deterministic tie-breaker for equal-distance stations", () => {
    const stationB = createSyntheticStationSnapshot({
      station: "Beta Station",
      latitude: 28.62,
      longitude: 77.209,
    });
    const stationA = createSyntheticStationSnapshot({
      station: "Alpha Station",
      latitude: 28.62,
      longitude: 77.209,
    });

    const firstRun = selectNearestEligibleStation(userLocation, [
      stationB,
      stationA,
    ]);
    const secondRun = selectNearestEligibleStation(userLocation, [
      stationA,
      stationB,
    ]);

    expect(firstRun?.station.station).toBe("Alpha Station");
    expect(secondRun?.station.station).toBe("Alpha Station");
  });

  it("B08: returns null when station list is empty or no valid stations exist", () => {
    expect(selectNearestEligibleStation(userLocation, [])).toBeNull();
  });
});

describe("calculateDistanceKm & boundary validation", () => {
  const userLocation = { latitude: 28.6139, longitude: 77.209 };

  it("computes zero distance for identical coordinates and accurate positive km for distinct points", () => {
    expect(calculateDistanceKm(userLocation, userLocation)).toBe(0);
    const km = calculateDistanceKm(userLocation, {
      latitude: 28.6364,
      longitude: 77.201,
    });
    expect(km).toBeGreaterThan(2);
    expect(km).toBeLessThan(3);
  });

  it("throws ValidationError when coordinates are non-finite or out of range", () => {
    expect(() =>
      calculateDistanceKm(
        { latitude: Number.NaN, longitude: 77.2 },
        userLocation
      )
    ).toThrow(ValidationError);
    expect(() =>
      calculateDistanceKm(userLocation, { latitude: 91, longitude: 77.2 })
    ).toThrow(ValidationError);
    expect(() =>
      selectNearestEligibleStation(
        { latitude: 28.6, longitude: 181 },
        []
      )
    ).toThrow(ValidationError);
  });

  it("treats a station with valid officialAqi as eligible even when pollutants array is empty and rejects non-positive radius", () => {
    const officialOnlyStation = createSyntheticStationSnapshot({
      station: "Official AQI Only",
      latitude: 28.62,
      longitude: 77.21,
      officialAqi: 180,
      pollutants: [],
    });

    const selected = selectNearestEligibleStation(userLocation, [
      officialOnlyStation,
    ]);
    expect(selected?.station.station).toBe("Official AQI Only");
    expect(
      selectNearestEligibleStation(userLocation, [officialOnlyStation], 0)
    ).toBeNull();
  });

  it("validates exact 25 km boundary within IEEE-754 tolerance (just inside accepted, exact 25 km accepted, just outside rejected)", () => {
    const earthRadiusKm = 6371;
    const latForKm = (km: number) =>
      userLocation.latitude + (km / earthRadiusKm) * (180 / Math.PI);

    const justInside = createSyntheticStationSnapshot({
      station: "Just Inside 25km",
      latitude: latForKm(24.999),
      longitude: userLocation.longitude,
    });
    const exactBoundary = createSyntheticStationSnapshot({
      station: "Exact 25km Boundary",
      latitude: latForKm(25),
      longitude: userLocation.longitude,
    });
    const justOutside = createSyntheticStationSnapshot({
      station: "Just Outside 25km",
      latitude: latForKm(25.001),
      longitude: userLocation.longitude,
    });

    const insideDist = calculateDistanceKm(userLocation, justInside);
    const exactDist = calculateDistanceKm(userLocation, exactBoundary);
    const outsideDist = calculateDistanceKm(userLocation, justOutside);

    expect(insideDist).toBeGreaterThan(24.998);
    expect(insideDist).toBeLessThan(25);
    expect(Math.abs(exactDist - 25)).toBeLessThan(1e-12);
    expect(outsideDist).toBeGreaterThan(25);
    expect(outsideDist).toBeLessThan(25.002);

    const selectedInside = selectNearestEligibleStation(
      userLocation,
      [justInside],
      25
    );
    expect(selectedInside?.station.station).toBe("Just Inside 25km");

    const selectedExact = selectNearestEligibleStation(
      userLocation,
      [exactBoundary],
      25
    );
    expect(selectedExact?.station.station).toBe("Exact 25km Boundary");
    expect(Math.abs((selectedExact?.distanceKm ?? 0) - 25)).toBeLessThan(1e-12);

    expect(
      selectNearestEligibleStation(userLocation, [justOutside], 25)
    ).toBeNull();
  });
});
