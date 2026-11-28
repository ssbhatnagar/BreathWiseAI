import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import {
  INDIA_TRANSPORT_EMISSION_FACTORS,
  SUSTAINABILITY_ESTIMATE_DISCLAIMER,
  WRI_INDIA_ROAD_FACTORS_URL,
  buildSustainabilityGuidance,
  calculateTransportImpactEstimate,
  convertGramsPerKmToKgPerKm,
  convertKgToGrams,
  deduplicateAndRankSustainabilityRecommendations,
  divideVehicleFactorByOccupants,
} from "@/backend/services/sustainability.service";
import type { AirQualityResponse } from "@/shared/types/api";
import type {
  AirQualitySeverityTier,
  RoutineAirQualityState,
  SustainabilityRecommendation,
} from "@/shared/types/routine";
import { ValidationError } from "@/shared/utils/errors";
import { validateDailyRoutineRequest } from "@/shared/validators/routine.validator";

function makeAqi(aqi: number, city = "New Delhi"): AirQualityResponse {
  return {
    status: "fresh",
    freshness: "FRESH",
    aqi,
    aqiCategory: aqi > 400 ? "Severe" : aqi > 200 ? "Poor" : "Good",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    aqiSource: "CPCB (data.gov.in)",
    dominantPollutant: "PM2.5",
    station: {
      name: "Talkatora Garden, Delhi - DPCC",
      city,
      state: "Delhi",
      distanceKm: 1.8,
      latitude: 28.62,
      longitude: 77.2,
      observedAt: "2026-11-28T10:00:00.000Z",
    },
    pollutants: [],
    source: "CPCB (data.gov.in)",
  };
}

function makeContext(
  overrides: Partial<AssembledRoutineContext> = {}
): AssembledRoutineContext {
  return {
    locationContext: {
      hasLocation: true,
      source: "GPS",
      granularity: "PRECISE",
      city: "New Delhi",
      state: "Delhi",
    },
    airQuality: makeAqi(265),
    airQualityState: "FRESH" as RoutineAirQualityState,
    severityTier: "POOR" as AirQualitySeverityTier,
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
      confirmedDomains: ["location", "routine"],
      missingDomains: ["household"],
      skippedSteps: [],
    },
    ...overrides,
  };
}

