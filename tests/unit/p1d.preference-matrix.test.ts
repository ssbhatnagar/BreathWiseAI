import * as airQualityService from "@/backend/services/air-quality.service";
import { buildDailyRoutinePlan } from "@/backend/services/daily-routine.service";
import {
  buildAiEnhancedDailyRoutinePlan,
  buildGeminiGroundingContext,
} from "@/backend/services/gemini-routine.service";
import { assembleRoutineContext } from "@/backend/services/routine-context.service";
import type { AirQualityResponse } from "@/shared/types/api";
import {
  COMMUTE_MODE_OPTIONS,
  DEPARTURE_WINDOW_OPTIONS,
  OUTDOOR_HABIT_OPTIONS,
  SENSITIVITY_OPTIONS,
  WORK_MODALITY_OPTIONS,
  type CommuteModeOption,
  type DailyRoutinePlanRequest,
  type DepartureWindowOption,
  type OutdoorHabitOption,
  type SensitivityOption,
  type WorkModalityOption,
} from "@/shared/types/routine";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(),
  };
});

const GPS_DELHI = {
  source: "GPS" as const,
  granularity: "PRECISE" as const,
  latitude: 28.6139,
  longitude: 77.209,
  accuracyMeters: 15,
  city: "New Delhi",
  state: "Delhi",
};

const MANUAL_JAIPUR = {
  source: "MANUAL" as const,
  granularity: "CITY" as const,
  latitude: 26.9124,
  longitude: 75.7873,
  accuracyMeters: null,
  city: "Jaipur",
  state: "Rajasthan",
};

const FRESH_POOR_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 245,
  aqiCategory: "Poor",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  aqiSource: "CPCB (data.gov.in)",
  dominantPollutant: "PM2.5",
  station: {
    name: "Mandir Marg, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 2.1,
    latitude: 28.6364,
    longitude: 77.201,
    observedAt: "2026-11-28T10:30:00.000Z",
  },
  pollutants: [],
  source: "CPCB (data.gov.in)",
};

function makeGroundedResponseForRequest(label: string, aqi: number | null) {
  const aqiPhrase = aqi !== null ? `AQI ${aqi}` : "live telemetry unavailable";
  return JSON.stringify({
    personalizedSummary: `Daily air-quality plan grounded for ${label} with ${aqiPhrase}.`,
    pollutantExplanation:
      aqi !== null
        ? "PM2.5 is the dominant station pollutant measured today."
        : null,
    precautionNote:
      "Practical exposure guidance grounded in confirmed profile details; not medical advice.",
    slotInsights: [
      {
        slotId: "morning",
        headline: "Morning exposure check",
        guidance: `Adjust morning outdoor tasks conservatively for ${label}.`,
      },
      {
        slotId: "commute",
        headline: "Commute awareness",
        guidance: `Align daily travel precautions for ${label}.`,
      },
      {
        slotId: "daytime",
        headline: "Daytime pacing",
        guidance: `Consolidate essential daytime outdoor steps for ${label}.`,
      },
      {
        slotId: "evening",
        headline: "Evening habit alignment",
        guidance: `Favor low-exertion routines during evening hours for ${label}.`,
      },
    ],
  });
}

async function verifyGroundedScenario(
  request: DailyRoutinePlanRequest,
  label: string,
  expectedAqi: number | null = 245
) {
  const ctx = await assembleRoutineContext(request);
  const detPlan = await buildDailyRoutinePlan(request);
  const grounding = buildGeminiGroundingContext(ctx, detPlan);
  const serialized = JSON.stringify(grounding);

  // Strict privacy & provenance invariants
  expect(serialized).not.toContain("28.6139");
  expect(serialized).not.toContain("77.209");
  expect(serialized).not.toContain("26.9124");
  expect(serialized).not.toContain("75.7873");
  expect(serialized).not.toContain("28.6364");
  expect(serialized).not.toContain("77.201");
  expect(serialized).not.toContain("homeType");
  expect(serialized).not.toContain("ventilationPreference");
  expect(serialized).not.toContain("purifierStatus");
  expect(serialized).not.toContain("indoorEmissions");

  const geminiProviderFn = jest.fn().mockResolvedValue({
    ok: true,
    rawText: makeGroundedResponseForRequest(label, expectedAqi),
    model: "gemini-flash-lite-latest",
  });

  const enhanced = await buildAiEnhancedDailyRoutinePlan(request, {
    geminiProviderFn,
  });

  expect(geminiProviderFn).toHaveBeenCalledTimes(1);
  expect(enhanced.aiEnhancement?.mode).toBe("ai_enhanced");
  expect(enhanced.aiEnhancement?.model).toBe("gemini-flash-lite-latest");
  expect(enhanced.dailyPlan.slots.map((s) => s.slotId)).toEqual([
    "morning",
    "commute",
    "daytime",
    "evening",
  ]);
  expect(Object.keys(enhanced.aiEnhancement?.slotInsights ?? {})).toEqual([
    "morning",
    "commute",
    "daytime",
    "evening",
  ]);

  return { grounding, enhanced };
}

