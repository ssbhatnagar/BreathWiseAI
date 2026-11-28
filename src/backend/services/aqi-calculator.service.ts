import type {
  AqiResolution,
  CpcbStationSnapshot,
  NormalizedPollutantReading,
  PollutantId,
  PollutantSubIndexEvaluation,
  PollutantSubIndexStatus,
} from "@/backend/types/air-quality";

export interface BreakpointSegment {
  bpLo: number;
  bpHi: number;
  iLo: number;
  iHi: number;
  averagingPeriodHours: 1 | 8 | 24;
}

export interface PollutantMethodologySpec {
  unitKind: "ug_m3" | "mg_m3";
  precisionScale: 1 | 10;
  minHourlyCoverage: number;
  severeThreshold: number;
  severeAveragingPeriodHours: 1 | 8 | 24;
  defaultAveragingPeriodHours: 8 | 24 | null;
  breakpoints: readonly BreakpointSegment[];
}

export interface CalculateSubIndexOptions {
  averagingPeriodHours?: number | null;
}

const MAX_CPCB_AQI = 500;
const MIN_REQUIRED_POLLUTANTS = 3;
const MIN_HOURLY_COVERAGE = 16;

const UG_M3_UNITS = new Set([
  "ug/m3",
  "ug/m³",
  "µg/m3",
  "µg/m³",
  "μg/m3",
  "μg/m³",
]);

const MG_M3_UNITS = new Set(["mg/m3", "mg/m³"]);

/**
 * Published CPCB National Air Quality Index (CUPS/82/2014-15, Table 3.11 & About_AQI.pdf)
 * stepped concentration bands and index ranges (0-400), plus open-ended Severe (+) thresholds.
 * Note: Table 3.11 marks OZONE 209-748* and 748+* as 1-hour values; 0-208 bands are 8-hour.
 * Minimum 16-hour observation coverage applies uniformly across all pollutant sub-indices.
 */
export const CPCB_AQI_SPECS: Readonly<
  Record<PollutantId, PollutantMethodologySpec>
