/**
 * @jest-environment node
 */
import * as airQualityService from "@/backend/services/air-quality.service";
import { POST } from "@/app/api/recommendations/daily-routine/route";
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
  aqi: 255,
  aqiCategory: "Poor",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  aqiSource: "CPCB (data.gov.in)",
  dominantPollutant: "PM2.5",
  station: {
    name: "Talkatora Garden, Delhi - DPCC",
    city: "New Delhi",
    state: "Delhi",
    distanceKm: 1.8,
    latitude: 28.62,
    longitude: 77.2,
    observedAt: "2026-11-28T14:00:00.000Z",
  },
  pollutants: [],
  source: "CPCB (data.gov.in)",
};

describe("P2 Integration: POST /api/recommendations/daily-routine + Indoor Guidance + Gemini", () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.GEMINI_API_KEY;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    if (originalKey !== undefined) {
      process.env.GEMINI_API_KEY = originalKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  function makeReq(body: unknown) {
    return new Request("http://localhost:3000/api/recommendations/daily-routine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("composes unchanged P1-C routine with deterministic P2 indoor guidance and AI enhancement", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);
    process.env.GEMINI_API_KEY = "server-secret-p2-key";

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    personalizedSummary:
                      "New Delhi AQI 255 (Poor) calls for limiting sustained outdoor exertion today.",
                    pollutantExplanation:
                      "PM2.5 is the main driver recorded at the nearby station.",
                    precautionNote:
                      "Practical indoor and outdoor exposure guidance, not medical advice.",
                    slotInsights: [
                      {
                        slotId: "morning",
                        headline: "Keep windows closed this morning",
                        guidance: "Keep outer openings sealed while PM2.5 stays in Poor range.",
                      },
                    ],
                    indoorSummary:
                      "Because your purifier is active inside a sealed room setup, keep connecting doors shut and avoid incense smoke today.",
                    indoorCategoryNotes: [
                      {
                        category: "purifier",
                        note: "Keep room doors shut so the active purifier focuses on recirculated indoor air.",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      makeReq({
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
          home: {
            homeType: "Apartment / High-Rise",
            ventilationPreference: "Sealed during smog",
            purifierStatus: "Yes, active",
            hasAirPurifier: true,
            indoorEmissions: ["Incense / Dhoop"],
          },
          routine: { commuteMode: "Metro / Rail" },
          fieldProvenance: {
            homeType: "user_modified",
            ventilationPreference: "user_modified",
            purifierStatus: "user_modified",
            hasAirPurifier: "user_modified",
            indoorEmissions: "user_modified",
            commuteMode: "user_confirmed",
          },
        },
      })
    );

    const payload = await res.json();
    expect(res.status).toBe(200);
    expect(payload.data.engineVersion).toBe("p1c-deterministic-v1");
    expect(payload.data.dailyPlan.slots).toHaveLength(4);
    expect(payload.data.indoorGuidance.engineVersion).toBe("p2-deterministic-v1");
    expect(payload.data.indoorGuidance.homeContextStatus).toBe("confirmed");
    expect(payload.data.aiEnhancement.mode).toBe("ai_enhanced");
    expect(payload.data.aiEnhancement.indoorSummary).toMatch(/purifier is active/i);
    expect(payload.data.aiEnhancement.indoorCategoryNotes.purifier).toMatch(
      /recirculated indoor air/i
    );

    const sentPrompt = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
      .contents[0].parts[0].text as string;
    expect(sentPrompt).not.toContain("28.6139");
    expect(sentPrompt).not.toContain("77.209");
    expect(sentPrompt).toContain("deterministicIndoor");
  });

  it("rejects purifier effectiveness guarantees or fabricated indoor measurements and falls back to deterministic P2 guidance", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);
    process.env.GEMINI_API_KEY = "server-secret-p2-key";

    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    personalizedSummary:
                      "New Delhi AQI 255 requires limiting sustained outdoor exposure.",
                    pollutantExplanation: null,
                    precautionNote: "Practical guidance only, not medical advice.",
                    slotInsights: [
                      {
                        slotId: "morning",
                        headline: "Stay indoors",
                        guidance: "Keep outdoor errands brief today.",
                      },
                    ],
                    indoorSummary:
                      "Your purifier guarantees safe indoor air and reduces indoor PM2.5 by 90%.",
                  }),
                },
              ],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const res = await POST(
      makeReq({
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
          home: { purifierStatus: "Yes, active", hasAirPurifier: true },
          fieldProvenance: {
            purifierStatus: "user_confirmed",
            hasAirPurifier: "user_confirmed",
          },
        },
      })
    );

    const payload = await res.json();
    expect(res.status).toBe(200);
    expect(payload.data.aiEnhancement.mode).toBe("deterministic_fallback");
    expect(payload.data.aiEnhancement.fallbackReason).toBe(
      "safety_guardrail_rejected"
    );
    expect(payload.data.indoorGuidance.recommendations.length).toBeGreaterThanOrEqual(
      2
    );
  });

  it("preserves deterministic P2 indoor guidance when GEMINI_API_KEY is missing or home is skipped", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);

    const res = await POST(
      makeReq({
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 26.9124,
          longitude: 75.7873,
          accuracyMeters: null,
          city: "Jaipur",
          state: "Rajasthan",
        },
        profile: { skippedSteps: ["home"], fieldProvenance: {} },
      })
    );

    const payload = await res.json();
    expect(res.status).toBe(200);
    expect(payload.data.aiEnhancement.mode).toBe("deterministic_fallback");
    expect(payload.data.aiEnhancement.fallbackReason).toBe("missing_api_key");
    expect(payload.data.indoorGuidance.homeContextStatus).toBe("skipped");
    expect(
      payload.data.indoorGuidance.recommendations.some(
        (r: { category: string }) => r.category === "general_precaution"
      )
    ).toBe(true);
    expect(
      payload.data.indoorGuidance.recommendations.some(
        (r: { category: string }) => r.category === "purifier"
      )
    ).toBe(false);
  });

  it("rejects malformed indoorSummary and indoorCategoryNotes schemas with deterministic fallback", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);
    process.env.GEMINI_API_KEY = "server-secret-p2-key";

    const invalidCases = [
      { indoorSummary: "hi" },
      { indoorCategoryNotes: "bad" },
      { indoorCategoryNotes: [null] },
      { indoorCategoryNotes: [{ category: "unknown", note: "Long enough note." }] },
      { indoorCategoryNotes: [{ category: "purifier", note: "short" }] },
    ];

    for (const badFields of invalidCases) {
      globalThis.fetch = jest.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      personalizedSummary:
                        "New Delhi AQI 255 calls for shorter outdoor exposure today.",
                      pollutantExplanation: null,
                      precautionNote: "Practical guidance only.",
                      slotInsights: [
                        {
                          slotId: "morning",
                          headline: "Stay inside",
                          guidance: "Avoid sustained exterior activity today.",
                        },
                      ],
                      ...badFields,
                    }),
                  },
                ],
              },
            },
          ],
        }),
      }) as unknown as typeof fetch;

      const res = await POST(
        makeReq({
          location: {
            source: "MANUAL",
            granularity: "CITY",
            latitude: 28.6139,
            longitude: 77.209,
            accuracyMeters: null,
            city: "New Delhi",
          },
        })
      );
      const body = await res.json();
      expect(body.data.aiEnhancement.mode).toBe("deterministic_fallback");
      expect(body.data.aiEnhancement.fallbackReason).toBe(
        "schema_validation_failed"
      );
    }
  });
});
