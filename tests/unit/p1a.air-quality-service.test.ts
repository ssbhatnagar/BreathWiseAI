/**
 * @jest-environment node
 */
import { getAirQualityContext } from "@/backend/services/air-quality.service";
import { AppError } from "@/shared/utils/errors";
import {
  FIXED_NOW,
  createSyntheticStationSnapshot,
} from "../fixtures/cpcb.fixtures";

describe("P1-A Section E: Air-Quality Service & Response Contract", () => {
  const coords = { latitude: 28.6139, longitude: 77.209 };

  it("E01: returns normalized response for valid station with official AQI", async () => {
    const station = createSyntheticStationSnapshot({ officialAqi: 215 });
    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([station]) },
    });

    expect(result).toMatchObject({
      status: "fresh",
      freshness: "FRESH",
      aqi: 215,
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      source: "CPCB (data.gov.in)",
    });
    expect(result.station?.name).toBe(station.station);
  });

  it("E02: returns normalized response with calculation method when official AQI is absent but CPCB inputs are valid", async () => {
    const station = createSyntheticStationSnapshot({ officialAqi: null });
    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([station]) },
    });

    expect(result).toMatchObject({
      status: "fresh",
      aqi: 100,
      aqiStatus: "CALCULATED",
      aqiMethod: "calculated_cpcb_breakpoints",
    });
  });

  it("E03: preserves valid pollutant breakdown when overall AQI is unavailable", async () => {
    const station = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 184,
          min: 120,
          max: 240,
          unit: "µg/m3",
          status: "available",
        },
      ],
    });

    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([station]) },
    });

    expect(result.aqi).toBeNull();
    expect(result.aqiStatus).toBe("UNAVAILABLE");
    expect(result.pollutants).toHaveLength(1);
    expect(result.pollutants[0].value).toBe(184);
  });

  it("E04: returns stale status when observation age is between > 2h and <= 3h", async () => {
    const staleStation = createSyntheticStationSnapshot({
      lastUpdateIso: "2026-11-26T07:30:00.000Z", // 2.5h before FIXED_NOW
    });

    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([staleStation]),
      },
    });

    expect(result.status).toBe("stale");
    expect(result.freshness).toBe("STALE");
  });

  it("E05: returns unavailable status when no suitable station exists", async () => {
    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([]) },
    });

    expect(result.status).toBe("unavailable");
    expect(result.station).toBeNull();
    expect(result.aqi).toBeNull();
  });

  it("E06: propagates a controlled AppError when provider fails", async () => {
    const failingProvider = {
      fetchCpcbObservations: jest
        .fn()
        .mockRejectedValue(new AppError("CPCB_UNAVAILABLE", "Upstream error", 502)),
    };

    await expect(
      getAirQualityContext({
        ...coords,
        now: () => FIXED_NOW,
        provider: failingProvider,
      })
    ).rejects.toBeInstanceOf(AppError);
  });

  it("E07: never substitutes missing pollutants with zero", async () => {
    const station = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        ...createSyntheticStationSnapshot().pollutants,
        {
          pollutantId: "NH3",
          value: null,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "unavailable",
        },
      ],
    });

    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([station]) },
    });

    const nh3 = result.pollutants.find((p) => p.pollutantId === "NH3");
    expect(nh3?.value).toBeNull();
    expect(nh3?.value).not.toBe(0);
  });

  it("E08: keeps sensitive-group inputs separate from AQI calculation", async () => {
    const station = createSyntheticStationSnapshot({ officialAqi: null });
    const baseResult = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([station]) },
    });
    const sensitiveResult = await getAirQualityContext({
      ...coords,
      sensitiveGroupFlags: { hasChildren: true, hasAsthma: true },
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: jest.fn().mockResolvedValue([station]) },
    });

    expect(baseResult.aqi).toBe(100);
    expect(baseResult.aqiMethod).toBe("calculated_cpcb_breakpoints");
    expect(sensitiveResult.aqi).toBe(baseResult.aqi);
    expect(sensitiveResult.aqiMethod).toBe(baseResult.aqiMethod);
  });

  it("validates coordinates before invoking the provider", async () => {
    const spyProvider = { fetchCpcbObservations: jest.fn() };

    await expect(
      getAirQualityContext({
        latitude: Number.NaN,
        longitude: 77.209,
        provider: spyProvider,
      })
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
    expect(spyProvider.fetchCpcbObservations).not.toHaveBeenCalled();

    await expect(
      getAirQualityContext({
        latitude: 28.6139,
        longitude: 181,
        provider: spyProvider,
      })
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      statusCode: 400,
    });
    expect(spyProvider.fetchCpcbObservations).not.toHaveBeenCalled();
  });

  it("preserves station summary and pollutant readings when freshness is UNAVAILABLE (> 3h, future, missing, or ambiguous)", async () => {
    const expiredStation = createSyntheticStationSnapshot({
      officialAqi: 215,
      lastUpdateIso: "2026-11-26T06:00:00.000Z", // 4h before FIXED_NOW
    });

    const result = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([expiredStation]),
      },
    });

    expect(result).toMatchObject({
      status: "unavailable",
      freshness: "UNAVAILABLE",
      aqi: null,
      aqiCategory: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
      dominantPollutant: null,
      source: "CPCB (data.gov.in)",
    });
    expect(result.station?.name).toBe(expiredStation.station);
    expect(result.station?.observedAt).toBe("2026-11-26T06:00:00.000Z");
    expect(result.pollutants).toHaveLength(3);
    expect(result.reason).toBeTruthy();

    const timezoneLessStation = createSyntheticStationSnapshot({
      officialAqi: 120,
      lastUpdateRaw: "2026-11-26T09:00:00",
      lastUpdateIso: null,
    });
    const tzResult = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([timezoneLessStation]),
      },
    });
    expect(tzResult.status).toBe("unavailable");
    expect(tzResult.freshness).toBe("UNAVAILABLE");
    expect(tzResult.aqi).toBeNull();
    expect(tzResult.station?.name).toBe(timezoneLessStation.station);
    expect(tzResult.pollutants).toHaveLength(3);
  });

  it("forwards subIndices and severeThresholdPollutants metadata when available from AqiResolution", async () => {
    const severeStation = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          ...createSyntheticStationSnapshot().pollutants[0],
          value: 260, // above CPCB open-ended Severe threshold (250+)
        },
        createSyntheticStationSnapshot().pollutants[1],
        createSyntheticStationSnapshot().pollutants[2],
      ],
    });

    const severeResult = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([severeStation]),
      },
    });

    expect(severeResult).toMatchObject({
      status: "fresh",
      freshness: "FRESH",
      aqi: null,
      aqiCategory: "Severe",
      aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
      aqiMethod: null,
      dominantPollutant: "PM2.5",
      severeThresholdPollutants: ["PM2.5"],
      subIndices: {
        PM10: 100,
        NO2: 50,
      },
    });
    expect(severeResult.pollutants).toHaveLength(3);

    const calcStation = createSyntheticStationSnapshot({ officialAqi: null });
    const calcResult = await getAirQualityContext({
      ...coords,
      now: () => FIXED_NOW,
      provider: {
        fetchCpcbObservations: jest.fn().mockResolvedValue([calcStation]),
      },
    });
    expect(calcResult.subIndices).toEqual({
      "PM2.5": 75,
      PM10: 100,
      NO2: 50,
    });
    expect(calcResult.severeThresholdPollutants).toBeUndefined();
  });

  it("normalizes optional city/state filters and wraps unexpected provider failures safely", async () => {
    const station = createSyntheticStationSnapshot({ officialAqi: 120 });
    const fetchMock = jest.fn().mockResolvedValue([station]);

    await getAirQualityContext({
      ...coords,
      city: "  Delhi  ",
      state: "   ",
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: fetchMock },
    });

    expect(fetchMock).toHaveBeenCalledWith({ city: "Delhi" });

    await expect(
      getAirQualityContext({
        ...coords,
        now: () => FIXED_NOW,
        provider: {
          fetchCpcbObservations: jest
            .fn()
            .mockRejectedValue(new Error("Unexpected socket drop")),
        },
      })
    ).rejects.toMatchObject({
      code: "CPCB_UPSTREAM_ERROR",
      statusCode: 502,
    });
  });

  it("uses the default CPCB provider cleanly when no custom provider port is injected", async () => {
    const originalApiKey = process.env.DATA_GOV_IN_API_KEY;
    delete process.env.DATA_GOV_IN_API_KEY;

    try {
      await expect(getAirQualityContext(coords)).rejects.toMatchObject({
        code: "CPCB_CONFIG_ERROR",
        statusCode: 500,
      });
    } finally {
      if (originalApiKey === undefined) {
        delete process.env.DATA_GOV_IN_API_KEY;
      } else {
        process.env.DATA_GOV_IN_API_KEY = originalApiKey;
      }
    }
  });

  it("falls back to state-level CPCB query when reverse-geocoded city+state returns no eligible station (e.g. New Delhi vs Delhi)", async () => {
    const delhiStation = createSyntheticStationSnapshot({
      station: "Mandir Marg, Delhi - DPCC",
      city: "Delhi",
      state: "Delhi",
      officialAqi: null,
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([delhiStation]);

    const result = await getAirQualityContext({
      ...coords,
      city: "New Delhi",
      state: "Delhi",
      now: () => FIXED_NOW,
      provider: { fetchCpcbObservations: fetchMock },
    });

    expect(fetchMock).toHaveBeenNthCalledWith(1, { city: "New Delhi", state: "Delhi" });
    expect(fetchMock).toHaveBeenNthCalledWith(2, { state: "Delhi" });
    expect(result.status).toBe("fresh");
    expect(result.station?.name).toBe("Mandir Marg, Delhi - DPCC");
  });
});
