/**
 * @jest-environment node
 */
import { fetchCpcbObservations } from "@/backend/providers/cpcb.provider";
import { getAirQualityContext } from "@/backend/services/air-quality.service";
import { AppError } from "@/shared/utils/errors";
import {
  FIXED_NOW,
  MOCK_CPCB_API_RESPONSE,
} from "../fixtures/cpcb.fixtures";

describe("P1-A Mocked CPCB Provider ↔ Air-Quality Service Integration", () => {
  const delhiCoords = { latitude: 28.6139, longitude: 77.209 };
  const originalApiKey = process.env.DATA_GOV_IN_API_KEY;

  beforeEach(() => {
    process.env.DATA_GOV_IN_API_KEY = "test-only-cpcb-key";
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.DATA_GOV_IN_API_KEY;
    } else {
      process.env.DATA_GOV_IN_API_KEY = originalApiKey;
    }
  });

  function makeServiceOptions(mockFetch: jest.Mock) {
    return {
      ...delhiCoords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: () =>
          fetchCpcbObservations({ fetchImpl: mockFetch }),
      },
    };
  }

  it("handles successful CPCB response when all reported pollutants are valid", async () => {
    const allValidPayload = {
      ...MOCK_CPCB_API_RESPONSE,
      records: MOCK_CPCB_API_RESPONSE.records.slice(0, 2),
    };
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(allValidPayload), { status: 200 })
    );

    const result = await getAirQualityContext(makeServiceOptions(mockFetch));

    expect(result.status).toBe("fresh");
    expect(result.station?.name).toBe("Mandir Marg, Delhi - DPCC");
    expect(result.pollutants).toHaveLength(2);
    expect(result.pollutants.every((p) => p.status === "available")).toBe(true);
  });

  it("handles successful CPCB response with unavailable ('NA') pollutant preserved", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(MOCK_CPCB_API_RESPONSE), { status: 200 })
    );

    const result = await getAirQualityContext(makeServiceOptions(mockFetch));

    expect(result.status).toBe("fresh");
    expect(result.station?.name).toBe("Mandir Marg, Delhi - DPCC");
    expect(result.pollutants.find((p) => p.pollutantId === "PM2.5")?.value).toBe(
      184
    );
    expect(result.pollutants.find((p) => p.pollutantId === "NO2")?.value).toBeNull();
  });

  it("returns AQI unavailable when official AQI is absent and snapshot inputs are insufficient for CPCB calculation", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(MOCK_CPCB_API_RESPONSE), { status: 200 })
    );

    const result = await getAirQualityContext(makeServiceOptions(mockFetch));
    expect(result.aqi).toBeNull();
    expect(result.aqiStatus).toBe("UNAVAILABLE");
  });

  it("propagates controlled error on malformed provider payload", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ unexpected: true }), { status: 200 })
    );

    await expect(
      getAirQualityContext(makeServiceOptions(mockFetch))
    ).rejects.toBeInstanceOf(AppError);
  });

  it("propagates controlled error on invalid JSON response", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response("not-json", { status: 200 })
    );

    await expect(
      getAirQualityContext(makeServiceOptions(mockFetch))
    ).rejects.toBeInstanceOf(AppError);
  });

  it("propagates controlled error on HTTP 401/403 authentication failure", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response("Forbidden", { status: 403 })
    );

    await expect(
      getAirQualityContext(makeServiceOptions(mockFetch))
    ).rejects.toBeInstanceOf(AppError);
  });

  it("propagates controlled error on HTTP 429 rate limiting", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
      })
    );

    await expect(
      getAirQualityContext(makeServiceOptions(mockFetch))
    ).rejects.toBeInstanceOf(AppError);
  });

  it("propagates controlled error on HTTP 5xx server failure", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response("Bad Gateway", { status: 502 })
    );

    await expect(
      getAirQualityContext(makeServiceOptions(mockFetch))
    ).rejects.toBeInstanceOf(AppError);
  });

  it("propagates controlled error on request timeout", async () => {
    const mockFetch = jest.fn().mockRejectedValue(
      Object.assign(new Error("Aborted"), { name: "AbortError" })
    );

    await expect(
      getAirQualityContext(makeServiceOptions(mockFetch))
    ).rejects.toBeInstanceOf(AppError);
  });

  it("returns unavailable status when no station is within 25 km", async () => {
    const distantPayload = {
      ...MOCK_CPCB_API_RESPONSE,
      records: MOCK_CPCB_API_RESPONSE.records.map((r) => ({
        ...r,
        city: "Mumbai",
        latitude: "19.076",
        longitude: "72.8777",
      })),
    };
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(distantPayload), { status: 200 })
    );

    const result = await getAirQualityContext(makeServiceOptions(mockFetch));
    expect(result.status).toBe("unavailable");
    expect(result.station).toBeNull();
  });

  it("returns stale status when station reading is 2.5 hours old", async () => {
    const stalePayload = {
      ...MOCK_CPCB_API_RESPONSE,
      records: MOCK_CPCB_API_RESPONSE.records.map((r) => ({
        ...r,
        last_update: "2026-11-26T07:30:00.000Z",
      })),
    };
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(stalePayload), { status: 200 })
    );

    const result = await getAirQualityContext(makeServiceOptions(mockFetch));
    expect(result.status).toBe("stale");
    expect(result.freshness).toBe("STALE");
  });

  it("prefers official AQI when an explicit synthetic official AQI field is supplied", async () => {
    // Synthetic upstream fixture: data.gov.in resource 3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69
    // does not natively include a station-level `aqi` field.
    const syntheticOfficialPayload = {
      ...MOCK_CPCB_API_RESPONSE,
      records: MOCK_CPCB_API_RESPONSE.records.map((r) => ({
        ...r,
        aqi: "242",
      })),
    };
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(syntheticOfficialPayload), { status: 200 })
    );

    const result = await getAirQualityContext(makeServiceOptions(mockFetch));
    expect(result.aqi).toBe(242);
    expect(result.aqiStatus).toBe("OFFICIAL");
  });
});
