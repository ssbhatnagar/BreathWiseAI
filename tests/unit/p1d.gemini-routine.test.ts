import * as airQualityService from "@/backend/services/air-quality.service";
import {
  buildAiEnhancedDailyRoutinePlan,
  buildGeminiGroundingContext,
  validateGeminiRoutineOutput,
} from "@/backend/services/gemini-routine.service";
import { assembleRoutineContext } from "@/backend/services/routine-context.service";
import { buildDailyRoutinePlan } from "@/backend/services/daily-routine.service";
import type { AirQualityResponse } from "@/shared/types/api";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(),
  };
});

const FRESH_POOR_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 256,
  aqiCategory: "Poor",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  aqiSource: "CPCB (data.gov.in)",
  dominantPollutant: "PM2.5",
  station: {
    name: "Anand Vihar, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 1.9,
    latitude: 28.6469,
    longitude: 77.316,
    observedAt: "2026-11-28T10:30:00.000Z",
  },
  pollutants: [],
  source: "CPCB (data.gov.in)",
};

const VALID_REQUEST = {
  location: {
    source: "GPS" as const,
    granularity: "PRECISE" as const,
    latitude: 28.6139,
    longitude: 77.209,
    accuracyMeters: 15,
    city: "New Delhi",
    state: "Delhi",
  },
  profile: {
    household: {
      childrenCount: 1,
      sensitivities: ["Asthma / Sensitive Airways" as const],
    },
    routine: {
      commuteMode: "Two-Wheeler / Scooter" as const,
      departureWindow: "Flexible / Post 10:00 AM" as const,
      workModality: "Office" as const,
      outdoorHabit: "Morning / Evening Exercise" as const,
    },
    skippedSteps: ["home" as const],
    fieldProvenance: {
      childrenCount: "user_modified" as const,
      adultsCount: "default_untouched" as const,
      sensitivities: "user_confirmed" as const,
      commuteMode: "user_modified" as const,
      departureWindow: "user_confirmed" as const,
      workModality: "user_confirmed" as const,
      outdoorHabit: "user_confirmed" as const,
    },
  },
};

function makeValidGeminiPayload(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    personalizedSummary:
      "Delhi AQI 256 (Poor) is driven by PM2.5. Keep morning outdoor exercise indoors and reduce open two-wheeler commute exposure.",
    pollutantExplanation:
      "PM2.5 is the dominant station pollutant today, meaning fine particles remain elevated along busy corridors.",
    precautionNote:
      "Because household sensitivities are confirmed, keep unavoidable outdoor trips brief and follow your clinician care plan if discomfort occurs.",
    slotInsights: [
      {
        slotId: "morning",
        headline: "Keep early routines indoors",
        guidance:
          "Start your day indoors rather than doing high-exertion outdoor errands while AQI 256 remains elevated.",
      },
      {
        slotId: "commute",
        headline: "Reduce open two-wheeler exposure",
        guidance:
          "Consider enclosed transit if available, or keep two-wheeler exposure minimal during your Flexible / Post 10:00 AM departure.",
      },
      {
        slotId: "evening",
        headline: "Swap outdoor workout indoors",
        guidance:
          "Move Morning / Evening Exercise to a low-exertion indoor session until live station readings improve.",
      },
    ],
    ...overrides,
  });
}

