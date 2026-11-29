/**
 * @jest-environment node
 */
import { getAirQualityContext } from "@/backend/services/air-quality.service";
import { buildDailyRoutinePlanFromContext } from "@/backend/services/daily-routine.service";
import { generateOptimizedFinalPlan } from "@/backend/services/final-plan.service";
import {
  validateGeminiRoutineOutput,
  violatesSafetyGuardrails,
} from "@/backend/services/gemini-routine.service";
import { buildIndoorGuidance } from "@/backend/services/indoor-guidance.service";
import { buildP1LowEmissionGuidance } from "@/backend/services/p1-routine.service";
import { generateCoordinatedPillarBundle } from "@/backend/services/pillar-bundle.service";
import { assembleRoutineContext } from "@/backend/services/routine-context.service";
import { evaluateRoutineRecommendations } from "@/backend/services/routine-rules.service";
import {
  buildSustainabilityGuidance,
  calculateTransportImpactEstimate,
  divideVehicleFactorByOccupants,
  INDIA_TRANSPORT_EMISSION_FACTORS,
  roundImpactKg,
} from "@/backend/services/sustainability.service";
import { buildUnifiedActionPlan } from "@/backend/services/unified-plan.service";
import {
  clearPersistedMvpState,
  loadPersistedMvpState,
  savePersistedMvpState,
} from "@/frontend/store/persistence";
import {
  MAX_HOUSEHOLD_MEMBERS,
  type PillarRecommendationItem,
} from "@/shared/types/routine";
import {
  validateCoordinatedPillarBundleRequest,
  validateDailyRoutineRequest,
  validateOptimizedFinalPlanRequest,
} from "@/shared/validators/routine.validator";

jest.mock("@/backend/providers/cpcb.provider", () => ({
  fetchCpcbObservations: jest.fn(),
}));

jest.mock("@/backend/providers/openaq.provider", () => ({
  fetchOpenAqObservations: jest.fn(),
}));

import { fetchCpcbObservations } from "@/backend/providers/cpcb.provider";
import { fetchOpenAqObservations } from "@/backend/providers/openaq.provider";

const mockedCpcb = jest.mocked(fetchCpcbObservations);
const mockedOpenAq = jest.mocked(fetchOpenAqObservations);

function sampleLocation() {
  return {
    source: "MANUAL" as const,
    granularity: "CITY" as const,
    latitude: 28.6139,
    longitude: 77.209,
    accuracyMeters: null,
    city: "Delhi",
    state: "Delhi",
    country: "India",
  };
}

function buildProvenance(fields: string[]): Record<string, "user_modified"> {
  return Object.fromEntries(fields.map((field) => [field, "user_modified" as const]));
}

function makeItem(
  pillar: "p1" | "p2" | "p3",
  id: string,
  title: string,
  priority: "high" | "recommended" | "optional" = "recommended",
  cautionOrLimit?: string
): PillarRecommendationItem {
  return {
    id,
    dropKey: `${pillar}::${id}`,
    pillar,
    category: pillar === "p1" ? "mobility" : pillar === "p2" ? "ventilation" : "energy",
    title,
    recommendation: `${title} practical recommendation with clear steps.`,
    whyItMatches: `Matches your confirmed household profile for ${pillar.toUpperCase()}.`,
    nextStep: `Start ${title} today on your next block.`,
    ...(cautionOrLimit ? { cautionOrLimit } : {}),
    priority,
    tier: "primary",
    defaultSelected: true,
    sourceMode: "rule_based",
  };
}

