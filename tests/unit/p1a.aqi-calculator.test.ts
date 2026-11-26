import {
  CPCB_AQI_SPECS,
  calculatePollutantSubIndex,
  evaluatePollutantSubIndex,
  resolveStationAqi,
} from "@/backend/services/aqi-calculator.service";
import { createSyntheticStationSnapshot } from "../fixtures/cpcb.fixtures";

describe("P1-A Section D: AQI Validation & CPCB Methodology Calculation", () => {
  it("D01: prefers a valid official AQI when available", () => {
    const station = createSyntheticStationSnapshot({
      officialAqi: 215,
    });

    const result = resolveStationAqi(station);
    expect(result).toMatchObject({
      aqi: 215,
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
    });
  });

  it("D02: evaluates compliant calculation fallback when official AQI is unavailable", () => {
    const station = createSyntheticStationSnapshot({
      officialAqi: null,
    });

    const result = resolveStationAqi(station);
    expect(result).toMatchObject({
      aqiStatus: "CALCULATED",
      aqiMethod: "calculated_cpcb_breakpoints",
    });
    expect(result.aqi).not.toBeNull();
  });

  it("D03: accepts averaged pollutant inputs only when averaging periods are validated (24h for PM2.5/PM10/NO2/SO2/NH3)", () => {
    const wrongAveraging = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 45,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 1, // single-hour snapshot cannot satisfy 24h CPCB rule
          hourlyCoverageCount: 1,
        },
        {
          pollutantId: "PM10",
          value: 100,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "NO2",
          value: 40,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
      ],
    });

    const result = resolveStationAqi(wrongAveraging);
    expect(result.aqi).toBeNull();
    expect(result.aqiStatus).toBe("UNAVAILABLE");
  });

  it("D04: enforces 8-hour averaging period requirements for CO and O3", () => {
    const validWithCoAndO3 = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 30,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 18,
        },
        {
          pollutantId: "CO",
          value: 2.0,
          min: null,
          max: null,
          unit: "mg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 8,
          hourlyCoverageCount: 16,
        },
        {
          pollutantId: "OZONE",
          value: 100,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 8,
          hourlyCoverageCount: 16,
        },
      ],
    });

    expect(resolveStationAqi(validWithCoAndO3)).toMatchObject({
      aqi: 100,
      aqiStatus: "CALCULATED",
    });

    const invalidCoAveraging = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        validWithCoAndO3.pollutants[0],
        { ...validWithCoAndO3.pollutants[1], averagingPeriodHours: 1 },
        validWithCoAndO3.pollutants[2],
      ],
    });

    expect(resolveStationAqi(invalidCoAveraging).aqiStatus).toBe("UNAVAILABLE");
  });

  it("D05: refuses overall calculated AQI when fewer than three valid pollutants are available", () => {
    const twoPollutants = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 60,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "PM10",
          value: 100,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
      ],
    });

    expect(resolveStationAqi(twoPollutants)).toMatchObject({
      aqi: null,
      aqiStatus: "UNAVAILABLE",
    });
  });

  it("D06: prevents overall calculated AQI when both PM2.5 and PM10 are missing", () => {
    const gasesOnly = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "NO2",
          value: 40,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "SO2",
          value: 40,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "OZONE",
          value: 50,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          averagingPeriodHours: 8,
          hourlyCoverageCount: 8,
        },
      ],
    });

    expect(resolveStationAqi(gasesOnly)).toMatchObject({
      aqi: null,
      aqiStatus: "UNAVAILABLE",
    });
  });

  it("D07: prevents calculation when hourly observation coverage is insufficient (< 16h for 24h pollutants)", () => {
    const lowCoverage = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: createSyntheticStationSnapshot().pollutants.map((p) => ({
        ...p,
        hourlyCoverageCount: 15,
      })),
    });

    expect(resolveStationAqi(lowCoverage)).toMatchObject({
      aqi: null,
      aqiStatus: "UNAVAILABLE",
    });
  });

  it("D08: tolerates missing/NA pollutants when remaining valid inputs satisfy CPCB requirements", () => {
    const partialWithValidCore = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        ...createSyntheticStationSnapshot().pollutants,
        {
          pollutantId: "SO2",
          value: null,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "unavailable",
        },
      ],
    });

    expect(resolveStationAqi(partialWithValidCore)).toMatchObject({
      aqiStatus: "CALCULATED",
      aqi: 100, // max(PM2.5=75, PM10=100, NO2=50)
    });
  });

  it("D09: rejects invalid concentration values or incompatible units", () => {
    expect(calculatePollutantSubIndex("PM2.5", -5, "µg/m3")).toBeNull();
    expect(calculatePollutantSubIndex("PM2.5", Number.NaN, "µg/m3")).toBeNull();
    expect(calculatePollutantSubIndex("CO", 2.0, "µg/m3")).toBeNull(); // CO requires mg/m3
    expect(calculatePollutantSubIndex("PM2.5", 45, "ppm")).toBeNull();
  });

  it("D10: computes pollutant sub-indices using verified CPCB breakpoint linear interpolation", () => {
    // PM2.5 = 45 µg/m3 lies halfway in [30/31..60] -> [50/51..100] => 75
    expect(calculatePollutantSubIndex("PM2.5", 45, "µg/m3")).toBe(75);
    // PM2.5 = 60 µg/m3 => 100; PM2.5 = 90 µg/m3 => 200
    expect(calculatePollutantSubIndex("PM2.5", 60, "µg/m3")).toBe(100);
    expect(calculatePollutantSubIndex("PM2.5", 90, "µg/m3")).toBe(200);
    // PM10 = 100 µg/m3 => 100
    expect(calculatePollutantSubIndex("PM10", 100, "µg/m3")).toBe(100);
    // CO = 2.0 mg/m3 => 100
    expect(calculatePollutantSubIndex("CO", 2.0, "mg/m3")).toBe(100);
  });

  it("D11: selects the maximum valid pollutant sub-index as overall AQI", () => {
    const station = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 90, // sub-index 200
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "PM10",
          value: 100, // sub-index 100
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "NO2",
          value: 40, // sub-index 50
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
      ],
    });

    const result = resolveStationAqi(station);
    expect(result.aqi).toBe(200);
    expect(result.dominantPollutant).toBe("PM2.5");
  });

  it("D12: returns AQI unavailable when neither official AQI nor verified concentration/averaging inputs exist (raw data.gov.in snapshot)", () => {
    const rawSnapshotOnly = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 184,
          min: 120,
          max: 240,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
        },
        {
          pollutantId: "PM10",
          value: 268,
          min: 210,
          max: 320,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
        },
        {
          pollutantId: "NO2",
          value: 55,
          min: 30,
          max: 80,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "unverified_provider_snapshot",
        },
      ],
    });

    expect(resolveStationAqi(rawSnapshotOnly)).toMatchObject({
      aqi: null,
      aqiStatus: "UNAVAILABLE",
      aqiMethod: null,
    });
  });
});

