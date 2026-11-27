import {
  LOCATION_GRANULARITIES,
  LOCATION_SOURCES,
  MAX_GPS_ACCURACY_METERS,
  type UserLocation,
} from "@/backend/types/location";
import { validateUserLocation } from "@/backend/validators/location.validator";
import {
  LOCATION_GRANULARITIES as SHARED_LOCATION_GRANULARITIES,
  LOCATION_SOURCES as SHARED_LOCATION_SOURCES,
  MAX_GPS_ACCURACY_METERS as SHARED_MAX_GPS_ACCURACY_METERS,
} from "@/shared/types/location";
import { validateUserLocation as sharedValidateUserLocation } from "@/shared/validators/location.validator";
import { ValidationError } from "@/shared/utils/errors";

describe("P1-B B1: Location Domain Contract & Validation", () => {
  const validGpsBase = {
    source: "GPS",
    granularity: "PRECISE",
    latitude: 28.6139,
    longitude: 77.209,
    accuracyMeters: 25,
  } as const;

  const validManualBase = {
    source: "MANUAL",
    granularity: "CITY",
    latitude: 28.6139,
    longitude: 77.209,
    accuracyMeters: null,
    city: "New Delhi",
    state: "Delhi",
    country: "India",
  } as const;

  describe("Group A — Valid location", () => {
    it("1. accepts a valid GPS location with optional metadata", () => {
      const result: UserLocation = validateUserLocation({
        ...validGpsBase,
        city: "  New Delhi ",
        state: " Delhi ",
        country: " India ",
      });

      expect(result).toEqual({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 25,
        city: "New Delhi",
        state: "Delhi",
        country: "India",
      });
    });

    it("2. accepts a valid manual city location", () => {
      const result = validateUserLocation({
        ...validManualBase,
        city: "  Mumbai  ",
        state: " Maharashtra ",
        country: " India ",
      });

      expect(result).toEqual({
        source: "MANUAL",
        granularity: "CITY",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: null,
        city: "Mumbai",
        state: "Maharashtra",
        country: "India",
      });
    });

    it("3. accepts a GPS location without city, state, or country metadata without altering GPS coordinates", () => {
      const result = validateUserLocation({ ...validGpsBase });

      expect(result).toEqual({
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 25,
      });
      expect(result.city).toBeUndefined();
      expect(result.state).toBeUndefined();
      expect(result.country).toBeUndefined();
    });

    it("4. accepts a manual location with null accuracy", () => {
      const result = validateUserLocation({
        source: "MANUAL",
        granularity: "CITY",
        latitude: 19.076,
        longitude: 72.8777,
        accuracyMeters: null,
        city: "Mumbai",
      });

      expect(result).toEqual({
        source: "MANUAL",
        granularity: "CITY",
        latitude: 19.076,
        longitude: 72.8777,
        accuracyMeters: null,
        city: "Mumbai",
      });
    });
  });

  describe("Group B — Coordinate validation", () => {
    it("5. rejects out-of-range latitude and accepts exact -90/+90 bounds", () => {
      expect(
        validateUserLocation({ ...validGpsBase, latitude: -90 }).latitude
      ).toBe(-90);
      expect(
        validateUserLocation({ ...validGpsBase, latitude: 90 }).latitude
      ).toBe(90);

      for (const badLat of [-90.0001, 90.0001, -91, 91]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, latitude: badLat })
        ).toThrow(ValidationError);
      }
    });

    it("6. rejects out-of-range longitude and accepts exact -180/+180 bounds", () => {
      expect(
        validateUserLocation({ ...validGpsBase, longitude: -180 }).longitude
      ).toBe(-180);
      expect(
        validateUserLocation({ ...validGpsBase, longitude: 180 }).longitude
      ).toBe(180);

      for (const badLng of [-180.0001, 180.0001, -181, 181]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, longitude: badLng })
        ).toThrow(ValidationError);
      }
    });

    it("7. rejects missing latitude or longitude", () => {
      const { latitude: _lat, ...withoutLat } = validGpsBase;
      const { longitude: _lng, ...withoutLng } = validGpsBase;
      void _lat;
      void _lng;

      expect(() => validateUserLocation(withoutLat)).toThrow(ValidationError);
      expect(() => validateUserLocation(withoutLng)).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validGpsBase, latitude: null })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validGpsBase, longitude: undefined })
      ).toThrow(ValidationError);
    });

    it("8. rejects non-numeric coordinates", () => {
      for (const nonNumeric of ["28.6139", "", true, {}, []]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, latitude: nonNumeric })
        ).toThrow(ValidationError);
        expect(() =>
          validateUserLocation({ ...validGpsBase, longitude: nonNumeric })
        ).toThrow(ValidationError);
      }
    });

    it("9. rejects NaN coordinates", () => {
      expect(() =>
        validateUserLocation({ ...validGpsBase, latitude: Number.NaN })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validGpsBase, longitude: Number.NaN })
      ).toThrow(ValidationError);
    });

    it("10. rejects infinite coordinates", () => {
      for (const infinite of [Infinity, -Infinity]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, latitude: infinite })
        ).toThrow(ValidationError);
        expect(() =>
          validateUserLocation({ ...validGpsBase, longitude: infinite })
        ).toThrow(ValidationError);
      }
    });
  });

  describe("Group C — GPS accuracy", () => {
    it("11. rejects missing GPS accuracy", () => {
      const { accuracyMeters: _acc, ...withoutAcc } = validGpsBase;
      void _acc;

      expect(() => validateUserLocation(withoutAcc)).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validGpsBase, accuracyMeters: null })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validGpsBase, accuracyMeters: undefined })
      ).toThrow(ValidationError);
    });

    it("12. rejects zero, negative, non-finite, or non-numeric GPS accuracy", () => {
      for (const badAccuracy of [0, -0, -1, -100, Number.NaN, Infinity, -Infinity, "100"]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, accuracyMeters: badAccuracy })
        ).toThrow(ValidationError);
      }
    });

    it("13. accepts GPS accuracy of exactly 5,000 metres", () => {
      expect(MAX_GPS_ACCURACY_METERS).toBe(5000);
      const result = validateUserLocation({
        ...validGpsBase,
        accuracyMeters: 5000,
      });

      expect(result.accuracyMeters).toBe(5000);
    });

    it("14. rejects GPS accuracy above 5,000 metres (including 5,001 metres)", () => {
      for (const tooHigh of [5000.01, 5001, 10000]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, accuracyMeters: tooHigh })
        ).toThrow(ValidationError);
      }
    });
  });

  describe("Group D — Contract validation", () => {
    it("15. rejects invalid location source", () => {
      for (const badSource of ["IP", "gps", "manual", "", null, undefined, 123]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, source: badSource })
        ).toThrow(ValidationError);
      }
    });

    it("16. rejects invalid location granularity", () => {
      for (const badGranularity of [
        "STREET",
        "precise",
        "city",
        "",
        null,
        undefined,
        42,
      ]) {
        expect(() =>
          validateUserLocation({ ...validGpsBase, granularity: badGranularity })
        ).toThrow(ValidationError);
      }
    });

    it("17. rejects manual accuracy when zero instead of silently converting to null", () => {
      expect(() =>
        validateUserLocation({ ...validManualBase, accuracyMeters: 0 })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validManualBase, accuracyMeters: 15 })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validManualBase, accuracyMeters: undefined })
      ).toThrow(ValidationError);
    });

    it("18. rejects invalid GPS/manual combinations, missing/blank manual city, and invalid optional metadata or top-level inputs", () => {
      // Mismatched source / granularity pairs
      expect(() =>
        validateUserLocation({ ...validGpsBase, granularity: "CITY" })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validManualBase, granularity: "PRECISE" })
      ).toThrow(ValidationError);

      // Missing, blank, or non-string city for MANUAL
      const { city: _city, ...manualWithoutCity } = validManualBase;
      void _city;
      expect(() => validateUserLocation(manualWithoutCity)).toThrow(ValidationError);
      for (const badCity of ["", "   ", null, 123]) {
        expect(() =>
          validateUserLocation({ ...validManualBase, city: badCity })
        ).toThrow(ValidationError);
      }

      // Invalid optional metadata on GPS / MANUAL
      expect(() =>
        validateUserLocation({ ...validGpsBase, city: "   " })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validGpsBase, state: 123 })
      ).toThrow(ValidationError);
      expect(() =>
        validateUserLocation({ ...validManualBase, country: "" })
      ).toThrow(ValidationError);

      // Non-object top-level inputs
      for (const badRoot of [null, undefined, "location", 42, []]) {
        expect(() => validateUserLocation(badRoot)).toThrow(ValidationError);
      }
    });
  });

  describe("Shared layer migration & backend re-export parity", () => {
    it("exports identical location constants, types, and validator through @/shared and @/backend", () => {
      expect(LOCATION_SOURCES).toBe(SHARED_LOCATION_SOURCES);
      expect(LOCATION_GRANULARITIES).toBe(SHARED_LOCATION_GRANULARITIES);
      expect(MAX_GPS_ACCURACY_METERS).toBe(SHARED_MAX_GPS_ACCURACY_METERS);
      expect(validateUserLocation).toBe(sharedValidateUserLocation);

      const gps = sharedValidateUserLocation({ ...validGpsBase });
      expect(gps.source).toBe("GPS");
      expect(() =>
        sharedValidateUserLocation({ ...validGpsBase, accuracyMeters: 5001 })
      ).toThrow(ValidationError);
    });
  });
});