> = {
  "PM2.5": {
    unitKind: "ug_m3",
    precisionScale: 1,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 250,
    severeAveragingPeriodHours: 24,
    defaultAveragingPeriodHours: 24,
    breakpoints: [
      { bpLo: 0, bpHi: 30, iLo: 0, iHi: 50, averagingPeriodHours: 24 },
      { bpLo: 31, bpHi: 60, iLo: 51, iHi: 100, averagingPeriodHours: 24 },
      { bpLo: 61, bpHi: 90, iLo: 101, iHi: 200, averagingPeriodHours: 24 },
      { bpLo: 91, bpHi: 120, iLo: 201, iHi: 300, averagingPeriodHours: 24 },
      { bpLo: 121, bpHi: 250, iLo: 301, iHi: 400, averagingPeriodHours: 24 },
    ],
  },
  PM10: {
    unitKind: "ug_m3",
    precisionScale: 1,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 430,
    severeAveragingPeriodHours: 24,
    defaultAveragingPeriodHours: 24,
    breakpoints: [
      { bpLo: 0, bpHi: 50, iLo: 0, iHi: 50, averagingPeriodHours: 24 },
      { bpLo: 51, bpHi: 100, iLo: 51, iHi: 100, averagingPeriodHours: 24 },
      { bpLo: 101, bpHi: 250, iLo: 101, iHi: 200, averagingPeriodHours: 24 },
      { bpLo: 251, bpHi: 350, iLo: 201, iHi: 300, averagingPeriodHours: 24 },
      { bpLo: 351, bpHi: 430, iLo: 301, iHi: 400, averagingPeriodHours: 24 },
    ],
  },
  NO2: {
    unitKind: "ug_m3",
    precisionScale: 1,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 400,
    severeAveragingPeriodHours: 24,
    defaultAveragingPeriodHours: 24,
    breakpoints: [
      { bpLo: 0, bpHi: 40, iLo: 0, iHi: 50, averagingPeriodHours: 24 },
      { bpLo: 41, bpHi: 80, iLo: 51, iHi: 100, averagingPeriodHours: 24 },
      { bpLo: 81, bpHi: 180, iLo: 101, iHi: 200, averagingPeriodHours: 24 },
      { bpLo: 181, bpHi: 280, iLo: 201, iHi: 300, averagingPeriodHours: 24 },
      { bpLo: 281, bpHi: 400, iLo: 301, iHi: 400, averagingPeriodHours: 24 },
    ],
  },
  OZONE: {
    unitKind: "ug_m3",
    precisionScale: 1,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 748,
    severeAveragingPeriodHours: 1,
    defaultAveragingPeriodHours: null,
    breakpoints: [
      { bpLo: 0, bpHi: 50, iLo: 0, iHi: 50, averagingPeriodHours: 8 },
      { bpLo: 51, bpHi: 100, iLo: 51, iHi: 100, averagingPeriodHours: 8 },
      { bpLo: 101, bpHi: 168, iLo: 101, iHi: 200, averagingPeriodHours: 8 },
      { bpLo: 169, bpHi: 208, iLo: 201, iHi: 300, averagingPeriodHours: 8 },
      { bpLo: 209, bpHi: 748, iLo: 301, iHi: 400, averagingPeriodHours: 1 },
    ],
  },
  CO: {
    unitKind: "mg_m3",
    precisionScale: 10,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 34,
    severeAveragingPeriodHours: 8,
    defaultAveragingPeriodHours: 8,
    breakpoints: [
      { bpLo: 0, bpHi: 1.0, iLo: 0, iHi: 50, averagingPeriodHours: 8 },
      { bpLo: 1.1, bpHi: 2.0, iLo: 51, iHi: 100, averagingPeriodHours: 8 },
      { bpLo: 2.1, bpHi: 10, iLo: 101, iHi: 200, averagingPeriodHours: 8 },
      { bpLo: 10.1, bpHi: 17, iLo: 201, iHi: 300, averagingPeriodHours: 8 },
      { bpLo: 17.1, bpHi: 34, iLo: 301, iHi: 400, averagingPeriodHours: 8 },
    ],
  },
  SO2: {
    unitKind: "ug_m3",
    precisionScale: 1,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 1600,
    severeAveragingPeriodHours: 24,
    defaultAveragingPeriodHours: 24,
    breakpoints: [
      { bpLo: 0, bpHi: 40, iLo: 0, iHi: 50, averagingPeriodHours: 24 },
      { bpLo: 41, bpHi: 80, iLo: 51, iHi: 100, averagingPeriodHours: 24 },
      { bpLo: 81, bpHi: 380, iLo: 101, iHi: 200, averagingPeriodHours: 24 },
      { bpLo: 381, bpHi: 800, iLo: 201, iHi: 300, averagingPeriodHours: 24 },
      { bpLo: 801, bpHi: 1600, iLo: 301, iHi: 400, averagingPeriodHours: 24 },
    ],
  },
  NH3: {
    unitKind: "ug_m3",
    precisionScale: 1,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 1800,
    severeAveragingPeriodHours: 24,
    defaultAveragingPeriodHours: 24,
    breakpoints: [
      { bpLo: 0, bpHi: 200, iLo: 0, iHi: 50, averagingPeriodHours: 24 },
      { bpLo: 201, bpHi: 400, iLo: 51, iHi: 100, averagingPeriodHours: 24 },
      { bpLo: 401, bpHi: 800, iLo: 101, iHi: 200, averagingPeriodHours: 24 },
      { bpLo: 801, bpHi: 1200, iLo: 201, iHi: 300, averagingPeriodHours: 24 },
      { bpLo: 1201, bpHi: 1800, iLo: 301, iHi: 400, averagingPeriodHours: 24 },
    ],
  },
  PB: {
    unitKind: "ug_m3",
    precisionScale: 10,
    minHourlyCoverage: MIN_HOURLY_COVERAGE,
    severeThreshold: 3.5,
    severeAveragingPeriodHours: 24,
    defaultAveragingPeriodHours: 24,
    breakpoints: [
      { bpLo: 0, bpHi: 0.5, iLo: 0, iHi: 50, averagingPeriodHours: 24 },
      { bpLo: 0.6, bpHi: 1.0, iLo: 51, iHi: 100, averagingPeriodHours: 24 },
      { bpLo: 1.1, bpHi: 2.0, iLo: 101, iHi: 200, averagingPeriodHours: 24 },
      { bpLo: 2.1, bpHi: 3.0, iLo: 201, iHi: 300, averagingPeriodHours: 24 },
      { bpLo: 3.1, bpHi: 3.5, iLo: 301, iHi: 400, averagingPeriodHours: 24 },
    ],
  },
};

function hasSupportedTablePrecision(
  concentration: number,
  precisionScale: 1 | 10
): boolean {
  if (precisionScale === 1) {
    return Number.isInteger(concentration);
  }
  const scaled = concentration * precisionScale;
  return Math.abs(scaled - Math.round(scaled)) < 1e-9;
}

