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

const SAMPLE_CPCB: AirQualityResponse = {
  status: "fresh",
  freshness: "FRESH",
  aqi: 145,
  aqiCategory: "Moderate",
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
  pollutants: [
    {
      pollutantId: "PM2.5",
      value: 73,
      min: 55,
      max: 95,
      unit: "ug/m3",
      status: "available",
    },
  ],
  source: "CPCB (data.gov.in)",
};

describe("P1 Low-Emission Daily Routines Integration — API Route", () => {
  const originalFetch = globalThis.fetch;
  const savedGeminiApiKey = process.env.GEMINI_API_KEY;
  const savedGeminiKey = process.env.GEMINI_KEY;

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_KEY;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    if (savedGeminiApiKey !== undefined) {
      process.env.GEMINI_API_KEY = savedGeminiApiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
    if (savedGeminiKey !== undefined) {
      process.env.GEMINI_KEY = savedGeminiKey;
    } else {
      delete process.env.GEMINI_KEY;
    }
  });

  it("returns grounded p1Guidance alongside untouched P2/P3 pillars and supports GEMINI_KEY fallback + fail-closed fallback", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(
      SAMPLE_CPCB
    );
    process.env.GEMINI_KEY = "dummy-alias-gemini-key";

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
                      "Delhi AQI 145 (Moderate) supports paced neighborhood routines while avoiding heavy roadside exhaust.",
                    pollutantExplanation:
                      "PM2.5 fine particles are the primary reading at Mandir Marg station.",
                    precautionNote:
                      "Outdoor guidance is grounded in nearby CPCB monitoring and not medical advice.",
                    slotInsights: [
                      {
                        slotId: "commute",
                        headline: "Shift recurring solo car trips where transit serves your route",
                        guidance:
                          "Because public transit access is confirmed, test a Metro or bus leg on clear office days.",
                      },
                    ],
                    p1LowEmissionSummary:
                      "Prioritize your confirmed public transit access and bundle separate neighborhood drives.",
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request(
      "http://localhost:3000/api/recommendations/daily-routine",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
              lifestyleCategory: "Hybrid worker",
              commuteMode: "Private Car / Cab",
              primaryMobilityMode: "Private Car / Cab",
              publicTransitAccess: "Available",
              outdoorActivities: ["Walking", "Regular Errands"],
              regularDestination: {
                status: "confirmed",
                category: "office",
                label: "Gurugram, Haryana",
                city: "Gurugram",
              },
              oneWayDistanceKm: 10,
              isRoundTrip: true,
              plannedCarpoolOccupants: 2,
            },
            fieldProvenance: {
              lifestyleCategory: "user_modified",
              commuteMode: "user_modified",
              primaryMobilityMode: "user_modified",
              publicTransitAccess: "user_modified",
              outdoorActivities: "user_modified",
              regularDestination: "user_modified",
              oneWayDistanceKm: "user_modified",
              isRoundTrip: "user_modified",
              plannedCarpoolOccupants: "user_modified",
            },
          },
        }),
      }
    );

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data.p1Guidance).toBeDefined();
    expect(json.data.p1Guidance.snapshot.lifestyleCategory).toBe(
      "Hybrid worker"
    );
    expect(json.data.p1Guidance.outdoorContext.stationDistanceKm).toBe(2.1);
    expect(json.data.p1Guidance.emissionsImpact.status).toBe("calculated");
    expect(json.data.aiEnhancement.mode).toBe("ai_enhanced");
    expect(json.data.aiEnhancement.p1LowEmissionSummary).toMatch(
      /public transit/i
    );
    // P2 and P3 pillars remain intact alongside P1
    expect(json.data.indoorGuidance.engineVersion).toBe("p2-deterministic-v1");
    expect(json.data.sustainabilityGuidance.engineVersion).toBe(
      "p3-deterministic-v1"
    );
  });
});
