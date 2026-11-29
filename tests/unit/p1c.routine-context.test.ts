import * as airQualityService from "@/backend/services/air-quality.service";
import { assembleRoutineContext } from "@/backend/services/routine-context.service";
import type { AirQualityResponse } from "@/shared/types/api";
import type { ManualUserLocation, GpsUserLocation } from "@/shared/types/location";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(),
  };
});

const GPS_DELHI: GpsUserLocation = {
  source: "GPS",
  granularity: "PRECISE",
  latitude: 28.6139,
  longitude: 77.209,
  accuracyMeters: 18,
  city: "New Delhi",
  state: "Delhi",
};

const MANUAL_JAIPUR: ManualUserLocation = {
  source: "MANUAL",
  granularity: "CITY",
  latitude: 26.9124,
  longitude: 75.7873,
  accuracyMeters: null,
  city: "Jaipur",
  state: "Rajasthan",
  country: "India",
};

const SAMPLE_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 245,
  aqiCategory: "Poor",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  dominantPollutant: "PM2.5",
  station: {
    name: "Mandir Marg, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 2.1,
    latitude: 28.6364,
    longitude: 77.201,
    observedAt: "2026-11-27T18:00:00.000Z",
  },
  pollutants: [],
  source: "CPCB (data.gov.in)",
};

