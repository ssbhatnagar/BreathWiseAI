import { evaluateRoutineRecommendations } from "@/backend/services/routine-rules.service";
import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type { AirQualityResponse } from "@/shared/types/api";

function makeBaseAqi(overrides: Partial<AirQualityResponse> = {}): AirQualityResponse {
  return {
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
    ...overrides,
  };
}

function makeContext(
  overrides: Partial<AssembledRoutineContext> = {}
): AssembledRoutineContext {
  return {
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "Jaipur",
      state: "Rajasthan",
    },
    airQuality: makeBaseAqi(),
    airQualityState: "FRESH",
    severityTier: "POOR",
    sensitiveGroupFlags: {
      hasChildren: false,
      hasSeniors: false,
      hasAsthma: false,
      hasCardiacOrAllergies: false,
    },
    profile: {
      skippedSteps: [],
      fieldProvenance: {},
    },
    profileCompleteness: {
      status: "partial",
      confirmedDomains: ["location"],
      missingDomains: ["household", "routine"],
      skippedSteps: [],
    },
    ...overrides,
  };
}

describe("P1-C Phase 1: Deterministic Rules Engine", () => {
  it("evaluates SEVERE_THRESHOLD_EXCEEDED with null AQI as critical severe precautions", () => {
    const items = evaluateRoutineRecommendations(
      makeContext({
        severityTier: "SEVERE",
        airQuality: makeBaseAqi({
          aqi: null,
          aqiCategory: "Severe",
          aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
          severeThresholdPollutants: ["PM2.5"],
        }),
      })
    );

    const critical = items.find((item) => item.severity === "critical");
    expect(critical).toBeDefined();
    expect(critical?.rationale).toMatch(/PM2\.5/);
  });

  it("adds stale caution tag and telemetry refresh recommendation when AQI is STALE", () => {
    const items = evaluateRoutineRecommendations(
      makeContext({
        airQualityState: "STALE",
        airQuality: makeBaseAqi({
          status: "stale",
          freshness: "STALE",
          reason: "Observation is between 2 and 3 hours old.",
        }),
      })
    );

    expect(items.some((i) => i.dedupeKey === "telemetry:stale-reading")).toBe(true);
    expect(items.some((i) => i.cautionTag === "stale_reading")).toBe(true);
  });

  it("never assumes fixed clock times, forecasts, ETAs, percentages, or medical prescriptions", () => {
    const items = evaluateRoutineRecommendations(
      makeContext({
        severityTier: "VERY_POOR",
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: true,
          hasAsthma: true,
          hasCardiacOrAllergies: true,
        },
        profile: {
          routine: {
            commuteMode: "Two-Wheeler / Scooter",
            departureWindow: "Before 8:00 AM",
            workModality: "Office",
            outdoorHabit: "Morning / Evening Exercise",
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            departureWindow: "user_confirmed",
            workModality: "user_confirmed",
            outdoorHabit: "user_confirmed",
          },
        },
      })
    );

    const joinedText = items
      .map((i) => `${i.title} ${i.guidance} ${i.rationale}`)
      .join(" ");

    expect(joinedText).not.toMatch(/before 8|after 10|10:00|8:00 AM/i);
    expect(joinedText).not.toMatch(
      /\d+%|forecast|inhaler|dosage|diagnos|prescrib|particulate mask|particulate protection|air purifier|exterior window/i
    );
  });

  it("suppresses commute mode exposure recommendations when workModality is Remote / Home", () => {
    const items = evaluateRoutineRecommendations(
      makeContext({
        profile: {
          routine: {
            workModality: "Remote / Home",
            commuteMode: "Two-Wheeler / Scooter",
          },
          skippedSteps: [],
          fieldProvenance: {
            workModality: "user_confirmed",
            commuteMode: "user_confirmed",
          },
        },
      })
    );

    expect(items.some((i) => i.ruleId.startsWith("commute-open-air"))).toBe(false);
    expect(items.some((i) => i.ruleId === "commute-remote-baseline")).toBe(true);
  });

  it("emits profile completion prompt when household or routine is missing and not skipped", () => {
    const items = evaluateRoutineRecommendations(makeContext());
    expect(items.some((i) => i.category === "profile_setup")).toBe(true);
  });

  it("never emits asthma or child sensitivity guidance when household flags are false", () => {
    const items = evaluateRoutineRecommendations(
      makeContext({
        severityTier: "POOR",
        sensitiveGroupFlags: {
          hasChildren: false,
          hasSeniors: false,
          hasAsthma: false,
          hasCardiacOrAllergies: false,
        },
      })
    );

    expect(items.some((i) => i.category === "household_precaution")).toBe(false);
  });

  it("handles SEVERE_THRESHOLD_EXCEEDED without pollutant array, missing station/dominant pollutant, favorable exercise, and household cohorts", () => {
    const severeMinimal = evaluateRoutineRecommendations(
      makeContext({
        severityTier: "SEVERE",
        airQuality: makeBaseAqi({
          aqi: null,
          aqiCategory: "Severe",
          aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
          dominantPollutant: null,
          station: null,
          severeThresholdPollutants: undefined,
        }),
      })
    );
    expect(severeMinimal.some((i) => i.rationale.includes("open-ended Severe threshold"))).toBe(true);

    const goodExerciseWithFlags = evaluateRoutineRecommendations(
      makeContext({
        severityTier: "GOOD",
        airQuality: makeBaseAqi({ aqi: 30, aqiCategory: "Good" }),
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: true,
          hasAsthma: true,
          hasCardiacOrAllergies: true,
        },
        profile: {
          routine: { outdoorHabit: "Morning / Evening Exercise" },
          skippedSteps: [],
          fieldProvenance: { outdoorHabit: "user_confirmed" },
        },
      })
    );
    expect(
      goodExerciseWithFlags.some((i) => i.ruleId === "outdoor-exercise-supported")
    ).toBe(true);
    expect(
      goodExerciseWithFlags.some((i) => i.category === "household_precaution")
    ).toBe(false);

    const moderateCohorts = evaluateRoutineRecommendations(
      makeContext({
        severityTier: "MODERATE",
        airQuality: makeBaseAqi({ aqi: 150, aqiCategory: "Moderate" }),
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: true,
          hasAsthma: false,
          hasCardiacOrAllergies: true,
        },
      })
    );
    expect(
      moderateCohorts.some((i) => i.rationale.includes("cardiac/allergy sensitivities"))
    ).toBe(true);
    expect(
      moderateCohorts.some((i) => i.rationale.includes("children, seniors"))
    ).toBe(true);
  });
});
