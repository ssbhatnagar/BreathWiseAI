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

describe("P3 Integration: POST /api/recommendations/daily-routine + Sustainability + P1/P2 Regression", () => {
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

  it("composes P1-C routine, P2 indoor guidance, P3 sustainability + impact, and validated AI insights without leaking GPS or secrets", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);
    process.env.GEMINI_API_KEY = "server-secret-p3-integration-key";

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
                      "New Delhi AQI 255 (Poor) calls for enclosed low-exposure travel and steady indoor protection.",
                    pollutantExplanation:
                      "PM2.5 is the main station driver recorded today.",
                    precautionNote:
                      "Practical daily exposure and sustainability guidance, not medical advice or measured savings.",
                    slotInsights: [
                      {
                        slotId: "commute",
                        headline: "Favor enclosed transit where possible",
                        guidance:
                          "Enclosed Metro rail avoids prolonged open-road particulate exposure while reducing solo vehicle emissions.",
                      },
                    ],
                    sustainabilitySummary:
                      "Shifting your 24 km round trip to Intracity Public Bus could reduce estimated operational tailpipe emissions by around 3 kg CO2 compared with solo car travel.",
                    sustainabilityCategoryNotes: [
                      {
                        category: "public_transport",
                        note: "Intracity buses lower per-passenger operational fuel combustion along crowded corridors.",
                      },
                      {
                        category: "carpool",
                        note: "Sharing your ride with one colleague halves per-person vehicle emissions where bus stops are inconvenient.",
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
          routine: {
            commuteMode: "Private Car / Cab",
            workModality: "Office",
          },
          fieldProvenance: {
            homeType: "user_modified",
            ventilationPreference: "user_modified",
            purifierStatus: "user_modified",
            hasAirPurifier: "user_modified",
            indoorEmissions: "user_modified",
            commuteMode: "user_modified",
            workModality: "user_confirmed",
          },
        },
        sustainabilityInput: {
          commuteDistanceKm: 12,
          isRoundTrip: true,
          carpoolOccupants: 2,
        },
      })
    );

    const text = await res.text();
    const payload = JSON.parse(text);
    expect(res.status).toBe(200);
    expect(text).not.toContain("server-secret-p3-integration-key");

    expect(payload.data.engineVersion).toBe("p1c-deterministic-v1");
    expect(payload.data.indoorGuidance.engineVersion).toBe("p2-deterministic-v1");
    expect(payload.data.sustainabilityGuidance.engineVersion).toBe(
      "p3-deterministic-v1"
    );
    expect(payload.data.sustainabilityGuidance.impactEstimate.status).toBe(
      "calculated"
    );
    expect(
      payload.data.sustainabilityGuidance.impactEstimate.estimatedSavingsKgCo2
    ).toBe(3);
    expect(payload.data.aiEnhancement.mode).toBe("ai_enhanced");
    expect(payload.data.aiEnhancement.sustainabilitySummary).toMatch(/3 kg CO2/i);
    expect(
      payload.data.aiEnhancement.sustainabilityCategoryNotes.public_transport
    ).toMatch(/Intracity buses/i);

    const sentPrompt = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
      .contents[0].parts[0].text as string;
    expect(sentPrompt).not.toContain("28.6139");
    expect(sentPrompt).not.toContain("77.209");
    expect(sentPrompt).toContain("deterministicSustainability");
  });

  it("rejects fabricated CO2 numbers or measured reduction guarantees from Gemini and preserves deterministic P3", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);
    process.env.GEMINI_API_KEY = "server-secret-p3-integration-key";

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
                      "New Delhi AQI 255 (Poor) calls for limiting sustained outdoor exertion today.",
                    pollutantExplanation: null,
                    precautionNote:
                      "Practical guidance, not medical advice.",
                    slotInsights: [
                      {
                        slotId: "commute",
                        headline: "Adjust commute",
                        guidance: "Keep windows closed.",
                      },
                    ],
                    sustainabilitySummary:
                      "Verified carbon offset guarantees you saved 99 kg CO2e in measured CO2 reduction today.",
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
          routine: { commuteMode: "Private Car / Cab" },
          fieldProvenance: { commuteMode: "user_confirmed" },
        },
      })
    );

    const payload = await res.json();
    expect(res.status).toBe(200);
    expect(payload.data.aiEnhancement.mode).toBe("deterministic_fallback");
    expect(payload.data.aiEnhancement.fallbackReason).toBe(
      "safety_guardrail_rejected"
    );
    expect(payload.data.sustainabilityGuidance.impactEstimate.status).toBe(
      "missing_distance"
    );
    expect(
      payload.data.sustainabilityGuidance.impactEstimate.estimatedSavingsKgCo2
    ).toBeNull();
  });

  it("returns deterministic P3 guidance cleanly when GEMINI_API_KEY is missing", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(POOR_AQI);

    const res = await POST(
      makeReq({
        profile: {
          routine: { commuteMode: "Private Car / Cab" },
          fieldProvenance: { commuteMode: "user_confirmed" },
        },
        sustainabilityInput: { commuteDistanceKm: 10 },
      })
    );

    const payload = await res.json();
    expect(res.status).toBe(200);
    expect(payload.data.aiEnhancement.mode).toBe("deterministic_fallback");
    expect(payload.data.aiEnhancement.fallbackReason).toBe("missing_api_key");
    expect(payload.data.sustainabilityGuidance.impactEstimate.status).toBe(
      "calculated"
    );
    expect(
      payload.data.sustainabilityGuidance.impactEstimate.estimatedSavingsKgCo2
    ).toBe(1.25);
  });
});