describe("CPCB AQI categories, Severe ceiling, and officialAqi validation", () => {
  it("computes Good, Very Poor, and Severe (clamped at 500) sub-indices and categories accurately", () => {
    expect(calculatePollutantSubIndex("PM2.5", 0, "µg/m3")).toBe(0);
    expect(calculatePollutantSubIndex("PM2.5", 185, "µg/m3")).toBe(350);
    // Open-ended Severe thresholds (250+) must NOT manufacture extrapolated 401-500 scores
    expect(calculatePollutantSubIndex("PM2.5", 251, "µg/m3")).toBeNull();
    expect(calculatePollutantSubIndex("PM2.5", 600, "µg/m3")).toBeNull();
    expect(evaluatePollutantSubIndex("PM2.5", 251, "µg/m3")).toMatchObject({
      subIndex: null,
      status: "SEVERE_THRESHOLD_EXCEEDED",
      category: "Severe",
      severeThresholdExceeded: true,
    });
    expect(evaluatePollutantSubIndex("PM2.5", 600, "µg/m3")).toMatchObject({
      subIndex: null,
      status: "SEVERE_THRESHOLD_EXCEEDED",
      category: "Severe",
      severeThresholdExceeded: true,
    });
    expect(calculatePollutantSubIndex("PB", 1.0, "µg/m3")).toBe(100);
    expect(calculatePollutantSubIndex("NH3", 400, "µg/m3")).toBe(100);

    const goodStation = createSyntheticStationSnapshot({ officialAqi: 42 });
    expect(resolveStationAqi(goodStation).aqiCategory).toBe("Good");

    const veryPoorStation = createSyntheticStationSnapshot({ officialAqi: 340 });
    expect(resolveStationAqi(veryPoorStation).aqiCategory).toBe("Very Poor");

    const severeStation = createSyntheticStationSnapshot({ officialAqi: 460 });
    expect(resolveStationAqi(severeStation).aqiCategory).toBe("Severe");
  });

  it("ignores out-of-range officialAqi (< 0 or > 500) and falls back to compliant calculation or unavailable", () => {
    const outOfRangeOfficial = createSyntheticStationSnapshot({
      officialAqi: 550,
    });
    expect(resolveStationAqi(outOfRangeOfficial)).toMatchObject({
      aqiStatus: "CALCULATED",
      aqi: 100,
    });

    const negativeOfficialNoCalc = createSyntheticStationSnapshot({
      officialAqi: -10,
      pollutants: [],
    });
    expect(resolveStationAqi(negativeOfficialNoCalc)).toMatchObject({
      aqiStatus: "UNAVAILABLE",
      aqi: null,
    });
  });
});

