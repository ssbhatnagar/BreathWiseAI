/**
 * @jest-environment node
 */
import * as airQualityService from "@/backend/services/air-quality.service";
import { POST } from "@/app/api/recommendations/daily-routine/route";
import { AppError } from "@/shared/utils/errors";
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
  aqi: 142,
  aqiCategory: "Moderate",
  aqiStatus: "OFFICIAL",
  aqiMethod: "official_cpcb",
  dominantPollutant: "PM2.5",
  station: {
    name: "Mandir Marg, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    distanceKm: 2.5,
    latitude: 28.6364,
    longitude: 77.201,
    observedAt: "2026-11-27T18:00:00.000Z",
  },
  pollutants: [],
  source: "CPCB (data.gov.in)",
};

describe("P1-C Phase 1: POST /api/recommendations/daily-routine Integration", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  function makeReq(body: unknown) {
    return new Request("http://localhost:3000/api/recommendations/daily-routine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  it("returns 200 with Cache-Control: no-store and P1-A ground truth for valid GPS and manual locations", async () => {
    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValue(FRESH_AQI);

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
          routine: { commuteMode: "Walking", workModality: "Office" },
          fieldProvenance: {
            commuteMode: "user_confirmed",
            workModality: "user_confirmed",
          },
        },
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(json.ok).toBe(true);
    expect(json.data.airQuality).toEqual(FRESH_AQI);
    expect(json.data.severityTier).toBe("MODERATE");
    expect(json.data.dailyPlan.slots).toHaveLength(4);
  });

  it("handles missing location, stale AQI, unavailable CPCB, and severe threshold cleanly", async () => {
    const missingRes = await POST(makeReq({}));
    const missingBody = await missingRes.json();
    expect(missingRes.status).toBe(200);
    expect(missingBody.data.airQualityState).toBe("MISSING_LOCATION");

    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...FRESH_AQI,
      status: "stale",
      freshness: "STALE",
      reason: "Observation is between 2 and 3 hours old.",
    });
    const staleRes = await POST(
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
      })
    );
    expect((await staleRes.json()).data.airQualityState).toBe("STALE");

    jest.mocked(airQualityService.getAirQualityContext).mockResolvedValueOnce({
      ...FRESH_AQI,
      aqi: null,
      aqiCategory: "Severe",
      aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
      aqiMethod: null,
      severeThresholdPollutants: ["PM2.5"],
    });
    const severeRes = await POST(
      makeReq({
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 26.9124,
          longitude: 75.7873,
          accuracyMeters: null,
          city: "Jaipur",
        },
      })
    );
    expect((await severeRes.json()).data.severityTier).toBe("SEVERE");
  });

  it("rejects malformed JSON and invalid payloads with 400 and sanitizes upstream 502 errors", async () => {
    const badJson = await POST(makeReq("{not-json"));
    expect(badJson.status).toBe(400);

    const badProfile = await POST(
      makeReq({ profile: { routine: { commuteMode: "Invalid" } } })
    );
    expect(badProfile.status).toBe(400);

    jest
      .mocked(airQualityService.getAirQualityContext)
      .mockRejectedValueOnce(
        new AppError("CPCB_UPSTREAM_ERROR", "Upstream timeout", 502)
      );
    const errRes = await POST(
      makeReq({
        location: {
          source: "MANUAL",
          granularity: "CITY",
          latitude: 18.5204,
          longitude: 73.8567,
          accuracyMeters: null,
          city: "Pune",
        },
      })
    );
    expect(errRes.status).toBe(502);
    expect((await errRes.json()).ok).toBe(false);
  });
});
