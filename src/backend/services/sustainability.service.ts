import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type {
  AirQualitySeverityTier,
  CommuteModeOption,
  DailySustainabilityGuidanceResponse,
  RecommendationCautionTag,
  RecommendationSeverity,
  RoutineHomeInput,
  RoutineLifestyleInput,
  SustainabilityCategory,
  SustainabilityContextStatus,
  SustainabilityEmissionFactorReference,
  SustainabilityImpactEstimate,
  SustainabilityRecommendation,
  SustainabilityScenarioComparison,
  WorkModalityOption,
} from "@/shared/types/routine";

export const SUSTAINABILITY_ESTIMATE_DISCLAIMER =
  "Estimated potential CO2 savings apply operational fuel-combustion factors only (not full vehicle lifecycle, WTT fuel production, routes, or measured emissions).";

export const IMPACT_MEASUREMENT_LABEL =
  "Estimated Potential Savings — Not Measured CO2 Reduction" as const;

export const WRI_INDIA_ROAD_FACTORS_URL =
  "https://shaktifoundation.in/wp-content/uploads/2017/06/WRI-2015-India-Specific-Road-Transport-Emission-Factors.pdf";

export const INDIA_GHGP_RAIL_FACTORS_URL =
  "https://indiaghgp.org/sites/default/files/Rail%20Transport%20Emission.pdf";

const MAX_SUSTAINABILITY_RECOMMENDATIONS = 5;
const DEFAULT_CARPOOL_OCCUPANTS = 2;

export interface EmissionFactorEntry {
  modeLabel: string;
  factorKgCo2PerKm: number;
  unit:
    | "kg CO2 / vehicle-km"
    | "kg CO2 / pax-km"
    | "kg CO2 / vehicle-km (operational only)";
  boundary: "operational_ttw" | "operational_active_travel";
  source: string;
  sourceUrl: string;
  pageOrTable: string;
  referenceYear: string;
  notes: string;
}

/**
 * Verified India-specific transport CO2 operational factors only.
 * Unsubstantiated or boundary-incompatible averages (such as a generic Two-Wheeler midpoint
 * or unverified MRTS/Metro lifecycle numbers) are intentionally omitted from numeric calculation.
 */
export const INDIA_TRANSPORT_EMISSION_FACTORS: Readonly<
  Partial<Record<CommuteModeOption, EmissionFactorEntry>>
> = {
  "Private Car / Cab": {
    modeLabel: "Petrol Hatchback (<1400 CC, Single Occupancy Assumed)",
    factorKgCo2PerKm: 0.14,
    unit: "kg CO2 / vehicle-km",
    boundary: "operational_ttw",
    source: "India GHG Program — India Specific Road Transport Emission Factors v1.0",
    sourceUrl: WRI_INDIA_ROAD_FACTORS_URL,
    pageOrTable: "Summary p. 9; Table 5.3.1 Row 5, p. 28",
    referenceYear: "2015",
    notes:
      "Operational tailpipe CO2 per vehicle-km (0.130 base + 8% CRRI uplift = 0.140 kg CO2/vehicle-km). Assumes 1 rider baseline unless divided across confirmed carpool occupants.",
  },
  "Public Bus / Transit": {
    modeLabel: "Intracity Public Bus (STUs Weighted Average)",
    factorKgCo2PerKm: 0.015161,
    unit: "kg CO2 / pax-km",
    boundary: "operational_ttw",
    source: "India GHG Program — India Specific Road Transport Emission Factors v1.0",
    sourceUrl: WRI_INDIA_ROAD_FACTORS_URL,
    pageOrTable: "Summary p. 10; Sections 5.4 & 5.4.1, pp. 29–30",
    referenceYear: "2015",
    notes:
      "Operational fuel-combustion CO2 already normalized per passenger-km across SRTU intracity buses (excludes BRTS and intercity). Must not be divided by carpool occupancy.",
  },
  Walking: {
    modeLabel: "Walking (Operational Travel Only)",
    factorKgCo2PerKm: 0,
    unit: "kg CO2 / vehicle-km (operational only)",
    boundary: "operational_active_travel",
    source: "Physical non-motorized operational boundary (zero fuel combustion)",
    sourceUrl: WRI_INDIA_ROAD_FACTORS_URL,
    pageOrTable: "Operational tank-to-wheel boundary only",
    referenceYear: "2015",
    notes:
      "Zero operational tailpipe combustion CO2 only; excludes food-energy, footwear manufacturing, maintenance, and end-of-life lifecycle emissions.",
  },
  Cycling: {
    modeLabel: "Cycling (Operational Travel Only)",
    factorKgCo2PerKm: 0,
    unit: "kg CO2 / vehicle-km (operational only)",
    boundary: "operational_active_travel",
    source: "Physical non-motorized operational boundary (zero fuel combustion)",
    sourceUrl: WRI_INDIA_ROAD_FACTORS_URL,
    pageOrTable: "Operational tank-to-wheel boundary only",
    referenceYear: "2015",
    notes:
      "Zero operational tailpipe combustion CO2 only; excludes bicycle manufacturing, maintenance, food-energy, and end-of-life lifecycle emissions.",
  },
};