describe("CPCB Methodology Correction — Finding 1: Minimum 16h coverage across all pollutants", () => {
  function makePollutantStation(
    pollutantId: "PM2.5" | "CO" | "OZONE",
    hourlyCoverageCount: number | null | undefined,
    averagingPeriodHours: 8 | 24
  ) {
    return createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 30,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: pollutantId === "PM2.5" ? hourlyCoverageCount : 16,
        },
        {
          pollutantId: "CO",
          value: 2.0,
          min: null,
          max: null,
          unit: "mg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: pollutantId === "CO" ? averagingPeriodHours : 8,
          hourlyCoverageCount: pollutantId === "CO" ? hourlyCoverageCount : 16,
        },
        {
          pollutantId: "OZONE",
          value: 100,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: pollutantId === "OZONE" ? averagingPeriodHours : 8,
          hourlyCoverageCount: pollutantId === "OZONE" ? hourlyCoverageCount : 16,
        },
      ],
    });
  }

  it.each([
    ["CO", 8],
    ["OZONE", 8],
    ["PM2.5", 24],
  ] as const)(
    "rejects 15h and accepts exactly 16h data coverage for %s while keeping %sh averaging distinct",
    (pollutantId, averagingPeriodHours) => {
      const insufficient = resolveStationAqi(
        makePollutantStation(pollutantId, 15, averagingPeriodHours)
      );
      expect(insufficient).toMatchObject({
        aqi: null,
        aqiStatus: "UNAVAILABLE",
      });

      const exactBoundary = resolveStationAqi(
        makePollutantStation(pollutantId, 16, averagingPeriodHours)
      );
      expect(exactBoundary).toMatchObject({
        aqi: 100,
        aqiStatus: "CALCULATED",
      });
    }
  );

  it("rejects missing, non-finite, or negative hourly coverage safely", () => {
    for (const invalidCoverage of [undefined, null, Number.NaN, Infinity, -1, 0]) {
      const result = resolveStationAqi(
        makePollutantStation("CO", invalidCoverage, 8)
      );
      expect(result).toMatchObject({
        aqi: null,
        aqiStatus: "UNAVAILABLE",
      });
    }
  });
});

