import * as airQualityService from "@/backend/services/air-quality.service";
import {
  buildDailyRoutinePlan,
  deduplicateAndSortRecommendations,
} from "@/backend/services/daily-routine.service";
import type { AirQualityResponse } from "@/shared/types/api";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(),
  };
});

const POOR_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 256,
  aqiCategory: "Poor",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  dominantPollutant: "PM2.5",
  station: {
    name: "Anand Vihar, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 1.9,
    latitude: 28.6469,
    longitude: 77.316,
    observedAt: "2026-11-27T18:00:00.000Z",
  },
  pollutants: [],
  source: "CPCB (data.gov.in)",
};

describe("P1-C Phase 1: Daily Plan Orchestrator, Prioritization & Deduplication", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("produces deterministic plan with 4 ordered slots, capped contextual feed (<=5), and zero duplicates across plan & contextual cards", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);

    const requestPayload = {
      location: {
        source: "MANUAL" as const,
        granularity: "CITY" as const,
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: null,
        city: "New Delhi",
        state: "Delhi",
      },
      profile: {
        household: {
          childrenCount: 1,
          seniorsCount: 1,
          sensitivities: ["Asthma / Sensitive Airways" as const],
        },
        routine: {
          commuteMode: "Two-Wheeler / Scooter" as const,
          workModality: "Office" as const,
          outdoorHabit: "Morning / Evening Exercise" as const,
          departureWindow: "Flexible / Post 10:00 AM" as const,
        },
        fieldProvenance: {
          childrenCount: "user_modified" as const,
          seniorsCount: "user_modified" as const,
          sensitivities: "user_confirmed" as const,
          commuteMode: "user_modified" as const,
          workModality: "user_confirmed" as const,
          outdoorHabit: "user_confirmed" as const,
          departureWindow: "user_confirmed" as const,
        },
      },
    };

    const planA = await buildDailyRoutinePlan(requestPayload, {
      now: () => new Date("2026-11-27T19:00:00.000Z"),
    });
    const planB = await buildDailyRoutinePlan(requestPayload, {
      now: () => new Date("2026-11-27T19:00:00.000Z"),
    });

    expect(planA).toEqual(planB);
    expect(planA.engineVersion).toBe("p1c-deterministic-v1");
    expect(planA.dailyPlan.slots.map((s) => s.slotId)).toEqual([
      "morning",
      "commute",
      "daytime",
      "evening",
    ]);
    expect(planA.contextualRecommendations.length).toBeLessThanOrEqual(5);

    const slotActionIds = new Set<string>();
    const slotDedupeKeys = new Set<string>();
    for (const slot of planA.dailyPlan.slots) {
      if (slot.primaryAction) {
        slotActionIds.add(slot.primaryAction.id);
        slotDedupeKeys.add(slot.primaryAction.dedupeKey);
      }
      for (const sup of slot.supportingActions) {
        slotActionIds.add(sup.id);
        slotDedupeKeys.add(sup.dedupeKey);
      }
    }

    for (const card of planA.contextualRecommendations) {
      expect(slotActionIds.has(card.id)).toBe(false);
      expect(slotDedupeKeys.has(card.dedupeKey)).toBe(false);
    }
  });

  it("allows slots to stay neutrally empty when location and routine are missing instead of forcing irrelevant cards", async () => {
    const plan = await buildDailyRoutinePlan({});

    expect(plan.airQualityState).toBe("MISSING_LOCATION");
    expect(plan.dailyPlan.slots).toHaveLength(4);
    const commuteSlot = plan.dailyPlan.slots.find((s) => s.slotId === "commute");
    expect(commuteSlot?.primaryAction).toBeNull();
    expect(commuteSlot?.emptyStateNote).toMatch(/No commute-specific action/i);
  });

  it("covers SEVERE, STALE, UNAVAILABLE headlines and multi-rule morning/evening tie-breakers", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...POOR_AQI,
      aqi: 450,
      status: "stale",
      freshness: "STALE",
      reason: "Between 2 and 3 hours old.",
    });

    const severePlan = await buildDailyRoutinePlan({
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
        household: {
          childrenCount: 1,
          seniorsCount: 1,
          sensitivities: ["Asthma / Sensitive Airways", "Cardiac Sensitivity"],
        },
        routine: {
          commuteMode: "Public Bus / Transit",
          workModality: "Office",
          outdoorHabit: "Morning / Evening Exercise",
          departureWindow: "Flexible / Post 10:00 AM",
        },
        fieldProvenance: {
          childrenCount: "user_confirmed",
          seniorsCount: "user_confirmed",
          sensitivities: "user_confirmed",
          commuteMode: "user_confirmed",
          workModality: "user_confirmed",
          outdoorHabit: "user_confirmed",
          departureWindow: "user_confirmed",
        },
      },
    });
    expect(severePlan.dailyPlan.summaryHeadline).toMatch(/Severe air-quality precautions/i);
    const eveningSlot = severePlan.dailyPlan.slots.find((s) => s.slotId === "evening");
    expect(eveningSlot?.supportingActions.length).toBeGreaterThanOrEqual(1);

    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...POOR_AQI,
      aqi: null,
      status: "unavailable",
      freshness: "UNAVAILABLE",
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      reason: "Observation > 3h old.",
    });
    const unavailPlan = await buildDailyRoutinePlan({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: null,
        city: "New Delhi",
      },
    });
    expect(unavailPlan.dailyPlan.summaryHeadline).toMatch(/unavailable/i);

    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...POOR_AQI,
      status: "stale",
      freshness: "STALE",
      reason: "Observation 2.5h old.",
    });
    const stalePlan = await buildDailyRoutinePlan({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: null,
        city: "New Delhi",
      },
    });
    expect(stalePlan.dailyPlan.summaryHeadline).toMatch(/Stale reading/i);
  });

  it("deduplicates by dedupeKey keeping higher priority and breaks ties deterministically by severity, category, then id", () => {
    const sorted = deduplicateAndSortRecommendations([
      {
        id: "z-item",
        ruleId: "r1",
        category: "commute",
        severity: "moderate",
        priorityScore: 50,
        title: "Z",
        guidance: "Z",
        rationale: "Z",
        dedupeKey: "k-tie-id",
      },
      {
        id: "a-item",
        ruleId: "r2",
        category: "commute",
        severity: "moderate",
        priorityScore: 50,
        title: "A",
        guidance: "A",
        rationale: "A",
        dedupeKey: "k-tie-id-2",
      },
      {
        id: "cat-first",
        ruleId: "r3",
        category: "aqi_safety",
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
        category: "pollutant_context",
        severity: "high",
        priorityScore: 50,
        title: "SevHigh",
        guidance: "SevHigh",
        rationale: "SevHigh",
        dedupeKey: "k-dedupe",
      },
      {
        id: "sev-low-dup",
        ruleId: "r5",
        category: "pollutant_context",
        severity: "info",
        priorityScore: 50,
        title: "SevLow",
        guidance: "SevLow",
        rationale: "SevLow",
        dedupeKey: "k-dedupe",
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
