import { evaluateRoutineRecommendations } from "@/backend/services/routine-rules.service";
import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type { AirQualityResponse } from "@/shared/types/api";
import type { AirQualitySeverityTier } from "@/shared/types/routine";

function makeAqi(overrides: Partial<AirQualityResponse> = {}): AirQualityResponse {
  return {
    status: "fresh",
    freshness: "FRESH",
    aqi: 42,
    aqiCategory: "Good",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    dominantPollutant: "PM10",
    station: {
      name: "Bapuji Nagar, Bengaluru - KSPCB",
      city: "Bengaluru",
      state: "Karnataka",
      distanceKm: 1.8,
      latitude: 12.95,
      longitude: 77.54,
      observedAt: "2026-11-27T18:00:00.000Z",
    },
    pollutants: [],
    source: "CPCB (data.gov.in)",
    ...overrides,
  };
}

function makeCtx(
  overrides: Partial<AssembledRoutineContext> = {}
): AssembledRoutineContext {
  return {
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "Bengaluru",
      state: "Karnataka",
    },
    airQuality: makeAqi(),
    airQualityState: "FRESH",
    severityTier: "GOOD",
    sensitiveGroupFlags: {
      hasChildren: false,
      hasSeniors: false,
      hasAsthma: false,
      hasCardiacOrAllergies: false,
    },
    profile: { skippedSteps: [], fieldProvenance: {} },
    profileCompleteness: {
      status: "complete",
      confirmedDomains: ["location", "household", "routine"],
      missingDomains: [],
      skippedSteps: [],
    },
    ...overrides,
  };
}

