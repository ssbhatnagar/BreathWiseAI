/**
 * @jest-environment node
 */
import { buildIndoorGuidance } from "@/backend/services/indoor-guidance.service";
import { buildSustainabilityGuidance } from "@/backend/services/sustainability.service";
import { generateCoordinatedPillarBundle } from "@/backend/services/pillar-bundle.service";
import { generateOptimizedFinalPlan } from "@/backend/services/final-plan.service";
import { buildDailyRoutinePlanFromContext } from "@/backend/services/daily-routine.service";
import { assembleRoutineContext } from "@/backend/services/routine-context.service";
import {
  validateCoordinatedPillarBundleRequest,
  validateDailyRoutineRequest,
  validateOptimizedFinalPlanRequest,
} from "@/shared/validators/routine.validator";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(),
  };
});

describe("Validator, Stage 1/2 Fallback, Indoor & Sustainability Branch Coverage", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    process.env.GEMINI_API_KEY = "test-key";
  });

  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it("validates home, household, routine, sustainability, and final-plan error paths cleanly", () => {
    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { home: { hasAirPurifier: "yes" } },
      })
    ).toThrow(/Invalid hasAirPurifier/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { home: { roomsCount: 25 } },
      })
    ).toThrow(/roomsCount/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { home: { hasBalconyOrTerrace: "nope" } },
      })
    ).toThrow(/hasBalconyOrTerrace/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { home: { indoorEmissions: "Gas" } },
      })
    ).toThrow(/indoorEmissions/i);

    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: { household: { members: "not-array" } },
      })
    ).toThrow(/household members/i);

    const validatedBundleReq = validateCoordinatedPillarBundleRequest({
      location: null,
      profile: {
        household: {
          members: [{ id: "m1", name: "Maya", ageGroup: "senior", sensitivities: ["Cardiac Sensitivity"] }],
        },
        home: {
          homeType: "Apartment / High-Rise",
          roomsCount: 4,
          hasBalconyOrTerrace: true,
          crossVentilationSupport: "Cross-breeze windows",
          kitchenExhaustStatus: "No exhaust",
          purifierUsageHabit: "Continuous on hazy days",
          cleaningHabit: "Dry sweeping / broom",
          ventilationTimingHabit: "Keep mostly sealed",
          indoorPlantsPresent: true,
        },
        routine: {
          commuteMode: "Private Car / Cab",
          departureWindow: "8:00 – 10:00 AM",
          workModality: "Hybrid",
          vehicleOwnership: "Own electric vehicle",
          vehicleFuelType: "Electric",
          evChargingAccess: "Available",
          publicTransitAccess: "Available",
          carpoolAccess: "Available",
          activityFrequency: "Daily",
          activityTimeWindow: "Early Morning",
          commuteFrequencyDaysPerWeek: 5,
          oneWayDistanceKm: 16,
          isRoundTrip: true,
        },
        sustainability: {
          currentSustainableHabits: ["Already use Metro / bus"],
          wasteAndRecyclingHabit: "Segregate & recycle regularly",
          energyUsageHabit: "Daylight & fans first",
          shoppingPreference: "Local markets & bulk refills",
          communityResources: ["Nearby Metro / bus stop"],
          practicalConstraints: ["Budget-conscious options preferred"],
          sustainabilityGoals: ["Lower household carbon footprint"],
        },
        skippedSteps: [],
        fieldProvenance: {
          members: "user_modified",
          homeType: "user_modified",
          roomsCount: "user_modified",
          hasBalconyOrTerrace: "user_modified",
          crossVentilationSupport: "user_modified",
          kitchenExhaustStatus: "user_modified",
          purifierUsageHabit: "user_modified",
          cleaningHabit: "user_modified",
          ventilationTimingHabit: "user_modified",
          indoorPlantsPresent: "user_modified",
          commuteMode: "user_modified",
          departureWindow: "user_modified",
          workModality: "user_modified",
          vehicleOwnership: "user_modified",
          vehicleFuelType: "user_modified",
          evChargingAccess: "user_modified",
          publicTransitAccess: "user_modified",
          carpoolAccess: "user_modified",
          activityFrequency: "user_modified",
          activityTimeWindow: "user_modified",
          commuteFrequencyDaysPerWeek: "user_modified",
          oneWayDistanceKm: "user_modified",
          isRoundTrip: "user_modified",
          currentSustainableHabits: "user_modified",
          wasteAndRecyclingHabit: "user_modified",
          energyUsageHabit: "user_modified",
          shoppingPreference: "user_modified",
          communityResources: "user_modified",
          practicalConstraints: "user_modified",
          sustainabilityGoals: "user_modified",
        },
      },
      droppedKeys: { p1: ["k1"] },
      regenerateTarget: "p2",
    });
    expect(validatedBundleReq.regenerateTarget).toBe("p2");

    const finalReq = validateOptimizedFinalPlanRequest({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      selectedP1: [
        "bad-entry",
        { id: "x1", title: "Walk", recommendation: "Walk outdoors safely.", whyItMatches: "Fit", nextStep: "Do", cautionOrLimit: "Only low AQI" },
      ],
      selectedP2: null,
      selectedP3: [],
      droppedKeys: {},
      userEditNotes: "Prefer morning reminders",
    });
    expect(finalReq.selectedP1).toHaveLength(1);
    expect(finalReq.selectedP2).toEqual([]);
    expect(finalReq.userEditNotes).toBe("Prefer morning reminders");
  });

  it("exercises Stage 1 & Stage 2 fallback branches (provider failure, invalid JSON, non-object schema, dropped keys, empty selection)", async () => {
    const baseInput = {
      location: null,
      profile: {
        household: {
          adultsCount: 2,
          childrenCount: 2,
          seniorsCount: 1,
          members: [{ id: "m1", name: "A", ageGroup: "child" as const, sensitivities: ["Asthma / Sensitive Airways" as const] }],
          hasPetsOrAllergens: true,
        },
        home: {
          homeType: "Independent House" as const,
          roomsCount: 5,
          ventilationPreference: "Sealed during smog" as const,
          kitchenExhaustStatus: "No exhaust" as const,
          cleaningHabit: "Dry sweeping / broom" as const,
          indoorEmissions: ["Gas / Open Flame Cooking" as const, "Incense / Dhoop" as const],
        },
        skippedSteps: [],
        fieldProvenance: {
          adultsCount: "user_modified" as const,
          childrenCount: "user_modified" as const,
          seniorsCount: "user_modified" as const,
          members: "user_modified" as const,
          hasPetsOrAllergens: "user_modified" as const,
          homeType: "user_modified" as const,
          roomsCount: "user_modified" as const,
          ventilationPreference: "user_modified" as const,
          kitchenExhaustStatus: "user_modified" as const,
          cleaningHabit: "user_modified" as const,
          indoorEmissions: "user_modified" as const,
        },
      },
    };

    // 1. Provider error fallback
    const stage1Err = await generateCoordinatedPillarBundle(baseInput, {
      geminiProviderFn: async () => ({
        ok: false,
        reason: "timeout",
        model: "gemini-flash-lite-latest",
      }),
    });
    expect(stage1Err.generationMode).toBe("deterministic_fallback");
    expect(stage1Err.fallbackReason).toBe("timeout");

    // 2. Invalid JSON fallback
    const stage1BadJson = await generateCoordinatedPillarBundle(baseInput, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: "{broken",
      }),
    });
    expect(stage1BadJson.fallbackReason).toBe("invalid_json");

    // 3. Non-object schema failure
    const stage1BadShape = await generateCoordinatedPillarBundle(baseInput, {
      geminiProviderFn: async () => ({
        ok: true,
        model: "gemini-flash-lite-latest",
        rawText: "[1,2,3]",
      }),
    });
    expect(stage1BadShape.fallbackReason).toBe("schema_validation_failed");

    // 4. Stage 2 empty selections short-circuit & provider/JSON/schema fallbacks
    const stage2Empty = await generateOptimizedFinalPlan({
      ...baseInput,
      selectedP1: [],
      selectedP2: [],
      selectedP3: [],
      droppedKeys: {},
    });
    expect(stage2Empty.prioritizedActions).toEqual([]);
    expect(stage2Empty.includedPillars).toEqual([]);

    const selectedOne = stage1Err.p1Recommendations.slice(0, 1);
    const stage2BadJson = await generateOptimizedFinalPlan(
      {
        ...baseInput,
        selectedP1: selectedOne,
        selectedP2: [],
        selectedP3: [],
        droppedKeys: {},
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: "not-json",
        }),
      }
    );
    expect(stage2BadJson.mode).toBe("deterministic_fallback");
    expect(stage2BadJson.prioritizedActions.length).toBeGreaterThanOrEqual(1);

    const stage2BadSchema = await generateOptimizedFinalPlan(
      {
        ...baseInput,
        selectedP1: selectedOne,
        selectedP2: [],
        selectedP3: [],
        droppedKeys: {},
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify(["unexpected-array"]),
        }),
      }
    );
    expect(stage2BadSchema.mode).toBe("deterministic_fallback");

    // 5. Direct indoor & sustainability complex combinations
    const ctx = await assembleRoutineContext(baseInput);
    const indoor = buildIndoorGuidance(ctx);
    expect(indoor.recommendations.length).toBeGreaterThanOrEqual(2);
    const sustainability = buildSustainabilityGuidance(ctx);
    expect(sustainability).toBeDefined();
    const plan = buildDailyRoutinePlanFromContext(ctx);
    expect(plan.unifiedPlan?.prioritizedActions.length).toBeGreaterThanOrEqual(1);
  });
});