describe("CPCB Methodology Correction — Finding 2: Open-ended Severe threshold without slope extrapolation", () => {
  it("computes 400 at highest closed breakpoints and returns unavailable numeric sub-index above Severe threshold", () => {
    const cases = [
      { id: "PM2.5", unit: "µg/m3", closedMax: 250, above: 251 },
      { id: "PM10", unit: "µg/m3", closedMax: 430, above: 431 },
      { id: "NO2", unit: "µg/m3", closedMax: 400, above: 401 },
      { id: "CO", unit: "mg/m3", closedMax: 34, above: 35 },
      { id: "SO2", unit: "µg/m3", closedMax: 1600, above: 1601 },
      { id: "NH3", unit: "µg/m3", closedMax: 1800, above: 1801 },
      { id: "PB", unit: "µg/m3", closedMax: 3.5, above: 3.6 },
    ] as const;

    for (const item of cases) {
      expect(calculatePollutantSubIndex(item.id, item.closedMax, item.unit)).toBe(400);
      expect(calculatePollutantSubIndex(item.id, item.above, item.unit)).toBeNull();
      expect(evaluatePollutantSubIndex(item.id, item.above, item.unit)).toMatchObject({
        subIndex: null,
        status: "SEVERE_THRESHOLD_EXCEEDED",
        category: "Severe",
        severeThresholdExceeded: true,
      });
    }
  });

  it("never produces accidental extrapolated 401-500 numeric sub-indices for extreme concentrations", () => {
    for (const extreme of [251, 300, 380, 600, 1000]) {
      expect(calculatePollutantSubIndex("PM2.5", extreme, "µg/m3")).toBeNull();
    }
    expect(calculatePollutantSubIndex("PM10", 500, "µg/m3")).toBeNull();
  });

  it("reports Severe status/category with null numeric overall AQI and preserves other valid sub-indices when a pollutant crosses Severe threshold", () => {
    const severePm25Station = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          pollutantId: "PM2.5",
          value: 260,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "PM10",
          value: 100,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 20,
        },
        {
          pollutantId: "NO2",
          value: 40,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 24,
          hourlyCoverageCount: 18,
        },
        {
          pollutantId: "CO",
          value: 2.0,
          min: null,
          max: null,
          unit: "mg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: 8,
          hourlyCoverageCount: 18,
        },
      ],
    });

    const resolution = resolveStationAqi(severePm25Station);
    expect(resolution).toMatchObject({
      aqi: null,
      aqiCategory: "Severe",
      aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
      aqiMethod: null,
      dominantPollutant: "PM2.5",
      severeThresholdPollutants: ["PM2.5"],
      subIndices: {
        PM10: 100,
        NO2: 50,
        CO: 100,
      },
    });
    expect(resolution.reason).toBeTruthy();
  });

  it("preserves defensive 0-500 boundary checks for externally supplied officialAqi", () => {
    expect(
      resolveStationAqi(createSyntheticStationSnapshot({ officialAqi: 0 }))
    ).toMatchObject({ aqi: 0, aqiStatus: "OFFICIAL", aqiCategory: "Good" });
    expect(
      resolveStationAqi(createSyntheticStationSnapshot({ officialAqi: 500 }))
    ).toMatchObject({ aqi: 500, aqiStatus: "OFFICIAL", aqiCategory: "Severe" });
    expect(
      resolveStationAqi(createSyntheticStationSnapshot({ officialAqi: 501 }))
    ).toMatchObject({ aqi: 100, aqiStatus: "CALCULATED" });
  });
});

