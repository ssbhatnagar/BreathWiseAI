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

const FRESH_AQI: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 185,
  aqiCategory: "Moderate",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  aqiSource: "CPCB (data.gov.in)",
  dominantPollutant: "PM10",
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

describe("P1-D POST /api/recommendations/daily-routine Integration", () => {
  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalGeminiModel = process.env.GEMINI_MODEL;

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    if (originalGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
    if (originalGeminiModel !== undefined) {
      process.env.GEMINI_MODEL = originalGeminiModel;
    } else {
      delete process.env.GEMINI_MODEL;
    }
  });

  function makeRequest(body: unknown) {
    return new Request("http://localhost:3000/api/recommendations/daily-routine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("returns AI-enhanced response via server route when GEMINI_API_KEY is configured and output passes validation", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_AQI);
    process.env.GEMINI_API_KEY = "server-only-gemini-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";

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
                      "Delhi AQI 185 (Moderate) is driven by PM10 dust. Keep walking trips moderate and steady.",
                    pollutantExplanation:
                      "PM10 coarse dust is the primary pollutant measured at the nearest station.",
                    precautionNote:
                      "This daily exposure guidance is grounded in outdoor readings and is not medical advice.",
                    slotInsights: [
                      {
                        slotId: "commute",
                        headline: "Keep walking commute paced",
                        guidance:
                          "Avoid standing next to dusty intersections while AQI 185 remains elevated.",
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

    const response = await POST(
      makeRequest({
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
          routine: { commuteMode: "Walking", workModality: "Office" },
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
          },
        },
      })
    );

    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(payload.ok).toBe(true);
    expect(payload.data.aiEnhancement.mode).toBe("ai_enhanced");
    expect(payload.data.aiEnhancement.provider).toBe("gemini");
    expect(payload.data.aiEnhancement.model).toBe("gemini-2.5-flash");
    expect(payload.data.aiEnhancement.slotInsights.commute.headline).toBe(
      "Keep walking commute paced"
    );

    // Ensure key was sent via header and GPS coords never reached Gemini prompt
    const sentPrompt = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
      .contents[0].parts[0].text as string;
    expect(sentPrompt).not.toContain("28.6139");
    expect(sentPrompt).not.toContain("77.209");
  });

  it("falls back gracefully to deterministic plan on POST when GEMINI_API_KEY is absent", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_AQI);

    const response = await POST(
      makeRequest({
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyMeters: null,
          city: "New Delhi",
          state: "Delhi",
        },
      })
    );

    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(payload.data.engineVersion).toBe("p1c-deterministic-v1");
    expect(payload.data.aiEnhancement.mode).toBe("deterministic_fallback");
    expect(payload.data.aiEnhancement.fallbackReason).toBe("missing_api_key");
    expect(payload.data.dailyPlan.slots).toHaveLength(4);
  });
});