function isCompatibleUnit(
  expectedKind: PollutantMethodologySpec["unitKind"],
  unit: string
): boolean {
  const normalized = unit.trim().toLowerCase();
  return expectedKind === "mg_m3"
    ? MG_M3_UNITS.has(normalized)
    : UG_M3_UNITS.has(normalized);
}

function getAqiCategory(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Satisfactory";
  if (aqi <= 200) return "Moderate";
  if (aqi <= 300) return "Poor";
  if (aqi <= 400) return "Very Poor";
  return "Severe";
}

function rejectedEvaluation(
  pollutantId: PollutantId,
  status: PollutantSubIndexStatus,
  reason: string
): PollutantSubIndexEvaluation {
  return {
    pollutantId,
    subIndex: null,
    category: status === "SEVERE_THRESHOLD_EXCEEDED" ? "Severe" : null,
    status,
    severeThresholdExceeded: status === "SEVERE_THRESHOLD_EXCEEDED",
    reason,
  };
}

function unavailableAqi(
  reason: string,
  subIndices?: Partial<Record<PollutantId, number>>
): AqiResolution {
  return {
    aqi: null,
    aqiCategory: null,
    aqiStatus: "UNAVAILABLE",
    aqiMethod: null,
    dominantPollutant: null,
    ...(subIndices && Object.keys(subIndices).length > 0 ? { subIndices } : {}),
    reason,
  };
}

function hasValidCoverageMetadata(reading: NormalizedPollutantReading): boolean {
  const spec = CPCB_AQI_SPECS[reading.pollutantId];
  return (
    Boolean(spec) &&
    reading.status === "available" &&
    reading.valueSemantic === "verified_concentration" &&
    typeof reading.hourlyCoverageCount === "number" &&
    Number.isFinite(reading.hourlyCoverageCount) &&
    reading.hourlyCoverageCount >= spec.minHourlyCoverage
  );
}

/**
 * Evaluates a single pollutant sub-index against the published CPCB Table 3.11 stepped bands.
 * Returns structured status distinguishing closed-band calculation, open-ended Severe
 * threshold exceedance (no numeric extrapolation), unsupported averaging period, and
 * inter-band precision gaps (no silent truncation or rounding of concentrations).
 */
export function evaluatePollutantSubIndex(
  pollutantId: PollutantId,
  concentration: number | null | undefined,
  unit: string | null | undefined,
  options?: CalculateSubIndexOptions
): PollutantSubIndexEvaluation {
  const spec = CPCB_AQI_SPECS[pollutantId];
  if (
    !spec ||
    typeof concentration !== "number" ||
    !Number.isFinite(concentration) ||
    concentration < 0 ||
    typeof unit !== "string" ||
    !isCompatibleUnit(spec.unitKind, unit)
  ) {
    return rejectedEvaluation(
      pollutantId,
      "UNAVAILABLE",
      "Invalid pollutant, concentration, or measurement unit."
    );
  }

  let averagingPeriodHours: number;
  if (options?.averagingPeriodHours !== undefined) {
    if (
      typeof options.averagingPeriodHours !== "number" ||
      !Number.isFinite(options.averagingPeriodHours)
    ) {
      return rejectedEvaluation(
        pollutantId,
        "UNSUPPORTED_AVERAGING_PERIOD",
        "Averaging period metadata is missing or invalid."
      );
    }
    averagingPeriodHours = options.averagingPeriodHours;
  } else {
    if (spec.defaultAveragingPeriodHours === null) {
      return rejectedEvaluation(
        pollutantId,
        "UNSUPPORTED_AVERAGING_PERIOD",
        `Explicit averagingPeriodHours (8h or 1h) is required for ${pollutantId}.`
      );
    }
    averagingPeriodHours = spec.defaultAveragingPeriodHours;
  }

  const periodBands = spec.breakpoints.filter(
    (segment) => segment.averagingPeriodHours === averagingPeriodHours
  );
  if (periodBands.length === 0) {
    return rejectedEvaluation(
      pollutantId,
      "UNSUPPORTED_AVERAGING_PERIOD",
      `Averaging period ${averagingPeriodHours}h is unsupported for ${pollutantId}.`
    );
  }

  if (!hasSupportedTablePrecision(concentration, spec.precisionScale)) {
    return rejectedEvaluation(
      pollutantId,
      "UNSUPPORTED_PRECISION",
      `${pollutantId} concentration ${concentration} exceeds published CPCB Table 3.11 stepped precision; truncation or fractional interpolation is unverified.`
    );
  }

  const minPeriodBpLo = periodBands[0].bpLo;
  const maxPeriodBpHi = periodBands[periodBands.length - 1].bpHi;

  if (
    averagingPeriodHours === spec.severeAveragingPeriodHours &&
    concentration > spec.severeThreshold
  ) {
    return rejectedEvaluation(
      pollutantId,
      "SEVERE_THRESHOLD_EXCEEDED",
      `${pollutantId} concentration ${concentration} exceeds open-ended CPCB Severe threshold (${spec.severeThreshold}+).`
    );
  }

  if (concentration < minPeriodBpLo || concentration > maxPeriodBpHi) {
    return rejectedEvaluation(
      pollutantId,
      "UNSUPPORTED_AVERAGING_PERIOD",
      `${pollutantId} concentration ${concentration} under ${averagingPeriodHours}h averaging has no matching CPCB breakpoint band.`
    );
  }

  for (const segment of periodBands) {
    if (concentration >= segment.bpLo && concentration <= segment.bpHi) {
      let subIndex: number;
      if (concentration === segment.bpLo) {
        subIndex = segment.iLo;
      } else if (concentration === segment.bpHi) {
        subIndex = segment.iHi;
      } else {
        const slope =
          (segment.iHi - segment.iLo) / (segment.bpHi - segment.bpLo);
        subIndex = Math.round(slope * (concentration - segment.bpLo) + segment.iLo);
      }

      return {
        pollutantId,
        subIndex,
        category: getAqiCategory(subIndex),
        status: "CALCULATED",
        severeThresholdExceeded: false,
      };
    }
  }

  return rejectedEvaluation(
    pollutantId,
    "UNSUPPORTED_PRECISION",
    `${pollutantId} concentration ${concentration} falls between published stepped CPCB Table 3.11 ranges.`
  );
}