describe("CPCB Methodology Correction — Finding 3: OZONE 1-hour high-tier footnote", () => {
  it("computes normal 8-hour OZONE sub-indices across supported 8h bands (0-208 µg/m3)", () => {
    expect(
      calculatePollutantSubIndex("OZONE", 0, "µg/m3", { averagingPeriodHours: 8 })
    ).toBe(0);
    expect(
      calculatePollutantSubIndex("OZONE", 50, "µg/m3", { averagingPeriodHours: 8 })
    ).toBe(50);
    expect(
      calculatePollutantSubIndex("OZONE", 51, "µg/m3", { averagingPeriodHours: 8 })
    ).toBe(51);
    expect(
      calculatePollutantSubIndex("OZONE", 168, "µg/m3", { averagingPeriodHours: 8 })
    ).toBe(200);
    expect(
      calculatePollutantSubIndex("OZONE", 169, "µg/m3", { averagingPeriodHours: 8 })
    ).toBe(201);
    expect(
      calculatePollutantSubIndex("OZONE", 208, "µg/m3", { averagingPeriodHours: 8 })
    ).toBe(300);
  });

  it("computes special 1-hour high-tier OZONE sub-indices only for explicit 1h observations (209-748 µg/m3)", () => {
    expect(
      calculatePollutantSubIndex("OZONE", 209, "µg/m3", { averagingPeriodHours: 1 })
    ).toBe(301);
    expect(
      calculatePollutantSubIndex("OZONE", 479, "µg/m3", { averagingPeriodHours: 1 })
    ).toBe(351);
    expect(
      calculatePollutantSubIndex("OZONE", 748, "µg/m3", { averagingPeriodHours: 1 })
    ).toBe(400);
    expect(
      evaluatePollutantSubIndex("OZONE", 749, "µg/m3", { averagingPeriodHours: 1 })
    ).toMatchObject({
      subIndex: null,
      status: "SEVERE_THRESHOLD_EXCEEDED",
      category: "Severe",
      severeThresholdExceeded: true,
    });
  });

  it("rejects 8-hour OZONE observations attempting to enter the 1-hour special tier or 1h Severe tier", () => {
    for (const high8hValue of [209, 300, 748, 800]) {
      expect(
        calculatePollutantSubIndex("OZONE", high8hValue, "µg/m3", {
          averagingPeriodHours: 8,
        })
      ).toBeNull();
      expect(
        evaluatePollutantSubIndex("OZONE", high8hValue, "µg/m3", {
          averagingPeriodHours: 8,
        })
      ).toMatchObject({
        subIndex: null,
        status: "UNSUPPORTED_AVERAGING_PERIOD",
        severeThresholdExceeded: false,
      });
    }
  });

  it("rejects 1-hour OZONE observations in normal 8-hour bands (<= 208 µg/m3)", () => {
    for (const low1hValue of [0, 100, 208]) {
      expect(
        calculatePollutantSubIndex("OZONE", low1hValue, "µg/m3", {
          averagingPeriodHours: 1,
        })
      ).toBeNull();
      expect(
        evaluatePollutantSubIndex("OZONE", low1hValue, "µg/m3", {
          averagingPeriodHours: 1,
        })
      ).toMatchObject({
        subIndex: null,
        status: "UNSUPPORTED_AVERAGING_PERIOD",
      });
    }
  });

  it("rejects missing, invalid, or ambiguous averaging-period metadata for OZONE", () => {
    expect(calculatePollutantSubIndex("OZONE", 50, "µg/m3")).toBeNull();
    expect(
      evaluatePollutantSubIndex("OZONE", 50, "µg/m3", {
        averagingPeriodHours: undefined,
      })
    ).toMatchObject({
      subIndex: null,
      status: "UNSUPPORTED_AVERAGING_PERIOD",
    });

    for (const badPeriod of [null, Number.NaN, 24, 2, 0, -1]) {
      expect(
        evaluatePollutantSubIndex("OZONE", 250, "µg/m3", {
          averagingPeriodHours: badPeriod,
        })
      ).toMatchObject({
        subIndex: null,
        status: "UNSUPPORTED_AVERAGING_PERIOD",
      });
    }

    const stationMissingOzonePeriod = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        ...createSyntheticStationSnapshot().pollutants.slice(0, 2),
        {
          pollutantId: "OZONE",
          value: 100,
          min: null,
          max: null,
          unit: "µg/m3",
          status: "available",
          valueSemantic: "verified_concentration",
          averagingPeriodHours: null,
          hourlyCoverageCount: 16,
        },
      ],
    });
    expect(resolveStationAqi(stationMissingOzonePeriod)).toMatchObject({
      aqi: null,
      aqiStatus: "UNAVAILABLE",
    });
  });
  it("evaluates exact OZONE 748 1h boundary (209-748 Very Poor vs 748+ Severe) and adjacent values cleanly", () => {
    expect(
      evaluatePollutantSubIndex("OZONE", 745, "µg/m3", { averagingPeriodHours: 1 })
    ).toMatchObject({
      subIndex: 399,
      status: "CALCULATED",
      category: "Very Poor",
      severeThresholdExceeded: false,
    });
    expect(
      evaluatePollutantSubIndex("OZONE", 747, "µg/m3", { averagingPeriodHours: 1 })
    ).toMatchObject({
      subIndex: 400,
      status: "CALCULATED",
      category: "Very Poor",
      severeThresholdExceeded: false,
    });
    // Per CPCB formula definition B_HI >= C_p, C_p = 748 satisfies 209-748 (400 Very Poor),
    // while 748+* denotes strictly > 748 (749+ for integer 1h OZONE inputs).
    expect(
      evaluatePollutantSubIndex("OZONE", 748, "µg/m3", { averagingPeriodHours: 1 })
    ).toMatchObject({
      subIndex: 400,
      status: "CALCULATED",
      category: "Very Poor",
      severeThresholdExceeded: false,
    });
    expect(
      evaluatePollutantSubIndex("OZONE", 749, "µg/m3", { averagingPeriodHours: 1 })
    ).toMatchObject({
      subIndex: null,
      status: "SEVERE_THRESHOLD_EXCEEDED",
      category: "Severe",
      severeThresholdExceeded: true,
    });
    expect(
      evaluatePollutantSubIndex("OZONE", 748.5, "µg/m3", { averagingPeriodHours: 1 })
    ).toMatchObject({
      subIndex: null,
      status: "UNSUPPORTED_PRECISION",
      category: null,
      severeThresholdExceeded: false,
    });
  });
});

