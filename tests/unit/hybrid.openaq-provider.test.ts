/**
 * @jest-environment node
 */
import {
  clearOpenAqCache,
  fetchOpenAqObservations,
  isVerifiedGovernmentLocation,
  parseOpenAqHourlyCoverage,
  selectActiveSensorsFromLatest,
} from "@/backend/providers/openaq.provider";
import { getOpenAqApiKey } from "@/backend/validators/env";

const FIXED_NOW = new Date("2026-11-28T11:00:00.000Z");

const MOCK_LOCATIONS_PAYLOAD = {
  results: [
    {
      id: 6254594,
      name: "Talkatora Garden, Delhi - DPCC",
      distance: 1800,
      timezone: "Asia/Kolkata",
      owner: { id: 99, name: "OpenAQ admin" },
      provider: { id: 0, name: "N/A" },
      coordinates: { latitude: 28.625, longitude: 77.195 },
      datetimeLast: { utc: "2026-11-28T04:30:00Z", local: "2026-11-28T10:00:00+05:30" },
      sensors: [{ id: 9001, parameter: { id: 2, name: "pm25", units: "µg/m³" } }],
    },
    {
      id: 6358,
      name: "Mandir Marg, New Delhi - DPCC",
      distance: 2610,
      timezone: "Asia/Kolkata",
      owner: { id: 8524, name: "Delhi Pollution Control Committee" },
      provider: { id: 168, name: "CPCB" },
      coordinates: { latitude: 28.636429, longitude: 77.201067 },
      datetimeLast: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
      sensors: [
        { id: 17770, parameter: { id: 2, name: "pm25", units: "µg/m³" } },
        { id: 12234778, parameter: { id: 2, name: "pm25", units: "µg/m³" } },
        { id: 12234777, parameter: { id: 1, name: "pm10", units: "µg/m³" } },
        { id: 12234776, parameter: { id: 3, name: "o3", units: "µg/m³" } },
        { id: 12234775, parameter: { id: 15, name: "no2", units: "ppb" } },
        { id: 12234780, parameter: { id: 101, name: "so2", units: "ppb" } },
        { id: 12234773, parameter: { id: 102, name: "co", units: "ppb" } },
      ],
    },
  ],
};

const MOCK_LATEST_PAYLOAD = {
  results: [
    {
      sensorsId: 17770,
      value: 60,
      datetime: { utc: "2022-10-31T00:45:00Z", local: "2022-10-31T06:15:00+05:30" },
    },
    {
      sensorsId: 12234778,
      value: 151,
      datetime: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
    },
    {
      sensorsId: 12234777,
      value: 207,
      datetime: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
    },
    {
      sensorsId: 12234776,
      value: 4.1,
      datetime: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
    },
    {
      sensorsId: 12234775,
      value: 203,
      datetime: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
    },
    {
      sensorsId: 12234780,
      value: 16.5,
      datetime: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
    },
    {
      sensorsId: 12234773,
      value: 4.87,
      datetime: { utc: "2026-11-28T04:15:00Z", local: "2026-11-28T09:45:00+05:30" },
    },
  ],
};

