/**
 * @jest-environment node
 */
import * as airQualityService from "@/backend/services/air-quality.service";
import { POST } from "@/app/api/air-quality/outdoor/route";
import { AppError } from "@/shared/utils/errors";
import type { AirQualityResponse } from "@/shared/types/api";

jest.mock("@/backend/services/air-quality.service", () => {
  const actual = jest.requireActual("@/backend/services/air-quality.service");
  return {
    __esModule: true,
    ...actual,
    getAirQualityContext: jest.fn(
      (...args: Parameters<typeof actual.getAirQualityContext>) =>
        actual.getAirQualityContext(...args)
    ),
  };
});

const SAMPLE_FRESH_RESPONSE: AirQualityResponse = {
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
    distanceKm: 2.6,
    latitude: 28.6364,
    longitude: 77.201,
    observedAt: "2026-11-26T20:00:00.000Z",
  },
  pollutants: [
    {
      pollutantId: "PM2.5",
      value: 142,
      min: 110,
      max: 190,
      unit: "ug/m3",
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
    },
  ],
  source: "CPCB (data.gov.in)",
};

describe("B6.3: POST /api/air-quality/outdoor P1-A Integration", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  function makeReq(body: unknown) {
    return new Request("http://localhost:3000/api/air-quality/outdoor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  it("passes validated GPS or manual city coordinates to P1-A getAirQualityContext and returns 200", async () => {
    jest
      .mocked(airQualityService.getAirQualityContext)
      .mockResolvedValueOnce(SAMPLE_FRESH_RESPONSE);

    const res = await POST(
      makeReq({
        latitude: 18.5204,
        longitude: 73.8567,
        city: "  Pune ",
        state: " Maharashtra ",
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(airQualityService.getAirQualityContext).toHaveBeenCalledWith({
      latitude: 18.5204,
      longitude: 73.8567,
      city: "Pune",
      state: "Maharashtra",
    });
    expect(body).toEqual({ ok: true, data: SAMPLE_FRESH_RESPONSE });
  });

  it("rejects invalid JSON or invalid coordinates with 400 before invoking P1-A service", async () => {
    const badJson = await POST(makeReq("{bad"));
    expect(badJson.status).toBe(400);

    const badCoords = await POST(makeReq({ latitude: 99, longitude: 77.2 }));
    expect(badCoords.status).toBe(400);
    expect(airQualityService.getAirQualityContext).not.toHaveBeenCalled();
  });

  it("maps CPCB provider errors cleanly and sanitizes unexpected failures", async () => {
    jest
      .mocked(airQualityService.getAirQualityContext)
      .mockRejectedValueOnce(new AppError("CPCB_TIMEOUT", "Timed out", 504))
      .mockRejectedValueOnce(new Error("Raw internal stack detail"));

    const timeoutRes = await POST(
      makeReq({ latitude: 28.6139, longitude: 77.209, city: "   ", state: null })
    );
    expect(timeoutRes.status).toBe(504);
    expect(await timeoutRes.json()).toEqual({
      ok: false,
      error: { code: "CPCB_TIMEOUT", message: "Timed out" },
    });

    const badRegionRes = await POST(
      makeReq({ latitude: 28.6139, longitude: 77.209, city: 123 })
    );
    expect(badRegionRes.status).toBe(400);

    const internalErrRes = await POST(
      makeReq({ latitude: 28.6139, longitude: 77.209 })
    );
    expect(internalErrRes.status).toBe(500);
    const errBody = await internalErrRes.json();
    expect(errBody.ok).toBe(false);
    expect(JSON.stringify(errBody)).not.toContain("Raw internal stack detail");
  });
});
