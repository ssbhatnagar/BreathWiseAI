import { buildDailyRoutinePlan } from "@/backend/services/daily-routine.service";
import { buildGeminiGroundingContext } from "@/backend/services/gemini-routine.service";
import { buildP1LowEmissionGuidance } from "@/backend/services/p1-routine.service";
import { assembleRoutineContext } from "@/backend/services/routine-context.service";
import { getGeminiApiKey } from "@/backend/validators/env";
import type { AirQualityResponse } from "@/shared/types/api";
import { validateDailyRoutineRequest } from "@/shared/validators/routine.validator";
import { ValidationError } from "@/shared/utils/errors";

function makeAqi(overrides: Partial<AirQualityResponse> = {}): AirQualityResponse {
  return {
    status: "fresh",
    freshness: "FRESH",
    aqi: 245,
    aqiCategory: "Poor",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    aqiSource: "CPCB (data.gov.in)",
    dominantPollutant: "PM2.5",
    station: {
      name: "Anand Vihar, Delhi - DPCC",
      city: "Delhi",
      state: "Delhi",
      distanceKm: 2.35,
      latitude: 28.6469,
      longitude: 77.316,
      observedAt: "2026-11-28T10:30:00.000Z",
    },
    pollutants: [
      {
        pollutantId: "PM2.5",
        value: 104,
        min: 80,
        max: 140,
        unit: "ug/m3",
        status: "available",
      },
    ],
    source: "CPCB (data.gov.in)",
    ...overrides,
  };
}

