/**
 * @jest-environment node
 */
import * as airQualityService from "@/backend/services/air-quality.service";
import { POST as generateBundlePost } from "@/app/api/recommendations/generate/route";
import { POST as finalPlanPost } from "@/app/api/recommendations/final-plan/route";
import {
  GEMINI_PILLAR_BUNDLE_SCHEMA,
  buildDropKey,
  generateCoordinatedPillarBundle,
} from "@/backend/services/pillar-bundle.service";
import {
  GEMINI_FINAL_PLAN_SCHEMA,
  generateOptimizedFinalPlan,
} from "@/backend/services/final-plan.service";
import type { AirQualityResponse } from "@/shared/types/api";
import {
  MAX_HOUSEHOLD_MEMBERS,
  type HouseholdMemberInput,
} from "@/shared/types/routine";
import { validateDailyRoutineRequest } from "@/shared/validators/routine.validator";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(),
  };
});

function makeFreshAqi(city: string, state: string, aqi: number): AirQualityResponse {
  return {
    status: "fresh",
    freshness: "FRESH",
    aqi,
    aqiCategory: aqi > 200 ? "Poor" : aqi > 100 ? "Moderate" : "Satisfactory",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    dominantPollutant: "PM2.5",
    station: {
      name: `${city} Central Monitoring Station`,
      city,
      state,
      distanceKm: 1.8,
      latitude: 28.6139,
      longitude: 77.209,
      observedAt: "2026-11-29T08:00:00.000Z",
    },
    pollutants: [
      {
        pollutantId: "PM2.5",
        value: 74,
        min: null,
        max: null,
        unit: "ug/m3",
        status: "available",
      },
      {
        pollutantId: "PM10",
        value: 118,
        min: null,
        max: null,
        unit: "ug/m3",
        status: "available",
      },
    ],
    source: "CPCB (data.gov.in)",
  };
}

function collectForbiddenSchemaKeys(
  node: unknown,
  forbiddenKeys: Set<string>,
  found: string[] = []
): string[] {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectForbiddenSchemaKeys(item, forbiddenKeys, found);
    }
    return found;
  }
  if (typeof node === "object" && node !== null) {
    for (const [k, v] of Object.entries(node)) {
      if (forbiddenKeys.has(k)) {
        found.push(k);
      }
      if (k === "additionalProperties" && v === false) {
        found.push("additionalProperties:false");
      }
      collectForbiddenSchemaKeys(v, forbiddenKeys, found);
    }
  }
  return found;
}

function makeMembers(
  adults: number,
  children: number,
  seniors: number
): HouseholdMemberInput[] {
  const members: HouseholdMemberInput[] = [];
  for (let i = 1; i <= adults; i += 1) {
    members.push({
      id: `a-${i}`,
      name: `Adult ${i}`,
      ageGroup: "adult",
      sensitivities: i === 1 ? ["Asthma / Sensitive Airways"] : [],
    });
  }
  for (let i = 1; i <= children; i += 1) {
    members.push({
      id: `c-${i}`,
      name: `Child ${i}`,
      ageGroup: "child",
      sensitivities: [],
    });
  }
  for (let i = 1; i <= seniors; i += 1) {
    members.push({
      id: `s-${i}`,
      name: `Senior ${i}`,
      ageGroup: "senior",
      sensitivities: ["Cardiac Sensitivity"],
    });
  }
  return members;
}

function withFullProvenance<
  T extends {
    household?: Record<string, unknown>;
    home?: Record<string, unknown>;
    routine?: Record<string, unknown>;
    sustainability?: Record<string, unknown>;
    skippedSteps?: string[];
  },
>(profile: T): T & { fieldProvenance: Record<string, "user_modified"> } {
  const fieldProvenance: Record<string, "user_modified"> = {};
  for (const domain of [
    profile.household,
    profile.home,
    profile.routine,
    profile.sustainability,
  ]) {
    if (!domain) continue;
    for (const [k, v] of Object.entries(domain)) {
      if (v !== undefined) {
        fieldProvenance[k] = "user_modified";
      }
    }
  }
  return {
    ...profile,
    fieldProvenance,
  };
}

