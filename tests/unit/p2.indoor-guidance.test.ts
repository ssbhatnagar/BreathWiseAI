import {
  buildIndoorGuidance,
  deduplicateAndRankIndoorRecommendations,
} from "@/backend/services/indoor-guidance.service";
import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import { validateDailyRoutineRequest } from "@/shared/validators/routine.validator";
import { ValidationError } from "@/shared/utils/errors";
import type { AirQualityResponse } from "@/shared/types/api";
import type {
  AirQualitySeverityTier,
  RoutineAirQualityState,
} from "@/shared/types/routine";

function makeContext(
  overrides: Partial<AssembledRoutineContext> = {}
): AssembledRoutineContext {
  const airQuality: AirQualityResponse = {
    status: "fresh",
    freshness: "FRESH",
    aqi: 240,
    aqiCategory: "Poor",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    aqiSource: "CPCB (data.gov.in)",
    dominantPollutant: "PM2.5",
    station: {
      name: "Talkatora Garden, Delhi - DPCC",
      city: "New Delhi",
      state: "Delhi",
      distanceKm: 1.7,
      latitude: 28.62,
      longitude: 77.2,
      observedAt: "2026-11-28T14:00:00.000Z",
    },
    pollutants: [],
    source: "CPCB (data.gov.in)",
  };

  return {
    locationContext: {
      hasLocation: true,
      source: "GPS",
      granularity: "PRECISE",
      city: "New Delhi",
      state: "Delhi",
    },
    airQuality,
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

describe("P2 Home Profile Validation & Deterministic Indoor Guidance Engine", () => {
  it("validates confirmed home preferences cleanly while stripping untouched defaults and skipped home steps", () => {
    const validated = validateDailyRoutineRequest({
      profile: {
        home: {
          homeType: "Balcony / Open Terrace",
          ventilationPreference: "Sealed during smog",
          purifierStatus: "Yes, active",
          hasAirPurifier: true,
          indoorEmissions: ["Gas / Open Flame Cooking", "Incense / Dhoop"],
        },
        fieldProvenance: {
          homeType: "user_modified",
          ventilationPreference: "default_untouched",
          purifierStatus: "user_confirmed",
          hasAirPurifier: "user_confirmed",
          indoorEmissions: "user_modified",
        },
      },
    });
    expect(validated.profile.home).toEqual({
      homeType: "Balcony / Open Terrace",
      purifierStatus: "Yes, active",
      hasAirPurifier: true,
      indoorEmissions: ["Gas / Open Flame Cooking", "Incense / Dhoop"],
    });

    const skippedRes = validateDailyRoutineRequest({
      profile: {
        home: {
          purifierStatus: "Yes, active",
          hasAirPurifier: true,
        },
        skippedSteps: ["home"],
        fieldProvenance: {
          purifierStatus: "skipped",
          hasAirPurifier: "skipped",
        },
      },
    });
    expect(skippedRes.profile.home).toBeUndefined();

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          home: { homeType: "Space Station" },
          fieldProvenance: { homeType: "user_modified" },
        },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          home: { hasAirPurifier: "yes" },
          fieldProvenance: { hasAirPurifier: "user_modified" },
        },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: { home: "bad" },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          home: { indoorEmissions: "Incense / Dhoop" },
          fieldProvenance: { indoorEmissions: "user_modified" },
        },
      })
    ).toThrow(ValidationError);
  });

  it("generates hybrid general precautions for GOOD, MODERATE, POOR, SEVERE, STALE, UNAVAILABLE, and MISSING_LOCATION without indoor measurement claims", () => {
    const tiers: Array<{
      tier: AirQualitySeverityTier;
      state: RoutineAirQualityState;
      aqi: number | null;
      pattern: RegExp;
    }> = [
      { tier: "GOOD", state: "FRESH", aqi: 38, pattern: /support|comfortable/i },
      { tier: "MODERATE", state: "FRESH", aqi: 140, pattern: /moderate/i },
      { tier: "POOR", state: "FRESH", aqi: 240, pattern: /close|seal|damp/i },
      { tier: "SEVERE", state: "FRESH", aqi: 425, pattern: /seal|severe/i },
      { tier: "POOR", state: "STALE", aqi: 220, pattern: /stale|2.*3 hours/i },
      { tier: "UNAVAILABLE", state: "UNAVAILABLE", aqi: null, pattern: /without verified|avoid leaving/i },
      { tier: "UNAVAILABLE", state: "MISSING_LOCATION", aqi: null, pattern: /without verified|avoid leaving/i },
    ];

    for (const tc of tiers) {
      const ctx = makeContext({
        severityTier: tc.tier,
        airQualityState: tc.state,
        airQuality:
          tc.state === "MISSING_LOCATION"
            ? null
            : {
                ...makeContext().airQuality!,
                aqi: tc.aqi,
                freshness:
                  tc.state === "FRESH"
                    ? "FRESH"
                    : tc.state === "STALE"
                      ? "STALE"
                      : "UNAVAILABLE",
              },
      });
      const indoor = buildIndoorGuidance(ctx);
      expect(indoor.engineVersion).toBe("p2-deterministic-v1");
      expect(indoor.measurementNotice).toMatch(/no indoor air quality sensors/i);
      expect(indoor.recommendations.length).toBeGreaterThanOrEqual(1);
      expect(indoor.recommendations.length).toBeLessThanOrEqual(5);
      expect(
        indoor.recommendations.map((r) => `${r.title} ${r.guidance}`).join(" ")
      ).toMatch(tc.pattern);

      // Never claims indoor AQI is measured
      expect(JSON.stringify(indoor)).not.toMatch(/measured indoor/i);
    }
  });

  it("tailors ventilation and purifier guidance truthfully based on outdoor AQI and confirmed purifier status", () => {
    // Open windows + POOR air -> caution against open cross-ventilation
    const openPoor = buildIndoorGuidance(
      makeContext({
        severityTier: "POOR",
        profile: {
          home: {
            ventilationPreference: "Windows usually open",
            purifierStatus: "Yes, active",
            hasAirPurifier: true,
          },
          skippedSteps: [],
          fieldProvenance: {
            ventilationPreference: "user_modified",
            purifierStatus: "user_confirmed",
            hasAirPurifier: "user_confirmed",
          },
        },
      })
    );
    expect(openPoor.homeContextStatus).toBe("partial");
    expect(openPoor.recommendations.some((r) => r.category === "ventilation")).toBe(
      true
    );
    const purifierCard = openPoor.recommendations.find(
      (r) => r.category === "purifier"
    );
    expect(purifierCard?.title).toMatch(/active purifier/i);
    expect(purifierCard?.guidance).not.toMatch(/guarantee|100%/i);

    // GOOD air + Windows usually open -> supports brief natural ventilation
    const openGood = buildIndoorGuidance(
      makeContext({
        severityTier: "GOOD",
        airQuality: { ...makeContext().airQuality!, aqi: 35 },
        profile: {
          home: {
            ventilationPreference: "Windows usually open",
          },
          skippedSteps: [],
          fieldProvenance: { ventilationPreference: "user_confirmed" },
        },
      })
    );
    expect(
      openGood.recommendations.find((r) => r.category === "ventilation")?.guidance
    ).toMatch(/brief natural airflow|cross-ventilat/i);

    // Windows open + MODERATE -> cautions against wide open windows all day
    const openModerate = buildIndoorGuidance(
      makeContext({
        severityTier: "MODERATE",
        airQuality: { ...makeContext().airQuality!, aqi: 135 },
        profile: {
          home: {
            homeType: "Balcony / Open Terrace",
            ventilationPreference: "Windows usually open",
            purifierStatus: "Planning to buy",
          },
          skippedSteps: [],
          fieldProvenance: {
            homeType: "user_modified",
            ventilationPreference: "user_confirmed",
            purifierStatus: "user_modified",
          },
        },
      })
    );
    expect(
      openModerate.recommendations.find((r) => r.category === "ventilation")?.title
    ).toMatch(/Moderate outdoor AQI/i);
    expect(
      openModerate.recommendations.find((r) => r.category === "purifier")?.guidance
    ).toMatch(/planning an air purifier/i);

    // Sealed during smog + GOOD + No purifier + None of these -> brief fresh-air refresh, no purifier card, no emission card
    const sealedGood = buildIndoorGuidance(
      makeContext({
        severityTier: "GOOD",
        airQuality: { ...makeContext().airQuality!, aqi: 30 },
        profile: {
          home: {
            homeType: "Independent House",
            ventilationPreference: "Sealed during smog",
            purifierStatus: "No purifier",
            indoorEmissions: ["None of these"],
          },
          skippedSteps: [],
          fieldProvenance: {
            homeType: "user_modified",
            ventilationPreference: "user_modified",
            purifierStatus: "user_confirmed",
            indoorEmissions: "user_confirmed",
          },
        },
      })
    );
    expect(
      sealedGood.recommendations.find((r) => r.category === "ventilation")?.title
    ).toMatch(/fresh-air refresh/i);
    expect(
      sealedGood.recommendations.some((r) => r.category === "purifier")
    ).toBe(false);
    expect(
      sealedGood.recommendations.some((r) => r.category === "emission_source")
    ).toBe(false);

    // Equal priorityScore/category tie-breaking and SEVERE_THRESHOLD_EXCEEDED without home prefs
    const severeThresholdNoHome = buildIndoorGuidance(
      makeContext({
        severityTier: "SEVERE",
        airQuality: {
          ...makeContext().airQuality!,
          aqi: null,
          aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
        },
        profile: {
          home: {
            indoorEmissions: [
              "Gas / Open Flame Cooking",
              "Incense / Dhoop",
              "Nearby Traffic / Smoke",
            ],
          },
          skippedSteps: [],
          fieldProvenance: { indoorEmissions: "user_modified" },
        },
      })
    );
    expect(severeThresholdNoHome.recommendations.length).toBeLessThanOrEqual(5);
    expect(
      severeThresholdNoHome.recommendations[0]?.severity
    ).toBe("critical");

    // No purifier confirmed -> practical non-purifier alternatives without claiming a purifier is active
    const noPurifier = buildIndoorGuidance(
      makeContext({
        severityTier: "VERY_POOR",
        airQuality: { ...makeContext().airQuality!, aqi: 325 },
        profile: {
          home: {
            homeType: "Apartment / High-Rise",
            ventilationPreference: "Sealed during smog",
            purifierStatus: "No purifier",
            hasAirPurifier: false,
            indoorEmissions: ["Gas / Open Flame Cooking", "Incense / Dhoop"],
          },
          skippedSteps: [],
          fieldProvenance: {
            homeType: "user_confirmed",
            ventilationPreference: "user_confirmed",
            purifierStatus: "user_confirmed",
            hasAirPurifier: "user_confirmed",
            indoorEmissions: "user_confirmed",
          },
        },
      })
    );
    expect(noPurifier.homeContextStatus).toBe("confirmed");
    expect(
      noPurifier.recommendations.find((r) => r.category === "purifier")?.guidance
    ).toMatch(/damp|mop|seal|without an air purifier/i);
    expect(noPurifier.recommendations.length).toBeLessThanOrEqual(5);
    const dedupeKeys = noPurifier.recommendations.map((r) => r.dedupeKey);
    expect(new Set(dedupeKeys).size).toBe(dedupeKeys.length);
  });

  it("handles confirmed indoor emission sources individually and skips purifier claims when purifier is unconfirmed or home skipped", () => {
    const trafficAndIncense = buildIndoorGuidance(
      makeContext({
        profile: {
          home: {
            indoorEmissions: ["Nearby Traffic / Smoke", "Incense / Dhoop"],
          },
          skippedSteps: [],
          fieldProvenance: { indoorEmissions: "user_modified" },
        },
      })
    );
    const emissionCards = trafficAndIncense.recommendations.filter(
      (r) => r.category === "emission_source"
    );
    expect(emissionCards).toHaveLength(2);
    expect(
      trafficAndIncense.recommendations.some((r) => r.category === "purifier")
    ).toBe(false);

    const skippedHome = buildIndoorGuidance(
      makeContext({
        profile: {
          skippedSteps: ["home"],
          fieldProvenance: {},
        },
      })
    );
    expect(skippedHome.homeContextStatus).toBe("skipped");
    expect(skippedHome.confirmedHomeFields).toEqual([]);
    expect(
      skippedHome.recommendations.some((r) => r.category === "purifier")
    ).toBe(false);
    expect(
      skippedHome.recommendations.some((r) => r.category === "emission_source")
    ).toBe(false);
  });

  it("handles sensitivity-aware MODERATE air, SATISFACTORY purifier, missing city fallback, and deduplication tie-breakers", () => {
    const modSensitive = buildIndoorGuidance(
      makeContext({
        severityTier: "MODERATE",
        airQuality: {
          ...makeContext().airQuality!,
          aqi: 145,
          station: null,
        },
        locationContext: {
          hasLocation: true,
          source: "GPS",
          granularity: "PRECISE",
          city: null,
          state: null,
        },
        sensitiveGroupFlags: {
          hasChildren: true,
          hasSeniors: false,
          hasAsthma: false,
          hasCardiacOrAllergies: false,
        },
        profile: {
          home: {
            homeType: "Other / Multi-level Studio",
            purifierStatus: "Yes, active",
            indoorEmissions: [
              "Gas / Open Flame Cooking",
              "Incense / Dhoop",
              "Nearby Traffic / Smoke",
            ],
          },
          skippedSteps: [],
          fieldProvenance: {
            homeType: "user_confirmed",
            purifierStatus: "user_confirmed",
            indoorEmissions: "user_confirmed",
          },
        },
      })
    );
    expect(modSensitive.summaryHeadline).toMatch(/your area/i);
    expect(
      modSensitive.recommendations.find((r) => r.category === "general_precaution")
        ?.severity
    ).toBe("moderate");

    const sorted = deduplicateAndRankIndoorRecommendations([
      {
        id: "z-item",
        ruleId: "r1",
        category: "ventilation",
        severity: "moderate",
        priorityScore: 50,
        title: "Z",
        guidance: "Z",
        rationale: "Z",
        dedupeKey: "k-z",
      },
      {
        id: "a-item",
        ruleId: "r2",
        category: "ventilation",
        severity: "moderate",
        priorityScore: 50,
        title: "A",
        guidance: "A",
        rationale: "A",
        dedupeKey: "k-a",
      },
      {
        id: "cat-first",
        ruleId: "r3",
        category: "general_precaution",
        severity: "moderate",
        priorityScore: 50,
        title: "Cat",
        guidance: "Cat",
        rationale: "Cat",
        dedupeKey: "k-cat",
      },
      {
        id: "sev-high",
        ruleId: "r4",
        category: "emission_source",
        severity: "high",
        priorityScore: 50,
        title: "High",
        guidance: "High",
        rationale: "High",
        dedupeKey: "k-dup",
      },
      {
        id: "sev-info",
        ruleId: "r5",
        category: "emission_source",
        severity: "info",
        priorityScore: 50,
        title: "Info",
        guidance: "Info",
        rationale: "Info",
        dedupeKey: "k-dup",
      },
    ]);
    expect(sorted.map((x) => x.id)).toEqual([
      "sev-high",
      "cat-first",
      "a-item",
      "z-item",
    ]);
  });
});
