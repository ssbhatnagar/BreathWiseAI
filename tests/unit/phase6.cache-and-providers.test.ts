/**
 * @jest-environment node
 */
import { BoundedTtlCache } from "@/backend/utils/bounded-ttl-cache";
import {
  clearCpcbCache,
  fetchCpcbObservations,
} from "@/backend/providers/cpcb.provider";
import {
  clearOpenAqCache,
  fetchOpenAqObservations,
} from "@/backend/providers/openaq.provider";

describe("Phase 6 Backend Cache Bounds & Provider Parallelization", () => {
  beforeEach(() => {
    clearCpcbCache();
    clearOpenAqCache();
    jest.restoreAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("PERF-01: BoundedTtlCache prunes expired keys before eviction, promotes hits, and caps size", () => {
    const cache = new BoundedTtlCache<string>(2, 1000);

    cache.set("k1", "v1", 0);
    cache.set("k2", "v2", 100);
    expect(cache.size).toBe(2);

    // Promote k1 so k2 is the oldest live key and gets evicted on k3 insert
    expect(cache.get("k1", 200)).toBe("v1");
    cache.set("k3", "v3", 200);
    expect(cache.size).toBe(2);
    expect(cache.get("k2", 250)).toBeNull();
    expect(cache.get("k1", 250)).toBe("v1");
    expect(cache.get("k3", 250)).toBe("v3");

    // At capacity (k1 expires at 1000, k3 expires at 1200), inserting k4 at 1201 prunes both expired keys
    cache.set("k4", "v4", 1201);
    expect(cache.size).toBe(1);
    expect(cache.get("k4", 1202)).toBe("v4");

    cache.clear();
    expect(cache.size).toBe(0);
  });

  it("PERF-01: CPCB and OpenAQ caches enforce bounded max entries (100)", async () => {
    const origCpcb = process.env.DATA_GOV_IN_API_KEY;
    const origOpenAq = process.env.OPENAQ_API_KEY;
    const origFetch = global.fetch;

    process.env.DATA_GOV_IN_API_KEY = "test-cpcb-key";
    process.env.OPENAQ_API_KEY = "test-openaq-key";

    const mockFetch = jest.fn(async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes("api.data.gov.in")) {
        return new Response(JSON.stringify({ records: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    try {
      for (let i = 0; i < 105; i += 1) {
        await fetchCpcbObservations({ city: `City-${i}` });
      }
      const cpcbCallsBeforeHit = mockFetch.mock.calls.length;
      await fetchCpcbObservations({ city: "City-104" });
      expect(mockFetch.mock.calls.length).toBe(cpcbCallsBeforeHit);
      await fetchCpcbObservations({ city: "City-0" });
      expect(mockFetch.mock.calls.length).toBe(cpcbCallsBeforeHit + 1);

      mockFetch.mockClear();
      for (let i = 0; i < 105; i += 1) {
        await fetchOpenAqObservations({
          latitude: 10 + i * 0.1,
          longitude: 75.0,
        });
      }
      const openAqCallsBeforeHit = mockFetch.mock.calls.length;
      await fetchOpenAqObservations({ latitude: 20.4, longitude: 75.0 });
      expect(mockFetch.mock.calls.length).toBe(openAqCallsBeforeHit);
      await fetchOpenAqObservations({ latitude: 10.0, longitude: 75.0 });
      expect(mockFetch.mock.calls.length).toBe(openAqCallsBeforeHit + 1);
    } finally {
      global.fetch = origFetch;
      if (origCpcb === undefined) delete process.env.DATA_GOV_IN_API_KEY;
      else process.env.DATA_GOV_IN_API_KEY = origCpcb;
      if (origOpenAq === undefined) delete process.env.OPENAQ_API_KEY;
      else process.env.OPENAQ_API_KEY = origOpenAq;
    }
  });

  it("PERF-02: OpenAQ station /latest and eligible sensor /hours lookups execute concurrently without blocking on partial failure", async () => {
    const origOpenAq = process.env.OPENAQ_API_KEY;
    process.env.OPENAQ_API_KEY = "test-openaq-key";

    let inFlightLatest = 0;
    let peakLatestConcurrency = 0;
    let inFlightHours = 0;
    let peakHoursConcurrency = 0;

    const nowIso = new Date().toISOString();
    const fetchImpl = jest.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes("/locations?")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 101,
                name: "Mandir Marg, Delhi - DPCC",
                provider: { name: "CPCB" },
                owner: { name: "Delhi Pollution Control Committee" },
                coordinates: { latitude: 28.6364, longitude: 77.201 },
                datetimeLast: { utc: nowIso },
                sensors: [
                  { id: 1001, parameter: { name: "pm25", units: "µg/m³" } },
                  { id: 1002, parameter: { name: "pm10", units: "µg/m³" } },
                ],
              },
              {
                id: 102,
                name: "ITO, Delhi - CPCB",
                provider: { name: "CPCB" },
                owner: { name: "Central Pollution Control Board" },
                coordinates: { latitude: 28.6286, longitude: 77.241 },
                datetimeLast: { utc: nowIso },
                sensors: [
                  { id: 2001, parameter: { name: "no2", units: "µg/m³" } },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (target.includes("/latest")) {
        inFlightLatest += 1;
        peakLatestConcurrency = Math.max(peakLatestConcurrency, inFlightLatest);
        await new Promise((resolve) => setTimeout(resolve, 15));
        inFlightLatest -= 1;

        if (target.includes("/locations/102/latest")) {
          return new Response("upstream error", { status: 502 });
        }
        return new Response(
          JSON.stringify({
            results: [
              { sensorsId: 1001, value: 95, datetime: { utc: nowIso } },
              { sensorsId: 1002, value: 140, datetime: { utc: nowIso } },
            ],
          }),
          { status: 200 }
        );
      }

      if (target.includes("/hours")) {
        inFlightHours += 1;
        peakHoursConcurrency = Math.max(peakHoursConcurrency, inFlightHours);
        await new Promise((resolve) => setTimeout(resolve, 15));
        inFlightHours -= 1;
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }

      return new Response("not found", { status: 404 });
    });

    try {
      const outcome = await fetchOpenAqObservations(
        { latitude: 28.63, longitude: 77.21, bypassCache: true },
        { fetchImpl: fetchImpl as unknown as typeof fetch }
      );
      expect(outcome.status).toBe("ok");
      expect(outcome.stations).toHaveLength(1);
      expect(outcome.stations[0].locationId).toBe(101);
      expect(outcome.stations[0].pollutants).toHaveLength(2);
      expect(peakLatestConcurrency).toBe(2);
      expect(peakHoursConcurrency).toBe(2);
    } finally {
      if (origOpenAq === undefined) delete process.env.OPENAQ_API_KEY;
      else process.env.OPENAQ_API_KEY = origOpenAq;
    }
  });
});