describe("P1-D Gemini Grounding, Safety Guardrails & Deterministic Fallback", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("strips raw GPS coordinates and excludes untouched defaults and skipped preferences from Gemini grounding", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_POOR_AQI);

    const requestWithUntouched = {
      ...VALID_REQUEST,
      profile: {
        ...VALID_REQUEST.profile,
        household: {
          ...VALID_REQUEST.profile.household,
          adultsCount: 2, // default_untouched! must NOT appear in grounding
        },
        skippedSteps: ["home" as const],
      },
    };

    const ctx = await assembleRoutineContext(requestWithUntouched);
    const plan = await buildDailyRoutinePlan(requestWithUntouched);
    const grounding = buildGeminiGroundingContext(ctx, plan);
    const serialized = JSON.stringify(grounding);

    expect(serialized).not.toContain("28.6139");
    expect(serialized).not.toContain("77.209");
    expect(serialized).not.toContain("28.6469");
    expect(serialized).not.toContain("77.316");
    expect(serialized).not.toContain("adultsCount");
    expect(grounding.location.city).toBe("New Delhi");
    expect(grounding.location.granularity).toBe("PRECISE");
    expect(grounding.confirmedPreferences.household).toEqual({
      childrenCount: 1,
      sensitivities: ["Asthma / Sensitive Airways"],
    });
    expect(grounding.airQuality.aqi).toBe(256);
    expect(grounding.airQuality.dominantPollutant).toBe("PM2.5");
  });

  it("enhances deterministic plan with validated Gemini output when provider succeeds", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_POOR_AQI);

    const geminiProviderFn = jest.fn().mockResolvedValue({
      ok: true,
      rawText: makeValidGeminiPayload(),
      model: "gemini-2.5-flash",
    });

    const result = await buildAiEnhancedDailyRoutinePlan(VALID_REQUEST, {
      now: () => new Date("2026-11-28T11:30:00.000Z"),
      geminiProviderFn,
    });

    expect(geminiProviderFn).toHaveBeenCalledTimes(1);
    const sentPrompt = geminiProviderFn.mock.calls[0][0].userPrompt as string;
    expect(sentPrompt).not.toContain("28.6139");
    expect(sentPrompt).not.toContain("77.209");

    expect(result.engineVersion).toBe("p1c-deterministic-v1");
    expect(result.dailyPlan.slots).toHaveLength(4);
    expect(result.aiEnhancement?.mode).toBe("ai_enhanced");
    expect(result.aiEnhancement?.provider).toBe("gemini");
    expect(result.aiEnhancement?.model).toBe("gemini-2.5-flash");
    expect(result.aiEnhancement?.fallbackReason).toBeNull();
    expect(result.aiEnhancement?.slotInsights.morning?.headline).toBe(
      "Keep early routines indoors"
    );
    expect(result.aiEnhancement?.slotInsights.commute?.headline).toBe(
      "Reduce open two-wheeler exposure"
    );
  });

  it("falls back cleanly to deterministic P1-C plan on missing API key, timeout, API error, and invalid JSON", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_POOR_AQI);

    const noKeyResult = await buildAiEnhancedDailyRoutinePlan(VALID_REQUEST, {
      envSource: {},
    });
    expect(noKeyResult.aiEnhancement?.mode).toBe("deterministic_fallback");
    expect(noKeyResult.aiEnhancement?.fallbackReason).toBe("missing_api_key");
    expect(noKeyResult.aiEnhancement?.provider).toBeNull();
    expect(noKeyResult.dailyPlan.slots).toHaveLength(4);

    for (const reason of ["timeout", "upstream_error", "invalid_json"] as const) {
      const res = await buildAiEnhancedDailyRoutinePlan(VALID_REQUEST, {
        geminiProviderFn: jest.fn().mockResolvedValue({
          ok: false,
          reason,
          model: "gemini-2.5-flash",
        }),
      });
      expect(res.aiEnhancement?.mode).toBe("deterministic_fallback");
      expect(res.aiEnhancement?.fallbackReason).toBe(reason);
      expect(res.dailyPlan.slots[0]?.primaryAction?.id).toBe("aqi-poor-morning");
    }

    const malformedJsonRes = await buildAiEnhancedDailyRoutinePlan(VALID_REQUEST, {
      geminiProviderFn: jest.fn().mockResolvedValue({
        ok: true,
        rawText: "{not valid json",
        model: "gemini-2.5-flash",
      }),
    });
    expect(malformedJsonRes.aiEnhancement?.mode).toBe("deterministic_fallback");
    expect(malformedJsonRes.aiEnhancement?.fallbackReason).toBe("invalid_json");
  });

  it("rejects schema validation failures cleanly", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_POOR_AQI);
    const ctx = await assembleRoutineContext(VALID_REQUEST);

    const missingSlots = validateGeminiRoutineOutput(
      JSON.stringify({
        personalizedSummary: "Valid length personalized summary here.",
        pollutantExplanation: null,
        precautionNote: "Valid length precaution note here.",
        slotInsights: [],
      }),
      ctx
    );
    expect(missingSlots).toEqual({
      ok: false,
      reason: "schema_validation_failed",
    });

    const duplicateSlot = validateGeminiRoutineOutput(
      makeValidGeminiPayload({
        slotInsights: [
          {
            slotId: "morning",
            headline: "Duplicate one",
            guidance: "Guidance text long enough to pass length check.",
          },
          {
            slotId: "morning",
            headline: "Duplicate two",
            guidance: "Guidance text long enough to pass length check.",
          },
        ],
      }),
      ctx
    );
    expect(duplicateSlot).toEqual({
      ok: false,
      reason: "schema_validation_failed",
    });

    expect(validateGeminiRoutineOutput("[]", ctx)).toEqual({
      ok: false,
      reason: "schema_validation_failed",
    });
    expect(
      validateGeminiRoutineOutput(makeValidGeminiPayload({ extra: true }), ctx)
    ).toEqual({ ok: false, reason: "schema_validation_failed" });
    expect(
      validateGeminiRoutineOutput(
        makeValidGeminiPayload({ pollutantExplanation: "too short" }),
        ctx
      )
    ).toEqual({ ok: false, reason: "schema_validation_failed" });
    expect(
      validateGeminiRoutineOutput(
        makeValidGeminiPayload({ slotInsights: [null] }),
        ctx
      )
    ).toEqual({ ok: false, reason: "schema_validation_failed" });
    expect(
      validateGeminiRoutineOutput(
        makeValidGeminiPayload({
          slotInsights: [{ slotId: "morning", headline: "ok", guidance: "ok" }],
        }),
        ctx
      )
    ).toEqual({ ok: false, reason: "schema_validation_failed" });

    // Confirmed departure window clock time (8:00 – 10:00 AM) and matching AQI before-label (256 AQI) are permitted,
    // plus nullable pollutantExplanation is valid.
    const confirmedCtx = await assembleRoutineContext({
      ...VALID_REQUEST,
      profile: {
        ...VALID_REQUEST.profile,
        routine: {
          ...VALID_REQUEST.profile.routine,
          departureWindow: "8:00 – 10:00 AM",
        },
      },
    });
    const acceptedWithConfirmedTime = validateGeminiRoutineOutput(
      makeValidGeminiPayload({
        pollutantExplanation: null,
        personalizedSummary:
          "At 256 AQI in Delhi, keep your 8:00 AM commute brief and indoors wherever possible.",
      }),
      confirmedCtx,
      "gemini-2.5-flash"
    );
    expect(acceptedWithConfirmedTime.ok).toBe(true);
  });

  it("rejects unsafe or fabricated content (medical diagnosis, indoor AQI, fabricated AQI, ETAs/routes/clock times, severe override, stale overclaim)", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_POOR_AQI);
    const poorCtx = await assembleRoutineContext(VALID_REQUEST);

    const unsafeCases = [
      {
        label: "medical diagnosis",
        payload: makeValidGeminiPayload({
          precautionNote:
            "Based on your symptoms we diagnose moderate bronchitis and recommend medication dose changes.",
        }),
      },
      {
        label: "indoor AQI claim",
        payload: makeValidGeminiPayload({
          personalizedSummary:
            "Outdoor AQI is 256 while your measured indoor AQI is 42 inside the living room.",
        }),
      },
      {
        label: "estimated benefit presented as measured",
        payload: makeValidGeminiPayload({
          personalizedSummary:
            "Following these steps gives a measured reduction of PM2.5 exposure for your home.",
        }),
      },
      {
        label: "invented route/duration ETA",
        payload: makeValidGeminiPayload({
          slotInsights: [
            {
              slotId: "commute",
              headline: "Quick commute plan",
              guidance:
                "Expect a 25 minute commute trip if you route via Ring Road this morning.",
            },
          ],
        }),
      },
      {
        label: "invented clock time",
        payload: makeValidGeminiPayload({
          slotInsights: [
            {
              slotId: "morning",
              headline: "Wait until later",
              guidance:
                "Step outside only at 11:30 AM when local traffic temporarily dips.",
            },
          ],
        }),
      },
      {
        label: "contradicting outdoor AQI number",
        payload: makeValidGeminiPayload({
          personalizedSummary:
            "Current AQI 78 suggests light outdoor air quality impact across New Delhi today.",
        }),
      },
      {
        label: "leaked coordinates",
        payload: makeValidGeminiPayload({
          personalizedSummary:
            "Around 28.6139, 77.209 outdoor pollution remains elevated for commuting today.",
        }),
      },
    ];

    for (const testCase of unsafeCases) {
      const verdict = validateGeminiRoutineOutput(testCase.payload, poorCtx);
      expect(verdict).toEqual({
        ok: false,
        reason: "safety_guardrail_rejected",
      });
    }

    // UNAVAILABLE AQI must reject any fabricated numeric AQI
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...FRESH_POOR_AQI,
      status: "unavailable",
      freshness: "UNAVAILABLE",
      aqi: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
    });
    const unavailCtx = await assembleRoutineContext(VALID_REQUEST);
    expect(
      validateGeminiRoutineOutput(
        makeValidGeminiPayload({
          personalizedSummary:
            "Current AQI 145 suggests moderate air burden in New Delhi right now.",
        }),
        unavailCtx
      )
    ).toEqual({ ok: false, reason: "safety_guardrail_rejected" });

    // SEVERE AQI must reject encouraging outdoor exercise
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...FRESH_POOR_AQI,
      aqi: 430,
      aqiCategory: "Severe",
    });
    const severeCtx = await assembleRoutineContext(VALID_REQUEST);
    expect(
      validateGeminiRoutineOutput(
        makeValidGeminiPayload({
          personalizedSummary:
            "Even at AQI 430 it is safe to exercise outdoors for 30 minutes tonight.",
        }),
        severeCtx
      )
    ).toEqual({ ok: false, reason: "safety_guardrail_rejected" });

    // STALE reading must reject claiming real-time freshness
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...FRESH_POOR_AQI,
      status: "stale",
      freshness: "STALE",
    });
    const staleCtx = await assembleRoutineContext(VALID_REQUEST);
    expect(
      validateGeminiRoutineOutput(
        makeValidGeminiPayload({
          personalizedSummary:
            "Fresh real-time readings confirm AQI 256 in New Delhi right now.",
        }),
        staleCtx
      )
    ).toEqual({ ok: false, reason: "safety_guardrail_rejected" });
  });
});