describe("P1-D Comprehensive Preference Option & Combination Coverage", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest
      .mocked(airQualityService.getAirQualityContext)
      .mockResolvedValue(FRESH_POOR_AQI);
  });

  describe("Phase 2 — Individual Option Coverage", () => {
    it.each([
      { name: "GPS PRECISE", location: GPS_DELHI },
      { name: "MANUAL CITY", location: MANUAL_JAIPUR },
      { name: "MISSING LOCATION", location: null },
    ])("covers location state: $name", async ({ name, location }) => {
      const expectedAqi = location ? 245 : null;
      const { grounding } = await verifyGroundedScenario(
        { location },
        name,
        expectedAqi
      );
      expect(grounding.location.hasLocation).toBe(Boolean(location));
      expect(grounding.airQuality.canReferenceNumericAqi).toBe(Boolean(location));
    });

    it.each([0, 1, 12])("covers household childrenCount=%i", async (count) => {
      const { grounding } = await verifyGroundedScenario(
        {
          location: MANUAL_JAIPUR,
          profile: {
            household: { childrenCount: count },
            fieldProvenance: { childrenCount: "user_modified" },
          },
        },
        `children-${count}`
      );
      expect(grounding.confirmedPreferences.household).toEqual({
        childrenCount: count,
      });
    });

    it.each([0, 1, 12])("covers household seniorsCount=%i", async (count) => {
      const { grounding } = await verifyGroundedScenario(
        {
          location: MANUAL_JAIPUR,
          profile: {
            household: { seniorsCount: count },
            fieldProvenance: { seniorsCount: "user_modified" },
          },
        },
        `seniors-${count}`
      );
      expect(grounding.confirmedPreferences.household).toEqual({
        seniorsCount: count,
      });
    });

    it.each([0, 2, 12])("covers household adultsCount=%i", async (count) => {
      const { grounding } = await verifyGroundedScenario(
        {
          location: MANUAL_JAIPUR,
          profile: {
            household: { adultsCount: count },
            fieldProvenance: { adultsCount: "user_modified" },
          },
        },
        `adults-${count}`
      );
      expect(grounding.confirmedPreferences.household).toEqual({
        adultsCount: count,
      });
    });

    it.each([...SENSITIVITY_OPTIONS])(
      "covers individual sensitivity option: %s",
      async (sensitivity) => {
        const { grounding } = await verifyGroundedScenario(
          {
            location: MANUAL_JAIPUR,
            profile: {
              household: { sensitivities: [sensitivity] },
              fieldProvenance: { sensitivities: "user_modified" },
            },
          },
          `sensitivity-${sensitivity}`
        );
        expect(grounding.confirmedPreferences.household?.sensitivities).toEqual([
          sensitivity,
        ]);
      }
    );

    it("covers explicitly cleared sensitivities=[]", async () => {
      const { grounding } = await verifyGroundedScenario(
        {
          location: MANUAL_JAIPUR,
          profile: {
            household: { sensitivities: [] },
            fieldProvenance: { sensitivities: "user_modified" },
          },
        },
        "sensitivities-cleared"
      );
      expect(grounding.confirmedPreferences.household?.sensitivities).toEqual(
        []
      );
    });

    it.each([...COMMUTE_MODE_OPTIONS])(
      "covers individual commuteMode option: %s",
      async (commuteMode) => {
        const { grounding } = await verifyGroundedScenario(
          {
            location: MANUAL_JAIPUR,
            profile: {
              routine: { commuteMode },
              fieldProvenance: { commuteMode: "user_modified" },
            },
          },
          `commute-${commuteMode}`
        );
        expect(grounding.confirmedPreferences.routine).toEqual({ commuteMode });
      }
    );

    it.each([...DEPARTURE_WINDOW_OPTIONS])(
      "covers individual departureWindow option: %s",
      async (departureWindow) => {
        const { grounding } = await verifyGroundedScenario(
          {
            location: MANUAL_JAIPUR,
            profile: {
              routine: { departureWindow },
              fieldProvenance: { departureWindow: "user_modified" },
            },
          },
          `departure-${departureWindow}`
        );
        expect(grounding.confirmedPreferences.routine).toEqual({
          departureWindow,
        });
      }
    );

    it.each([...WORK_MODALITY_OPTIONS])(
      "covers individual workModality option: %s",
      async (workModality) => {
        const { grounding } = await verifyGroundedScenario(
          {
            location: MANUAL_JAIPUR,
            profile: {
              routine: { workModality },
              fieldProvenance: { workModality: "user_modified" },
            },
          },
          `work-${workModality}`
        );
        expect(grounding.confirmedPreferences.routine).toEqual({
          workModality,
        });
      }
    );

    it.each([...OUTDOOR_HABIT_OPTIONS])(
      "covers individual outdoorHabit option: %s",
      async (outdoorHabit) => {
        const { grounding } = await verifyGroundedScenario(
          {
            location: MANUAL_JAIPUR,
            profile: {
              routine: { outdoorHabit },
              fieldProvenance: { outdoorHabit: "user_modified" },
            },
          },
          `habit-${outdoorHabit}`
        );
        expect(grounding.confirmedPreferences.routine).toEqual({
          outdoorHabit,
        });
      }
    );
  });

  describe("Phase 3 — Pairwise, Multi-Select, Conflicting & Lifecycle Combinations", () => {
    // Orthogonal covering design guaranteeing full pairwise coverage across:
    // commuteMode (6) x departureWindow (3) x workModality (3) x outdoorHabit (3)
    const PAIRWISE_ROUTINE_CASES: ReadonlyArray<{
      id: string;
      commuteMode: CommuteModeOption;
      departureWindow: DepartureWindowOption;
      workModality: WorkModalityOption;
      outdoorHabit: OutdoorHabitOption;
      sensitivities: SensitivityOption[];
    }> = [
      {
        id: "PW-01",
        commuteMode: "Walking",
        departureWindow: "Before 8:00 AM",
        workModality: "Office",
        outdoorHabit: "Morning / Evening Exercise",
        sensitivities: ["Asthma / Sensitive Airways"],
      },
      {
        id: "PW-02",
        commuteMode: "Walking",
        departureWindow: "8:00 – 10:00 AM",
        workModality: "Hybrid",
        outdoorHabit: "Errands on Foot",
        sensitivities: ["Cardiac Sensitivity"],
      },
      {
        id: "PW-03",
        commuteMode: "Walking",
        departureWindow: "Flexible / Post 10:00 AM",
        workModality: "Remote / Home",
        outdoorHabit: "Mostly Indoors",
        sensitivities: ["Seasonal Allergies"],
      },
      {
        id: "PW-04",
        commuteMode: "Cycling",
        departureWindow: "Before 8:00 AM",
        workModality: "Hybrid",
        outdoorHabit: "Mostly Indoors",
        sensitivities: ["Pregnancy Care"],
      },
      {
        id: "PW-05",
        commuteMode: "Cycling",
        departureWindow: "8:00 – 10:00 AM",
        workModality: "Remote / Home",
        outdoorHabit: "Morning / Evening Exercise",
        sensitivities: ["Prefer not to say"],
      },
      {
        id: "PW-06",
        commuteMode: "Cycling",
        departureWindow: "Flexible / Post 10:00 AM",
        workModality: "Office",
        outdoorHabit: "Errands on Foot",
        sensitivities: ["Asthma / Sensitive Airways", "Seasonal Allergies"],
      },
      {
        id: "PW-07",
        commuteMode: "Metro / Rail",
        departureWindow: "Before 8:00 AM",
        workModality: "Remote / Home",
        outdoorHabit: "Errands on Foot",
        sensitivities: ["Cardiac Sensitivity", "Pregnancy Care"],
      },
      {
        id: "PW-08",
        commuteMode: "Metro / Rail",
        departureWindow: "8:00 – 10:00 AM",
        workModality: "Office",
        outdoorHabit: "Mostly Indoors",
        sensitivities: ["Asthma / Sensitive Airways"],
      },
      {
        id: "PW-09",
        commuteMode: "Metro / Rail",
        departureWindow: "Flexible / Post 10:00 AM",
        workModality: "Hybrid",
        outdoorHabit: "Morning / Evening Exercise",
        sensitivities: [],
      },
      {
        id: "PW-10",
        commuteMode: "Public Bus / Transit",
        departureWindow: "Before 8:00 AM",
        workModality: "Office",
        outdoorHabit: "Mostly Indoors",
        sensitivities: ["Seasonal Allergies"],
      },
      {
        id: "PW-11",
        commuteMode: "Public Bus / Transit",
        departureWindow: "8:00 – 10:00 AM",
        workModality: "Hybrid",
        outdoorHabit: "Morning / Evening Exercise",
        sensitivities: ["Asthma / Sensitive Airways", "Cardiac Sensitivity"],
      },
      {
        id: "PW-12",
        commuteMode: "Public Bus / Transit",
        departureWindow: "Flexible / Post 10:00 AM",
        workModality: "Remote / Home",
        outdoorHabit: "Errands on Foot",
        sensitivities: ["Pregnancy Care"],
      },
      {
        id: "PW-13",
        commuteMode: "Two-Wheeler / Scooter",
        departureWindow: "Before 8:00 AM",
        workModality: "Hybrid",
        outdoorHabit: "Errands on Foot",
        sensitivities: ["Asthma / Sensitive Airways"],
      },
      {
        id: "PW-14",
        commuteMode: "Two-Wheeler / Scooter",
        departureWindow: "8:00 – 10:00 AM",
        workModality: "Remote / Home",
        outdoorHabit: "Mostly Indoors",
        sensitivities: ["Prefer not to say"],
      },
      {
        id: "PW-15",
        commuteMode: "Two-Wheeler / Scooter",
        departureWindow: "Flexible / Post 10:00 AM",
        workModality: "Office",
        outdoorHabit: "Morning / Evening Exercise",
        sensitivities: ["Cardiac Sensitivity"],
      },
      {
        id: "PW-16",
        commuteMode: "Private Car / Cab",
        departureWindow: "Before 8:00 AM",
        workModality: "Remote / Home",
        outdoorHabit: "Morning / Evening Exercise",
        sensitivities: ["Seasonal Allergies", "Pregnancy Care"],
      },
      {
        id: "PW-17",
        commuteMode: "Private Car / Cab",
        departureWindow: "8:00 – 10:00 AM",
        workModality: "Office",
        outdoorHabit: "Errands on Foot",
        sensitivities: ["Asthma / Sensitive Airways"],
      },
      {
        id: "PW-18",
        commuteMode: "Private Car / Cab",
        departureWindow: "Flexible / Post 10:00 AM",
        workModality: "Hybrid",
        outdoorHabit: "Mostly Indoors",
        sensitivities: ["Cardiac Sensitivity"],
      },
    ];

    it("achieves 100% pairwise coverage across commuteMode, departureWindow, workModality, and outdoorHabit", async () => {
      const seenPairs = new Set<string>();
      for (const item of PAIRWISE_ROUTINE_CASES) {
        const req: DailyRoutinePlanRequest = {
          location: GPS_DELHI,
          profile: {
            household: { sensitivities: item.sensitivities },
            routine: {
              commuteMode: item.commuteMode,
              departureWindow: item.departureWindow,
              workModality: item.workModality,
              outdoorHabit: item.outdoorHabit,
            },
            fieldProvenance: {
              sensitivities: "user_confirmed",
              commuteMode: "user_confirmed",
              departureWindow: "user_confirmed",
              workModality: "user_confirmed",
              outdoorHabit: "user_confirmed",
            },
          },
        };
        const { grounding } = await verifyGroundedScenario(req, item.id);
        expect(grounding.confirmedPreferences.routine).toEqual({
          commuteMode: item.commuteMode,
          departureWindow: item.departureWindow,
          workModality: item.workModality,
          outdoorHabit: item.outdoorHabit,
        });

        seenPairs.add(`c:${item.commuteMode}|d:${item.departureWindow}`);
        seenPairs.add(`c:${item.commuteMode}|w:${item.workModality}`);
        seenPairs.add(`c:${item.commuteMode}|h:${item.outdoorHabit}`);
        seenPairs.add(`d:${item.departureWindow}|w:${item.workModality}`);
        seenPairs.add(`d:${item.departureWindow}|h:${item.outdoorHabit}`);
        seenPairs.add(`w:${item.workModality}|h:${item.outdoorHabit}`);
      }

      // 6*3 + 6*3 + 6*3 + 3*3 + 3*3 + 3*3 = 81 total pairs across these 4 factors
      expect(seenPairs.size).toBe(81);
    });

    it("handles all clinical vulnerabilities simultaneously and contradictory Remote + Open-Air Commute states", async () => {
      const conflictingReq: DailyRoutinePlanRequest = {
        location: GPS_DELHI,
        profile: {
          household: {
            childrenCount: 2,
            seniorsCount: 2,
            adultsCount: 3,
            sensitivities: [
              "Asthma / Sensitive Airways",
              "Cardiac Sensitivity",
              "Seasonal Allergies",
              "Pregnancy Care",
            ],
          },
          routine: {
            commuteMode: "Two-Wheeler / Scooter",
            departureWindow: "Before 8:00 AM",
            workModality: "Remote / Home",
            outdoorHabit: "Morning / Evening Exercise",
          },
          fieldProvenance: {
            childrenCount: "user_modified",
            seniorsCount: "user_modified",
            adultsCount: "user_modified",
            sensitivities: "user_modified",
            commuteMode: "user_modified",
            departureWindow: "user_confirmed",
            workModality: "user_modified",
            outdoorHabit: "user_confirmed",
          },
        },
      };

      const { grounding, enhanced } = await verifyGroundedScenario(
        conflictingReq,
        "all-sensitivities-conflicting-remote"
      );
      expect(grounding.confirmedPreferences.household?.sensitivities).toHaveLength(
        4
      );
      // Deterministic P1-C rule preserves Remote / Home commute baseline cleanly
      expect(
        enhanced.dailyPlan.slots.find((s) => s.slotId === "commute")
          ?.primaryAction?.ruleId
      ).toBe("commute-remote-baseline");
    });

    it("excludes untouched defaults, excludes skipped steps, and reflects regenerated preference edits", async () => {
      // 1. All optional steps skipped + untouched defaults supplied in payload
      const allSkippedReq: DailyRoutinePlanRequest = {
        location: MANUAL_JAIPUR,
        profile: {
          household: {
            childrenCount: 1,
            sensitivities: ["Asthma / Sensitive Airways"],
          },
          routine: {
            commuteMode: "Private Car / Cab",
            workModality: "Hybrid",
          },
          skippedSteps: ["household", "home", "routine"],
          fieldProvenance: {
            childrenCount: "skipped",
            sensitivities: "skipped",
            commuteMode: "skipped",
            workModality: "skipped",
          },
        },
      };
      const skippedRes = await verifyGroundedScenario(allSkippedReq, "all-skipped");
      expect(skippedRes.grounding.confirmedPreferences.household).toBeNull();
      expect(skippedRes.grounding.confirmedPreferences.routine).toBeNull();
      expect(skippedRes.grounding.confirmedPreferences.skippedSteps).toEqual([
        "household",
        "home",
        "routine",
      ]);

      // 2. Initial edit -> changed preference regeneration
      const initialEdit: DailyRoutinePlanRequest = {
        location: GPS_DELHI,
        profile: {
          routine: { commuteMode: "Cycling", workModality: "Office" },
          fieldProvenance: {
            commuteMode: "user_modified",
            workModality: "user_modified",
          },
        },
      };
      const firstRun = await verifyGroundedScenario(initialEdit, "initial-cycling");
      expect(firstRun.grounding.confirmedPreferences.routine?.commuteMode).toBe(
        "Cycling"
      );

      const updatedEdit: DailyRoutinePlanRequest = {
        location: GPS_DELHI,
        profile: {
          routine: { commuteMode: "Metro / Rail", workModality: "Remote / Home" },
          fieldProvenance: {
            commuteMode: "user_modified",
            workModality: "user_modified",
          },
        },
      };
      const regenRun = await verifyGroundedScenario(updatedEdit, "regen-remote");
      expect(regenRun.grounding.confirmedPreferences.routine).toEqual({
        commuteMode: "Metro / Rail",
        workModality: "Remote / Home",
      });
      expect(regenRun.enhanced.aiEnhancement?.personalizedSummary).not.toBe(
        firstRun.enhanced.aiEnhancement?.personalizedSummary
      );
    });
  });
});