/**
 * Computes a numeric pollutant sub-index when supported by published CPCB Table 3.11 closed bands.
 * Returns null for invalid inputs, unsupported averaging periods, inter-band fractional gaps,
 * or concentrations exceeding the open-ended Severe threshold.
 */
export function calculatePollutantSubIndex(
  pollutantId: PollutantId,
  concentration: number | null | undefined,
  unit: string | null | undefined,
  options?: CalculateSubIndexOptions
): number | null {
  return evaluatePollutantSubIndex(pollutantId, concentration, unit, options)
    .subIndex;
}

/**
 * Resolves overall station AQI:
 * 1. Prefers valid externally supplied official CPCB AQI (0-500).
 * 2. Otherwise requires verified concentration, unit, valid averaging-period semantics
 *    (including OZONE 8h vs 1h high-tier rule), uniform >= 16h coverage across all pollutants,
 *    >= 3 pollutants with at least one of PM2.5 or PM10, and stepped Table 3.11 mapping.
 * 3. If any compliant pollutant exceeds its open-ended Severe threshold, reports Severe status
 *    with numeric overall AQI unavailable (null) while preserving other valid sub-indices.
 */
export function resolveStationAqi(
  station: CpcbStationSnapshot
): AqiResolution {
  if (
    typeof station.officialAqi === "number" &&
    Number.isFinite(station.officialAqi) &&
    station.officialAqi >= 0 &&
    station.officialAqi <= MAX_CPCB_AQI
  ) {
    const roundedOfficial = Math.round(station.officialAqi);
    return {
      aqi: roundedOfficial,
      aqiCategory: getAqiCategory(roundedOfficial),
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      dominantPollutant: null,
    };
  }

  const subIndicesByPollutant = new Map<PollutantId, number>();
  const severeExceededPollutants: PollutantId[] = [];
  const seenPollutants = new Set<PollutantId>();

  for (const reading of station.pollutants) {
    if (!hasValidCoverageMetadata(reading) || seenPollutants.has(reading.pollutantId)) {
      continue;
    }

    const evaluation = evaluatePollutantSubIndex(
      reading.pollutantId,
      reading.value,
      reading.unit,
      { averagingPeriodHours: reading.averagingPeriodHours ?? null }
    );

    if (evaluation.status === "CALCULATED" && evaluation.subIndex !== null) {
      seenPollutants.add(reading.pollutantId);
      subIndicesByPollutant.set(reading.pollutantId, evaluation.subIndex);
    } else if (evaluation.status === "SEVERE_THRESHOLD_EXCEEDED") {
      seenPollutants.add(reading.pollutantId);
      severeExceededPollutants.push(reading.pollutantId);
    }
  }

  const preservedSubIndices = Object.fromEntries(
    subIndicesByPollutant
  ) as Partial<Record<PollutantId, number>>;

  if (severeExceededPollutants.length > 0) {
    return {
      aqi: null,
      aqiCategory: "Severe",
      aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
      aqiMethod: null,
      dominantPollutant: severeExceededPollutants[0],
      ...(Object.keys(preservedSubIndices).length > 0
        ? { subIndices: preservedSubIndices }
        : {}),
      severeThresholdPollutants: severeExceededPollutants,
      reason: `Open-ended CPCB Severe threshold exceeded for ${severeExceededPollutants.join(", ")}; numeric overall AQI cannot be extrapolated.`,
    };
  }

  const hasParticulateMatter =
    subIndicesByPollutant.has("PM2.5") || subIndicesByPollutant.has("PM10");

  if (
    subIndicesByPollutant.size < MIN_REQUIRED_POLLUTANTS ||
    !hasParticulateMatter
  ) {
    return unavailableAqi(
      "Insufficient CPCB methodology-compliant pollutant inputs to compute overall AQI.",
      preservedSubIndices
    );
  }

  let maxAqi = -1;
  let dominantPollutant: PollutantId | null = null;

  for (const [pollutantId, subIndex] of subIndicesByPollutant.entries()) {
    if (subIndex > maxAqi) {
      maxAqi = subIndex;
      dominantPollutant = pollutantId;
    }
  }

  return {
    aqi: maxAqi,
    aqiCategory: getAqiCategory(maxAqi),
    aqiStatus: "CALCULATED",
    aqiMethod: "calculated_cpcb_breakpoints",
    dominantPollutant,
    subIndices: preservedSubIndices,
  };
}