describe("CPCB Methodology Correction — Finding 4: Stepped table bands & inter-band precision", () => {
  it("matches every centralized CPCB breakpoint boundary in CPCB_AQI_SPECS", () => {
    const unitByKind = { ug_m3: "µg/m3", mg_m3: "mg/m3" } as const;

    for (const [pollutantId, spec] of Object.entries(CPCB_AQI_SPECS)) {
      const unit = unitByKind[spec.unitKind];
      for (const band of spec.breakpoints) {
        const opts = { averagingPeriodHours: band.averagingPeriodHours };
        expect(
          calculatePollutantSubIndex(
            pollutantId as keyof typeof CPCB_AQI_SPECS,
            band.bpLo,
            unit,
            opts
          )
        ).toBe(band.iLo);
        expect(
          calculatePollutantSubIndex(
            pollutantId as keyof typeof CPCB_AQI_SPECS,
            band.bpHi,
            unit,
            opts
          )
        ).toBe(band.iHi);
      }
    }
  });

  it("handles the audited PM2.5 30/31 boundary according to stepped Table 3.11 (returning 50 and 51, not 52)", () => {
    expect(calculatePollutantSubIndex("PM2.5", 30, "µg/m3")).toBe(50);
    // Stepped Table 3.11 maps [31..60] -> [51..100], whereas previous continuous interpolation returned 52.
    expect(calculatePollutantSubIndex("PM2.5", 31, "µg/m3")).toBe(51);
    expect(calculatePollutantSubIndex("PM2.5", 31, "µg/m3")).not.toBe(52);
    expect(calculatePollutantSubIndex("PM2.5", 30.5, "µg/m3")).toBeNull();
  });

  it("handles values immediately below and above stepped band transitions across pollutants", () => {
    expect(calculatePollutantSubIndex("PM2.5", 60, "µg/m3")).toBe(100);
    expect(calculatePollutantSubIndex("PM2.5", 61, "µg/m3")).toBe(101);
    expect(calculatePollutantSubIndex("PM2.5", 90, "µg/m3")).toBe(200);
    expect(calculatePollutantSubIndex("PM2.5", 91, "µg/m3")).toBe(201);
    expect(calculatePollutantSubIndex("PM2.5", 120, "µg/m3")).toBe(300);
    expect(calculatePollutantSubIndex("PM2.5", 121, "µg/m3")).toBe(301);

    expect(calculatePollutantSubIndex("PM10", 50, "µg/m3")).toBe(50);
    expect(calculatePollutantSubIndex("PM10", 51, "µg/m3")).toBe(51);
    expect(calculatePollutantSubIndex("PM10", 250, "µg/m3")).toBe(200);
    expect(calculatePollutantSubIndex("PM10", 251, "µg/m3")).toBe(201);
    expect(calculatePollutantSubIndex("PM10", 350, "µg/m3")).toBe(300);
    expect(calculatePollutantSubIndex("PM10", 351, "µg/m3")).toBe(301);

    expect(calculatePollutantSubIndex("CO", 1.0, "mg/m3")).toBe(50);
    expect(calculatePollutantSubIndex("CO", 1.1, "mg/m3")).toBe(51);
    expect(calculatePollutantSubIndex("CO", 2.0, "mg/m3")).toBe(100);
    expect(calculatePollutantSubIndex("CO", 2.1, "mg/m3")).toBe(101);

    expect(calculatePollutantSubIndex("PB", 0.5, "µg/m3")).toBe(50);
    expect(calculatePollutantSubIndex("PB", 0.6, "µg/m3")).toBe(51);
  });

  it("returns explicit unsupported precision result for fractional values between printed Table 3.11 bands", () => {
    const interBandFractionalCases = [
      { id: "PM2.5", value: 30.5, unit: "µg/m3", opts: undefined },
      { id: "PM2.5", value: 60.5, unit: "µg/m3", opts: undefined },
      { id: "PM2.5", value: 90.5, unit: "µg/m3", opts: undefined },
      { id: "PM2.5", value: 120.5, unit: "µg/m3", opts: undefined },
      { id: "PM10", value: 50.5, unit: "µg/m3", opts: undefined },
      { id: "PM10", value: 250.5, unit: "µg/m3", opts: undefined },
      { id: "NO2", value: 40.5, unit: "µg/m3", opts: undefined },
      { id: "SO2", value: 80.5, unit: "µg/m3", opts: undefined },
      { id: "NH3", value: 200.5, unit: "µg/m3", opts: undefined },
      { id: "OZONE", value: 50.5, unit: "µg/m3", opts: { averagingPeriodHours: 8 } },
      { id: "CO", value: 1.05, unit: "mg/m3", opts: undefined },
      { id: "PB", value: 0.55, unit: "µg/m3", opts: undefined },
    ] as const;

    for (const c of interBandFractionalCases) {
      expect(calculatePollutantSubIndex(c.id, c.value, c.unit, c.opts)).toBeNull();
      expect(evaluatePollutantSubIndex(c.id, c.value, c.unit, c.opts)).toMatchObject({
        subIndex: null,
        status: "UNSUPPORTED_PRECISION",
        category: null,
        severeThresholdExceeded: false,
      });
    }
  });

  it("rejects fractional concentrations within integer-stepped CPCB bands and overly fine decimals on 0.1-stepped bands as UNSUPPORTED_PRECISION", () => {
    const unsupportedFractionalWithinBandCases = [
      { id: "PM2.5", value: 45.5, unit: "µg/m3", opts: undefined },
      { id: "PM2.5", value: 150.25, unit: "µg/m3", opts: undefined },
      { id: "PM2.5", value: 250.5, unit: "µg/m3", opts: undefined },
      { id: "PM10", value: 75.5, unit: "µg/m3", opts: undefined },
      { id: "NO2", value: 60.5, unit: "µg/m3", opts: undefined },
      { id: "OZONE", value: 75.5, unit: "µg/m3", opts: { averagingPeriodHours: 8 } },
      { id: "OZONE", value: 479.5, unit: "µg/m3", opts: { averagingPeriodHours: 1 } },
      { id: "SO2", value: 60.5, unit: "µg/m3", opts: undefined },
      { id: "NH3", value: 300.5, unit: "µg/m3", opts: undefined },
      { id: "CO", value: 1.55, unit: "mg/m3", opts: undefined },
      { id: "PB", value: 0.75, unit: "µg/m3", opts: undefined },
    ] as const;

    for (const c of unsupportedFractionalWithinBandCases) {
      expect(calculatePollutantSubIndex(c.id, c.value, c.unit, c.opts)).toBeNull();
      expect(evaluatePollutantSubIndex(c.id, c.value, c.unit, c.opts)).toMatchObject({
        subIndex: null,
        status: "UNSUPPORTED_PRECISION",
        category: null,
        severeThresholdExceeded: false,
      });
    }

    // 0.1-stepped published decimals remain supported for CO and PB
    expect(calculatePollutantSubIndex("CO", 1.5, "mg/m3")).toBe(73);
    expect(calculatePollutantSubIndex("PB", 0.8, "µg/m3")).toBe(76);

    // A station with a fractional integer-band reading excludes it rather than interpolating/truncating
    const stationWithFractionalPm25 = createSyntheticStationSnapshot({
      officialAqi: null,
      pollutants: [
        {
          ...createSyntheticStationSnapshot().pollutants[0],
          value: 45.5,
        },
        ...createSyntheticStationSnapshot().pollutants.slice(1),
      ],
    });
    expect(resolveStationAqi(stationWithFractionalPm25)).toMatchObject({
      aqi: null,
      aqiStatus: "UNAVAILABLE",
      subIndices: {
        PM10: 100,
        NO2: 50,
      },
    });
  });

  it("rejects missing, negative, and non-finite concentrations safely", () => {
    for (const badValue of [null, undefined, -0.1, -5, Number.NaN, Infinity, -Infinity]) {
      expect(calculatePollutantSubIndex("PM2.5", badValue, "µg/m3")).toBeNull();
      expect(evaluatePollutantSubIndex("PM2.5", badValue, "µg/m3")).toMatchObject({
        subIndex: null,
        status: "UNAVAILABLE",
      });
    }
  });
});