const SEVERITY_RANK: Record<RecommendationSeverity, number> = {
  critical: 4,
  high: 3,
  moderate: 2,
  info: 1,
};

const CATEGORY_RANK: Record<SustainabilityCategory, number> = {
  public_transport: 1,
  carpool: 2,
  trip_consolidation: 3,
  sustainable_home: 4,
  lifestyle: 5,
};

const LOW_EMISSION_MODES = new Set<CommuteModeOption>([
  "Walking",
  "Cycling",
  "Metro / Rail",
  "Public Bus / Transit",
]);

export function convertGramsPerKmToKgPerKm(gramsPerKm: number): number {
  return Math.round((gramsPerKm / 1000 + Number.EPSILON) * 10000) / 10000;
}

export function convertKgToGrams(kilograms: number): number {
  return Math.round(kilograms * 1000);
}

export function roundImpactKg(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Safely derives a per-passenger factor from a vehicle-km factor. Refuses to divide
 * an already passenger-km normalized factor to prevent double-counting occupancy.
 */
export function divideVehicleFactorByOccupants(
  entry: EmissionFactorEntry,
  occupants: number
): number {
  if (entry.unit !== "kg CO2 / vehicle-km") {
    throw new Error(
      `Cannot divide '${entry.unit}' by occupancy; only vehicle-km factors may be divided.`
    );
  }
  if (!Number.isInteger(occupants) || occupants < 1) {
    throw new Error("Occupants must be a positive integer.");
  }
  return (
    Math.round(((entry.factorKgCo2PerKm / occupants) + Number.EPSILON) * 1000000) /
    1000000
  );
}

function isHighBurdenTier(tier: AirQualitySeverityTier): boolean {
  return tier === "POOR" || tier === "VERY_POOR" || tier === "SEVERE";
}

function isSafeOutdoorEcoTier(tier: AirQualitySeverityTier): boolean {
  return tier === "GOOD" || tier === "SATISFACTORY";
}

function buildOutdoorContextBasis(ctx: AssembledRoutineContext): string {
  if (!ctx.locationContext.hasLocation || !ctx.airQuality) {
    return "General urban sustainability guidance (no active outdoor telemetry)";
  }
  if (ctx.airQualityState === "UNAVAILABLE") {
    return "General sustainability guidance while live outdoor AQI is unavailable";
  }
  const cityLabel =
    ctx.locationContext.city ?? ctx.airQuality.station?.city ?? "your area";
  if (ctx.airQuality.aqi === null) {
    return `${cityLabel} (${ctx.severityTier.replace("_", " ")} air quality)`;
  }
  return `${cityLabel} · Outdoor AQI ${ctx.airQuality.aqi} (${ctx.severityTier.replace("_", " ")})`;
}

function resolveCautionTag(
  ctx: AssembledRoutineContext
): RecommendationCautionTag | undefined {
  if (ctx.airQualityState === "STALE") {
    return "stale_reading";
  }
  if (
    ctx.airQualityState === "UNAVAILABLE" ||
    ctx.airQualityState === "MISSING_LOCATION"
  ) {
    return "aqi_unavailable";
  }
  return undefined;
}

function toFactorReference(
  entry: EmissionFactorEntry
): SustainabilityEmissionFactorReference {
  return {
    modeLabel: entry.modeLabel,
    factorKgCo2PerKm: entry.factorKgCo2PerKm,
    unit: entry.unit,
    boundary: entry.boundary,
    source: entry.source,
    sourceUrl: entry.sourceUrl,
    pageOrTable: entry.pageOrTable,
    referenceYear: entry.referenceYear,
    notes: entry.notes,
  };
}

export interface CalculateTransportImpactParams {
  commuteMode?: CommuteModeOption;
  commuteDistanceKm?: number;
  isRoundTrip?: boolean;
  carpoolOccupants?: number;
  workModality?: WorkModalityOption;
  skippedRoutine?: boolean;
  factorTable?: Partial<Record<CommuteModeOption, EmissionFactorEntry>>;
}

function buildEmptyImpactEstimate(
  status: SustainabilityImpactEstimate["status"],
  reason: string,
  baselineMode: CommuteModeOption | null,
  isRoundTrip: boolean,
  carpoolOccupants: number
): SustainabilityImpactEstimate {
  return {
    status,
    isEstimate: true,
    measurementLabel: IMPACT_MEASUREMENT_LABEL,
    reason,
    baselineMode,
    effectiveDistanceKm: null,
    isRoundTrip,
    carpoolOccupants,
    primaryScenarioId: null,
    estimatedSavingsKgCo2: null,
    unit: null,
    assumptions: [],
    factorReferences: [],
    scenarios: [],
  };
}

/**
 * Pure deterministic calculator estimating potential operational CO2 differences
 * using only verified, boundary-consistent India GHG Program road transport factors.
 */
export function calculateTransportImpactEstimate(
  params: CalculateTransportImpactParams
): SustainabilityImpactEstimate {
  const isRoundTrip = Boolean(params.isRoundTrip);
  const carpoolOccupants =
    params.carpoolOccupants !== undefined &&
    Number.isInteger(params.carpoolOccupants) &&
    params.carpoolOccupants >= 2 &&
    params.carpoolOccupants <= 6
      ? params.carpoolOccupants
      : DEFAULT_CARPOOL_OCCUPANTS;

  if (params.skippedRoutine || !params.commuteMode) {
    return buildEmptyImpactEstimate(
      "missing_commute_mode",
      "Confirm a primary commute mode in Routine setup to enable commute-shift CO2 estimates.",
      null,
      isRoundTrip,
      carpoolOccupants
    );
  }

  if (
    LOW_EMISSION_MODES.has(params.commuteMode) ||
    params.workModality === "Remote / Home"
  ) {
    return buildEmptyImpactEstimate(
      "already_low_emission",
      "Your confirmed routine already avoids solo personal-vehicle commuting; qualitative trip-consolidation and eco habits apply (zero active-travel claims are operational only, not full lifecycle).",
      params.commuteMode,
      isRoundTrip,
      carpoolOccupants
    );
  }

  const factors = params.factorTable ?? INDIA_TRANSPORT_EMISSION_FACTORS;
  const baselineFactor = factors[params.commuteMode];
  const busFactor = factors["Public Bus / Transit"];

  if (
    !baselineFactor ||
    !busFactor ||
    baselineFactor.unit !== "kg CO2 / vehicle-km" ||
    baselineFactor.boundary !== busFactor.boundary
  ) {
    return buildEmptyImpactEstimate(
      "missing_emission_factor",
      `Verified single-value operational factor is unavailable for ${params.commuteMode} (India GHG Program two-wheeler factors vary by engine CC from 0.0319 to 0.0597 kg CO2/vehicle-km); showing qualitative recommendations only.`,
      params.commuteMode,
      isRoundTrip,
      carpoolOccupants
    );
  }

  if (params.commuteDistanceKm === undefined) {
    return buildEmptyImpactEstimate(
      "missing_distance",
      "Enter an optional one-way commute distance (km) to view an assumption-based operational CO2 estimate. No default distance is assumed.",
      params.commuteMode,
      isRoundTrip,
      carpoolOccupants
    );
  }

  if (
    !Number.isFinite(params.commuteDistanceKm) ||
    params.commuteDistanceKm <= 0
  ) {
    return buildEmptyImpactEstimate(
      "zero_or_invalid_distance",
      "Trip distance must be greater than 0 km to estimate potential transport savings.",
      params.commuteMode,
      isRoundTrip,
      carpoolOccupants
    );
  }

  const effectiveDistanceKm = roundImpactKg(
    isRoundTrip ? params.commuteDistanceKm * 2 : params.commuteDistanceKm
  );
  const scenarios: SustainabilityScenarioComparison[] = [];
  const references: SustainabilityEmissionFactorReference[] = [
    toFactorReference(baselineFactor),
    toFactorReference(busFactor),
  ];

  // Single-occupancy baseline maps 1 rider -> factorKgCo2PerKm per passenger-km
  const baselineSingleRiderPaxFactor = divideVehicleFactorByOccupants(
    baselineFactor,
    1
  );

  const busSavings = roundImpactKg(
    effectiveDistanceKm *
      (baselineSingleRiderPaxFactor - busFactor.factorKgCo2PerKm)
  );
  scenarios.push({
    id: "public_transit",
    label: "Shift trip to Intracity Public Bus",
    baselineScenario: `Solo Petrol Car (<1400 CC assumed, ${effectiveDistanceKm} km)`,
    alternativeScenario: `Intracity Public Bus (STUs average, ${effectiveDistanceKm} km)`,
    baselineFactorKgPerKm: baselineSingleRiderPaxFactor,
    alternativeFactorKgPerKm: busFactor.factorKgCo2PerKm,
    baselineUnit: "kg CO2 / vehicle-km",
    alternativeUnit: "kg CO2 / pax-km",
    estimatedSavingsKgCo2: busSavings,
    unit: "kg CO2",
    explanation: `${effectiveDistanceKm} km × (${baselineSingleRiderPaxFactor} kg CO2/vehicle-km at 1 rider − ${busFactor.factorKgCo2PerKm} kg CO2/pax-km) = ${busSavings} kg CO2`,
  });

  const carpoolPaxFactor = divideVehicleFactorByOccupants(
    baselineFactor,
    carpoolOccupants
  );
  const carpoolSavings = roundImpactKg(
    effectiveDistanceKm * (baselineSingleRiderPaxFactor - carpoolPaxFactor)
  );
  scenarios.push({
    id: "carpool",
    label: `Carpool with ${carpoolOccupants} riders`,
    baselineScenario: `1 rider per car (${effectiveDistanceKm} km)`,
    alternativeScenario: `${carpoolOccupants} riders sharing 1 car (${effectiveDistanceKm} km)`,
    baselineFactorKgPerKm: baselineSingleRiderPaxFactor,
    alternativeFactorKgPerKm: carpoolPaxFactor,
    baselineUnit: "kg CO2 / vehicle-km",
    alternativeUnit: "kg CO2 / pax-km",
    estimatedSavingsKgCo2: carpoolSavings,
    unit: "kg CO2",
    explanation: `${effectiveDistanceKm} km × (${baselineSingleRiderPaxFactor} − ${baselineSingleRiderPaxFactor}/${carpoolOccupants}) kg CO2/pax-km = ${carpoolSavings} kg CO2`,
  });

  const tripAvoidanceSavings = roundImpactKg(
    effectiveDistanceKm * baselineFactor.factorKgCo2PerKm
  );
  scenarios.push({
    id: "trip_avoidance",
    label: "Consolidate and skip one separate motor trip",
    baselineScenario: `Separate ${params.commuteMode} trip (${effectiveDistanceKm} km)`,
    alternativeScenario:
      "Combined into another existing trip or avoided (0 extra km)",
    baselineFactorKgPerKm: baselineFactor.factorKgCo2PerKm,
    alternativeFactorKgPerKm: 0,
    baselineUnit: "kg CO2 / vehicle-km",
    alternativeUnit: "kg CO2 / vehicle-km",
    estimatedSavingsKgCo2: tripAvoidanceSavings,
    unit: "kg CO2",
    explanation: `${effectiveDistanceKm} km × ${baselineFactor.factorKgCo2PerKm} kg CO2/vehicle-km = ${tripAvoidanceSavings} kg CO2`,
  });

  return {
    status: "calculated",
    isEstimate: true,
    measurementLabel: IMPACT_MEASUREMENT_LABEL,
    reason: null,
    baselineMode: params.commuteMode,
    effectiveDistanceKm,
    isRoundTrip,
    carpoolOccupants,
    primaryScenarioId: scenarios[0]?.id ?? null,
    estimatedSavingsKgCo2: scenarios[0]?.estimatedSavingsKgCo2 ?? null,
    unit: "kg CO2",
    assumptions: [
      `Distance entered: ${params.commuteDistanceKm} km one-way (${isRoundTrip ? "round trip = " + effectiveDistanceKm + " km" : "single leg"}).`,
      "Car baseline assumes Petrol Hatchback (<1400 CC, 0.140 kg CO2/vehicle-km with 8% CRRI uplift) carrying 1 person (WRI India GHG Program 2015 Table 5.3.1, p. 28); diesel, CNG, and larger sedans differ.",
      "Public bus benchmark assumes intracity State Road Transport Utility fleet (0.015161 kg CO2/pax-km, Section 5.4.1, p. 30; excludes BRTS and intercity).",
      "Metro / Rail numeric estimates are omitted because WRI Rail 2015 (p. 8) excludes urban MRTS and no compatible operational India MRTS factor is assumed.",
      "Operational tailpipe CO2 boundary only (tank-to-wheel); excludes fuel production (WTT), vehicle manufacturing, non-CO2 GHGs, and measured fuel burn.",
    ],
    factorReferences: references,
    scenarios,
  };
}

function addPublicTransportRules(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const mode = routine?.commuteMode;
  const highBurden = isHighBurdenTier(ctx.severityTier);

  if (mode === "Private Car / Cab" || mode === "Two-Wheeler / Scooter") {
    out.push({
      id: "p3-public-transit-shift",
      ruleId: "p3-transit-from-motorized",
      category: "public_transport",
      severity: "high",
      priorityScore: 90,
      title: "Switch regular vehicle trips to Metro or public bus where practical",
      guidance: highBurden
        ? `When feasible alongside your ${mode} commute, enclosed Metro rail or AC public buses reduce per-person vehicle trips and roadside dust exposure.`
        : `Replacing solo ${mode} trips with Metro rail or city bus service reduces per-passenger fuel combustion and road congestion.`,
      rationale: `Confirmed commute mode: ${mode} · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:public-transport",
    });
    return;
  }

  if (mode === "Metro / Rail" || mode === "Public Bus / Transit") {
    out.push({
      id: "p3-public-transit-maintain",
      ruleId: "p3-transit-already-active",
      category: "public_transport",
      severity: "info",
      priorityScore: 76,
      title: "Keep low-emission public transit for primary travel legs",
      guidance:
        "Continue prioritizing Metro or bus corridors and link short feeder errands onto the same corridor rather than booking separate cab rides.",
      rationale: `Confirmed commute mode: ${mode} · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:public-transport",
    });
    return;
  }

  out.push({
    id: "p3-public-transit-general",
    ruleId: "p3-transit-general",
    category: "public_transport",
    severity: "moderate",
    priorityScore: 74,
    title: "Favor public Metro or bus transit over solo motor trips",
    guidance: highBurden
      ? "Choosing enclosed public rail or buses limits both individual vehicle use and personal roadside pollution exposure."
      : "Choosing Metro rail or city bus transit for routine urban travel lowers per-passenger carbon footprint and street traffic emissions.",
    rationale: basis,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:public-transport",
  });
}

function addCarpoolRules(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const mode = routine?.commuteMode;
  const highBurden = isHighBurdenTier(ctx.severityTier);

  if (mode === "Private Car / Cab") {
    out.push({
      id: "p3-carpool-car",
      ruleId: "p3-carpool-private-car",
      category: "carpool",
      severity: "moderate",
      priorityScore: 84,
      title: "Share rides through workplace or neighborhood carpooling",
      guidance: highBurden
        ? "When transit stops are inconvenient, sharing your car ride cuts per-person vehicle emissions while keeping cabin windows closed during elevated haze."
        : "Sharing regular office or corridor trips with coworkers lowers per-person vehicle tailpipe emissions without adding separate road journeys.",
      rationale: `Confirmed commute mode: Private Car / Cab · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:carpool",
    });
    return;
  }

  out.push({
    id: "p3-carpool-general",
    ruleId: "p3-carpool-shared-ride",
    category: "carpool",
    severity: "info",
    priorityScore: 65,
    title: "Coordinate carpools when fixed transit is unavailable",
    guidance:
      "For household schedules or group destinations without direct Metro or bus coverage, group errands into a single shared vehicle rather than separate rides.",
    rationale: basis,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:carpool",
  });
}

function addTripConsolidationRules(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const modality = routine?.workModality;
  const highBurden = isHighBurdenTier(ctx.severityTier);

  const guidanceText =
    modality === "Remote / Home" || modality === "Hybrid"
      ? "Batch groceries, pharmacy stops, and household pickups into one consolidated loop on planned travel days instead of running multiple cold-start trips."
      : highBurden
        ? "Combine errands onto your existing commute route rather than scheduling extra mid-day or evening road trips—reducing both vehicle emissions and outdoor exposure time."
        : "Link errands along a single loop before returning home to eliminate separate short motor trips and traffic idling.";

  out.push({
    id: "p3-trip-consolidation",
    ruleId: "p3-trip-batching",
    category: "trip_consolidation",
    severity: highBurden ? "high" : "moderate",
    priorityScore: highBurden ? 82 : 78,
    title: "Consolidate household errands into fewer planned trips",
    guidance: guidanceText,
    rationale: modality
      ? `Confirmed work setting: ${modality} · ${basis}`
      : basis,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:trip-consolidation",
  });
}

function addSustainableHomeRules(
  ctx: AssembledRoutineContext,
  home: RoutineHomeInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const safeOutdoorEco = isSafeOutdoorEcoTier(ctx.severityTier);
  const purifierActive =
    home?.purifierStatus === "Yes, active" || home?.hasAirPurifier === true;

  if (highBurden && purifierActive) {
    out.push({
      id: "p3-home-safety-first-efficiency",
      ruleId: "p3-home-purifier-efficiency-safe",
      category: "sustainable_home",
      severity: "moderate",
      priorityScore: 72,
      title: "Keep air-quality protection first; focus purifier energy efficiency on room sealing",
      guidance:
        "Keep active air purifiers running for indoor protection during high pollution; instead avoid wasted capacity by keeping unused interior room doors closed.",
      rationale: `Confirmed purifier active · Safety overrides energy trimming during elevated AQI · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:sustainable-home",
    });
    return;
  }

  if (safeOutdoorEco && home?.ventilationPreference) {
    out.push({
      id: "p3-home-natural-ventilation-eco",
      ruleId: "p3-home-clean-air-passive-ventilation",
      category: "sustainable_home",
      severity: "info",
      priorityScore: 68,
      title: "Use passive cross-ventilation safely while outdoor air is cleaner",
      guidance: purifierActive
        ? "With outdoor air currently mild, open opposite windows briefly for natural air exchange and rest continuous purifier or mechanical cooling loads when comfortable."
        : "With outdoor air currently mild, rely on passive window cross-ventilation and natural daylighting to avoid unnecessary fan or HVAC runtime.",
      rationale: `Confirmed home setting: ${home.ventilationPreference} · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:sustainable-home",
    });
    return;
  }

  out.push({
    id: "p3-home-eco-general",
    ruleId: "p3-home-eco-habits",
    category: "sustainable_home",
    severity: "info",
    priorityScore: 62,
    title: "Pair clean-air habits with low-waste home energy use",
    guidance: highBurden
      ? "Prioritize air-quality safety indoors while switching off idle standby appliances and unneeded lighting in unoccupied rooms."
      : "Maximize natural daylight, switch off idle standby loads, and avoid unnecessary smoke-producing candles or incense indoors.",
    rationale: basis,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:sustainable-home",
  });
}

function addLifestyleRules(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const safeOutdoorEco = isSafeOutdoorEcoTier(ctx.severityTier);
  const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
  const mode = routine?.commuteMode;

  if (safeOutdoorEco && !hasSensitivity) {
    out.push({
      id: "p3-lifestyle-active-errands",
      ruleId: "p3-lifestyle-walk-cycle-short-errands",
      category: "lifestyle",
      severity: "moderate",
      priorityScore: 73,
      title: "Walk or cycle short neighborhood errands while outdoor air is favorable",
      guidance:
        mode === "Walking" || mode === "Cycling"
          ? "Continue favoring active errands alongside reusable shopping bags to avoid short engine cold-starts (zero operational tailpipe fuel burn only)."
          : "For neighborhood stops under a few minutes away, substitute short vehicle hops with active walking or cycling and carry reusable bags (zero operational fuel combustion).",
      rationale: `${basis} · Safe outdoor AQI permits active eco errands`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:lifestyle",
    });
    return;
  }

  out.push({
    id: "p3-lifestyle-low-waste-errands",
    ruleId: "p3-lifestyle-reusable-low-trip",
    category: "lifestyle",
    severity: "info",
    priorityScore: 60,
    title: "Adopt low-waste habits and bundle essential deliveries",
    guidance:
      "Keep reusable bottles, containers, and cloth bags ready for essential trips, and group online deliveries cleanly to cut extra courier trips and packaging.",
    rationale: basis,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:lifestyle",
  });
}

function compareSustainabilityRecommendations(
  a: SustainabilityRecommendation,
  b: SustainabilityRecommendation
): number {
  if (a.priorityScore !== b.priorityScore) {
    return b.priorityScore - a.priorityScore;
  }
  const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  if (sevDiff !== 0) {
    return sevDiff;
  }
  const catDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
  if (catDiff !== 0) {
    return catDiff;
  }
  return a.id.localeCompare(b.id);
}

export function deduplicateAndRankSustainabilityRecommendations(
  candidates: SustainabilityRecommendation[]
): SustainabilityRecommendation[] {
  const deduped = new Map<string, SustainabilityRecommendation>();
  for (const item of candidates) {
    const existing = deduped.get(item.dedupeKey);
    if (!existing || compareSustainabilityRecommendations(item, existing) < 0) {
      deduped.set(item.dedupeKey, item);
    }
  }

  return Array.from(deduped.values())
    .sort(compareSustainabilityRecommendations)
    .slice(0, MAX_SUSTAINABILITY_RECOMMENDATIONS);
}

function collectConfirmedInputs(
  routine: RoutineLifestyleInput | undefined,
  home: RoutineHomeInput | undefined
): string[] {
  const inputs: string[] = [];
  if (routine?.commuteMode) inputs.push(`commuteMode:${routine.commuteMode}`);
  if (routine?.workModality) inputs.push(`workModality:${routine.workModality}`);
  if (routine?.outdoorHabit) inputs.push(`outdoorHabit:${routine.outdoorHabit}`);
  if (home?.homeType) inputs.push(`homeType:${home.homeType}`);
  if (home?.ventilationPreference) {
    inputs.push(`ventilationPreference:${home.ventilationPreference}`);
  }
  if (home?.purifierStatus) inputs.push(`purifierStatus:${home.purifierStatus}`);
  return inputs;
}

function resolveContextStatus(
  ctx: AssembledRoutineContext,
  confirmedInputs: readonly string[]
): SustainabilityContextStatus {
  const routineSkipped = ctx.profile.skippedSteps.includes("routine");
  const homeSkipped = ctx.profile.skippedSteps.includes("home");
  if (confirmedInputs.length === 0) {
    return routineSkipped || homeSkipped ? "skipped" : "not_provided";
  }
  const hasRoutineCommute = Boolean(
    !routineSkipped && ctx.profile.routine?.commuteMode
  );
  return hasRoutineCommute && ctx.profile.routine?.workModality
    ? "confirmed"
    : "partial";
}

function buildSummaryHeadline(
  ctx: AssembledRoutineContext,
  status: SustainabilityContextStatus
): string {
  const place =
    ctx.locationContext.city ?? ctx.airQuality?.station?.city ?? "your daily travel";
  if (status === "skipped" || status === "not_provided") {
    return `Practical low-emission transport and daily sustainability options for ${place}.`;
  }
  if (isHighBurdenTier(ctx.severityTier)) {
    return `Safety-first sustainable transit, trip consolidation, and eco habits for ${place}.`;
  }
  return `Personalized low-emission travel, home eco habits, and transparent impact estimates for ${place}.`;
}

/**
 * Pure deterministic P3 Hybrid Sustainability engine generating low-emission transit,
 * carpooling, trip consolidation, eco-home, lifestyle actions, and operational CO2 estimates.
 */
export function buildSustainabilityGuidance(
  ctx: AssembledRoutineContext
): DailySustainabilityGuidanceResponse {
  const routine = ctx.profile.skippedSteps.includes("routine")
    ? undefined
    : ctx.profile.routine;
  const home = ctx.profile.skippedSteps.includes("home")
    ? undefined
    : ctx.profile.home;

  const confirmedInputs = collectConfirmedInputs(routine, home);
  const contextStatus = resolveContextStatus(ctx, confirmedInputs);
  const basis = buildOutdoorContextBasis(ctx);
  const cautionTag = resolveCautionTag(ctx);

  const candidates: SustainabilityRecommendation[] = [];
  addPublicTransportRules(ctx, routine, basis, cautionTag, candidates);
  addCarpoolRules(ctx, routine, basis, cautionTag, candidates);
  addTripConsolidationRules(ctx, routine, basis, cautionTag, candidates);
  addSustainableHomeRules(ctx, home, basis, cautionTag, candidates);
  addLifestyleRules(ctx, routine, basis, cautionTag, candidates);

  const recommendations =
    deduplicateAndRankSustainabilityRecommendations(candidates);

  const impactEstimate = calculateTransportImpactEstimate({
    commuteMode: routine?.commuteMode,
    workModality: routine?.workModality,
    skippedRoutine: ctx.profile.skippedSteps.includes("routine"),
    commuteDistanceKm: ctx.sustainabilityInput?.commuteDistanceKm,
    isRoundTrip: ctx.sustainabilityInput?.isRoundTrip,
    carpoolOccupants: ctx.sustainabilityInput?.carpoolOccupants,
  });

  return {
    engineVersion: "p3-deterministic-v1",
    summaryHeadline: buildSummaryHeadline(ctx, contextStatus),
    estimateDisclaimer: SUSTAINABILITY_ESTIMATE_DISCLAIMER,
    contextStatus,
    confirmedInputs,
    recommendations,
    impactEstimate,
  };
}