function isValidCpcbSubIndexReading(reading: NormalizedPollutantReading): boolean {
  if (
    reading.status !== "available" ||
    reading.valueSemantic !== "unverified_provider_snapshot" ||
    reading.unit !== null ||
    typeof reading.value !== "number" ||
    !Number.isInteger(reading.value) ||
    reading.value < 0 ||
    reading.value > MAX_CPCB_AQI
  ) {
    return false;
  }

  if (
    reading.min !== null &&
    (!Number.isInteger(reading.min) ||
      reading.min < 0 ||
      reading.min > MAX_CPCB_AQI ||
      reading.min > reading.value)
  ) {
    return false;
  }

  if (
    reading.max !== null &&
    (!Number.isInteger(reading.max) ||
      reading.max < 0 ||
      reading.max > MAX_CPCB_AQI ||
      reading.max < reading.value)
  ) {
    return false;
  }

  return true;
}

/**
 * Derives overall station AQI strictly via CPCB National AQI aggregation rules (CUPS/82/2014-15)
 * from validated dimensionless [0, 500] integer CPCB 3b01bcb8 sub-index records:
 * requires >= 3 valid distinct pollutants including at least one of PM2.5 or PM10,
 * and takes the maximum pollutant sub-index as the overall station AQI.
 */
export function resolveCpcbSubIndexAqi(
  station: CpcbStationSnapshot
): AqiResolution {
  const subIndicesByPollutant = new Map<PollutantId, number>();

  for (const reading of station.pollutants) {
    if (subIndicesByPollutant.has(reading.pollutantId)) {
      continue;
    }
    if (isValidCpcbSubIndexReading(reading)) {
      subIndicesByPollutant.set(reading.pollutantId, reading.value as number);
    }
  }

  const subIndices = Object.fromEntries(
    subIndicesByPollutant
  ) as Partial<Record<PollutantId, number>>;
  const hasParticulateMatter =
    subIndicesByPollutant.has("PM2.5") || subIndicesByPollutant.has("PM10");

  if (
    subIndicesByPollutant.size < MIN_REQUIRED_POLLUTANTS ||
    !hasParticulateMatter
  ) {
    return unavailableAqi(
      "Insufficient verified CPCB sub-index pollutants to compute overall AQI.",
      subIndices
    );
  }

  let maxAqi = -1;
  let dominantPollutant: PollutantId | null = null;
  for (const [pollutantId, subIndex] of subIndicesByPollutant.entries()) {
    if (subIndex > maxAqi) {
      maxAqi = subIndex;
      dominantPollutant = pollutantId;
    }
  }

  return {
    aqi: maxAqi,
    aqiCategory: getAqiCategory(maxAqi),
    aqiStatus: "CALCULATED",
    aqiMethod: "cpcb_subindex_aggregation",
    dominantPollutant,
    subIndices,
  };
}