describe("P1-C Phase 1: Routine Context Assembler", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("calls getAirQualityContext with projected confirmed SensitiveGroupFlags and never exposes raw GPS coordinates", async () => {
    jest
      .mocked(airQualityService.getAirQualityContext)
      .mockResolvedValueOnce(SAMPLE_AQI);

    const ctx = await assembleRoutineContext({
      location: GPS_DELHI,
      profile: {
        household: {
          childrenCount: 1,
          seniorsCount: 0,
          adultsCount: 2,
          sensitivities: ["Asthma / Sensitive Airways"],
        },
        routine: {
          commuteMode: "Metro / Rail",
        },
        fieldProvenance: {
          childrenCount: "user_confirmed",
          seniorsCount: "default_untouched",
          adultsCount: "default_untouched",
          sensitivities: "user_modified",
          commuteMode: "user_confirmed",
        },
      },
    });

    expect(airQualityService.getAirQualityContext).toHaveBeenCalledWith(
      expect.objectContaining({
        latitude: 28.6139,
        longitude: 77.209,
        city: "New Delhi",
        state: "Delhi",
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: false,
          hasAsthma: true,
          hasCardiacOrAllergies: false,
        },
      })
    );
    expect(ctx.severityTier).toBe("POOR");
    expect(ctx.airQualityState).toBe("FRESH");
    expect(ctx.locationContext).toEqual({
      hasLocation: true,
      source: "GPS",
      granularity: "PRECISE",
      city: "New Delhi",
      state: "Delhi",
    });
    expect(JSON.stringify(ctx.locationContext)).not.toContain("28.6139");
  });

  it("handles missing location cleanly without invoking CPCB and computes minimal profile completeness", async () => {
    const ctx = await assembleRoutineContext({});

    expect(airQualityService.getAirQualityContext).not.toHaveBeenCalled();
    expect(ctx.airQualityState).toBe("MISSING_LOCATION");
    expect(ctx.severityTier).toBe("UNAVAILABLE");
    expect(ctx.profileCompleteness).toEqual({
      status: "minimal",
      confirmedDomains: [],
      missingDomains: ["location", "household", "home", "routine"],
      skippedSteps: [],
    });
  });

  it("prioritizes SEVERE_THRESHOLD_EXCEEDED even when numeric AQI is null", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...SAMPLE_AQI,
      aqi: null,
      aqiCategory: "Severe",
      aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
      aqiMethod: null,
      severeThresholdPollutants: ["PM2.5"],
      reason: "PM2.5 exceeds open-ended CPCB Severe threshold.",
    });

    const ctx = await assembleRoutineContext({
      location: MANUAL_JAIPUR,
      profile: {},
    });

    expect(ctx.severityTier).toBe("SEVERE");
    expect(ctx.airQualityState).toBe("FRESH");
  });

  it("resolves severity tiers from numeric AQI rather than fragile aqiCategory text matching", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...SAMPLE_AQI,
      aqi: 155,
      aqiCategory: "Moderately Polluted",
      aqiStatus: "CALCULATED",
    });

    const ctx = await assembleRoutineContext({
      location: MANUAL_JAIPUR,
      profile: {},
    });

    expect(ctx.severityTier).toBe("MODERATE");
  });

  it("does not set asthma or sensitivity flags when Prefer not to say is selected or household is skipped", async () => {
    jest
      .mocked(airQualityService.getAirQualityContext)
      .mockResolvedValueOnce(SAMPLE_AQI);

    const ctx = await assembleRoutineContext({
      location: MANUAL_JAIPUR,
      profile: {
        household: {
          childrenCount: 0,
          seniorsCount: 0,
          adultsCount: 1,
          sensitivities: ["Prefer not to say"],
        },
        fieldProvenance: {
          childrenCount: "default_untouched",
          seniorsCount: "default_untouched",
          adultsCount: "user_confirmed",
          sensitivities: "user_confirmed",
        },
      },
    });

    expect(ctx.sensitiveGroupFlags).toEqual({
      hasChildren: false,
      hasSeniors: false,
      hasAsthma: false,
      hasCardiacOrAllergies: false,
    });
  });

  it("maps GOOD, SATISFACTORY, VERY_POOR, >400 SEVERE, STALE, and UNAVAILABLE states cleanly and falls back to station city", async () => {
    const cases = [
      { aqi: 30, freshness: "FRESH" as const, expectedTier: "GOOD", expectedState: "FRESH" },
      { aqi: 80, freshness: "FRESH" as const, expectedTier: "SATISFACTORY", expectedState: "FRESH" },
      { aqi: 320, freshness: "FRESH" as const, expectedTier: "VERY_POOR", expectedState: "FRESH" },
      { aqi: 420, freshness: "STALE" as const, expectedTier: "SEVERE", expectedState: "STALE" },
      { aqi: null, freshness: "FRESH" as const, expectedTier: "UNAVAILABLE", expectedState: "UNAVAILABLE" },
      { aqi: 120, freshness: "UNAVAILABLE" as const, expectedTier: "UNAVAILABLE", expectedState: "UNAVAILABLE" },
    ];

    for (const c of cases) {
      jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
        ...SAMPLE_AQI,
        aqi: c.aqi,
        freshness: c.freshness,
        status:
          c.freshness === "FRESH"
            ? "fresh"
            : c.freshness === "STALE"
              ? "stale"
              : "unavailable",
        aqiStatus: c.aqi === null ? "UNAVAILABLE" : "OFFICIAL",
      });

      const ctx = await assembleRoutineContext({
        location: {
          source: "GPS",
          granularity: "PRECISE",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: 25,
        },
        profile: {
          skippedSteps: [],
          fieldProvenance: {},
        },
      });
      expect(ctx.severityTier).toBe(c.expectedTier);
      expect(ctx.airQualityState).toBe(c.expectedState);
      expect(ctx.locationContext.city).toBe("Delhi");
      expect(ctx.locationContext.state).toBe("Delhi");
    }

    // Household without sensitivities array and custom provider option passthrough
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce(SAMPLE_AQI);
    const fakeProvider = { fetchCpcbObservations: jest.fn() };
    const countOnlyCtx = await assembleRoutineContext(
      {
        location: MANUAL_JAIPUR,
        profile: {
          household: { childrenCount: 1 },
          fieldProvenance: { childrenCount: "user_modified" },
        },
      },
      { provider: fakeProvider }
    );
    expect(countOnlyCtx.sensitiveGroupFlags.hasChildren).toBe(true);
    expect(countOnlyCtx.sensitiveGroupFlags.hasAsthma).toBe(false);
    expect(airQualityService.getAirQualityContext).toHaveBeenCalledWith(
      expect.objectContaining({ provider: fakeProvider })
    );
  });
});
