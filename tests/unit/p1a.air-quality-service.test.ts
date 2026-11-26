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
});