describe("Stage 1 & Stage 2 Recommendations Integration — 5 Persona Scenarios & DEF-01/02/04 Regressions", () => {
  const mockedGetAqi =
    airQualityService.getAirQualityContext as jest.MockedFunction<
      typeof airQualityService.getAirQualityContext
    >;

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
  });

  it("DEF-02: Stage 1 & Stage 2 Gemini schemas exclude minItems/maxItems/additionalProperties:false constraints", () => {
    const forbidden = new Set(["minItems", "maxItems"]);
    expect(collectForbiddenSchemaKeys(GEMINI_PILLAR_BUNDLE_SCHEMA, forbidden)).toEqual([]);
    expect(collectForbiddenSchemaKeys(GEMINI_FINAL_PLAN_SCHEMA, forbidden)).toEqual([]);
  });

  it("Scenario 1 (Solo Working Woman — Bengaluru): coordinates Stage 1 -> Stage 2 HTTP API flow end-to-end", async () => {
    mockedGetAqi.mockResolvedValue(makeFreshAqi("Bengaluru", "Karnataka", 92));

    const requestBody = {
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: null,
        city: "Bengaluru",
        state: "Karnataka",
      },
      profile: withFullProvenance({
        household: {
          adultsCount: 1,
          childrenCount: 0,
          seniorsCount: 0,
          members: makeMembers(1, 0, 0),
          sensitivities: ["Asthma / Sensitive Airways"],
        },
        home: {
          homeType: "Apartment / High-Rise",
          roomsCount: 2,
          hasBalconyOrTerrace: true,
          crossVentilationSupport: "Cross-breeze windows",
          ventilationPreference: "Windows usually open",
          indoorEmissions: ["Gas / Open Flame Cooking"],
          cleaningHabit: "Wet mop & damp cloth",
          indoorPlantsPresent: true,
        },
        routine: {
          lifestyleCategory: "Office worker",
          lifestyleAssignments: [{ category: "Office Worker", memberIds: ["a-1"] }],
          commuteMode: "Two-Wheeler / Scooter",
          departureWindow: "8:00 – 10:00 AM",
          commuteFrequencyDaysPerWeek: 5,
          vehicleOwnership: "Own two-wheeler",
          vehicleFuelType: "Petrol",
          publicTransitAccess: "Available",
          outdoorActivities: ["Walking"],
          activityTimeWindow: "Early Morning",
        },
        skippedSteps: [],
      }),
    };

    const genRes = await generateBundlePost(
      new Request("http://localhost:3000/api/recommendations/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      })
    );
    expect(genRes.status).toBe(200);
    const genJson = await genRes.json();
    expect(genJson.ok).toBe(true);
    expect(genJson.data.engineVersion).toBe("pillar-bundle-v1");
    expect(genJson.data.p1Recommendations.length).toBeGreaterThanOrEqual(2);
    expect(genJson.data.p2Recommendations.length).toBeGreaterThanOrEqual(2);
    expect(genJson.data.p3Recommendations.length).toBeGreaterThanOrEqual(2);

    const finalRes = await finalPlanPost(
      new Request("http://localhost:3000/api/recommendations/final-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...requestBody,
          selectedP1: genJson.data.p1Recommendations.slice(0, 2),
          selectedP2: genJson.data.p2Recommendations.slice(0, 2),
          selectedP3: genJson.data.p3Recommendations.slice(0, 1),
          droppedKeys: {},
        }),
      })
    );
    expect(finalRes.status).toBe(200);
    const finalJson = await finalRes.json();
    expect(finalJson.ok).toBe(true);
    expect(finalJson.data.engineVersion).toBe("final-plan-v1");
    expect(finalJson.data.includedPillars).toEqual(["p1", "p2", "p3"]);
    expect(finalJson.data.prioritizedActions.length).toBe(5);
  });

  it("Scenario 2 & DEF-01 (Large Family — 14 Members & 20-member cap): accepts 14 & 20 members cleanly and rejects 21", async () => {
    mockedGetAqi.mockResolvedValue(makeFreshAqi("Jaipur", "Rajasthan", 168));
    expect(MAX_HOUSEHOLD_MEMBERS).toBe(20);

    const members14 = makeMembers(6, 5, 3);
    expect(members14).toHaveLength(14);

    const validated14 = validateDailyRoutineRequest({
      location: null,
      profile: withFullProvenance({
        household: {
          adultsCount: 6,
          childrenCount: 5,
          seniorsCount: 3,
          members: members14,
          sensitivities: ["Asthma / Sensitive Airways", "Cardiac Sensitivity"],
        },
        skippedSteps: [],
      }),
    });
    expect(validated14.profile.household?.members).toHaveLength(14);

    const bundle14 = await generateCoordinatedPillarBundle({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 26.9124,
        longitude: 75.7873,
        accuracyMeters: null,
        city: "Jaipur",
        state: "Rajasthan",
      },
      profile: withFullProvenance({
        household: {
          adultsCount: 6,
          childrenCount: 5,
          seniorsCount: 3,
          members: members14,
          sensitivities: ["Asthma / Sensitive Airways", "Cardiac Sensitivity"],
        },
        home: {
          homeType: "Independent House",
          roomsCount: 6,
          ventilationPreference: "Sealed during smog",
          indoorEmissions: ["Gas / Open Flame Cooking", "Incense / Dhoop"],
        },
        skippedSteps: [],
      }),
    });
    expect(bundle14.p1Recommendations.length).toBeGreaterThanOrEqual(2);
    expect(bundle14.p2Recommendations.length).toBeGreaterThanOrEqual(2);

    const members20 = makeMembers(10, 6, 4);
    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: withFullProvenance({
          household: { members: members20 },
          skippedSteps: [],
        }),
      })
    ).not.toThrow();

    const members21 = makeMembers(10, 6, 5);
    expect(() =>
      validateDailyRoutineRequest({
        location: null,
        profile: withFullProvenance({
          household: { members: members21 },
          skippedSteps: [],
        }),
      })
    ).toThrow(/at most 20 individuals/i);
  });

  it("Scenario 3 (Multigenerational Family w/ 0 P3 selections): never forces unselected P3 into Final Report", async () => {
    mockedGetAqi.mockResolvedValue(makeFreshAqi("New Delhi", "Delhi", 265));

    const payload = {
      location: {
        source: "MANUAL" as const,
        granularity: "CITY" as const,
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: null,
        city: "New Delhi",
        state: "Delhi",
      },
      profile: withFullProvenance({
        household: {
          adultsCount: 2,
          childrenCount: 2,
          seniorsCount: 2,
          members: makeMembers(2, 2, 2),
          sensitivities: ["Asthma / Sensitive Airways", "Cardiac Sensitivity"],
        },
        home: {
          homeType: "Apartment / High-Rise" as const,
          ventilationPreference: "Sealed during smog" as const,
        },
        skippedSteps: [],
      }),
    };

    const stage1 = await generateCoordinatedPillarBundle(payload);
    const stage2 = await generateOptimizedFinalPlan({
      ...payload,
      selectedP1: stage1.p1Recommendations.slice(0, 2),
      selectedP2: stage1.p2Recommendations.slice(0, 2),
      selectedP3: [],
      droppedKeys: {},
    });

    expect(stage2.includedPillars).toEqual(["p1", "p2"]);
    expect(stage2.prioritizedActions.every((a) => a.pillar !== "p3")).toBe(true);
    expect(stage2.emptyPillarNotice).toMatch(/No selections included from Sustainability/i);
  });

  it("Scenario 4 & DEF-04 (Remote Working Couple — Mumbai): zero car/cold-start petrol commute leakage", async () => {
    mockedGetAqi.mockResolvedValue(makeFreshAqi("Mumbai", "Maharashtra", 124));

    const bundle = await generateCoordinatedPillarBundle({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 19.076,
        longitude: 72.8777,
        accuracyMeters: null,
        city: "Mumbai",
        state: "Maharashtra",
      },
      profile: withFullProvenance({
        household: {
          adultsCount: 2,
          childrenCount: 0,
          seniorsCount: 0,
          members: makeMembers(2, 0, 0),
          sensitivities: [],
        },
        routine: {
          lifestyleCategory: "Remote worker",
          lifestyleAssignments: [{ category: "Remote Worker", memberIds: ["a-1", "a-2"] }],
          workModality: "Remote / Home",
          vehicleOwnership: "No personal vehicle",
          publicTransitAccess: "Available",
          carpoolAccess: "Unavailable",
        },
        skippedSteps: [],
      }),
    });

    const p1Text = bundle.p1Recommendations
      .map((i) => `${i.title} ${i.recommendation} ${i.whyItMatches}`)
      .join(" ");
    const p3Text = bundle.p3Recommendations
      .map((i) => `${i.title} ${i.recommendation} ${i.whyItMatches}`)
      .join(" ");

    expect(p1Text).not.toMatch(/cold-start petrol|personal car drives/i);
    expect(p3Text).not.toMatch(/share regular rides with nearby commuters/i);
    expect(bundle.p3Recommendations.some((i) => i.id === "p3-carpool-general")).toBe(
      false
    );
  });

  it("Scenario 5 & DEF-04 (College Student & Budget Household — Chennai): zero Office misattribution", async () => {
    mockedGetAqi.mockResolvedValue(makeFreshAqi("Chennai", "Tamil Nadu", 78));

    const bundle = await generateCoordinatedPillarBundle({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 13.0827,
        longitude: 80.2707,
        accuracyMeters: null,
        city: "Chennai",
        state: "Tamil Nadu",
      },
      profile: withFullProvenance({
        household: {
          adultsCount: 1,
          childrenCount: 0,
          seniorsCount: 0,
          members: makeMembers(1, 0, 0),
          sensitivities: [],
        },
        routine: {
          lifestyleCategory: "Student",
          lifestyleAssignments: [{ category: "Student", memberIds: ["a-1"] }],
          commuteMode: "Metro / Rail",
          vehicleOwnership: "No personal vehicle",
          publicTransitAccess: "Available",
        },
        sustainability: {
          practicalConstraints: ["Budget-conscious options preferred"],
        },
        skippedSteps: [],
      }),
    });

    const combinedText = [
      ...bundle.p1Recommendations,
      ...bundle.p2Recommendations,
      ...bundle.p3Recommendations,
    ]
      .map((i) => `${i.title} ${i.recommendation} ${i.whyItMatches}`)
      .join(" ");

    expect(combinedText).not.toMatch(/Confirmed setting:\s*Office/i);
    expect(combinedText).not.toMatch(/cold-start petrol/i);
  });

  it("DEF-02: Stage 1 & Stage 2 parse valid Gemini JSON cleanly and fail closed on unsafe claims", async () => {
    mockedGetAqi.mockResolvedValue(makeFreshAqi("Delhi", "Delhi", 210));
    process.env.GEMINI_API_KEY = "test-key";

    const validStage1 = await generateCoordinatedPillarBundle(
      {
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: null,
          city: "Delhi",
          state: "Delhi",
        },
        profile: {
          household: { members: makeMembers(1, 0, 0) },
          skippedSteps: [],
          fieldProvenance: { members: "user_modified" },
        },
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            p1Recommendations: [
              {
                category: "exposure_timing",
                priority: "high",
                title: "Shift walks past 9 AM",
                recommendation: "Reschedule your morning walk until afternoon dispersion improves.",
                whyItMatches: "Delhi PM2.5 is currently elevated around AQI 210.",
                nextStep: "Set an afternoon reminder today.",
                timingOrFrequency: "Afternoon window",
              },
            ],
            p2Recommendations: [
              {
                category: "ventilation",
                priority: "recommended",
                title: "Close road-facing windows briefly",
                recommendation: "Keep traffic-facing windows closed during peak evening rush.",
                whyItMatches: "Reduces outdoor road dust infiltration.",
                nextStep: "Latch front windows at 5 PM.",
              },
            ],
            p3Recommendations: [
              {
                category: "low_emission_travel",
                priority: "recommended",
                title: "Group local market errands",
                recommendation: "Combine evening errands into one walkable loop.",
                whyItMatches: "Supports lower neighborhood tailpipe emissions.",
                nextStep: "List items before leaving.",
              },
            ],
            pillarOverviewNotes: {
              p1: "Timed to lower afternoon particulates.",
              p2: "Focused on source control.",
              p3: "Realistic low-emission habits.",
            },
          }),
        }),
      }
    );

    expect(validStage1.generationMode).toBe("gemini");
    expect(validStage1.fallbackReason).toBeNull();
    expect(validStage1.p1Recommendations[0]?.sourceMode).toBe("gemini");

    // Safety guardrail fail-closed check when Gemini fabricates medical / indoor sensor claim
    const rejectedStage1 = await generateCoordinatedPillarBundle(
      {
        location: null,
        profile: {
          household: { members: makeMembers(1, 0, 0) },
          skippedSteps: [],
          fieldProvenance: { members: "user_modified" },
        },
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            p1Recommendations: [
              {
                category: "exposure_timing",
                priority: "high",
                title: "Unsafe medical guarantee",
                recommendation: "This guarantees immunity and cures asthma permanently.",
                whyItMatches: "Guaranteed cure claim.",
                nextStep: "Stop prescribed inhaler today.",
              },
            ],
            p2Recommendations: [
              {
                category: "ventilation",
                priority: "recommended",
                title: "Safe vent item",
                recommendation: "Ventilate kitchen while cooking with exhaust fan on.",
                whyItMatches: "Helps remove cooking smoke.",
                nextStep: "Switch on fan while frying.",
              },
            ],
            p3Recommendations: [
              {
                category: "waste_reduction",
                priority: "optional",
                title: "Avoid open burning",
                recommendation: "Dispose of yard waste in covered municipal bins rather than burning.",
                whyItMatches: "Prevents local smoke buildup.",
                nextStep: "Use covered bin.",
              },
            ],
            pillarOverviewNotes: {
              p1: "Overview p1.",
              p2: "Overview p2.",
              p3: "Overview p3.",
            },
          }),
        }),
      }
    );
    expect(rejectedStage1.p1Recommendations.every((i) => i.sourceMode === "rule_based")).toBe(true);
    expect(rejectedStage1.p1Recommendations.some((i) => /cures asthma/i.test(i.recommendation))).toBe(false);

    // Build drop key helper + route invalid JSON returns 400
    expect(buildDropKey("p1", "exposure_timing", "Shift Morning Walk!")).toBe(
      "p1:exposure_timing:shift-morning-walk"
    );
    const badJsonRes = await generateBundlePost(
      new Request("http://localhost:3000/api/recommendations/generate", {
        method: "POST",
        body: "{not-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    const badFinalJsonRes = await finalPlanPost(
      new Request("http://localhost:3000/api/recommendations/final-plan", {
        method: "POST",
        body: "{not-json",
      })
    );
    expect(badFinalJsonRes.status).toBe(400);

    // Stage 2 valid Gemini synthesis & safety guardrail check
    const validStage2 = await generateOptimizedFinalPlan(
      {
        location: null,
        profile: {
          household: { members: makeMembers(1, 0, 0) },
          skippedSteps: [],
          fieldProvenance: { members: "user_modified" },
        },
        selectedP1: validStage1.p1Recommendations.slice(0, 1),
        selectedP2: [],
        selectedP3: [],
        droppedKeys: {},
      },
      {
        geminiProviderFn: async () => ({
          ok: true,
          model: "gemini-flash-lite-latest",
          rawText: JSON.stringify({
            headline: "Your Focused Daily Air Plan",
            executiveSummary: "Synthesized strictly from your selected outdoor step.",
            environmentVsEmissionsNotice: "Exposure guidance is separated from emission-reduction habits.",
            dailySchedule: [
              {
                slotId: "afternoon",
                label: "Afternoon",
                timeWindow: "1:00 - 4:00 PM",
                actions: ["Take short walk during clearer dispersion window."],
              },
            ],
            prioritizedActions: [
              {
                pillar: "p1",
                priority: "high",
                title: "Shift walks past 9 AM",
                action: "Move brisk outdoor walking to midday or afternoon.",
                whyItFitsYou: "Based strictly on your selected exposure timing step.",
                nextStep: "Walk after lunch today.",
                evidenceNote: "Grounded in general particulate dispersion patterns.",
              },
            ],
            conflictNotes: [],
          }),
        }),
      }
    );
    expect(validStage2.mode).toBe("ai_enhanced");
    expect(validStage2.prioritizedActions).toHaveLength(1);
    expect(validStage2.includedPillars).toEqual(["p1"]);
  });
});