describe("P1-C Phase 3: Full Rules Matrix & Branch Verification", () => {
  it.each<
    [
      AirQualitySeverityTier,
      number | null,
      AirQualityResponse["freshness"],
      string,
    ]
  >([
    ["GOOD", 42, "FRESH", "aqi-favorable-morning"],
    ["SATISFACTORY", 85, "FRESH", "aqi-favorable-morning"],
    ["MODERATE", 145, "FRESH", "aqi-moderate-morning"],
    ["POOR", 230, "FRESH", "aqi-poor-morning"],
    ["VERY_POOR", 340, "FRESH", "aqi-poor-morning"],
    ["SEVERE", 440, "FRESH", "aqi-severe-morning"],
    ["UNAVAILABLE", null, "UNAVAILABLE", "aqi-unavailable-morning"],
  ])(
    "maps severity tier %s (aqi=%s, freshness=%s) cleanly",
    (tier, aqi, freshness, expectedId) => {
      const items = evaluateRoutineRecommendations(
        makeCtx({
          severityTier: tier,
          airQualityState: freshness === "UNAVAILABLE" ? "UNAVAILABLE" : "FRESH",
          airQuality: makeAqi({
            aqi,
            freshness,
            status: freshness === "UNAVAILABLE" ? "unavailable" : "fresh",
            aqiStatus: freshness === "UNAVAILABLE" ? "UNAVAILABLE" : "OFFICIAL",
          }),
        })
      );
      expect(items.some((item) => item.id === expectedId)).toBe(true);
    }
  );

  it("evaluates enclosed commute, errands, gas pollutants, and skipped steps without indoor ventilation or mask advice", () => {
    const items = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "POOR",
        airQuality: makeAqi({ aqi: 245, dominantPollutant: "OZONE" }),
        profile: {
          routine: {
            commuteMode: "Private Car / Cab",
            workModality: "Office",
            outdoorHabit: "Mostly Indoors",
            departureWindow: "Flexible / Post 10:00 AM",
          },
          skippedSteps: ["household"],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
            outdoorHabit: "user_confirmed",
            departureWindow: "user_confirmed",
          },
        },
        profileCompleteness: {
          status: "partial",
          confirmedDomains: ["location", "routine"],
          missingDomains: [],
          skippedSteps: ["household"],
        },
      })
    );

    expect(items.some((i) => i.id === "commute-enclosed-high")).toBe(true);
    expect(items.some((i) => i.id === "commute-flexible-recheck")).toBe(true);
    expect(items.some((i) => i.id === "outdoor-indoor-window-note")).toBe(false);
    expect(items.some((i) => i.id === "pollutant-ozone")).toBe(true);
    expect(items.some((i) => i.id === "profile-skipped-notice")).toBe(true);

    const allText = items.map((i) => `${i.title} ${i.guidance} ${i.rationale}`).join(" ");
    expect(allText).not.toMatch(/mask|particulate protection|window|purifier/i);

    const errandItems = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "VERY_POOR",
        airQuality: makeAqi({ aqi: 340, dominantPollutant: "PM10" }),
        profile: {
          routine: {
            commuteMode: "Walking",
            workModality: "Office",
            outdoorHabit: "Errands on Foot",
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
            outdoorHabit: "user_confirmed",
          },
        },
      })
    );
    expect(errandItems.some((i) => i.id === "outdoor-errands-consolidate")).toBe(
      true
    );
    expect(errandItems.some((i) => i.id === "pollutant-pm10")).toBe(true);

    const moderateExercise = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "GOOD",
        airQuality: makeAqi({ aqi: 38 }),
        profile: {
          routine: {
            outdoorHabit: "Morning / Evening Exercise",
            commuteMode: "Cycling",
            workModality: "Office",
          },
          skippedSteps: [],
          fieldProvenance: {
            outdoorHabit: "user_confirmed",
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
          },
        },
      })
    );
    expect(
      moderateExercise.some((i) => i.id === "outdoor-exercise-supported")
    ).toBe(true);

    const moderateOpenAir = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "MODERATE",
        airQuality: makeAqi({ aqi: 155 }),
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: true,
          hasAsthma: false,
          hasCardiacOrAllergies: true,
        },
        profile: {
          routine: {
            commuteMode: "Cycling",
            workModality: "Office",
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
          },
        },
      })
    );
    expect(moderateOpenAir.some((i) => i.id === "commute-open-air-moderate")).toBe(true);
    expect(moderateOpenAir.some((i) => i.id === "household-cohort-precaution")).toBe(true);
    expect(moderateOpenAir.some((i) => i.id === "household-sensitivity-precaution")).toBe(true);

    const unavailableOpenAir = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "UNAVAILABLE",
        airQualityState: "UNAVAILABLE",
        airQuality: makeAqi({ aqi: null, freshness: "UNAVAILABLE", status: "unavailable" }),
        profile: {
          routine: { commuteMode: "Walking", workModality: "Office" },
          skippedSteps: [],
          fieldProvenance: { commuteMode: "user_confirmed", workModality: "user_confirmed" },
        },
      })
    );
    expect(unavailableOpenAir.some((i) => i.id === "commute-unavailable-check")).toBe(true);

    const noLocationAndNoSensitivityModerate = evaluateRoutineRecommendations(
      makeCtx({
        locationContext: {
          hasLocation: false,
          source: null,
          granularity: null,
          city: null,
          state: null,
        },
        airQuality: null,
        airQualityState: "MISSING_LOCATION",
        severityTier: "UNAVAILABLE",
      })
    );
    expect(noLocationAndNoSensitivityModerate.some((i) => i.ruleId === "aqi-missing-location")).toBe(true);

    const moderateNoSensitivity = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "MODERATE",
        airQuality: makeAqi({ aqi: 140, dominantPollutant: "NO2" }),
      })
    );
    expect(moderateNoSensitivity.some((i) => i.id === "pollutant-no2")).toBe(true);

    const severeWithoutPollutantList = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "SEVERE",
        airQuality: makeAqi({
          aqi: null,
          aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
          dominantPollutant: null,
          severeThresholdPollutants: undefined,
        }),
      })
    );
    expect(severeWithoutPollutantList.some((i) => i.id === "aqi-severe-morning")).toBe(true);

    const unavailableEnclosed = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "UNAVAILABLE",
        airQualityState: "UNAVAILABLE",
        airQuality: makeAqi({ aqi: null, freshness: "UNAVAILABLE", status: "unavailable" }),
        profile: {
          routine: { commuteMode: "Metro / Rail", workModality: "Office" },
          skippedSteps: [],
          fieldProvenance: { commuteMode: "user_confirmed", workModality: "user_confirmed" },
        },
      })
    );
    expect(unavailableEnclosed.some((i) => i.id === "commute-unavailable-check")).toBe(true);

    const noStationAndHighCohort = evaluateRoutineRecommendations(
      makeCtx({
        severityTier: "POOR",
        airQuality: makeAqi({ aqi: 240, station: null, dominantPollutant: null }),
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: false,
          hasAsthma: true,
          hasCardiacOrAllergies: false,
        },
      })
    );
    expect(noStationAndHighCohort.some((i) => i.id === "household-cohort-precaution")).toBe(true);
    expect(noStationAndHighCohort.some((i) => i.id === "household-sensitivity-precaution")).toBe(true);
  });
});