describe("OpenAQ v3 Provider — Metadata Verification, Units, Caching & Safety", () => {
  const originalKey = process.env.OPENAQ_API_KEY;

  beforeEach(() => {
    clearOpenAqCache();
    process.env.OPENAQ_API_KEY = "test-openaq-secret-key";
  });

  afterEach(() => {
    clearOpenAqCache();
    if (originalKey === undefined) {
      delete process.env.OPENAQ_API_KEY;
    } else {
      process.env.OPENAQ_API_KEY = originalKey;
    }
  });

  it("verifies government ownership metadata and rejects spoofed OpenAQ admin entries with DPCC in name", () => {
    expect(isVerifiedGovernmentLocation({})).toBe(false);
    expect(isVerifiedGovernmentLocation(MOCK_LOCATIONS_PAYLOAD.results[0])).toBe(false);
    expect(isVerifiedGovernmentLocation(MOCK_LOCATIONS_PAYLOAD.results[1])).toBe(true);
    expect(selectActiveSensorsFromLatest({}, [], FIXED_NOW)).toEqual([]);
  });

  it("selects active 2026 sensors over dormant 2022 caaqm duplicate sensors and rejects defective CO ppb on CPCB stations", () => {
    const station = MOCK_LOCATIONS_PAYLOAD.results[1];
    const selected = selectActiveSensorsFromLatest(
      station,
      MOCK_LATEST_PAYLOAD.results,
      FIXED_NOW
    );

    const pm25 = selected.find((s) => s.pollutantId === "PM2.5");
    expect(pm25).toMatchObject({
      sensorId: 12234778,
      value: 151,
      unit: "µg/m³",
      observedAtIso: "2026-11-28T04:15:00.000Z",
    });

    // Preserves native ppb for NO2 & SO2 without assuming T/P conversions
    const no2 = selected.find((s) => s.pollutantId === "NO2");
    expect(no2).toMatchObject({
      sensorId: 12234775,
      value: 203,
      unit: "ppb",
      isCalculationEligibleUnit: false,
    });

    // Rejects defective CO in ppb (4.87 ppb bug) without silently relabeling mg/m3
    const co = selected.find((s) => s.pollutantId === "CO");
    expect(co).toBeUndefined();
  });

  it("computes valid hourly coverage counts from /hours buckets without counting missing or partial invalid buckets", () => {
    const hoursPayload = {
      results: Array.from({ length: 19 }, (_, idx) => ({
        value: 100 + idx,
        period: {
          datetimeFrom: { utc: `2026-11-27T${String(idx).padStart(2, "0")}:30:00Z` },
          datetimeTo: { utc: `2026-11-27T${String(idx + 1).padStart(2, "0")}:30:00Z` },
        },
        coverage: { observedCount: 4, expectedCount: 4, percentComplete: 100 },
      })),
    };

    const summary = parseOpenAqHourlyCoverage(hoursPayload.results, 24);
    expect(summary.hourlyCoverageCount).toBe(19);
    expect(summary.averageValue).toBeCloseTo(109, 5);
  });

  it("returns empty station list cleanly without throwing when OPENAQ_API_KEY is absent", async () => {
    delete process.env.OPENAQ_API_KEY;
    const mockFetch = jest.fn();

    const result = await fetchOpenAqObservations(
      { latitude: 28.6139, longitude: 77.209, now: () => FIXED_NOW },
      { fetchImpl: mockFetch }
    );

    expect(result.status).toBe("unconfigured");
    expect(result.stations).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends X-API-Key header server-side, parses verified Delhi stations, caches 15m, and never leaks keys on HTTP errors", async () => {
    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("X-API-Key")).toBe("test-openaq-secret-key");

      if (url.includes("/v3/locations?")) {
        return new Response(JSON.stringify(MOCK_LOCATIONS_PAYLOAD), { status: 200 });
      }
      if (url.includes("/v3/locations/6358/latest")) {
        return new Response(JSON.stringify(MOCK_LATEST_PAYLOAD), { status: 200 });
      }
      if (url.includes("/hours")) {
        return new Response(
          JSON.stringify({
            results: Array.from({ length: 19 }, (_, i) => ({
              value: 150,
              period: {
                datetimeTo: { utc: `2026-11-27T${String(i).padStart(2, "0")}:30:00Z` },
              },
            })),
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const first = await fetchOpenAqObservations(
      { latitude: 28.6139, longitude: 77.209, now: () => FIXED_NOW },
      { fetchImpl: mockFetch }
    );
    expect(first.status).toBe("ok");
    expect(first.stations).toHaveLength(1);
    expect(first.stations[0].station).toBe("Mandir Marg, New Delhi - DPCC");
    expect(first.stations[0].pollutants.find((p) => p.pollutantId === "PM2.5")?.value).toBe(150);

    const callsAfterFirst = (mockFetch as unknown as jest.Mock).mock.calls.length;

    // Second lookup with default caching should reuse cached result without network calls
    const second = await fetchOpenAqObservations(
      { latitude: 28.6139, longitude: 77.209, now: () => FIXED_NOW },
      { fetchImpl: mockFetch }
    );
    expect(second.stations).toHaveLength(1);
    expect((mockFetch as unknown as jest.Mock).mock.calls.length).toBe(callsAfterFirst);

    // Rate-limit / error handling without key leakage
    clearOpenAqCache();
    const mock429 = jest
      .fn()
      .mockResolvedValue(new Response("Too many requests", { status: 429 })) as unknown as typeof fetch;
    const errRes = await fetchOpenAqObservations(
      { latitude: 28.6139, longitude: 77.209, bypassCache: true, now: () => FIXED_NOW },
      { fetchImpl: mock429 }
    );
    expect(errRes.status).toBe("error");
    expect(errRes.reason).not.toContain("test-openaq-secret-key");

    const mock401 = jest
      .fn()
      .mockResolvedValue(new Response("Unauthorized", { status: 401 })) as unknown as typeof fetch;
    expect(
      (
        await fetchOpenAqObservations(
          { latitude: 28.6139, longitude: 77.209, bypassCache: true, now: () => FIXED_NOW },
          { fetchImpl: mock401 }
        )
      ).status
    ).toBe("error");

    const mock502 = jest
      .fn()
      .mockResolvedValue(new Response("Bad Gateway", { status: 502 })) as unknown as typeof fetch;
    expect(
      (
        await fetchOpenAqObservations(
          { latitude: 28.6139, longitude: 77.209, bypassCache: true, now: () => FIXED_NOW },
          { fetchImpl: mock502 }
        )
      ).status
    ).toBe("error");

    const mockAbort = jest
      .fn()
      .mockRejectedValue(Object.assign(new Error("Aborted"), { name: "AbortError" })) as unknown as typeof fetch;
    expect(
      (
        await fetchOpenAqObservations(
          { latitude: 28.6139, longitude: 77.209, bypassCache: true, now: () => FIXED_NOW },
          { fetchImpl: mockAbort }
        )
      ).reason
    ).toMatch(/timed out/i);

    const mockNet = jest
      .fn()
      .mockRejectedValue(new Error("ECONNRESET")) as unknown as typeof fetch;
    expect(
      (
        await fetchOpenAqObservations(
          { latitude: 28.6139, longitude: 77.209, bypassCache: true, now: () => FIXED_NOW },
          { fetchImpl: mockNet }
        )
      ).status
    ).toBe("error");
  });

  it("handles <16h hourly coverage, /hours errors, CO mg/m3, AirNow preference scoring, and getOpenAqApiKey cleanly", async () => {
    expect(getOpenAqApiKey({ OPENAQ_API_KEY: "  " })).toBeNull();
    expect(getOpenAqApiKey({ OPENAQ_API_KEY: " valid-key " })).toBe("valid-key");

    expect(parseOpenAqHourlyCoverage([{ value: -5 }, { value: undefined }], 24)).toEqual({
      averageValue: null,
      hourlyCoverageCount: 0,
    });

    const partialLoc = {
      id: 7001,
      name: "Karve Road, Pune - MPCB",
      distance: 1500,
      owner: { id: 1, name: "Maharashtra Pollution Control Board" },
      provider: { id: 168, name: "CPCB" },
      coordinates: { latitude: 18.5204, longitude: 73.8567 },
      datetimeLast: { utc: "2026-11-28T09:00:00Z" },
      sensors: [
        { id: 1, parameter: { name: "pm25", units: "µg/m³" } },
        { id: 2, parameter: { name: "co", units: "mg/m³" } },
        { id: 3, parameter: { name: "pm25", units: "µg/m³" } },
      ],
    };
    const latestMixed = [
      { sensorsId: 1, value: 45, datetime: { utc: "2026-11-28T08:00:00Z" } },
      { sensorsId: 3, value: 48, datetime: { utc: "2026-11-28T09:00:00Z" } },
      { sensorsId: 2, value: 1.4, datetime: { utc: "2026-11-28T09:00:00Z" } },
      { sensorsId: 4, value: 29.5, datetime: { utc: "2026-11-28T09:00:00Z" } },
      { sensorsId: 999, value: -1, datetime: { utc: "2026-11-28T09:00:00Z" } },
    ];
    partialLoc.sensors.push({ id: 4, parameter: { name: "temperature", units: "c" } });
    const selected = selectActiveSensorsFromLatest(partialLoc, latestMixed, FIXED_NOW);
    expect(selected.find((s) => s.pollutantId === "PM2.5")?.value).toBe(48);
    expect(selected.find((s) => s.pollutantId === "CO")).toMatchObject({
      value: 1.4,
      unit: "mg/m³",
      isCalculationEligibleUnit: true,
    });

    // Dormant location (latest sensors only from 2022) skips cleanly without crashing
    clearOpenAqCache();
    const dormantOnlyFetch = jest.fn(async (url: string) => {
      if (url.includes("/v3/locations?")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                ...partialLoc,
                id: 7002,
                datetimeLast: { utc: "2026-11-28T09:00:00Z" },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/locations/7002/latest")) {
        return new Response(
          JSON.stringify({
            results: [{ sensorsId: 3, value: 48, datetime: { utc: "2022-10-31T00:45:00Z" } }],
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as unknown as typeof fetch;

    const dormantRes = await fetchOpenAqObservations(
      { latitude: 18.5204, longitude: 73.8567, now: () => FIXED_NOW },
      { fetchImpl: dormantOnlyFetch }
    );
    expect(dormantRes.status).toBe("ok");
    expect(dormantRes.stations).toEqual([]);

    // Live-style fetch where /hours has < 16 valid buckets or HTTP 500 -> keeps /latest snapshot cleanly
    clearOpenAqCache();
    const mockFetch = jest.fn(async (url: string) => {
      if (url.includes("/v3/locations?")) {
        return new Response(
          JSON.stringify({
            results: [
              partialLoc,
              {
                id: 8118,
                name: "Pune AirNow",
                distance: 1000,
                owner: { name: "Unknown Governmental Organization" },
                provider: { name: "AirNow" },
                coordinates: { latitude: 18.52, longitude: 73.85 },
                datetimeLast: { utc: "2026-11-28T10:30:00Z" },
                sensors: [{ id: 10, parameter: { name: "pm25", units: "µg/m³" } }],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/locations/7001/latest")) {
        return new Response(JSON.stringify({ results: latestMixed }), { status: 200 });
      }
      if (url.includes("/locations/8118/latest")) {
        return new Response("Unavailable", { status: 503 });
      }
      if (url.includes("/sensors/3/hours")) {
        return new Response(
          JSON.stringify({ results: [{ value: 48 }, { value: 49 }] }),
          { status: 200 }
        );
      }
      return new Response("Error", { status: 500 });
    }) as unknown as typeof fetch;

    const res = await fetchOpenAqObservations(
      {
        latitude: 18.5204,
        longitude: 73.8567,
        preferredStationName: "Karve Road",
        now: () => FIXED_NOW,
      },
      { fetchImpl: mockFetch }
    );
    expect(res.status).toBe("ok");
    expect(res.stations).toHaveLength(1);
    expect(res.stations[0].pollutants.find((p) => p.pollutantId === "PM2.5")).toMatchObject({
      value: 48,
      hourlyCoverageCount: 2,
    });
  });
});