describe("P1 Low-Emission Daily Routines — Backend Engine, Emissions & Grounding", () => {
  it("supports GEMINI_API_KEY and fallback GEMINI_KEY alias without breaking blank env handling", () => {
    expect(getGeminiApiKey({})).toBeNull();
    expect(getGeminiApiKey({ GEMINI_KEY: "   " })).toBeNull();
    expect(getGeminiApiKey({ GEMINI_KEY: " alias-secret-token " })).toBe(
      "alias-secret-token"
    );
    expect(
      getGeminiApiKey({
        GEMINI_API_KEY: "primary-secret",
        GEMINI_KEY: "alias-secret-token",
      })
    ).toBe("primary-secret");
  });

  it("validates P1 adaptive routine fields with strict provenance and rejects invalid enums or ranges", () => {
    const validated = validateDailyRoutineRequest({
      location: {
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 25,
        city: "New Delhi",
        state: "Delhi",
      },
      profile: {
        routine: {
          lifestyleCategory: "Hybrid worker",
          primaryMobilityMode: "Multiple Modes",
          secondaryModes: ["Metro / Rail", "Walking"],
          vehicleOwnership: "Own personal car",
          vehicleFuelType: "Petrol",
          commuteFrequencyDaysPerWeek: 3,
          returnWindow: "Evening Peak (5:00 – 8:00 PM)",
          publicTransitAccess: "Available",
          carpoolAccess: "Available",
          evChargingAccess: "Unavailable",
          outdoorActivities: ["Walking", "Regular Errands"],
          activityFrequency: "3–4 times / week",
          activityTimeWindow: "Early Morning",
          savedHomeLocation: {
            city: "South Delhi",
            state: "Delhi",
            sourceLabel: "Foundation Home Reference",
          },
          regularDestination: {
            status: "confirmed",
            category: "office",
            label: "Gurugram",
            city: "Gurugram",
            state: "Haryana",
          },
          oneWayDistanceKm: 14,
          isRoundTrip: true,
          plannedCarpoolOccupants: 3,
        },
        fieldProvenance: {
          lifestyleCategory: "user_modified",
          primaryMobilityMode: "user_modified",
          secondaryModes: "user_modified",
          vehicleOwnership: "user_modified",
          vehicleFuelType: "user_modified",
          commuteFrequencyDaysPerWeek: "user_modified",
          returnWindow: "user_modified",
          publicTransitAccess: "user_modified",
          carpoolAccess: "user_modified",
          evChargingAccess: "user_modified",
          outdoorActivities: "user_modified",
          activityFrequency: "user_modified",
          activityTimeWindow: "user_modified",
          savedHomeLocation: "user_confirmed",
          regularDestination: "user_modified",
          oneWayDistanceKm: "user_modified",
          isRoundTrip: "user_modified",
          plannedCarpoolOccupants: "user_modified",
        },
      },
    });

    expect(validated.profile.routine?.lifestyleCategory).toBe("Hybrid worker");
    expect(validated.profile.routine?.primaryMobilityMode).toBe(
      "Multiple Modes"
    );
    expect(validated.profile.routine?.regularDestination?.label).toBe(
      "Gurugram"
    );

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: { lifestyleCategory: "Astronaut" },
          fieldProvenance: { lifestyleCategory: "user_modified" },
        },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: { commuteFrequencyDaysPerWeek: 9 },
          fieldProvenance: { commuteFrequencyDaysPerWeek: "user_modified" },
        },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: { plannedCarpoolOccupants: 1 },
          fieldProvenance: { plannedCarpoolOccupants: "user_modified" },
        },
      })
    ).toThrow(ValidationError);
  });

  it("adapts P1 guidance across all 7 lifestyle categories, distinguishes Home/GPS/Destination, and filters mobility alternatives by evidence", async () => {
    const categories = [
      "Office worker",
      "Hybrid worker",
      "Remote worker",
      "Student",
      "Homemaker",
      "Retired",
      "Other",
    ] as const;

    for (const lifestyleCategory of categories) {
      const ctx = await assembleRoutineContext({
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: null,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: {
          routine: {
            lifestyleCategory,
            primaryMobilityMode: "Private Car / Cab",
            commuteMode: "Private Car / Cab",
            publicTransitAccess: "Unavailable",
            carpoolAccess: "Unavailable",
            evChargingAccess: "Unavailable",
            outdoorActivities: ["Jogging"],
            regularDestination:
              lifestyleCategory === "Remote worker" ||
              lifestyleCategory === "Retired"
                ? { status: "skipped" }
                : {
                    status: "confirmed",
                    category:
                      lifestyleCategory === "Student" ? "college" : "office",
                    label:
                      lifestyleCategory === "Student"
                        ? "North Campus, Delhi"
                        : "Connaught Place, Delhi",
                    city: "Delhi",
                  },
          },
          fieldProvenance: {
            lifestyleCategory: "user_modified",
            primaryMobilityMode: "user_modified",
            commuteMode: "user_modified",
            publicTransitAccess: "user_modified",
            carpoolAccess: "user_modified",
            evChargingAccess: "user_modified",
            outdoorActivities: "user_modified",
            regularDestination: "user_modified",
          },
        },
      }, {
        provider: {
          fetchCpcbObservations: async () => [
            {
              station: "Anand Vihar, Delhi - DPCC",
              city: "Delhi",
              state: "Delhi",
              country: "India",
              latitude: 28.6469,
              longitude: 77.316,
              lastUpdateRaw: "28-11-2026 16:00:00",
              lastUpdateIso: "2026-11-28T10:30:00.000Z",
              officialAqi: 245,
              pollutants: [],
            },
          ],
        },
        now: () => new Date("2026-11-28T11:00:00.000Z"),
      });

      const guidance = buildP1LowEmissionGuidance(ctx);
      expect(guidance.engineVersion).toBe("p1-low-emission-v1");
      expect(guidance.snapshot.lifestyleCategory).toBe(lifestyleCategory);

      // Because transit, carpool, and EV charging were confirmed Unavailable and AQI is Poor (active unsuitable),
      // those alternatives must NOT be presented as eligible!
      const transitAlt = guidance.mobilityAlternatives.find(
        (alt) => alt.alternativeId === "public_transport"
      );
      const carpoolAlt = guidance.mobilityAlternatives.find(
        (alt) => alt.alternativeId === "carpool"
      );
      const evAlt = guidance.mobilityAlternatives.find(
        (alt) => alt.alternativeId === "electric_vehicle"
      );
      const walkCycleAlt = guidance.mobilityAlternatives.find(
        (alt) => alt.alternativeId === "active_travel"
      );

      expect(transitAlt?.eligibility).toBe("ineligible_or_unverified");
      expect(carpoolAlt?.eligibility).toBe("ineligible_or_unverified");
      expect(evAlt?.eligibility).toBe("ineligible_or_unverified");
      expect(walkCycleAlt?.eligibility).toBe("ineligible_or_unverified");
    }
  });

  it("supports remote worker personal car errands and computes verified emissions without fabricating occupancy or mixing AQI into CO2", async () => {
    const baseCtx = {
      locationContext: {
        hasLocation: true,
        source: "GPS" as const,
        granularity: "PRECISE" as const,
        city: "New Delhi",
        state: "Delhi",
      },
      airQuality: makeAqi({
        aqi: 68,
        aqiCategory: "Satisfactory",
      }),
      airQualityState: "FRESH" as const,
      severityTier: "SATISFACTORY" as const,
      sensitiveGroupFlags: {
        hasChildren: false,
        hasSeniors: false,
        hasAsthma: false,
        hasCardiacOrAllergies: false,
      },
      profileCompleteness: {
        status: "complete" as const,
        confirmedDomains: ["location" as const, "household" as const, "routine" as const],
        missingDomains: [],
        skippedSteps: [],
      },
    };

    // Remote worker with car errands, transit available, NO occupancy supplied -> carpool unavailable (never fabricated as 2)
    const missingOccupancyGuidance = buildP1LowEmissionGuidance({
      ...baseCtx,
      profile: {
        skippedSteps: [],
        fieldProvenance: {
          lifestyleCategory: "user_modified",
          workModality: "user_modified",
          commuteMode: "user_modified",
          primaryMobilityMode: "user_modified",
          publicTransitAccess: "user_modified",
          carpoolAccess: "user_modified",
          oneWayDistanceKm: "user_modified",
          isRoundTrip: "user_modified",
        },
        routine: {
          lifestyleCategory: "Remote worker",
          workModality: "Remote / Home",
          commuteMode: "Private Car / Cab",
          primaryMobilityMode: "Private Car / Cab",
          publicTransitAccess: "Available",
          carpoolAccess: "Available",
          oneWayDistanceKm: 10,
          isRoundTrip: true,
        },
      },
    });

    expect(missingOccupancyGuidance.emissionsImpact.status).toBe("calculated");
    expect(missingOccupancyGuidance.emissionsImpact.baselineMode).toBe(
      "Private Car / Cab"
    );
    // Bus & Trip Avoidance calculated cleanly for remote worker errands, while Carpool requires explicit occupancy
    const busScenario = missingOccupancyGuidance.emissionsImpact.scenarios.find(
      (s) => s.id === "public_transit"
    );
    const carpoolScenario =
      missingOccupancyGuidance.emissionsImpact.scenarios.find(
        (s) => s.id === "carpool"
      );
    expect(busScenario?.estimatedSavingsKgCo2).toBe(2.5);
    expect(carpoolScenario).toBeUndefined();
    expect(
      missingOccupancyGuidance.emissionsImpact.unavailableReasons.join(" ")
    ).toMatch(/occupancy/i);
    expect(
      missingOccupancyGuidance.emissionsImpact.separateFromAqiNotice
    ).toMatch(/do not automatically mean lower personal pollution exposure/i);

    // Unsupported factor check (e.g. Electric Vehicle / Two-Wheeler without confirmed CC factor)
    const unsupportedGuidance = buildP1LowEmissionGuidance({
      ...baseCtx,
      profile: {
        skippedSteps: [],
        fieldProvenance: {
          primaryMobilityMode: "user_modified",
          commuteMode: "user_modified",
          oneWayDistanceKm: "user_modified",
        },
        routine: {
          primaryMobilityMode: "Two-Wheeler / Scooter",
          commuteMode: "Two-Wheeler / Scooter",
          oneWayDistanceKm: 12,
        },
      },
    });
    expect(unsupportedGuidance.emissionsImpact.status).toBe(
      "missing_emission_factor"
    );
    expect(unsupportedGuidance.emissionsImpact.scenarios).toEqual([]);
  });

  it("exposes station distance & timestamp cleanly in outdoorContext and handles STALE, UNAVAILABLE, and missing-pollutant states", () => {
    const staleGuidance = buildP1LowEmissionGuidance({
      locationContext: {
        hasLocation: true,
        source: "GPS",
        granularity: "PRECISE",
        city: "New Delhi",
        state: "Delhi",
      },
      airQuality: makeAqi({
        status: "stale",
        freshness: "STALE",
        pollutants: [],
      }),
      airQualityState: "STALE",
      severityTier: "POOR",
      sensitiveGroupFlags: {
        hasChildren: false,
        hasSeniors: false,
        hasAsthma: false,
        hasCardiacOrAllergies: false,
      },
      profileCompleteness: {
        status: "partial",
        confirmedDomains: ["location"],
        missingDomains: ["household", "routine"],
        skippedSteps: [],
      },
      profile: {
        skippedSteps: [],
        fieldProvenance: {},
      },
    });

    expect(staleGuidance.outdoorContext.stationDistanceKm).toBe(2.35);
    expect(staleGuidance.outdoorContext.observedAt).toBe(
      "2026-11-28T10:30:00.000Z"
    );
    expect(staleGuidance.outdoorContext.freshness).toBe("STALE");
    expect(staleGuidance.outdoorContext.limitations.join(" ")).toMatch(
      /not a street-level or route-specific measurement/i
    );
    expect(staleGuidance.outdoorContext.limitations.join(" ")).toMatch(
      /pollutant breakdown/i
    );

    const unavailableGuidance = buildP1LowEmissionGuidance({
      locationContext: {
        hasLocation: true,
        source: "MANUAL",
        granularity: "CITY",
        city: "Jaipur",
        state: "Rajasthan",
      },
      airQuality: makeAqi({
        status: "unavailable",
        freshness: "UNAVAILABLE",
        aqi: null,
        aqiStatus: "UNAVAILABLE",
        station: null,
        dominantPollutant: null,
        pollutants: [],
        reason: "No station within 25 km.",
      }),
      airQualityState: "UNAVAILABLE",
      severityTier: "UNAVAILABLE",
      sensitiveGroupFlags: {
        hasChildren: false,
        hasSeniors: false,
        hasAsthma: false,
        hasCardiacOrAllergies: false,
      },
      profileCompleteness: {
        status: "minimal",
        confirmedDomains: ["location"],
        missingDomains: ["household", "routine"],
        skippedSteps: [],
      },
      profile: { skippedSteps: [], fieldProvenance: {} },
    });

    expect(unavailableGuidance.outdoorContext.stationDistanceKm).toBeNull();
    expect(unavailableGuidance.outdoorContext.aqi).toBeNull();
    expect(unavailableGuidance.outdoorContext.summary).toMatch(/unavailable/i);
  });

  it("passes P1 adaptive context to Gemini grounding without leaking raw GPS coordinates", async () => {
    const ctx = await assembleRoutineContext(
      {
        location: {
          source: "GPS",
          granularity: "PRECISE",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: 20,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: {
          routine: {
            lifestyleCategory: "Student",
            primaryMobilityMode: "Metro / Rail",
            commuteMode: "Metro / Rail",
            outdoorActivities: ["Cycling", "Sports"],
            savedHomeLocation: {
              city: "Dwarka",
              state: "Delhi",
              sourceLabel: "Home Reference",
            },
            regularDestination: {
              status: "confirmed",
              category: "college",
              label: "North Campus",
              city: "Delhi",
            },
          },
          fieldProvenance: {
            lifestyleCategory: "user_modified",
            primaryMobilityMode: "user_modified",
            commuteMode: "user_modified",
            outdoorActivities: "user_modified",
            savedHomeLocation: "user_confirmed",
            regularDestination: "user_modified",
          },
        },
      },
      {
        provider: {
          fetchCpcbObservations: async () => [
            {
              station: "Anand Vihar, Delhi - DPCC",
              city: "Delhi",
              state: "Delhi",
              country: "India",
              latitude: 28.6469,
              longitude: 77.316,
              lastUpdateRaw: "28-11-2026 16:00:00",
              lastUpdateIso: "2026-11-28T10:30:00.000Z",
              officialAqi: 185,
              pollutants: [],
            },
          ],
        },
        now: () => new Date("2026-11-28T11:00:00.000Z"),
      }
    );

    const plan = await buildDailyRoutinePlan(
      {
        location: {
          source: "GPS",
          granularity: "PRECISE",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: 20,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: ctx.profile,
      },
      {
        provider: {
          fetchCpcbObservations: async () => [
            {
              station: "Anand Vihar, Delhi - DPCC",
              city: "Delhi",
              state: "Delhi",
              country: "India",
              latitude: 28.6469,
              longitude: 77.316,
              lastUpdateRaw: "28-11-2026 16:00:00",
              lastUpdateIso: "2026-11-28T10:30:00.000Z",
              officialAqi: 185,
              pollutants: [],
            },
          ],
        },
        now: () => new Date("2026-11-28T11:00:00.000Z"),
      }
    );

    const grounding = buildGeminiGroundingContext(ctx, plan);
    const serialized = JSON.stringify(grounding);

    expect(serialized).not.toContain("28.6139");
    expect(serialized).not.toContain("77.209");
    expect(serialized).toContain("Student");
    expect(serialized).toContain("North Campus");
    expect(grounding.p1LowEmission).toBeDefined();
  });

  it("handles missing distance, invalid zero distance, already low emission, EV charging available, and partial/missing location cleanly", async () => {
    const missingLocCtx = await assembleRoutineContext({});
    const missingGuidance = buildP1LowEmissionGuidance(missingLocCtx);
    expect(missingGuidance.outdoorContext.freshness).toBe("MISSING_LOCATION");
    expect(missingGuidance.emissionsImpact.status).toBe("missing_commute_mode");

    const evCtx = await assembleRoutineContext(
      {
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: null,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: {
          routine: {
            lifestyleCategory: "Office worker",
            primaryMobilityMode: "Private Car / Cab",
            commuteMode: "Private Car / Cab",
            evChargingAccess: "Available",
            oneWayDistanceKm: 0,
          },
          fieldProvenance: {
            lifestyleCategory: "user_modified",
            primaryMobilityMode: "user_modified",
            commuteMode: "user_modified",
            evChargingAccess: "user_modified",
            oneWayDistanceKm: "user_modified",
          },
        },
      },
      {
        provider: {
          fetchCpcbObservations: async () => [
            {
              station: "Anand Vihar, Delhi - DPCC",
              city: "Delhi",
              state: "Delhi",
              country: "India",
              latitude: 28.6469,
              longitude: 77.316,
              lastUpdateRaw: "28-11-2026 16:00:00",
              lastUpdateIso: "2026-11-28T10:30:00.000Z",
              officialAqi: 75,
              pollutants: [],
            },
          ],
        },
        now: () => new Date("2026-11-28T11:00:00.000Z"),
      }
    );

    const zeroDistanceGuidance = buildP1LowEmissionGuidance(evCtx);
    expect(zeroDistanceGuidance.emissionsImpact.status).toBe(
      "zero_or_invalid_distance"
    );
    expect(
      zeroDistanceGuidance.mobilityAlternatives.find(
        (a) => a.alternativeId === "electric_vehicle"
      )?.eligibility
    ).toBe("eligible");
    expect(
      zeroDistanceGuidance.mobilityAlternatives.find(
        (a) => a.alternativeId === "active_travel"
      )?.eligibility
    ).toBe("eligible");

    const walkingCtx = await assembleRoutineContext({
      profile: {
        routine: { commuteMode: "Walking" },
        fieldProvenance: { commuteMode: "user_modified" },
      },
    });
    expect(buildP1LowEmissionGuidance(walkingCtx).emissionsImpact.status).toBe(
      "already_low_emission"
    );

    const officeAndGoodCtx = await assembleRoutineContext(
      {
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: null,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: {
          routine: {
            workModality: "Office",
            commuteMode: "Private Car / Cab",
            outdoorActivities: ["Walking"],
            regularDestination: {
              status: "confirmed",
              city: "Noida",
              state: "Uttar Pradesh",
            },
          },
          fieldProvenance: {
            workModality: "user_modified",
            commuteMode: "user_modified",
            outdoorActivities: "user_modified",
            regularDestination: "user_modified",
          },
        },
      },
      {
        provider: {
          fetchCpcbObservations: async () => [
            {
              station: "Anand Vihar, Delhi - DPCC",
              city: "Delhi",
              state: "Delhi",
              country: "India",
              latitude: 28.6469,
              longitude: 77.316,
              lastUpdateRaw: "28-11-2026 16:00:00",
              lastUpdateIso: "2026-11-28T10:30:00.000Z",
              officialAqi: 42,
              pollutants: [],
            },
          ],
        },
        now: () => new Date("2026-11-28T11:00:00.000Z"),
      }
    );
    const officeGood = buildP1LowEmissionGuidance(officeAndGoodCtx);
    expect(officeGood.snapshot.lifestyleCategory).toBe("Office worker");
    expect(officeGood.snapshot.regularDestinationLabel).toContain("Noida");
    expect(officeGood.outdoorActivityGuidance[0]?.id).toBe(
      "p1-outdoor-favorable"
    );

    // Remote / Home inferred category + MODERATE flexible recheck + sensitivity
    const remoteModerate = await assembleRoutineContext({
      location: {
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 20,
        city: "New Delhi",
        state: "Delhi",
      },
      profile: {
        household: { sensitivities: ["Seasonal Allergies"] },
        routine: {
          workModality: "Remote / Home",
          departureWindow: "Flexible / Post 10:00 AM",
          commuteMode: "Private Car / Cab",
        },
        fieldProvenance: {
          sensitivities: "user_modified",
          workModality: "user_modified",
          departureWindow: "user_modified",
          commuteMode: "user_modified",
        },
      },
    }, {
      provider: {
        fetchCpcbObservations: async () => [
          {
            station: "Anand Vihar, Delhi - DPCC",
            city: "Delhi",
            state: "Delhi",
            country: "India",
            latitude: 28.6469,
            longitude: 77.316,
            lastUpdateRaw: "28-11-2026 16:00:00",
            lastUpdateIso: "2026-11-28T10:30:00.000Z",
            officialAqi: 165,
            pollutants: [],
          },
        ],
      },
      now: () => new Date("2026-11-28T11:00:00.000Z"),
    });
    const remoteGuidance = buildP1LowEmissionGuidance(remoteModerate);
    expect(remoteGuidance.snapshot.lifestyleCategory).toBe("Remote worker");
    expect(remoteGuidance.outdoorActivityGuidance[0]?.nextStep).toMatch(
      /flexible timing/i
    );

    // Multi-modal with Private Car / Cab + Office inference + SEVERE safety + missing pollutant
    const multiModalCtx = await assembleRoutineContext(
      {
        location: {
          source: "GPS",
          granularity: "PRECISE",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: 15,
          city: "New Delhi",
          state: "Delhi",
        },
        profile: {
          household: {
            sensitivities: ["Asthma / Sensitive Airways"],
          },
          routine: {
            workModality: "Hybrid",
            primaryMobilityMode: "Multiple Modes",
            secondaryModes: ["Private Car / Cab", "Metro / Rail"],
            departureWindow: "Flexible / Post 10:00 AM",
            outdoorHabit: "Morning / Evening Exercise",
            oneWayDistanceKm: 25,
            isRoundTrip: false,
            plannedCarpoolOccupants: 3,
          },
          fieldProvenance: {
            sensitivities: "user_modified",
            workModality: "user_modified",
            primaryMobilityMode: "user_modified",
            secondaryModes: "user_modified",
            departureWindow: "user_modified",
            outdoorHabit: "user_modified",
            oneWayDistanceKm: "user_modified",
            isRoundTrip: "user_modified",
            plannedCarpoolOccupants: "user_modified",
          },
        },
      },
      {
        provider: {
          fetchCpcbObservations: async () => [
            {
              station: "Anand Vihar, Delhi - DPCC",
              city: "Delhi",
              state: "Delhi",
              country: "India",
              latitude: 28.6469,
              longitude: 77.316,
              lastUpdateRaw: "28-11-2026 16:00:00",
              lastUpdateIso: "2026-11-28T10:30:00.000Z",
              officialAqi: 155,
              pollutants: [],
            },
          ],
        },
        now: () => new Date("2026-11-28T11:00:00.000Z"),
      }
    );

    const multiGuidance = buildP1LowEmissionGuidance(multiModalCtx);
    expect(multiGuidance.snapshot.lifestyleCategory).toBe("Hybrid worker");
    expect(multiGuidance.emissionsImpact.status).toBe("calculated");
    expect(
      multiGuidance.emissionsImpact.scenarios.some((s) => s.id === "carpool")
    ).toBe(true);
    expect(
      multiGuidance.mobilityAlternatives.find(
        (a) => a.alternativeId === "active_travel"
      )?.eligibility
    ).toBe("ineligible_or_unverified");

    // Validator boundary rejections for new P1 routine fields
    for (const invalidRoutine of [
      { savedHomeLocation: "bad" },
      { savedHomeLocation: { city: "   " } },
      { regularDestination: "bad" },
      { regularDestination: { status: "unknown" } },
      { secondaryModes: "Walking" },
      { outdoorActivities: "Walking" },
      { oneWayDistanceKm: 999 },
      { isRoundTrip: "yes" },
    ]) {
      const prov: Record<string, "user_modified"> = {};
      for (const k of Object.keys(invalidRoutine)) {
        prov[k] = "user_modified";
      }
      expect(() =>
        validateDailyRoutineRequest({
          profile: {
            routine: invalidRoutine,
            fieldProvenance: prov,
          },
        })
      ).toThrow(ValidationError);
    }
  });
});
