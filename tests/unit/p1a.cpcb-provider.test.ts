/**
 * @jest-environment node
 */
import {
  fetchCpcbObservations,
  parseCpcbResponse,
} from "@/backend/providers/cpcb.provider";
import { AppError } from "@/shared/utils/errors";
import { MOCK_CPCB_API_RESPONSE } from "../fixtures/cpcb.fixtures";

describe("P1-A Section A: CPCB Provider & Parser", () => {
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
  it("A01: parses a valid CPCB API response into normalized station snapshots", () => {
    const stations = parseCpcbResponse(MOCK_CPCB_API_RESPONSE);

    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({
      station: "Mandir Marg, Delhi - DPCC",
      city: "Delhi",
      state: "Delhi",
      latitude: 28.636429,
      longitude: 77.201067,
    });
    expect(stations[0].pollutants).toHaveLength(3);
  });

  it("A02: preserves numeric pollutant values accurately with unverified provider snapshot semantics", () => {
    const stations = parseCpcbResponse(MOCK_CPCB_API_RESPONSE);
    const pm10 = stations[0].pollutants.find((p) => p.pollutantId === "PM10");

    expect(pm10).toMatchObject({
      pollutantId: "PM10",
      value: 268,
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
    });
  });

  it("A03: converts valid numeric strings into numbers with unverified provider snapshot semantics", () => {
    const stations = parseCpcbResponse(MOCK_CPCB_API_RESPONSE);
    const pm25 = stations[0].pollutants.find((p) => p.pollutantId === "PM2.5");

    expect(pm25).toMatchObject({
      pollutantId: "PM2.5",
      value: 184,
      min: 120,
      max: 240,
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
    });
  });

  it("A04: marks 'NA' pollutant values as unavailable without substituting zero", () => {
    const stations = parseCpcbResponse(MOCK_CPCB_API_RESPONSE);
    const no2 = stations[0].pollutants.find((p) => p.pollutantId === "NO2");

    expect(no2).toMatchObject({
      pollutantId: "NO2",
      value: null,
      status: "unavailable",
    });
    expect(no2?.value).not.toBe(0);
  });

  it("A05: marks null or empty pollutant values as unavailable", () => {
    const payload = {
      records: [
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          pollutant_avg: null,
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[1],
          pollutant_avg: "   ",
        },
      ],
    };

    const stations = parseCpcbResponse(payload);
    expect(stations[0].pollutants[0]).toMatchObject({
      value: null,
      status: "unavailable",
    });
    expect(stations[0].pollutants[1]).toMatchObject({
      value: null,
      status: "unavailable",
    });
  });

  it("A06: rejects invalid numeric strings as invalid measurements", () => {
    const payload = {
      records: [
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          pollutant_avg: "not-a-number",
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[1],
          pollutant_avg: "-12",
        },
      ],
    };

    const stations = parseCpcbResponse(payload);
    expect(stations[0].pollutants[0]).toMatchObject({
      value: null,
      status: "invalid",
    });
    expect(stations[0].pollutants[1]).toMatchObject({
      value: null,
      status: "invalid",
    });
  });

  it("A07: handles missing required fields safely without throwing unhandled errors", () => {
    expect(() => parseCpcbResponse({ records: [{ id: "broken" }] })).not.toThrow();
    const stations = parseCpcbResponse({ records: [{ id: "broken" }] });
    expect(stations).toEqual([]);

    expect(() => parseCpcbResponse({})).toThrow(AppError);
  });

  it("A08: produces a controlled provider error on invalid JSON response", async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response("<html>Gateway Error</html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      })
    );

    await expect(
      fetchCpcbObservations({ fetchImpl: mockFetch })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/PROVIDER|PARSE|INVALID_JSON/i),
    });
  });

  it("A09: produces a controlled auth/configuration error on HTTP 401/403", async () => {
    const mock401 = jest
      .fn()
      .mockResolvedValue(new Response("Unauthorized", { status: 401 }));
    await expect(
      fetchCpcbObservations({ fetchImpl: mock401 })
    ).rejects.toMatchObject({
      statusCode: 502,
      code: expect.stringMatching(/AUTH|CONFIG/i),
    });

    const mock403 = jest
      .fn()
      .mockResolvedValue(new Response("Forbidden", { status: 403 }));
    await expect(
      fetchCpcbObservations({ fetchImpl: mock403 })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/AUTH|CONFIG/i),
    });
  });

  it("A10: handles HTTP 429 rate limiting with a controlled error", async () => {
    const mock429 = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
      })
    );

    await expect(
      fetchCpcbObservations({ fetchImpl: mock429 })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/RATE_LIMIT/i),
    });
  });

  it("A11: produces controlled provider failures on HTTP 5xx and request timeout", async () => {
    const mock503 = jest
      .fn()
      .mockResolvedValue(new Response("Service Unavailable", { status: 503 }));
    await expect(
      fetchCpcbObservations({ fetchImpl: mock503 })
    ).rejects.toBeInstanceOf(AppError);

    const mockTimeout = jest.fn().mockRejectedValue(
      Object.assign(new Error("The operation was aborted"), {
        name: "AbortError",
      })
    );
    await expect(
      fetchCpcbObservations({ fetchImpl: mockTimeout, timeoutMs: 100 })
    ).rejects.toMatchObject({
      code: expect.stringMatching(/TIMEOUT|UPSTREAM/i),
    });
  });

  it("A12: rejects malformed station coordinates (NaN, out-of-range lat/lng)", () => {
    const payload = {
      records: [
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          latitude: "95.0",
          longitude: "77.2",
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Bad Coords Station",
          latitude: "NA",
          longitude: "200.5",
        },
      ],
    };

    const stations = parseCpcbResponse(payload);
    expect(stations).toHaveLength(0);
  });

  it("rejects missing DATA_GOV_IN_API_KEY safely without calling fetch or exposing secrets", async () => {
    delete process.env.DATA_GOV_IN_API_KEY;
    const mockFetch = jest.fn();

    await expect(
      fetchCpcbObservations({ fetchImpl: mockFetch })
    ).rejects.toMatchObject({
      code: "CPCB_CONFIG_ERROR",
      statusCode: 500,
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("constructs expected data.gov.in query parameters, handles malformed payloads, network errors, and parses valid fetches", async () => {
    const mockSuccessFetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(MOCK_CPCB_API_RESPONSE), { status: 200 })
    );

    const stations = await fetchCpcbObservations({
      city: "Delhi",
      state: "Delhi",
      limit: 50,
      offset: 10,
      fetchImpl: mockSuccessFetch,
    });

    expect(stations).toHaveLength(1);
    const [calledUrl] = mockSuccessFetch.mock.calls[0] as [string];
    const parsedUrl = new URL(calledUrl);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe(
      "https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69"
    );
    expect(parsedUrl.searchParams.get("format")).toBe("json");
    expect(parsedUrl.searchParams.get("limit")).toBe("50");
    expect(parsedUrl.searchParams.get("offset")).toBe("10");
    expect(parsedUrl.searchParams.get("filters[city]")).toBe("Delhi");
    expect(parsedUrl.searchParams.get("filters[state]")).toBe("Delhi");
    expect(parsedUrl.searchParams.get("api-key")).toBe("test-only-cpcb-key");

    const mockMalformed = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    await expect(
      fetchCpcbObservations({ fetchImpl: mockMalformed })
    ).rejects.toMatchObject({ code: "CPCB_PARSE_ERROR", statusCode: 502 });

    const mockNetworkError = jest
      .fn()
      .mockRejectedValue(new Error("ECONNRESET"));
    await expect(
      fetchCpcbObservations({ fetchImpl: mockNetworkError })
    ).rejects.toMatchObject({ code: "CPCB_UPSTREAM_ERROR", statusCode: 502 });
  });

  it("parses optional official AQI (0-500) cleanly while rejecting malformed or out-of-range values as null", () => {
    const payload = {
      records: [
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Valid Number",
          aqi: 242,
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Boundary Zero",
          aqi: 0,
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Boundary Max String",
          aqi: " 500 ",
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Multi Record Official",
          aqi: undefined,
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[1],
          station: "Station Multi Record Official",
          aqi: "185",
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Out Of Range High",
          aqi: "501",
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Negative",
          aqi: -1,
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Malformed",
          aqi: "NA",
        },
        {
          ...MOCK_CPCB_API_RESPONSE.records[0],
          station: "Station Empty",
          aqi: "   ",
        },
      ],
    };

    const stations = parseCpcbResponse(payload);
    const byName = new Map(stations.map((s) => [s.station, s]));

    expect(byName.get("Station Valid Number")?.officialAqi).toBe(242);
    expect(byName.get("Station Valid Number")?.pollutants[0].valueSemantic).toBe(
      "unverified_provider_snapshot"
    );
    expect(byName.get("Station Boundary Zero")?.officialAqi).toBe(0);
    expect(byName.get("Station Boundary Max String")?.officialAqi).toBe(500);
    expect(byName.get("Station Multi Record Official")?.officialAqi).toBe(185);
    expect(byName.get("Station Out Of Range High")?.officialAqi).toBeNull();
    expect(byName.get("Station Negative")?.officialAqi).toBeNull();
    expect(byName.get("Station Malformed")?.officialAqi).toBeNull();
    expect(byName.get("Station Empty")?.officialAqi).toBeNull();
  });

  it("parses live data.gov.in avg_value/min_value/max_value fields and DD-MM-YYYY HH:mm:ss IST timestamps, and uses limit=500 default", async () => {
    const liveFormatPayload = {
      records: [
        {
          country: "India",
          state: "Delhi",
          city: "Delhi",
          station: "Sirifort, Delhi - CPCB",
          last_update: "27-11-2026 12:00:00",
          latitude: "28.5504249",
          longitude: "77.2159377",
          pollutant_id: "PM2.5",
          min_value: "77",
          max_value: "378",
          avg_value: "235",
        },
        {
          country: "India",
          state: "Delhi",
          city: "Delhi",
          station: "Invalid Date Station, Delhi",
          last_update: "31-02-2026 12:00:00",
          latitude: "28.6",
          longitude: "77.2",
          pollutant_id: "PM10",
          min_value: "50",
          max_value: "120",
          avg_value: "80",
        },
        {
          country: "India",
          state: "Delhi",
          city: "Delhi",
          station: "Invalid Month Station, Delhi",
          last_update: "27-13-2026 12:00",
          latitude: "28.61",
          longitude: "77.21",
          pollutant_id: "NO2",
          min_value: "20",
          max_value: "40",
          avg_value: "30",
        },
      ],
    };

    const mockFetch = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(liveFormatPayload), { status: 200 }));

    const stations = await fetchCpcbObservations({ fetchImpl: mockFetch });
    const [calledUrl] = mockFetch.mock.calls[0] as [string];
    expect(new URL(calledUrl).searchParams.get("limit")).toBe("500");

    expect(stations).toHaveLength(3);
    expect(stations[0]).toMatchObject({
      station: "Sirifort, Delhi - CPCB",
      lastUpdateIso: "2026-11-27T06:30:00.000Z",
    });
    expect(stations[0].pollutants[0]).toMatchObject({
      pollutantId: "PM2.5",
      value: 235,
      min: 77,
      max: 378,
      unit: null,
      status: "available",
      valueSemantic: "unverified_provider_snapshot",
    });
    expect(stations[1].lastUpdateIso).toBeNull();
    expect(stations[2].lastUpdateIso).toBeNull();
  });
});