describe("P3 Unit: Audited Sustainability Engine & Verified Emission Factors", () => {
  it("converts emission units accurately and enforces exact verified WRI 2015 factors, units, boundaries, and URLs", () => {
    expect(convertGramsPerKmToKgPerKm(140)).toBe(0.14);
    expect(convertGramsPerKmToKgPerKm(15.161)).toBe(0.0152);
    expect(convertKgToGrams(2.5)).toBe(2500);

    const car = INDIA_TRANSPORT_EMISSION_FACTORS["Private Car / Cab"];
    const bus = INDIA_TRANSPORT_EMISSION_FACTORS["Public Bus / Transit"];
    const walking = INDIA_TRANSPORT_EMISSION_FACTORS.Walking;
    const cycling = INDIA_TRANSPORT_EMISSION_FACTORS.Cycling;

    expect(car?.factorKgCo2PerKm).toBe(0.14);
    expect(car?.unit).toBe("kg CO2 / vehicle-km");
    expect(car?.boundary).toBe("operational_ttw");
    expect(car?.sourceUrl).toBe(WRI_INDIA_ROAD_FACTORS_URL);
    expect(car?.pageOrTable).toMatch(/Table 5\.3\.1 Row 5/i);

    expect(bus?.factorKgCo2PerKm).toBe(0.015161);
    expect(bus?.unit).toBe("kg CO2 / pax-km");
    expect(bus?.boundary).toBe("operational_ttw");
    expect(bus?.sourceUrl).toBe(WRI_INDIA_ROAD_FACTORS_URL);
    expect(bus?.pageOrTable).toMatch(/Sections 5\.4/i);

    // Unsubstantiated / boundary-mismatched factors removed from numeric calculations
    expect(INDIA_TRANSPORT_EMISSION_FACTORS["Two-Wheeler / Scooter"]).toBeUndefined();
    expect(INDIA_TRANSPORT_EMISSION_FACTORS["Metro / Rail"]).toBeUndefined();

    // Active travel documents operational-only scope explicitly
    expect(walking?.factorKgCo2PerKm).toBe(0);
    expect(walking?.boundary).toBe("operational_active_travel");
    expect(walking?.notes).toMatch(/excludes.*lifecycle/i);
    expect(cycling?.boundary).toBe("operational_active_travel");
    expect(cycling?.notes).toMatch(/excludes.*lifecycle/i);
  });

  it("permits occupancy division only on vehicle-km factors and throws on already per-passenger factors", () => {
    const car = INDIA_TRANSPORT_EMISSION_FACTORS["Private Car / Cab"]!;
    const bus = INDIA_TRANSPORT_EMISSION_FACTORS["Public Bus / Transit"]!;

    expect(divideVehicleFactorByOccupants(car, 1)).toBe(0.14);
    expect(divideVehicleFactorByOccupants(car, 2)).toBe(0.07);
    expect(divideVehicleFactorByOccupants(car, 4)).toBe(0.035);

    expect(() => divideVehicleFactorByOccupants(bus, 2)).toThrow(
      /only vehicle-km factors may be divided/i
    );
    expect(() => divideVehicleFactorByOccupants(car, 0)).toThrow(
      /positive integer/i
    );
  });

  it("generates all five sustainability categories and calculates exact operational CO2 bus/carpool/avoidance estimates", () => {
    const result = buildSustainabilityGuidance(
      makeContext({
        severityTier: "GOOD",
        airQuality: makeAqi(42),
        profile: {
          routine: {
            commuteMode: "Private Car / Cab",
            workModality: "Office",
            outdoorHabit: "Errands on Foot",
          },
          home: {
            homeType: "Apartment / High-Rise",
            ventilationPreference: "Windows usually open",
            purifierStatus: "No purifier",
            indoorEmissions: ["None of these"],
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
            outdoorHabit: "user_confirmed",
            homeType: "user_confirmed",
            ventilationPreference: "user_confirmed",
            purifierStatus: "user_confirmed",
            indoorEmissions: "user_confirmed",
          },
        },
        sustainabilityInput: {
          commuteDistanceKm: 10,
          isRoundTrip: true,
          carpoolOccupants: 2,
        },
      })
    );

    expect(result.engineVersion).toBe("p3-deterministic-v1");
    expect(result.estimateDisclaimer).toBe(SUSTAINABILITY_ESTIMATE_DISCLAIMER);
    expect(result.contextStatus).toBe("confirmed");

    const categories = new Set(result.recommendations.map((r) => r.category));
    expect(categories).toEqual(
      new Set([
        "public_transport",
        "carpool",
        "trip_consolidation",
        "sustainable_home",
        "lifestyle",
      ])
    );

    expect(result.impactEstimate.status).toBe("calculated");
    expect(result.impactEstimate.isEstimate).toBe(true);
    expect(result.impactEstimate.measurementLabel).toBe(
      "Estimated Potential Savings — Not Measured CO2 Reduction"
    );
    expect(result.impactEstimate.effectiveDistanceKm).toBe(20);
    expect(result.impactEstimate.unit).toBe("kg CO2");
    expect(result.impactEstimate.assumptions.length).toBeGreaterThanOrEqual(4);
    expect(result.impactEstimate.factorReferences).toHaveLength(2);

    // 20 km * (0.140 - 0.015161) = 2.49678 -> 2.50 kg CO2
    expect(result.impactEstimate.estimatedSavingsKgCo2).toBe(2.5);
    const transitScenario = result.impactEstimate.scenarios.find(
      (s) => s.id === "public_transit"
    );
    expect(transitScenario?.baselineUnit).toBe("kg CO2 / vehicle-km");
    expect(transitScenario?.alternativeUnit).toBe("kg CO2 / pax-km");

    const carpoolScenario = result.impactEstimate.scenarios.find(
      (s) => s.id === "carpool"
    );
    // 20 km * (0.140 - 0.070) = 1.4 kg CO2
    expect(carpoolScenario?.estimatedSavingsKgCo2).toBe(1.4);

    const avoidanceScenario = result.impactEstimate.scenarios.find(
      (s) => s.id === "trip_avoidance"
    );
    // 20 km * 0.140 = 2.8 kg CO2
    expect(avoidanceScenario?.estimatedSavingsKgCo2).toBe(2.8);
  });

  it("omits numeric impact calculations for Two-Wheeler / Scooter without inventing a blended factor", () => {
    const estimate = calculateTransportImpactEstimate({
      commuteMode: "Two-Wheeler / Scooter",
      commuteDistanceKm: 10,
      isRoundTrip: false,
    });

    expect(estimate.status).toBe("missing_emission_factor");
    expect(estimate.estimatedSavingsKgCo2).toBeNull();
    expect(estimate.unit).toBeNull();
    expect(estimate.scenarios).toEqual([]);
    expect(estimate.reason).toMatch(/0\.0319 to 0\.0597/i);
  });

  it("enforces AQI safety constraints: never recommends outdoor walking/cycling or turning off active purifiers during Poor/Severe pollution", () => {
    const severeResult = buildSustainabilityGuidance(
      makeContext({
        severityTier: "SEVERE",
        airQuality: makeAqi(430),
        profile: {
          routine: {
            commuteMode: "Private Car / Cab",
            outdoorHabit: "Errands on Foot",
          },
          home: {
            ventilationPreference: "Sealed during smog",
            purifierStatus: "Yes, active",
            hasAirPurifier: true,
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            outdoorHabit: "user_confirmed",
            ventilationPreference: "user_confirmed",
            purifierStatus: "user_confirmed",
            hasAirPurifier: "user_confirmed",
          },
        },
      })
    );

    const combinedText = severeResult.recommendations
      .map((r) => `${r.title} ${r.guidance}`)
      .join(" ");
    expect(combinedText).not.toMatch(/\b(?:walk|cycling|cycle|bike)\b/i);
    expect(combinedText).not.toMatch(
      /turn off.*purifier|switch off.*purifier|open windows/i
    );
    const homeRec = severeResult.recommendations.find(
      (r) => r.category === "sustainable_home"
    );
    expect(homeRec?.guidance).toMatch(
      /keep active air purifiers running|doors closed/i
    );
  });

  it("recommends outdoor walking/cycling eco option only when AQI is GOOD or SATISFACTORY without safety contradictions", () => {
    const goodResult = buildSustainabilityGuidance(
      makeContext({
        severityTier: "GOOD",
        airQuality: makeAqi(38),
        profile: {
          routine: {
            commuteMode: "Private Car / Cab",
            outdoorHabit: "Errands on Foot",
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            outdoorHabit: "user_confirmed",
          },
        },
      })
    );

    const lifestyleRec = goodResult.recommendations.find(
      (r) => r.category === "lifestyle"
    );
    expect(lifestyleRec?.title).toMatch(/walk|cycle/i);
    expect(lifestyleRec?.guidance).toMatch(/operational fuel combustion/i);
  });

  it("does not fabricate impact numbers when distance is missing, zero, negative, NaN, or non-motorized", () => {
    const missingDistance = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
    });
    expect(missingDistance.status).toBe("missing_distance");
    expect(missingDistance.estimatedSavingsKgCo2).toBeNull();
    expect(missingDistance.scenarios).toEqual([]);

    const zeroDistance = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: 0,
    });
    expect(zeroDistance.status).toBe("zero_or_invalid_distance");
    expect(zeroDistance.estimatedSavingsKgCo2).toBeNull();

    const nanDistance = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: Number.NaN,
    });
    expect(nanDistance.status).toBe("zero_or_invalid_distance");
    expect(nanDistance.estimatedSavingsKgCo2).toBeNull();

    const negativeDistance = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: -5,
    });
    expect(negativeDistance.status).toBe("zero_or_invalid_distance");
    expect(negativeDistance.estimatedSavingsKgCo2).toBeNull();

    const alreadyTransit = calculateTransportImpactEstimate({
      commuteMode: "Metro / Rail",
      commuteDistanceKm: 15,
    });
    expect(alreadyTransit.status).toBe("already_low_emission");
    expect(alreadyTransit.estimatedSavingsKgCo2).toBeNull();

    const remoteWork = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      workModality: "Remote / Home",
      commuteDistanceKm: 15,
    });
    expect(remoteWork.status).toBe("already_low_emission");
    expect(remoteWork.estimatedSavingsKgCo2).toBeNull();
  });

  it("handles missing emission factor data or boundary mismatches without fabricating savings", () => {
    const estimate = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: 12,
      factorTable: {},
    });

    expect(estimate.status).toBe("missing_emission_factor");
    expect(estimate.estimatedSavingsKgCo2).toBeNull();
    expect(estimate.scenarios).toEqual([]);
  });

  it("respects skipped and missing user preferences without treating defaults as confirmed", () => {
    const skipped = buildSustainabilityGuidance(
      makeContext({
        profile: {
          routine: { commuteMode: "Private Car / Cab" },
          home: { purifierStatus: "Yes, active", hasAirPurifier: true },
          skippedSteps: ["routine", "home"],
          fieldProvenance: {
            commuteMode: "skipped",
            purifierStatus: "skipped",
            hasAirPurifier: "skipped",
          },
        },
        sustainabilityInput: { commuteDistanceKm: 12 },
      })
    );

    expect(skipped.contextStatus).toBe("skipped");
    expect(skipped.confirmedInputs).toEqual([]);
    expect(skipped.impactEstimate.status).toBe("missing_commute_mode");
    expect(skipped.impactEstimate.estimatedSavingsKgCo2).toBeNull();

    const missingAll = buildSustainabilityGuidance(makeContext());
    expect(missingAll.contextStatus).toBe("not_provided");
    expect(missingAll.recommendations.length).toBeGreaterThanOrEqual(3);
  });

  it("handles STALE, UNAVAILABLE, MISSING_LOCATION, active transit/walking modes, and validator boundary rejections", () => {
    const staleWalking = buildSustainabilityGuidance(
      makeContext({
        airQualityState: "STALE",
        severityTier: "GOOD",
        airQuality: { ...makeAqi(40), freshness: "STALE" },
        profile: {
          routine: {
            commuteMode: "Walking",
            workModality: "Hybrid",
            outdoorHabit: "Errands on Foot",
          },
          home: {
            ventilationPreference: "Windows usually open",
            purifierStatus: "Yes, active",
            hasAirPurifier: true,
          },
          skippedSteps: [],
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
            outdoorHabit: "user_confirmed",
            ventilationPreference: "user_confirmed",
            purifierStatus: "user_confirmed",
            hasAirPurifier: "user_confirmed",
          },
        },
      })
    );
    expect(
      staleWalking.recommendations.every((r) => r.cautionTag === "stale_reading")
    ).toBe(true);
    expect(
      staleWalking.recommendations.find((r) => r.category === "sustainable_home")
        ?.guidance
    ).toMatch(/natural air exchange/i);
    expect(
      staleWalking.recommendations.find((r) => r.category === "lifestyle")?.guidance
    ).toMatch(/zero operational tailpipe/i);

    const unavailableTransit = buildSustainabilityGuidance(
      makeContext({
        airQualityState: "UNAVAILABLE",
        severityTier: "UNAVAILABLE",
        airQuality: {
          ...makeAqi(0),
          status: "unavailable",
          freshness: "UNAVAILABLE",
          aqi: null,
          reason: "Telemetry unavailable",
        },
        profile: {
          routine: { commuteMode: "Metro / Rail" },
          skippedSteps: [],
          fieldProvenance: { commuteMode: "user_confirmed" },
        },
      })
    );
    expect(
      unavailableTransit.recommendations.every(
        (r) => r.cautionTag === "aqi_unavailable"
      )
    ).toBe(true);
    expect(
      unavailableTransit.recommendations.find(
        (r) => r.category === "public_transport"
      )?.ruleId
    ).toBe("p3-transit-already-active");

    const missingLocation = buildSustainabilityGuidance(
      makeContext({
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
    expect(missingLocation.recommendations[0]?.cautionTag).toBe(
      "aqi_unavailable"
    );

    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: { commuteDistanceKm: "bad" },
      })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: { isRoundTrip: "yes" },
      })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: { carpoolOccupants: 7 },
      })
    ).toThrow(ValidationError);
    expect(
      validateDailyRoutineRequest({ sustainabilityInput: {} }).sustainabilityInput
    ).toBeUndefined();
  });

  it("validates sustainabilityInput bounds in validateDailyRoutineRequest", () => {
    expect(
      validateDailyRoutineRequest({
        sustainabilityInput: {
          commuteDistanceKm: 0,
          isRoundTrip: true,
          carpoolOccupants: 2,
        },
      }).sustainabilityInput
    ).toEqual({
      commuteDistanceKm: 0,
      isRoundTrip: true,
      carpoolOccupants: 2,
    });

    expect(
      validateDailyRoutineRequest({
        sustainabilityInput: {
          commuteDistanceKm: 200,
          carpoolOccupants: 6,
        },
      }).sustainabilityInput
    ).toEqual({
      commuteDistanceKm: 200,
      carpoolOccupants: 6,
    });

    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: { commuteDistanceKm: -1 },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: { commuteDistanceKm: 201 },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: { carpoolOccupants: 1 },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        sustainabilityInput: "invalid",
      })
    ).toThrow(ValidationError);
  });

  it("deduplicates and ranks recommendations deterministically by priority, severity, and category", () => {
    const low: SustainabilityRecommendation = {
      id: "b",
      ruleId: "r-low",
      category: "lifestyle",
      severity: "info",
      priorityScore: 40,
      title: "Lower priority",
      guidance: "Low",
      rationale: "Basis",
      dedupeKey: "dup:key",
    };
    const high: SustainabilityRecommendation = {
      id: "a",
      ruleId: "r-high",
      category: "public_transport",
      severity: "high",
      priorityScore: 85,
      title: "Higher priority",
      guidance: "High",
      rationale: "Basis",
      dedupeKey: "dup:key",
    };
    const carpool: SustainabilityRecommendation = {
      id: "c",
      ruleId: "r-carpool",
      category: "carpool",
      severity: "moderate",
      priorityScore: 80,
      title: "Carpool",
      guidance: "Share commute",
      rationale: "Basis",
      dedupeKey: "carpool:key",
    };

    const ranked = deduplicateAndRankSustainabilityRecommendations([
      low,
      high,
      carpool,
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["a", "c"]);

    const ctx = makeContext({
      profile: {
        routine: { commuteMode: "Private Car / Cab" },
        skippedSteps: [],
        fieldProvenance: { commuteMode: "user_confirmed" },
      },
      sustainabilityInput: { commuteDistanceKm: 12 },
    });
    expect(buildSustainabilityGuidance(ctx)).toEqual(
      buildSustainabilityGuidance(ctx)
    );
  });
});
