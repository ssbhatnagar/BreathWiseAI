/**
 * @jest-environment node
 */
import { clearCpcbCache, fetchCpcbObservations } from "@/backend/providers/cpcb.provider";
import { resolveCpcbSubIndexAqi } from "@/backend/services/aqi-calculator.service";
import { evaluateSupplementaryObservationFreshness } from "@/backend/services/freshness.service";
import { getAirQualityContext } from "@/backend/services/air-quality.service";
import type { OpenAqFetchResult } from "@/backend/types/air-quality";
import { AppError } from "@/shared/utils/errors";
import { createSyntheticStationSnapshot } from "../fixtures/cpcb.fixtures";

const FIXED_NOW = new Date("2026-11-28T11:00:00.000Z"); // 16:30 IST

function makeLiveCpcbDelhiStation(overrides = {}) {
  return createSyntheticStationSnapshot({
    station: "Mandir Marg, Delhi - DPCC",
    city: "Delhi",
    state: "Delhi",
    latitude: 28.636429,
    longitude: 77.201067,
    lastUpdateRaw: "28-11-2026 16:00:00",
    lastUpdateIso: "2026-11-28T10:30:00.000Z", // 0.5h old -> FRESH
    officialAqi: null,
    pollutants: [
      { pollutantId: "PM2.5", value: 270, min: 68, max: 391, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
      { pollutantId: "PM10", value: 176, min: 81, max: 318, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
      { pollutantId: "NO2", value: 132, min: 64, max: 343, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
      { pollutantId: "SO2", value: 47, min: 14, max: 136, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
      { pollutantId: "CO", value: 119, min: 82, max: 142, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
      { pollutantId: "OZONE", value: 43, min: 5, max: 93, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
      { pollutantId: "NH3", value: 12, min: 10, max: 14, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
    ],
    ...overrides,
  });
}

function makeOpenAqResult(overrides: Partial<OpenAqFetchResult> = {}): OpenAqFetchResult {
  return {
    status: "ok",
    stations: [
      {
        locationId: 6358,
        station: "Mandir Marg, New Delhi - DPCC",
        city: "Delhi",
        state: "Delhi",
        latitude: 28.636429,
        longitude: 77.201067,
        observedAtIso: "2026-11-28T04:15:00.000Z", // 6.75h old -> STALE (<=12h)
        isVerifiedGovernment: true,
        pollutants: [
          {
            pollutantId: "PM2.5",
            sensorId: 12234778,
            value: 151,
            unit: "µg/m³",
            observedAtIso: "2026-11-28T04:15:00.000Z",
            averagingPeriodHours: 24,
            hourlyCoverageCount: 19,
            isCalculationEligibleUnit: true,
          },
          {
            pollutantId: "PM10",
            sensorId: 12234777,
            value: 207,
            unit: "µg/m³",
            observedAtIso: "2026-11-28T04:15:00.000Z",
            averagingPeriodHours: 24,
            hourlyCoverageCount: 19,
            isCalculationEligibleUnit: true,
          },
          {
            pollutantId: "NO2",
            sensorId: 12234775,
            value: 203,
            unit: "ppb",
            observedAtIso: "2026-11-28T04:15:00.000Z",
            averagingPeriodHours: null,
            hourlyCoverageCount: 19,
            isCalculationEligibleUnit: false,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("Hybrid Dual-Source — Sub-Index Aggregation, Freshness & Fallbacks", () => {
  const coords = { latitude: 28.6139, longitude: 77.209 };

  it("derives overall AQI from verified dimensionless [0,500] CPCB 3b01bcb8 sub-indices via max(subIndex) when >=3 pollutants incl PM exist", () => {
    const station = makeLiveCpcbDelhiStation();
    const res = resolveCpcbSubIndexAqi(station);

    expect(res).toMatchObject({
      aqi: 270,
      aqiCategory: "Poor",
      aqiStatus: "CALCULATED",
      aqiMethod: "cpcb_subindex_aggregation",
      dominantPollutant: "PM2.5",
    });
    expect(res.subIndices).toMatchObject({
      "PM2.5": 270,
      PM10: 176,
      CO: 119,
    });
  });

  it("refuses sub-index aggregation if <3 pollutants, PM2.5/PM10 missing, out-of-range/decimal, or unit is non-null", () => {
    expect(
      resolveCpcbSubIndexAqi(
        makeLiveCpcbDelhiStation({
          pollutants: makeLiveCpcbDelhiStation().pollutants.slice(0, 2),
        })
      ).aqiStatus
    ).toBe("UNAVAILABLE");

    expect(
      resolveCpcbSubIndexAqi(
        makeLiveCpcbDelhiStation({
          pollutants: makeLiveCpcbDelhiStation().pollutants.filter(
            (p) => p.pollutantId !== "PM2.5" && p.pollutantId !== "PM10"
          ),
        })
      ).aqiStatus
    ).toBe("UNAVAILABLE");

    // Out-of-range (505), min/max invariant broken, decimal (176.5), and concentration-unit readings are excluded cleanly
    const partialOutOfRange = resolveCpcbSubIndexAqi(
      makeLiveCpcbDelhiStation({
        pollutants: [
          { pollutantId: "PM2.5", value: 505, min: null, max: null, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
          { pollutantId: "PM2.5", value: 120, min: 150, max: 200, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
          { pollutantId: "PM10", value: 176, min: 100, max: 150, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
          { pollutantId: "SO2", value: 17.5, min: null, max: null, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
          { pollutantId: "NO2", value: 132, min: null, max: null, unit: "µg/m³", status: "available", valueSemantic: "unverified_provider_snapshot" },
        ],
      })
    );
    expect(partialOutOfRange.aqiStatus).toBe("UNAVAILABLE");
    expect(partialOutOfRange.subIndices).toBeUndefined();

    // Duplicate pollutant ID keeps the first valid reading once
    const duplicatePollutants = resolveCpcbSubIndexAqi(
      makeLiveCpcbDelhiStation({
        pollutants: [
          ...makeLiveCpcbDelhiStation().pollutants,
          { pollutantId: "PM2.5", value: 499, min: null, max: null, unit: null, status: "available", valueSemantic: "unverified_provider_snapshot" },
        ],
      })
    );
    expect(duplicatePollutants.aqi).toBe(270);
  });

  it("evaluates supplementary OpenAQ freshness up to 12 hours as STALE and rejects >12 hours as UNAVAILABLE", () => {
    expect(
      evaluateSupplementaryObservationFreshness("2026-11-28T04:15:00.000Z", FIXED_NOW)
    ).toMatchObject({
      status: "STALE",
      ageHours: 6.75,
    });

    expect(
      evaluateSupplementaryObservationFreshness("2026-11-27T22:59:00.000Z", FIXED_NOW)
    ).toMatchObject({
      status: "UNAVAILABLE",
    });
  });

  it("combines fresh CPCB overall AQI with matched stale OpenAQ physical concentrations, appends missing CPCB pollutants, and fills CPCB NA gaps without mixing stations or timestamps", async () => {
    const cpcbWithNaGap = makeLiveCpcbDelhiStation({
      pollutants: makeLiveCpcbDelhiStation()
        .pollutants.filter((p) => p.pollutantId !== "OZONE")
        .map((p) =>
          p.pollutantId === "PM2.5"
            ? { ...p, value: null, min: null, max: null, status: "unavailable" }
            : p
        ),
    });

    const openAqWithOzone = makeOpenAqResult({
      stations: [
        {
          ...makeOpenAqResult().stations[0],
          pollutants: [
            ...makeOpenAqResult().stations[0].pollutants,
            {
              pollutantId: "OZONE",
              sensorId: 12234776,
              value: 4.1,
              unit: "µg/m³",
              observedAtIso: "2026-11-28T04:15:00.000Z",
              averagingPeriodHours: 8,
              hourlyCoverageCount: 19,
              isCalculationEligibleUnit: true,
            },
          ],
        },
      ],
    });

    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([cpcbWithNaGap]) },
      openAqProvider: { fetchOpenAqObservations: jest.fn().mockResolvedValue(openAqWithOzone) },
    });

    // Overall AQI derives cleanly from remaining 5 valid CPCB pollutants incl PM10 (max = 176)
    expect(result.aqi).toBe(176);
    expect(result.aqiStatus).toBe("CALCULATED");
    expect(result.aqiMethod).toBe("cpcb_subindex_aggregation");
    expect(result.aqiSource).toBe("CPCB (data.gov.in)");
    expect(result.source).toBe("CPCB (data.gov.in) + OpenAQ v3");
    expect(result.status).toBe("fresh");

    // Missing CPCB PM2.5 gap and omitted OZONE were filled cleanly from matched OpenAQ station
    expect(result.pollutants.find((p) => p.pollutantId === "OZONE")).toMatchObject({
      value: 4.1,
      unit: "µg/m³",
      source: "OpenAQ v3",
      freshness: "STALE",
    });

    // Missing CPCB PM2.5 gap was filled by matched OpenAQ station with explicit timestamp & STALE status
    const pm25 = result.pollutants.find((p) => p.pollutantId === "PM2.5");
    expect(pm25).toMatchObject({
      value: 151,
      unit: "µg/m³",
      source: "OpenAQ v3",
      freshness: "STALE",
      observedAt: "2026-11-28T04:15:00.000Z",
    });

    // Matched CPCB PM10 retains CPCB sub-index AND attaches verified OpenAQ concentration separately
    const pm10 = result.pollutants.find((p) => p.pollutantId === "PM10");
    expect(pm10).toMatchObject({
      value: 176,
      unit: null,
      source: "CPCB (data.gov.in)",
      observedAt: "2026-11-28T10:30:00.000Z",
      freshness: "FRESH",
      supplementaryConcentration: {
        value: 207,
        unit: "µg/m³",
        source: "OpenAQ v3",
        observedAt: "2026-11-28T04:15:00.000Z",
        freshness: "STALE",
      },
    });
  });

  it("does not allow >12h expired or mismatched-station OpenAQ data to suppress valid CPCB AQI or mix into it", async () => {
    const distantDifferentStationOpenAq = makeOpenAqResult({
      stations: [
        {
          ...makeOpenAqResult().stations[0],
          locationId: 8915,
          station: "Wazirpur, Delhi - DPCC",
          latitude: 28.699793,
          longitude: 77.165453,
        },
      ],
    });

    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([makeLiveCpcbDelhiStation()]),
      },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(distantDifferentStationOpenAq),
      },
    });

    expect(result.aqi).toBe(270);
    expect(result.pollutants.find((p) => p.pollutantId === "PM10")?.supplementaryConcentration).toBeUndefined();
    expect(result.nearbySupplementaryStation).toMatchObject({
      stationName: "Wazirpur, Delhi - DPCC",
      source: "OpenAQ v3",
      freshness: "STALE",
    });
    expect(result.source).toBe("CPCB (data.gov.in) + OpenAQ v3");
  });

  it("refetches by station city/state when an unfiltered GPS lookup returns < 3 truncated CPCB rows", async () => {
    const truncated = makeLiveCpcbDelhiStation({
      pollutants: makeLiveCpcbDelhiStation().pollutants.slice(0, 2),
    });
    const complete = makeLiveCpcbDelhiStation();
    const fetchCpcb = jest
      .fn()
      .mockResolvedValueOnce([truncated])
      .mockResolvedValueOnce([complete]);

    const res = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: fetchCpcb },
    });

    expect(fetchCpcb).toHaveBeenNthCalledWith(1, undefined);
    expect(fetchCpcb).toHaveBeenNthCalledWith(2, { city: "Delhi", state: "Delhi" });
    expect(res.aqi).toBe(270);
    expect(res.pollutants).toHaveLength(7);

    // Preserves nearby OpenAQ supplementary card even when CPCB is >3h UNAVAILABLE and skips expired nearby candidates
    const expiredCpcbWithNearbyOpenAq = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([
          makeLiveCpcbDelhiStation({ lastUpdateIso: "2026-11-28T06:00:00.000Z" }),
        ]),
      },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(
          makeOpenAqResult({
            stations: [
              {
                ...makeOpenAqResult().stations[0],
                locationId: 6929,
                station: "Expired Station, Delhi",
                latitude: 28.611281,
                longitude: 77.237738,
                observedAtIso: "2026-11-27T20:00:00.000Z", // > 12h
              },
              {
                ...makeOpenAqResult().stations[0],
                locationId: 8915,
                station: "Wazirpur, Delhi - DPCC",
                latitude: 28.699793,
                longitude: 77.165453,
                observedAtIso: "2026-11-28T10:30:00.000Z", // FRESH (<2h)
              },
            ],
          })
        ),
      },
    });
    expect(expiredCpcbWithNearbyOpenAq.aqiStatus).toBe("UNAVAILABLE");
    expect(expiredCpcbWithNearbyOpenAq.nearbySupplementaryStation?.freshness).toBe("FRESH");
  });

  it("falls back cleanly to OpenAQ station pollutants when CPCB throws upstream error, keeping honest null AQI if stale >3h", async () => {
    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest
          .fn()
          .mockRejectedValue(new AppError("CPCB_TIMEOUT", "Timed out", 504)),
      },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(makeOpenAqResult()),
      },
    });

    expect(result.status).toBe("stale");
    expect(result.freshness).toBe("STALE");
    expect(result.aqi).toBeNull();
    expect(result.source).toBe("OpenAQ v3");
    expect(result.station?.name).toBe("Mandir Marg, New Delhi - DPCC");
    expect(result.pollutants.find((p) => p.pollutantId === "PM2.5")).toMatchObject({
      value: 151,
      unit: "µg/m³",
      source: "OpenAQ v3",
      freshness: "STALE",
    });
  });

  it("propagates CPCB AppError cleanly if BOTH CPCB and OpenAQ fail or OpenAQ is unconfigured", async () => {
    await expect(
      getAirQualityContext({
        ...coords,
        now: () => FIXED_NOW,
        provider: {
          fetchCpcbObservations: jest
            .fn()
            .mockRejectedValue(new AppError("CPCB_TIMEOUT", "Timed out", 504)),
        },
        openAqProvider: {
          fetchOpenAqObservations: jest
            .fn()
            .mockResolvedValue({ status: "unconfigured", stations: [] }),
        },
      })
    ).rejects.toMatchObject({ code: "CPCB_TIMEOUT" });
  });

  it("continues seamlessly with CPCB AQI when OpenAQ fails or rate-limits", async () => {
    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([makeLiveCpcbDelhiStation()]),
      },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockRejectedValue(new Error("OpenAQ 429")),
      },
    });

    expect(result.status).toBe("fresh");
    expect(result.aqi).toBe(270);
    expect(result.source).toBe("CPCB (data.gov.in)");
  });

  it("calculates CPCB Table 3.11 AQI from OpenAQ alone when CPCB has no nearby station and OpenAQ meets <=3h freshness & >=16h coverage", async () => {
    const freshCompliantOpenAq = makeOpenAqResult({
      stations: [
        {
          locationId: 6358,
          station: "Mandir Marg, New Delhi - DPCC",
          city: "Delhi",
          state: "Delhi",
          latitude: 28.636429,
          longitude: 77.201067,
          observedAtIso: "2026-11-28T10:00:00.000Z", // 1h old -> FRESH
          isVerifiedGovernment: true,
          pollutants: [
            {
              pollutantId: "PM2.5",
              sensorId: 1,
              value: 90,
              unit: "µg/m³",
              observedAtIso: "2026-11-28T10:00:00.000Z",
              averagingPeriodHours: 24,
              hourlyCoverageCount: 19,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "PM10",
              sensorId: 2,
              value: 100,
              unit: "µg/m³",
              observedAtIso: "2026-11-28T10:00:00.000Z",
              averagingPeriodHours: 24,
              hourlyCoverageCount: 19,
              isCalculationEligibleUnit: true,
            },
            {
              pollutantId: "CO",
              sensorId: 3,
              value: 2.0,
              unit: "mg/m³",
              observedAtIso: "2026-11-28T10:00:00.000Z",
              averagingPeriodHours: 8,
              hourlyCoverageCount: 16,
              isCalculationEligibleUnit: true,
            },
          ],
        },
      ],
    });

    const res = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([]) },
      openAqProvider: { fetchOpenAqObservations: jest.fn().mockResolvedValue(freshCompliantOpenAq) },
    });

    expect(res).toMatchObject({
      status: "fresh",
      freshness: "FRESH",
      aqi: 200,
      aqiStatus: "CALCULATED",
      aqiMethod: "calculated_cpcb_breakpoints",
      aqiSource: "OpenAQ v3",
      source: "OpenAQ v3",
      dominantPollutant: "PM2.5",
    });

    // Fresh OpenAQ (<2h) with only 1 pollutant & missing CPCB -> fresh pollutant card, honest null AQI
    const freshSingleOpenAq = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([]) },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(
          makeOpenAqResult({
            stations: [
              {
                ...freshCompliantOpenAq.stations[0],
                pollutants: [freshCompliantOpenAq.stations[0].pollutants[0]],
              },
            ],
          })
        ),
      },
    });
    expect(freshSingleOpenAq).toMatchObject({
      status: "fresh",
      freshness: "FRESH",
      aqi: null,
      aqiStatus: "UNAVAILABLE",
      source: "OpenAQ v3",
    });

    // Expired >12h or unverified OpenAQ candidate does not substitute for CPCB
    const rejectedOpenAqFallback = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([]) },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(
          makeOpenAqResult({
            stations: [
              {
                ...makeOpenAqResult().stations[0],
                isVerifiedGovernment: false,
              },
              {
                ...makeOpenAqResult().stations[0],
                observedAtIso: "2026-11-28T10:00:00.000Z", // station ok, but sole pollutant > 12h
                pollutants: [
                  {
                    ...makeOpenAqResult().stations[0].pollutants[0],
                    observedAtIso: "2026-11-27T20:00:00.000Z",
                  },
                ],
              },
              {
                ...makeOpenAqResult().stations[0],
                observedAtIso: "2026-11-27T20:00:00.000Z", // > 12h
              },
            ],
          })
        ),
      },
    });
    expect(rejectedOpenAqFallback.station).toBeNull();
    expect(rejectedOpenAqFallback.status).toBe("unavailable");

    // Matched CPCB with an unverified OpenAQ candidate skips unverified candidate cleanly
    const cpcbWithUnverifiedOpenAq = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([makeLiveCpcbDelhiStation()]) },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(
          makeOpenAqResult({
            stations: [
              { ...makeOpenAqResult().stations[0], isVerifiedGovernment: false },
            ],
          })
        ),
      },
    });
    expect(cpcbWithUnverifiedOpenAq.source).toBe("CPCB (data.gov.in)");

    // Fresh compliant OpenAQ exceeding Severe threshold preserves SEVERE_THRESHOLD_EXCEEDED without numerical extrapolation
    const severeOpenAqFallback = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([]) },
      openAqProvider: {
        fetchOpenAqObservations: jest.fn().mockResolvedValue(
          makeOpenAqResult({
            stations: [
              {
                ...freshCompliantOpenAq.stations[0],
                pollutants: [
                  { ...freshCompliantOpenAq.stations[0].pollutants[0], value: 260 },
                  freshCompliantOpenAq.stations[0].pollutants[1],
                  freshCompliantOpenAq.stations[0].pollutants[2],
                ],
              },
            ],
          })
        ),
      },
    });
    expect(severeOpenAqFallback.aqiStatus).toBe("SEVERE_THRESHOLD_EXCEEDED");
    expect(severeOpenAqFallback.severeThresholdPollutants).toEqual(["PM2.5"]);
  });

  it("caches default live CPCB fetches cleanly for 10 minutes via clearCpcbCache", async () => {
    const origKey = process.env.DATA_GOV_IN_API_KEY;
    const origGlobalFetch = global.fetch;
    process.env.DATA_GOV_IN_API_KEY = "test-cpcb-cache-key";
    clearCpcbCache();

    const payload = {
      records: [
        {
          country: "India",
          state: "Delhi",
          city: "Delhi",
          station: "Mandir Marg, Delhi - DPCC",
          last_update: "28-11-2026 16:00:00",
          latitude: "28.636429",
          longitude: "77.201067",
          pollutant_id: "PM2.5",
          min_value: "68",
          max_value: "391",
          avg_value: "270",
        },
      ],
    };

    const spyFetch = jest.fn().mockImplementation(async () =>
      new Response(JSON.stringify(payload), { status: 200 })
    );
    global.fetch = spyFetch as unknown as typeof fetch;

    try {
      const first = await fetchCpcbObservations({ city: "Delhi" });
      const second = await fetchCpcbObservations({ city: "Delhi" });
      expect(first).toHaveLength(1);
      expect(second).toHaveLength(1);
      expect(spyFetch).toHaveBeenCalledTimes(1);
    } finally {
      clearCpcbCache();
      global.fetch = origGlobalFetch;
      if (origKey === undefined) delete process.env.DATA_GOV_IN_API_KEY;
      else process.env.DATA_GOV_IN_API_KEY = origKey;
    }
  });
});