describe("Backend Branch Boost: Validators, Stage 1/2 AI & Fallbacks, Guidance & Telemetry", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    process.env.GEMINI_API_KEY = "unit-test-gemini-key";
    mockedCpcb.mockResolvedValue([]);
    mockedOpenAq.mockResolvedValue({ status: "ok", stations: [] });
  });

  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it("exercises routine, household member, home, sustainability, and final-plan validation branches", () => {
    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { home: { homeCustomNotes: 123 } },
      })
    ).toThrow(/homeCustomNotes/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { routine: { routineCustomNotes: "x".repeat(505) } },
      })
    ).toThrow(/at most 500/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { home: { homeCustomNotes: "   " } },
      })
    ).toThrow(/Missing fieldProvenance/i);

    const blankNoteClean = validateDailyRoutineRequest({
      location: null,
      profile: {
        home: { homeCustomNotes: "   " },
        fieldProvenance: buildProvenance(["homeCustomNotes"]),
      },
    });
    expect(blankNoteClean.profile.home).toBeUndefined();

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { household: { members: ["bad"] } },
      })
    ).toThrow(/index 0/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: {
          household: {
            members: Array.from({ length: MAX_HOUSEHOLD_MEMBERS + 1 }, (_, idx) => ({
              id: `m-${idx}`,
              name: `P${idx}`,
              ageGroup: "adult",
              sensitivities: ["Seasonal Allergies"],
            })),
          },
        },
      })
    ).toThrow(new RegExp(`at most ${MAX_HOUSEHOLD_MEMBERS}`, "i"));

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: {
          household: {
            members: [
              {
                ageGroup: "senior",
                sensitivities: ["Seasonal Allergies"],
              },
            ],
          },
          fieldProvenance: buildProvenance(["members"]),
        },
      })
    ).toThrow(/members\[0\]\.name/i);

    const validatedMembers = validateDailyRoutineRequest({
      location: null,
      profile: {
        household: {
          members: [
            {
              name: "   ",
              ageGroup: "senior",
              sensitivities: ["Asthma / Sensitive Airways", "Prefer not to say"],
              scheduleFocus: "Older adults mostly indoors",
              notes: "Avoids afternoon errands",
            },
          ],
        },
        home: {
          crossVentilationSupport: "Cross-breeze windows",
          kitchenExhaustStatus: "Window only",
          purifierUsageHabit: "Sleeping hours only",
          cleaningHabit: "Dry sweeping / broom",
          ventilationTimingHabit: "Midday only",
          homeCustomNotes: "Open east balcony after 8 AM",
        },
        routine: {
          lifestyleCategory: "Homemaker",
          evChargingAccess: "Available",
          activityFrequency: "Daily",
          activityTimeWindow: "Late Afternoon / Evening",
          regularDestination: {
            status: "confirmed",
            category: "errands",
            label: "Sector 18 Market",
          },
          routineCustomNotes: "Prefers shaded metro walk",
          lifestyleAssignments: [{ category: "Homemaker", memberIds: ["member-1"] }],
        },
        sustainability: {
          willingAlternatives: ["Public Transport (Metro / Bus)", "Electric Vehicle Transition"],
          currentSustainableHabits: ["Compost organic waste"],
          wasteAndRecyclingHabit: "Minimal recycling today",
          shoppingPreference: "Frequent single-item deliveries",
          energyUsageHabit: "High daytime AC / purifier load",
          communityResources: ["Apartment EV charger"],
          sustainabilityGoals: ["Cut monthly fuel & cab spend"],
          sustainabilityCustomNotes: "Interested in society solar group",
        },
        skippedSteps: [],
        fieldProvenance: buildProvenance([
          "members",
          "crossVentilationSupport",
          "kitchenExhaustStatus",
          "purifierUsageHabit",
          "cleaningHabit",
          "ventilationTimingHabit",
          "homeCustomNotes",
          "lifestyleCategory",
          "evChargingAccess",
          "activityFrequency",
          "activityTimeWindow",
          "regularDestination",
          "routineCustomNotes",
          "lifestyleAssignments",
          "willingAlternatives",
          "currentSustainableHabits",
          "wasteAndRecyclingHabit",
          "shoppingPreference",
          "energyUsageHabit",
          "communityResources",
          "sustainabilityGoals",
          "sustainabilityCustomNotes",
        ]),
      },
    });

    expect(validatedMembers.profile.household?.members?.[0].id).toBe("member-1");
    expect(validatedMembers.profile.household?.members?.[0].name).toBe("Member 1");
    expect(validatedMembers.profile.household?.members?.[0].sensitivities).toEqual([
      "Asthma / Sensitive Airways",
    ]);
    expect(validatedMembers.profile.home?.kitchenExhaustStatus).toBe("Window only");
    expect(validatedMembers.profile.sustainability?.shoppingPreference).toBe(
      "Frequent single-item deliveries"
    );

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { sustainability: "invalid" },
      })
    ).toThrow(/sustainability profile payload/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { sustainability: { willingAlternatives: "Public Transport (Metro / Bus)" } },
      })
    ).toThrow(/Expected an array/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { routine: { regularDestination: 42 } },
      })
    ).toThrow(/regularDestination/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: {
          routine: {
            regularDestination: {
              status: "confirmed",
              category: "office",
              label: "A".repeat(105),
            },
          },
          fieldProvenance: buildProvenance(["regularDestination"]),
        },
      })
    ).toThrow(/1 to 100 characters/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { routine: { lifestyleAssignments: "bad" } },
      })
    ).toThrow(/lifestyleAssignments/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { routine: { lifestyleAssignments: ["bad"] } },
      })
    ).toThrow(/lifestyleAssignments/i);

    const normalizedAssignments = validateDailyRoutineRequest({
      location: null,
      profile: {
        routine: {
          lifestyleAssignments: [{ category: "Homemaker", memberIds: "m1" }],
        },
        fieldProvenance: buildProvenance(["lifestyleAssignments"]),
      },
    });
    expect(normalizedAssignments.profile.routine?.lifestyleAssignments).toEqual([
      { category: "Homemaker", memberIds: [] },
    ]);

    expect(() => validateCoordinatedPillarBundleRequest("not-object")).toThrow();
    expect(
      validateCoordinatedPillarBundleRequest({
        location: null,
        profile: {},
        regenerateTarget: "invalid",
      }).regenerateTarget
    ).toBe("all");
    expect(
      validateCoordinatedPillarBundleRequest({
        location: null,
        profile: {},
        droppedKeys: { p1: "bad" },
      }).droppedKeys.p1
    ).toBeUndefined();

    expect(() => validateOptimizedFinalPlanRequest("bad")).toThrow();
    expect(
      validateOptimizedFinalPlanRequest({
        location: null,
        profile: {},
        selectedP1: "bad",
      }).selectedP1
    ).toEqual([]);
    expect(() =>
      validateOptimizedFinalPlanRequest({
        location: null,
        profile: {},
        selectedP1: [{ id: "1", title: "Too short" }],
      })
    ).toThrow(/Invalid p1\.recommendation/i);
    expect(() =>
      validateOptimizedFinalPlanRequest({
        location: null,
        profile: {},
        selectedP1: [makeItem("p1", "a", "Valid Title Step", "recommended")],
        selectedP2: [],
        selectedP3: [],
      })
    ).not.toThrow();
  });

  it("exercises Stage 1 generateCoordinatedPillarBundle AI schema rejects, guardrail rejects, droppedKeys, and fallback merge", async () => {
    const freshTs = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    mockedCpcb.mockResolvedValue([
      {
        station: "Anand Vihar",
        city: "Delhi",
        state: "Delhi",
        country: "India",
        latitude: 28.6469,
        longitude: 77.3164,
        lastUpdateRaw: freshTs,
        lastUpdateIso: freshTs,
        officialAqi: 420,
        pollutants: [
          {
            pollutantId: "PM2.5",
            min: null,
            max: null,
            status: "available",
            value: 260,
            unit: "µg/m³",
          },
        ],
      },
    ]);

    const requestBody = {
      location: sampleLocation(),
      profile: {
        household: {
          members: [
            {
              id: "m1",
              name: "Meera",
              ageGroup: "senior",
              sensitivities: ["Asthma / Sensitive Airways"],
            },
            {
              id: "m2",
              name: "Rohan",
              ageGroup: "adult",
              sensitivities: ["Prefer not to say"],
            },
          ],
        },
        routine: {
          lifestyleCategory: "Office worker",
          workModality: "Remote / Home",
          primaryMobilityMode: "Private Car / Cab",
          vehicleOwnership: "Own personal car",
          fuelType: "Petrol",
          lifestyleAssignments: [{ category: "Homemaker", memberIds: ["m1"] }],
        },
        fieldProvenance: buildProvenance([
          "members",
          "lifestyleCategory",
          "workModality",
          "primaryMobilityMode",
          "vehicleOwnership",
          "fuelType",
          "lifestyleAssignments",
        ]),
      },
      regenerateTarget: "p1",
      droppedKeys: {
        p1: ["p1::outdoor_activity::Avoid Strenuous Outdoor Activity"],
        p2: [],
        p3: [],
      },
    };

    const failRes = await generateCoordinatedPillarBundle(requestBody, {
      geminiProviderFn: async () => ({
        ok: false,
        model: "gemini-flash-lite-latest",
        reason: "timeout",
      }),
    });
    expect(failRes.generationMode).toBe("deterministic_fallback");
    expect(failRes.fallbackReason).toBe("timeout");
    expect(failRes.severityTier).toBe("SEVERE");

    const badJsonRes = await generateCoordinatedPillarBundle(requestBody, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: "{not-json",
      }),
    });
    expect(badJsonRes.fallbackReason).toBe("invalid_json");

    const arrayJsonRes = await generateCoordinatedPillarBundle(requestBody, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: "[]",
      }),
    });
    expect(arrayJsonRes.fallbackReason).toBe("schema_validation_failed");

    const guardrailRes = await generateCoordinatedPillarBundle(requestBody, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: JSON.stringify({
          pillarOverviewNotes: {
            p1: "Today live CPCB AQI is 195 across stations.",
            p2: "Short",
            p3: "Valid overview note that exceeds ten characters.",
          },
          p1Recommendations: [
            "not-an-object",
            {
              title: "No",
              recommendation: "short",
              whyItMatches: "no",
              nextStep: "go",
            },
            {
              category: "outdoor_activity",
              title: "Run outdoors at AQI 180",
              recommendation: "Live sensor confirms AQI 180 outdoors right now so run fast.",
              whyItMatches: "Matches your morning routine context clearly.",
              nextStep: "Step outside now with masks.",
              cautionOrLimit: "Medical diagnosis: take medication doses.",
            },
          ],
          p2Recommendations: "not-array",
          p3Recommendations: [],
        }),
      }),
    });
    expect(guardrailRes.generationMode).toBe("deterministic_fallback");
    expect(guardrailRes.fallbackReason).toBe("safety_guardrail_rejected");

    const partialRes = await generateCoordinatedPillarBundle(requestBody, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: JSON.stringify({
          p1Recommendations: [
            {
              id: "ai-commute",
              category: "mobility",
              title: "Shift errands out of peak corridor",
              recommendation: "Combine neighborhood errands after noon and mask in transit.",
              whyItMatches: "Protects Meera from peak particulate buildup indoors.",
              nextStep: "Plan tomorrow's single errand trip before lunch.",
              cautionOrLimit: "Depends on transit availability.",
              memberNames: ["Meera", "", "Rohan"],
              priority: "high",
              tier: "primary",
              defaultSelected: true,
            },
            {
              category: "mobility",
              title: "Shift errands out of peak corridor",
              recommendation: "Duplicate dropKey item should be ignored cleanly.",
              whyItMatches: "Matches your routine context directly.",
              nextStep: "Skip duplicate card cleanly.",
            },
          ],
          p2Recommendations: [],
          p3Recommendations: [],
        }),
      }),
    });
    expect(partialRes.generationMode).toBe("gemini");
    expect(partialRes.p1Recommendations).toHaveLength(1);
    expect(partialRes.p1Recommendations[0].memberNames).toEqual(["Meera", "Rohan"]);
    expect(partialRes.p2Recommendations).toEqual([]);
    expect(partialRes.p3Recommendations).toEqual([]);
  });

  it("exercises Stage 2 generateOptimizedFinalPlan parser, preserved-selection safeguard, schedule validation, and emptyPillarNotice branches", async () => {
    const p1A = makeItem("p1", "p1-commute", "Metro Shift", "high", "Peak station crowds");
    const p1B = makeItem("p1", "p1-mask", "N95 Commute", "recommended");
    const p2A = makeItem("p2", "p2-hepa", "Run HEPA Purifier", "high");
    const p3A = makeItem("p3", "p3-ac", "Raise AC Setpoint", "optional");

    const baseInput = {
      location: sampleLocation(),
      profile: {
        household: {
          members: [
            {
              id: "c1",
              name: "Aarav",
              ageGroup: "child" as const,
              sensitivities: ["Asthma / Sensitive Airways"],
            },
          ],
        },
        fieldProvenance: buildProvenance(["members"]),
      },
      selectedP1: [p1A, p1B],
      selectedP2: [],
      selectedP3: [],
    };

    const failPlan = await generateOptimizedFinalPlan(baseInput, {
      geminiProviderFn: async () => ({
        ok: false,
        model: "gemini-flash-lite-latest",
        reason: "timeout",
      }),
    });
    expect(failPlan.mode).toBe("deterministic_fallback");
    expect(failPlan.emptyPillarNotice).toMatch(/Home & Indoor Protection, Sustainability/i);
    expect(failPlan.prioritizedActions).toHaveLength(2);

    const nonObjPlan = await generateOptimizedFinalPlan(
      { ...baseInput, selectedP1: [], selectedP2: [p2A], selectedP3: [p3A] },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: "[]",
        }),
      }
    );
    expect(nonObjPlan.fallbackReason).toBe("schema_validation_failed");
    expect(nonObjPlan.emptyPillarNotice).toMatch(/Daily Routine/i);

    const summaryGuard = await generateOptimizedFinalPlan(baseInput, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: JSON.stringify({
          executiveSummary: "Prescribe medical dosage to fix asthma immediately.",
          environmentVsEmissionsNotice: "Valid distinct notice sentence.",
          prioritizedActions: [],
        }),
      }),
    });
    expect(summaryGuard.executiveSummary).not.toMatch(/medical dosage/i);

    const preservedPlan = await generateOptimizedFinalPlan(
      { ...baseInput, selectedP2: [p2A], selectedP3: [p3A] },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Coordinated morning-to-night family air plan across selected pillars.",
            environmentVsEmissionsNotice:
              "Outdoor exposure steps remain separate from CO2 operational reduction targets.",
            conflictNotes: [
              "Valid note: keep windows closed when traffic peaks.",
              "Claiming live AQI 123 outdoor without basis",
            ],
            prioritizedActions: [
              "bad",
              { pillar: "p9", title: "Invalid", action: "x", whyItFitsYou: "y", nextStep: "z" },
              {
                pillar: "p1",
                sourceRecommendationId: "p1-commute",
                priority: "high",
                title: "Metro Shift",
                action: "Use air-conditioned metro corridor for office trips.",
                whyItFitsYou: "Protects Aarav from highway exhaust emissions.",
                nextStep: "Recharge smartcard for Tuesday morning.",
                timingOrFrequency: "Morning",
                memberNames: ["Aarav", ""],
                limitationOrCondition: "Carry fitted N95 for platform transfer.",
              },
              {
                pillar: "p2",
                sourceRecommendationId: "p2-hepa",
                title: "Toxic claim",
                action: "Save 99.9 kg CO2 per trip illegally invented.",
                whyItFitsYou: "Bad CO2 claim must trigger guardrail.",
                nextStep: "Drop cleanly.",
              },
            ],
            dailySchedule: [
              "invalid-slot",
              {
                slotId: "morning",
                label: "Morning Setup",
                timeWindow: "06:00-10:00",
                actions: ["Close east windows and start HEPA purifier.", "Invalid AQI 123 claim"],
              },
              { slotId: "midday", actions: ["No label", "short"] },
            ],
          }),
        }),
      }
    );

    expect(preservedPlan.mode).toBe("ai_enhanced");
    expect(preservedPlan.prioritizedActions.map((a) => a.sourceRecommendationId)).toEqual(
      expect.arrayContaining(["p1-commute", "p1-mask", "p2-hepa", "p3-ac"])
    );
    expect(preservedPlan.conflictNotes).toEqual([
      "Valid note: keep windows closed when traffic peaks.",
    ]);
    expect(preservedPlan.dailySchedule).toHaveLength(1);
    expect(preservedPlan.dailySchedule[0].actions).toEqual([
      "Close east windows and start HEPA purifier.",
    ]);

    const shortSummaryFallback = await generateOptimizedFinalPlan(
      { ...baseInput, selectedP1: [], selectedP2: [p2A] },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Short",
            environmentVsEmissionsNotice: "Valid notice over twelve chars.",
            prioritizedActions: [],
          }),
        }),
      }
    );
    expect(shortSummaryFallback.executiveSummary.length).toBeGreaterThan(20);
    expect(shortSummaryFallback.executiveSummary).not.toBe("Short");
  });

  it("exercises Indoor, Sustainability, P1 Routine, Unified Plan, and Rule Engine branches across edge enums", async () => {
    const context = await assembleRoutineContext({
      location: sampleLocation(),
      profile: {
        household: {
          hasChildrenOrElderly: true,
          hasRespiratorySensitivity: true,
          members: [
            {
              id: "c1",
              name: "Zoya",
              ageGroup: "child",
              sensitivities: ["Asthma / Sensitive Airways"],
            },
          ],
        },
        home: {
          homeType: "Independent House",
          roomsCount: 1,
          hasBalconyOrTerrace: false,
          crossVentilationSupport: "Single-side windows only",
          hasAirPurifier: false,
          purifierUsageHabit: "Sleeping hours only",
          kitchenExhaustStatus: "Window only",
          cleaningHabit: "Dry sweeping / broom",
          ventilationTimingHabit: "Keep mostly sealed",
          indoorEmissions: [
            "Indoor Tobacco Smoking",
            "Solid Fuel / Space Heating",
            "Mosquito Coils / Liquidators",
            "Chemical Cleaners / Sprays",
            "Nearby Traffic / Smoke",
            "Incense / Dhoop",
            "Renovation / Paint / Construction Dust",
          ],
          homeCustomNotes: "Main road balcony faces bus stop with mold odor in bath",
        },
        routine: {
          lifestyleCategory: "Student",
          workModality: "Hybrid",
          primaryMobilityMode: "Private Car / Cab",
          vehicleOwnership: "Own personal car",
          fuelType: "Petrol",
          carpoolRidersCount: 3,
          evChargingAccess: "Available",
          dailyCommuteDistanceKm: 18,
          commuteFrequencyPerWeek: 5,
          activityFrequency: "Daily",
          activityTimeWindow: "Early Morning",
          outdoorActivities: ["Cycling", "Sports"],
          routineCustomNotes: "Evening tuition cycling nearby",
        },
        sustainability: {
          willingAlternatives: ["Carpooling / Shared Rides", "Electric Vehicle Transition", "Walking"],
          currentSustainableHabits: ["Compost organic waste", "Walk or cycle short trips"],
          wasteAndRecyclingHabit: "Minimal recycling today",
          shoppingPreference: "Frequent single-item deliveries",
          energyUsageHabit: "High daytime AC / purifier load",
          communityResources: [
            "Apartment EV charger",
            "Society recycling / e-waste bin",
            "Safe walkable footpaths / cycle track",
          ],
          sustainabilityGoals: [
            "Cut monthly fuel & cab spend",
            "Lower household carbon footprint",
          ],
          sustainabilityCustomNotes: "Budget focused society solar bus access",
        },
        fieldProvenance: buildProvenance([
          "hasChildrenOrElderly",
          "hasRespiratorySensitivity",
          "members",
          "homeType",
          "roomsCount",
          "hasBalconyOrTerrace",
          "crossVentilationSupport",
          "hasAirPurifier",
          "purifierUsageHabit",
          "kitchenExhaustStatus",
          "cleaningHabit",
          "ventilationTimingHabit",
          "indoorEmissions",
          "homeCustomNotes",
          "lifestyleCategory",
          "workModality",
          "primaryMobilityMode",
          "vehicleOwnership",
          "fuelType",
          "carpoolRidersCount",
          "evChargingAccess",
          "dailyCommuteDistanceKm",
          "commuteFrequencyPerWeek",
          "activityFrequency",
          "activityTimeWindow",
          "outdoorActivities",
          "routineCustomNotes",
          "willingAlternatives",
          "currentSustainableHabits",
          "wasteAndRecyclingHabit",
          "shoppingPreference",
          "energyUsageHabit",
          "communityResources",
          "sustainabilityGoals",
          "sustainabilityCustomNotes",
        ]),
      },
    });

    const severeContext = {
      ...context,
      severityTier: "SEVERE" as const,
      airQualityState: "FRESH" as const,
      airQuality: {
        aqiStatus: "SEVERE_THRESHOLD_EXCEEDED" as const,
        aqiCategory: "Severe",
        aqiMethod: "official_cpcb" as const,
        aqiSource: "CPCB (data.gov.in)" as const,
        dominantPollutant: "PM2.5" as const,
        station: null,
        pollutants: [],
        freshness: "FRESH" as const,
        status: "fresh" as const,
        source: "CPCB (data.gov.in)" as const,
        aqi: 435,
      },
    };

    const indoor = buildIndoorGuidance(severeContext);
    expect(indoor.recommendations.length).toBeGreaterThan(3);
    expect(indoor.recommendations.some((r) => /damp|mop|sweep|dust/i.test(r.guidance))).toBe(true);

    const purifierContext = {
      ...context,
      severityTier: "MODERATE" as const,
      profile: {
        ...context.profile,
        home: {
          homeType: "Other / Multi-level Studio" as const,
          roomsCount: 5,
          crossVentilationSupport: "Cross-breeze windows" as const,
          hasAirPurifier: true,
          purifierUsageHabit: "Occasional / Filter check needed" as const,
          ventilationTimingHabit: "Midday only" as const,
          cleaningHabit: "Vacuum + damp wipe" as const,
          indoorEmissions: ["Gas / Open Flame Cooking" as const],
        },
      },
    };
    const purifierGuidance = buildIndoorGuidance(purifierContext);
    expect(purifierGuidance.recommendations.some((r) => r.category === "purifier")).toBe(true);

    const sust = buildSustainabilityGuidance(severeContext);
    expect(sust.recommendations.length).toBeGreaterThan(2);
    expect(
      sust.recommendations.some((r) =>
        /carpool|waste|recycl|deliv|ac|solar|walk|cycle|ev/i.test(r.guidance)
      )
    ).toBe(true);

    const impactCarpool = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: 20,
      carpoolOccupants: 3,
      isRoundTrip: true,
    });
    expect(impactCarpool.status).toBe("calculated");

    const p1 = buildP1LowEmissionGuidance(severeContext);
    expect(p1.mobilityAlternatives.length).toBeGreaterThan(0);

    const rules = evaluateRoutineRecommendations(severeContext);
    expect(rules.length).toBeGreaterThan(0);

    const plan = buildDailyRoutinePlanFromContext(severeContext);
    const unifiedEmpty = buildUnifiedActionPlan({
      context: severeContext,
      slots: plan.dailyPlan.slots,
      p1Guidance: p1,
      contextualRecommendations: rules,
    });
    expect(unifiedEmpty.prioritizedActions.length).toBeGreaterThan(0);
  });

  it("exercises air-quality OpenAQ merge & fallback branches and gemini-routine guardrail edges", async () => {
    const freshTs = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const staleOpenAqTs = new Date(Date.now() - 6 * 3600 * 1000).toISOString();

    mockedCpcb.mockResolvedValue([
      {
        station: "RK Puram",
        city: "Delhi",
        state: "Delhi",
        country: "India",
        latitude: 28.563,
        longitude: 77.186,
        lastUpdateRaw: freshTs,
        lastUpdateIso: freshTs,
        officialAqi: 185,
        pollutants: [
          { pollutantId: "PM2.5", min: null, max: null, status: "available", value: 85, unit: "µg/m³" },
          { pollutantId: "PM10", min: null, max: null, status: "unavailable", value: null, unit: "µg/m³" },
        ],
      },
    ]);
    mockedOpenAq.mockResolvedValue({
      status: "ok",
      stations: [
        {
          locationId: 101,
          station: "RK Puram OpenAQ",
          city: "Delhi",
          state: "Delhi",
          latitude: 28.5635,
          longitude: 77.1865,
          observedAtIso: freshTs,
          isVerifiedGovernment: true,
          pollutants: [
            {
              pollutantId: "PM2.5",
              sensorId: 1,
              unit: "µg/m³",
              value: 88,
              observedAtIso: freshTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: 20,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "PM10",
              sensorId: 2,
              unit: "µg/m³",
              value: 145,
              observedAtIso: freshTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: null,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "NO2",
              sensorId: 3,
              unit: "µg/m³",
              value: 42,
              observedAtIso: freshTs,
              averagingPeriodHours: null,
              hourlyCoverageCount: null,
              isCalculationEligibleUnit: true,
            },
          ],
        },
      ],
    });

    const dualRes = await getAirQualityContext(sampleLocation());
    expect(dualRes.source).toBe("CPCB (data.gov.in) + OpenAQ v3");
    expect(dualRes.pollutants.find((p) => p.pollutantId === "PM2.5")?.supplementaryConcentration).toBeDefined();
    expect(dualRes.pollutants.find((p) => p.pollutantId === "NO2")?.value).toBe(42);

    mockedCpcb.mockResolvedValue([]);
    mockedOpenAq.mockResolvedValue({
      status: "ok",
      stations: [
        {
          locationId: 102,
          station: "Pusa OpenAQ",
          city: "",
          state: "",
          latitude: 28.615,
          longitude: 77.21,
          observedAtIso: staleOpenAqTs,
          isVerifiedGovernment: true,
          pollutants: [
            {
              pollutantId: "PM2.5",
              sensorId: 4,
              unit: "µg/m³",
              value: 95,
              observedAtIso: staleOpenAqTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: 18,
              isCalculationEligibleUnit: true,
            },
          ],
        },
      ],
    });

    const openAqFallback = await getAirQualityContext(sampleLocation());
    expect(openAqFallback.status).toBe("stale");
    expect(openAqFallback.aqiStatus).toBe("UNAVAILABLE");

    const ctx = await assembleRoutineContext({ location: null, profile: {} });
    expect(violatesSafetyGuardrails(["Current AQI 150 outside now."], ctx)).toBe(true);
    expect(violatesSafetyGuardrails(["Save 15.2 kg CO2 or 25% today."], ctx)).toBe(true);

    const sustWithImpact = buildSustainabilityGuidance({
      ...ctx,
      profile: {
        skippedSteps: [],
        fieldProvenance: buildProvenance([
          "primaryMobilityMode",
          "vehicleFuelType",
          "oneWayDistanceKm",
          "commuteFrequencyDaysPerWeek",
        ]),
        routine: {
          primaryMobilityMode: "Private Car / Cab",
          vehicleFuelType: "Petrol",
          oneWayDistanceKm: 12,
          commuteFrequencyDaysPerWeek: 5,
        },
      },
    });
    expect(
      violatesSafetyGuardrails(["Saves 999.9 kg CO2 per week."], ctx, sustWithImpact)
    ).toBe(true);

    const badOptionalGemini = validateGeminiRoutineOutput(
      JSON.stringify({
        personalizedSummary: "Valid summary text above minimum length.",
        precautionNote: "Valid precaution note above minimum length.",
        pollutantExplanation: null,
        unifiedOverviewNote: "short",
        slotInsights: {
          morning: { headline: "Morning Head", guidance: "Morning guidance text." },
          commute: null,
          midday: null,
          evening: null,
        },
        indoorCategoryNotes: {},
        sustainabilityCategoryNotes: {},
      }),
      ctx,
      "gemini-flash-lite-latest"
    );
    expect(badOptionalGemini.ok).toBe(false);
  });

  it("covers additional Indoor, Sustainability, P1, Stage 1/2, and Air Quality branches", async () => {
    const baseCtx = await assembleRoutineContext({
      location: sampleLocation(),
      profile: {
        household: {
          hasPetsOrAllergens: true,
          members: [],
        },
        home: {
          homeType: "Apartment / High-Rise",
          roomsCount: 2,
          ventilationPreference: "Windows usually open",
          purifierStatus: "Yes, active",
          kitchenExhaustStatus: "No exhaust",
          indoorPlantsPresent: true,
          homeCustomNotes: "East window opens onto quiet park",
        },
        routine: {
          commuteMode: "Two-Wheeler / Scooter",
          workModality: "Remote / Home",
          hasSafeActiveAccess: true,
        },
        sustainability: {
          wasteAndRecyclingHabit: "Minimal recycling today",
          energyUsageHabit: "High daytime AC / purifier load",
          communityResources: ["Society recycling / e-waste bin"],
          sustainabilityGoals: ["Save home electricity", "Reduce plastic & delivery packaging"],
          practicalConstraints: ["Budget-conscious options preferred"],
        },
        fieldProvenance: buildProvenance([
          "hasPetsOrAllergens",
          "members",
          "homeType",
          "roomsCount",
          "ventilationPreference",
          "purifierStatus",
          "kitchenExhaustStatus",
          "indoorPlantsPresent",
          "homeCustomNotes",
          "commuteMode",
          "workModality",
          "hasSafeActiveAccess",
          "wasteAndRecyclingHabit",
          "energyUsageHabit",
          "communityResources",
          "sustainabilityGoals",
          "practicalConstraints",
        ]),
      },
    });

    // 1. SATISFACTORY & MODERATE open-window branches + No exhaust + 2-room purifier + pets + plants + empty emissions
    const satCtx = {
      ...baseCtx,
      airQualityState: "FRESH" as const,
      severityTier: "SATISFACTORY" as const,
      airQuality: {
        status: "fresh" as const,
        freshness: "FRESH" as const,
        aqi: 75,
        aqiCategory: "Satisfactory",
        aqiStatus: "CALCULATED" as const,
        aqiMethod: "official_cpcb" as const,
        aqiSource: "CPCB (data.gov.in)" as const,
        source: "CPCB (data.gov.in)" as const,
        dominantPollutant: "PM10" as const,
        station: null,
        pollutants: [],
      },
    };
    const indoorSat = buildIndoorGuidance(satCtx);
    expect(indoorSat.recommendations.some((r) => /cross-ventilation/i.test(r.title))).toBe(true);

    const modCtx = {
      ...satCtx,
      severityTier: "MODERATE" as const,
      airQuality: { ...satCtx.airQuality, aqi: 135, aqiCategory: "Moderate" },
    };
    const indoorMod = buildIndoorGuidance(modCtx);
    expect(indoorMod.recommendations.length).toBeGreaterThan(2);

    // 2. Sustainability GOOD/FRESH passive ventilation + purifier + zero-emission & edge transport calculator cases
    const sustGood = buildSustainabilityGuidance(satCtx);
    expect(sustGood.recommendations.some((r) => /passive cross-ventilation/i.test(r.title))).toBe(
      true
    );

    const sustPoor = buildSustainabilityGuidance({
      ...satCtx,
      severityTier: "POOR" as const,
      profile: {
        ...satCtx.profile,
        sustainability: {
          ...satCtx.profile.sustainability,
          communityResources: [],
        },
      },
    });
    expect(sustPoor.recommendations.length).toBeGreaterThan(0);

    expect(
      calculateTransportImpactEstimate({ commuteMode: "Cycling", commuteDistanceKm: 5 }).status
    ).toBe("already_low_emission");
    expect(calculateTransportImpactEstimate({ skippedRoutine: true }).status).toBe("missing_commute_mode");
    expect(
      calculateTransportImpactEstimate({ commuteMode: "Private Car / Cab", workModality: "Remote / Home" }).status
    ).toBe("already_low_emission");
    expect(
      calculateTransportImpactEstimate({ commuteMode: "Private Car / Cab", commuteDistanceKm: 0 }).status
    ).toBe("zero_or_invalid_distance");

    const p1TwoWheeler = buildP1LowEmissionGuidance(modCtx);
    expect(p1TwoWheeler.emissionsImpact.status).toBe("missing_emission_factor");

    const p1Office = buildP1LowEmissionGuidance({
      ...modCtx,
      profile: {
        ...modCtx.profile,
        routine: {
          primaryMobilityMode: "Private Car / Cab",
          commuteMode: "Private Car / Cab",
          workModality: "Office",
          oneWayDistanceKm: 14,
          isRoundTrip: true,
          plannedCarpoolOccupants: 2,
          commuteFrequencyDaysPerWeek: 5,
        },
      },
    });
    expect(p1Office.emissionsImpact.status).toBe("calculated");

    // 2b. Fresh OpenAQ AQI-derivation fallback when CPCB is empty & invalid OpenAQ date guard
    const freshOpenAqTs = new Date(Date.now() - 25 * 60 * 1000).toISOString();
    mockedCpcb.mockResolvedValueOnce([]);
    mockedOpenAq.mockResolvedValueOnce({
      status: "ok",
      stations: [
        {
          locationId: 109,
          station: "OpenAQ Fresh CPCB Gate",
          city: "Delhi",
          state: "Delhi",
          latitude: 28.6139,
          longitude: 77.209,
          observedAtIso: freshOpenAqTs,
          isVerifiedGovernment: true,
          pollutants: [
            {
              pollutantId: "PM2.5",
              sensorId: 11,
              unit: "µg/m³",
              value: 110,
              observedAtIso: freshOpenAqTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: 20,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "PM10",
              sensorId: 12,
              unit: "µg/m³",
              value: 190,
              observedAtIso: freshOpenAqTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: 20,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "NO2",
              sensorId: 13,
              unit: "µg/m³",
              value: 45,
              observedAtIso: freshOpenAqTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: 20,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "SO2",
              sensorId: 14,
              unit: "ppb",
              value: 18,
              observedAtIso: "bad-date",
              averagingPeriodHours: null,
              hourlyCoverageCount: null,
              isCalculationEligibleUnit: false,
            },
          ],
        },
      ],
    });
    const freshOpenAqDerived = await getAirQualityContext(sampleLocation());
    expect(freshOpenAqDerived.pollutants.length).toBeGreaterThanOrEqual(2);

    // 2c. Sustainability deduplication & tie-breaking rankers
    const tiedSust = buildSustainabilityGuidance({
      ...satCtx,
      profile: {
        ...satCtx.profile,
        routine: {
          commuteMode: "Private Car / Cab",
          workModality: "Office",
          oneWayDistanceKm: 12,
          plannedCarpoolOccupants: 2,
        },
        sustainability: {
          willingAlternatives: ["Walking", "Cycling", "Carpooling / Shared Rides"],
          currentSustainableHabits: ["Segregate waste / recycle"],
          shoppingPreference: "Local markets & bulk refills",
          energyUsageHabit: "Daylight & fans first",
          sustainabilityGoals: ["Cut monthly fuel & cab spend"],
        },
      },
    });
    expect(tiedSust.recommendations.length).toBeGreaterThan(0);

    // 3. Stage 1 empty profile + 4 AI items omitting optional fields
    const emptyStage1 = await generateCoordinatedPillarBundle(
      { location: null, profile: {} },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            p1Recommendations: Array.from({ length: 4 }, (_, i) => ({
              title: `Clean Routine Action Step ${i + 1}`,
              recommendation:
                "Practical shift tailored for urban air conditions without medical claims.",
              whyItMatches: "Aligned with your active daily timing preferences.",
              nextStep: "Apply this once today.",
            })),
            p2Recommendations: [],
            p3Recommendations: [],
          }),
        }),
      }
    );
    expect(emptyStage1.generationMode).toBe("gemini");
    expect(emptyStage1.p1Recommendations[3].tier).toBe("additional");
    expect(emptyStage1.p1Recommendations[3].priority).toBe("optional");

    // Stage 1 fallback on empty profile
    const emptyFallbackStage1 = await generateCoordinatedPillarBundle(
      { location: null, profile: {} },
      {
        geminiProviderFn: async () => ({
          ok: false,
          model: "gemini-flash-lite-latest",
          reason: "timeout",
        }),
      }
    );
    expect(emptyFallbackStage1.generationMode).toBe("deterministic_fallback");

    // 4. Stage 2 AI title match without sourceRecommendationId & minimal slots
    const p1Item = makeItem("p1", "p1-x", "Cycle Short Errands", "optional");
    const stage2Match = await generateOptimizedFinalPlan(
      {
        location: null,
        profile: {},
        selectedP1: [p1Item],
        selectedP2: [],
        selectedP3: [],
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Compact evening plan prioritizing your confirmed bike loop.",
            environmentVsEmissionsNotice: "Personal exposure stays separate from operational emissions.",
            prioritizedActions: [
              {
                pillar: "p1",
                priority: "recommended",
                title: "Cycle Short Errands",
                action: "Replace under-2km rides with cycling on low-wind evenings.",
                whyItFitsYou: "Selected by you for short errands.",
                nextStep: "Prep helmet before dinner errands.",
              },
            ],
            dailySchedule: [
              {
                slotId: "evening",
                label: "Evening Loop",
                timeWindow: "17:00-19:00",
                actions: ["Cycle neighborhood errands before dusk traffic."],
              },
              {
                slotId: "morning",
                label: "   ",
                timeWindow: "",
                actions: ["Live AQI 999 claim only should leave 0 safe actions"],
              },
              {
                slotId: "midday",
                label: "Midday Check",
                timeWindow: "12:00-14:00",
                actions: ["Keep windows sealed during afternoon dust.", "Save 42.5 kg CO2 claim"],
              },
            ],
          }),
        }),
      }
    );
    expect(stage2Match.prioritizedActions).toHaveLength(1);
    expect(stage2Match.dailySchedule).toHaveLength(1);

    // 5. Air quality: CPCB throws unexpected Error & GPS <3 pollutants fallback lookup
    mockedCpcb.mockRejectedValueOnce(new Error("Boom"));
    await expect(getAirQualityContext(sampleLocation())).rejects.toThrow(
      /CPCB provider failed unexpectedly/i
    );

    const freshTs = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    mockedCpcb
      .mockResolvedValueOnce([
        {
          station: "Station One",
          city: "Delhi",
          state: "Delhi",
          country: "India",
          latitude: 28.6139,
          longitude: 77.209,
          lastUpdateRaw: freshTs,
          lastUpdateIso: freshTs,
          officialAqi: 120,
          pollutants: [
            { pollutantId: "PM2.5", min: null, max: null, status: "available", value: 65, unit: "µg/m³" },
          ],
        },
      ])
      .mockResolvedValueOnce([
        {
          station: "Station One",
          city: "Delhi",
          state: "Delhi",
          country: "India",
          latitude: 28.6139,
          longitude: 77.209,
          lastUpdateRaw: freshTs,
          lastUpdateIso: freshTs,
          officialAqi: 120,
          pollutants: [
            { pollutantId: "PM2.5", min: null, max: null, status: "available", value: 65, unit: "µg/m³" },
            { pollutantId: "PM10", min: null, max: null, status: "available", value: 110, unit: "µg/m³" },
            { pollutantId: "NO2", min: null, max: null, status: "available", value: 32, unit: "µg/m³" },
          ],
        },
      ]);
    const gpsRefetch = await getAirQualityContext({
      latitude: 28.6139,
      longitude: 77.209,
    });
    expect(gpsRefetch.pollutants.length).toBeGreaterThanOrEqual(3);

    // 6. Indoor GOOD tier without cautionTag or sensitivity, skipped status + station city fallback
    const goodCtx = await assembleRoutineContext({
      location: null,
      profile: {
        home: {
          roomsCount: 4,
          purifierStatus: "Yes, active",
          ventilationPreference: "Windows usually open",
          kitchenExhaustStatus: "No exhaust",
          indoorEmissions: [
            "Nearby Traffic / Smoke",
            "Indoor Tobacco Smoking",
            "Solid Fuel / Space Heating",
            "Mosquito Coils / Liquidators",
            "Chemical Cleaners / Sprays",
            "Renovation / Paint / Construction Dust",
          ],
        },
        fieldProvenance: buildProvenance([
          "roomsCount",
          "purifierStatus",
          "ventilationPreference",
          "kitchenExhaustStatus",
          "indoorEmissions",
        ]),
      },
    });
    const goodIndoor = buildIndoorGuidance({
      ...goodCtx,
      severityTier: "GOOD",
      airQualityState: "FRESH",
      airQuality: {
        status: "fresh",
        freshness: "FRESH",
        aqi: 40,
        aqiCategory: "Good",
        aqiStatus: "CALCULATED",
        aqiMethod: "official_cpcb",
        aqiSource: "CPCB (data.gov.in)",
        source: "CPCB (data.gov.in)",
        dominantPollutant: null,
        station: {
          name: "Pune Station",
          city: "Pune",
          state: "Maharashtra",
          distanceKm: 2,
          latitude: 18.5,
          longitude: 73.8,
          observedAt: freshTs,
        },
        pollutants: [],
      },
    });
    expect(goodIndoor.summaryHeadline).toMatch(/Pune/i);

    const skippedHomeIndoor = buildIndoorGuidance({
      ...goodCtx,
      profile: { ...goodCtx.profile, skippedSteps: ["home"] },
      severityTier: "GOOD",
      airQualityState: "FRESH",
    });
    expect(skippedHomeIndoor.summaryHeadline).toMatch(/your area/i);

    // 7. Stage 2 non-array prioritizedActions -> auto-preserves all selected items cleanly
    const nonArrayActionsPlan = await generateOptimizedFinalPlan(
      {
        location: null,
        profile: {},
        selectedP1: [makeItem("p1", "p1-keep", "Keep Outdoor Walk Safe", "high")],
        selectedP2: [makeItem("p2", "p2-keep", "Close Windows During Rush", "recommended")],
        selectedP3: [],
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Preserved plan summary exceeding twelve chars.",
            environmentVsEmissionsNotice: "Exposure and emissions remain separated cleanly.",
            prioritizedActions: "invalid-non-array",
          }),
        }),
      }
    );
    expect(nonArrayActionsPlan.prioritizedActions).toHaveLength(2);

    // 8. Sustainability math helpers + transitUnavailable / budget / Metro maintain + P1 STALE/empty pollutants
    expect(roundImpactKg(0)).toBe(0);
    expect(roundImpactKg(1.236)).toBe(1.24);
    expect(() =>
      divideVehicleFactorByOccupants(
        {
          modeLabel: "Metro / Rail",
          source: "India GHG",
          sourceUrl: "https://example.org",
          pageOrTable: "Table 1",
          referenceYear: "2015",
          notes: "Test",
          boundary: "operational_ttw",
          factorKgCo2PerKm: 0.03,
          unit: "kg CO2 / pax-km",
        },
        2
      )
    ).toThrow(/Cannot divide/i);
    expect(() =>
      divideVehicleFactorByOccupants(
        INDIA_TRANSPORT_EMISSION_FACTORS["Private Car / Cab"] ?? {
          modeLabel: "Private Car / Cab",
          source: "WRI India",
          sourceUrl: "https://example.org",
          pageOrTable: "Table 5",
          referenceYear: "2015",
          notes: "Test",
          boundary: "operational_ttw",
          factorKgCo2PerKm: 0.17,
          unit: "kg CO2 / vehicle-km",
        },
        0
      )
    ).toThrow(/positive integer/i);

    const sustUnavail = buildSustainabilityGuidance({
      ...satCtx,
      airQualityState: "UNAVAILABLE",
      profile: {
        ...satCtx.profile,
        routine: { commuteMode: "Private Car / Cab", publicTransitAccess: "Unavailable" },
      },
    });
    expect(sustUnavail.recommendations.some((r) => /carpool and trip batching/i.test(r.title))).toBe(
      true
    );

    const sustGoodCarTransit = buildSustainabilityGuidance({
      ...satCtx,
      locationContext: {
        hasLocation: true,
        source: "GPS",
        granularity: "PRECISE",
        city: null,
        state: null,
      },
      airQuality: { ...satCtx.airQuality, aqi: null, station: null },
      profile: {
        ...satCtx.profile,
        routine: { commuteMode: "Private Car / Cab", publicTransitAccess: "Available" },
        sustainability: { sustainabilityGoals: ["Cut monthly fuel & cab spend"] },
      },
    });
    expect(sustGoodCarTransit.recommendations.some((r) => /Metro or public bus/i.test(r.title))).toBe(
      true
    );

    const sustMetroMaintain = buildSustainabilityGuidance({
      ...satCtx,
      profile: {
        ...satCtx.profile,
        routine: { commuteMode: "Metro / Rail" },
      },
    });
    expect(sustMetroMaintain.recommendations.some((r) => /primary travel legs/i.test(r.title))).toBe(
      true
    );

    const p1StaleEmpty = buildP1LowEmissionGuidance({
      ...modCtx,
      airQualityState: "STALE",
      airQuality: {
        status: "stale",
        freshness: "STALE",
        aqi: null,
        aqiCategory: null,
        aqiStatus: "CALCULATED",
        aqiMethod: "official_cpcb",
        aqiSource: "CPCB (data.gov.in)",
        source: "CPCB (data.gov.in)",
        dominantPollutant: null,
        station: null,
        pollutants: [],
      },
    });
    expect(p1StaleEmpty.outdoorContext.freshness).toBe("STALE");
    expect(p1StaleEmpty.outdoorContext.limitations.length).toBeGreaterThanOrEqual(2);

    // 9. Sustainability carpool & trip consolidation branches + Air Quality name-stem match & empty pollutants loop + Stage 1 non-string AI items
    const sustNoCar = buildSustainabilityGuidance({
      ...satCtx,
      profile: {
        ...satCtx.profile,
        routine: {
          vehicleOwnership: "No personal vehicle",
          carpoolAccess: "Unavailable",
          publicTransitAccess: "Available",
        },
        sustainability: {
          practicalConstraints: ["Carrying groceries or family passengers"],
        },
      },
    });
    expect(sustNoCar.recommendations.some((r) => /carrying groceries/i.test(r.guidance))).toBe(
      true
    );

    const sustCarpoolGeneral = buildSustainabilityGuidance({
      ...modCtx,
      profile: {
        ...modCtx.profile,
        household: {
          childrenCount: 1,
          members: [{ id: "c", name: "Kid", ageGroup: "child", sensitivities: [] }],
        },
        routine: { commuteMode: "Two-Wheeler / Scooter", workModality: "Office" },
        sustainability: { communityResources: ["Neighborhood carpool group"] },
      },
    });
    expect(sustCarpoolGeneral.recommendations.some((r) => /carpool/i.test(r.title))).toBe(true);

    const sustGeneralNoGroup = buildSustainabilityGuidance({
      ...satCtx,
      profile: {
        ...satCtx.profile,
        routine: { commuteMode: "Two-Wheeler / Scooter", workModality: "Office" },
        sustainability: {},
      },
    });
    expect(sustGeneralNoGroup.recommendations.length).toBeGreaterThan(0);

    // AirQuality: name-stem match (>2km <=8km) + unusable OpenAQ station skipped
    const freshAqTs = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    mockedCpcb.mockResolvedValueOnce([
      {
        station: "Anand Vihar",
        city: "Delhi",
        state: "Delhi",
        country: "India",
        latitude: 28.6469,
        longitude: 77.3164,
        lastUpdateRaw: freshAqTs,
        lastUpdateIso: freshAqTs,
        officialAqi: 180,
        pollutants: [
          { pollutantId: "PM2.5", min: null, max: null, status: "available", value: 90, unit: "µg/m³" },
        ],
      },
    ]);
    mockedOpenAq.mockResolvedValueOnce({
      status: "ok",
      stations: [
        {
          locationId: 301,
          station: "Bad Unusable OpenAQ",
          city: "Delhi",
          state: "Delhi",
          latitude: 28.647,
          longitude: 77.316,
          observedAtIso: "not-a-date",
          isVerifiedGovernment: true,
          pollutants: [],
        },
        {
          locationId: 302,
          station: "Anand Vihar Monitor",
          city: "Delhi",
          state: "Delhi",
          latitude: 28.675,
          longitude: 77.3164,
          observedAtIso: freshAqTs,
          isVerifiedGovernment: true,
          pollutants: [
            {
              pollutantId: "PM10",
              sensorId: 21,
              unit: "µg/m³",
              value: 155,
              observedAtIso: freshAqTs,
              averagingPeriodHours: 24,
              hourlyCoverageCount: 20,
              isCalculationEligibleUnit: true,
            },
          ],
        },
      ],
    });
    const stemMatchRes = await getAirQualityContext(sampleLocation());
    expect(stemMatchRes.source).toMatch(/CPCB/);

    // Stage 1: skipped home + non-string AI recommendation fields -> schema_validation_failed fallback with defaultOverviews
    const nonStringAiBundle = await generateCoordinatedPillarBundle(
      {
        location: sampleLocation(),
        profile: {
          skippedSteps: ["home"],
          routine: {
            commuteMode: "Walking",
            workModality: "Office",
          },
          fieldProvenance: buildProvenance(["commuteMode", "workModality"]),
        },
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            p1Recommendations: [{ title: 1, recommendation: 2, whyItMatches: 3, nextStep: 4 }],
            p2Recommendations: "bad",
            p3Recommendations: [],
          }),
        }),
      }
    );
    expect(nonStringAiBundle.fallbackReason).toBe("schema_validation_failed");

    // 10. Stage 2 fallback >=5 items with duplicate title + persistence SSR window===undefined branches
    const p1Six = Array.from({ length: 5 }, (_, i) =>
      makeItem("p1", `p1-f-${i}`, `Walk Option ${i + 1}`, "recommended")
    );
    const p2Six = Array.from({ length: 6 }, (_, i) =>
      makeItem("p2", `p2-f-${i}`, i === 5 ? "Indoor Option 1" : `Indoor Option ${i + 1}`, "optional")
    );
    const dupFallbackP1 = await generateOptimizedFinalPlan(
      {
        location: null,
        profile: {},
        selectedP1: p1Six,
        selectedP2: [],
        selectedP3: [],
      },
      {
        geminiProviderFn: async () => ({ ok: false, model: "gemini-flash-lite-latest", reason: "timeout" }),
      }
    );
    expect(dupFallbackP1.prioritizedActions[4].priority).toBe("recommended");

    const dupFallbackP2 = await generateOptimizedFinalPlan(
      {
        location: null,
        profile: {},
        selectedP1: [],
        selectedP2: p2Six,
        selectedP3: [],
      },
      {
        geminiProviderFn: async () => ({ ok: false, model: "gemini-flash-lite-latest", reason: "timeout" }),
      }
    );
    expect(dupFallbackP2.prioritizedActions).toHaveLength(5);
    expect(dupFallbackP2.prioritizedActions[4].priority).toBe("optional");

    // Persistence SSR (node env: window === undefined)
    expect(loadPersistedMvpState()).toBeNull();
    expect(() => savePersistedMvpState({} as never)).not.toThrow();
    expect(() => clearPersistedMvpState()).not.toThrow();

    // 11. UnifiedPlan station.city fallback + carryingCargo + FinalPlan dailySchedule non-array & unknown-slot + custom transport factor table
    const thaneCtx = await assembleRoutineContext({
      location: {
        source: "GPS",
        granularity: "PRECISE",
        latitude: 19.2183,
        longitude: 72.9781,
        accuracyMeters: 20,
      },
      profile: {
        sustainability: {
          practicalConstraints: ["Carrying groceries or family passengers"],
        },
        fieldProvenance: buildProvenance(["practicalConstraints"]),
      },
    });
    const thanePlan = buildDailyRoutinePlanFromContext({
      ...thaneCtx,
      severityTier: "POOR",
      airQualityState: "FRESH",
      airQuality: {
        status: "fresh",
        freshness: "FRESH",
        aqi: 210,
        aqiCategory: "Poor",
        aqiStatus: "CALCULATED",
        aqiMethod: "official_cpcb",
        aqiSource: "CPCB (data.gov.in)",
        source: "CPCB (data.gov.in)",
        dominantPollutant: "PM2.5",
        station: {
          name: "Upvan Station",
          city: "Thane",
          state: "Maharashtra",
          distanceKm: 1.4,
          latitude: 19.22,
          longitude: 72.97,
          observedAt: new Date().toISOString(),
        },
        pollutants: [],
      },
    });
    expect(thanePlan.unifiedPlan?.situationOverview).toMatch(/Thane/i);
    expect(thanePlan.unifiedPlan?.environmentalContextSummary).toMatch(/Upvan Station/i);

    const nonArraySchedPlan = await generateOptimizedFinalPlan(
      { location: null, profile: {}, selectedP1: [p1Six[0]], selectedP2: [], selectedP3: [] },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Plan with non-array dailySchedule handled safely.",
            environmentVsEmissionsNotice: "Separated domains maintained strictly.",
            prioritizedActions: [],
            dailySchedule: "not-an-array",
          }),
        }),
      }
    );
    expect(nonArraySchedPlan.dailySchedule).toHaveLength(1);
    expect(nonArraySchedPlan.dailySchedule[0].actions).toContain("Walk Option 1");

    const mixedSlotSchedPlan = await generateOptimizedFinalPlan(
      { location: null, profile: {}, selectedP1: [p1Six[0]], selectedP2: [], selectedP3: [] },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Plan filtering invalid slot ids while defaulting labels cleanly.",
            environmentVsEmissionsNotice: "Separated domains maintained strictly.",
            prioritizedActions: [],
            dailySchedule: [
              { slotId: "unknown-slot", label: "Ignored", timeWindow: "00:00", actions: ["x"] },
              {
                slotId: "morning",
                label: "",
                timeWindow: "",
                actions: ["Safe morning indoor check."],
              },
            ],
          }),
        }),
      }
    );
    expect(mixedSlotSchedPlan.dailySchedule).toHaveLength(1);
    expect(mixedSlotSchedPlan.dailySchedule[0].label).toBe("");

    const singleLegImpact = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: 10,
      isRoundTrip: false,
      factorTable: {
        "Private Car / Cab": {
          modeLabel: "Private Car / Cab",
          factorKgCo2PerKm: 0.14,
          unit: "kg CO2 / vehicle-km",
          boundary: "operational_ttw",
          source: "WRI India",
          sourceUrl: "https://example.org",
          pageOrTable: "Table 5",
          referenceYear: "2015",
          notes: "Test",
        },
      },
    });
    expect(singleLegImpact.status).toBe("missing_emission_factor");

    const calculatedSingleLeg = calculateTransportImpactEstimate({
      commuteMode: "Private Car / Cab",
      commuteDistanceKm: 10,
      isRoundTrip: false,
      factorTable: INDIA_TRANSPORT_EMISSION_FACTORS,
    });
    expect(calculatedSingleLeg.status).toBe("calculated");

    // Additional uncovered validator / AQ coordinate / Stage 2 guardrail branches
    await expect(
      getAirQualityContext({ latitude: 999, longitude: 77 })
    ).rejects.toThrow();

    expect(() =>
      validateDailyRoutineRequest({
        location: sampleLocation(),
        profile: { household: { householdScheduleFocus: "bad" } },
      })
    ).toThrow(/householdScheduleFocus/i);
    expect(() =>
      validateDailyRoutineRequest({
        location: sampleLocation(),
        profile: { household: { hasPetsOrAllergens: "yes" } },
      })
    ).toThrow(/hasPetsOrAllergens/i);
    expect(() =>
      validateDailyRoutineRequest({
        location: sampleLocation(),
        profile: { routine: { alternativeMode: "Teleport" } },
      })
    ).toThrow(/alternativeMode/i);

    const validatedFocusAndPets = validateDailyRoutineRequest({
      location: sampleLocation(),
      profile: {
        household: {
          householdScheduleFocus: ["Young children school runs"],
          hasPetsOrAllergens: true,
        },
        routine: {
          alternativeMode: "Metro / Rail",
        },
        fieldProvenance: {
          householdScheduleFocus: "user_confirmed",
          hasPetsOrAllergens: "user_confirmed",
          alternativeMode: "user_confirmed",
        },
      },
    });
    expect(validatedFocusAndPets.profile.household?.hasPetsOrAllergens).toBe(true);
    expect(validatedFocusAndPets.profile.routine?.alternativeMode).toBe("Metro / Rail");

    const optionalGuardrailPlan = await generateOptimizedFinalPlan(
      {
        location: sampleLocation(),
        profile: {
          routine: { commuteMode: "Walking" },
          fieldProvenance: { commuteMode: "user_confirmed" },
        },
        selectedP1: [p1Six[0]],
        selectedP2: [],
        selectedP3: [],
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            executiveSummary: "Plan handling optional priority and guardrail note sanitization.",
            environmentVsEmissionsNotice: "Separated domains strictly.",
            prioritizedActions: [
              {
                id: "p1-guardrail-reject",
                pillar: "p1",
                title: "Unsafe medical claim",
                action: "Stop inhaler and take herbal medicine instead.",
                whyItFitsYou: "Unsafe advice that must be filtered.",
                nextStep: "Consult a doctor instead.",
                evidenceNote: "Medical dosage cure claim",
                priority: "high",
              },
              {
                id: "p1-opt-1",
                sourceRecommendationId: p1Six[0].id,
                pillar: "p1",
                title: "Plan outdoor errands cleanly",
                action: "Use lower-exposure walking routes away from heavy traffic.",
                whyItFitsYou: "Aligns with your confirmed walking commute.",
                nextStep: "Check morning AQI before leaving.",
                evidenceNote: "Exposure-reduction step aligned with local AQI.",
                priority: "optional",
              },
              {
                pillar: "p1",
                title: "Adjust errand timing",
                action: "Group afternoon errands outside peak traffic hours.",
                whyItFitsYou: "Helps reduce kerbside exposure on busy roads.",
                nextStep: "Schedule errands in a single cleaner window.",
                priority: "unknown_priority",
              },
            ],
            dailySchedule: [],
          }),
        }),
      }
    );
    expect(optionalGuardrailPlan.prioritizedActions).toHaveLength(2);
    expect(optionalGuardrailPlan.prioritizedActions[0].priority).toBe("optional");
    expect(optionalGuardrailPlan.prioritizedActions[1].priority).toBe("recommended");

    const nullLocBundle = await generateCoordinatedPillarBundle(
      {
        location: null,
        profile: {
          routine: {
            commuteMode: "Walking",
            workModality: "Office",
          },
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
          },
        },
      },
      {
        geminiProviderFn: async () => ({
          ok: false,
          reason: "missing_api_key",
          model: null,
        }),
      }
    );
    expect(nullLocBundle.p1Recommendations.length).toBeGreaterThan(0);
  });
});
