import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type {
  AirQualitySeverityTier,
  CommuteModeOption,
  DailySustainabilityGuidanceResponse,
  RecommendationCautionTag,
  RecommendationSeverity,
  RoutineHomeInput,
  RoutineHouseholdInput,
  RoutineLifestyleInput,
  RoutineSustainabilityInput,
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

const MAX_SUSTAINABILITY_RECOMMENDATIONS = 6;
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

  if (LOW_EMISSION_MODES.has(params.commuteMode) || params.workModality === "Remote / Home") {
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
  sust: RoutineSustainabilityInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const mode = routine?.commuteMode;
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const transitUnavailable = routine?.publicTransitAccess === "Unavailable";
  const nearbyTransit =
    sust?.communityResources?.includes("Nearby Metro / bus stop") ||
    routine?.publicTransitAccess === "Available";
  const willingTransit = sust?.willingAlternatives?.includes(
    "Public Transport (Metro / Bus)"
  );
  const budgetGoal =
    sust?.practicalConstraints?.includes("Budget-conscious options preferred") ||
    sust?.sustainabilityGoals?.includes("Cut monthly fuel & cab spend");

  if (transitUnavailable) {
    out.push({
      id: "p3-public-transit-limited",
      ruleId: "p3-transit-constraint-respected",
      category: "public_transport",
      severity: "info",
      priorityScore: 58,
      title: "Focus on carpool and trip batching where direct transit is missing",
      guidance:
        "Since nearby public transit was marked unavailable, skip switching directly to buses or rail and focus on fewer combined vehicle loops or shared neighborhood rides.",
      rationale: `Confirmed constraint: Public transit unavailable · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:public-transport",
    });
    return;
  }

  if (mode === "Private Car / Cab" || mode === "Two-Wheeler / Scooter") {
    out.push({
      id: "p3-public-transit-shift",
      ruleId: "p3-transit-from-motorized",
      category: "public_transport",
      severity: "high",
      priorityScore: nearbyTransit || willingTransit ? 94 : 90,
      title: "Switch regular vehicle trips to Metro or public bus where practical",
      guidance: highBurden
        ? `When feasible alongside your ${mode} travel${nearbyTransit ? " via your nearby transit stop" : ""}, enclosed Metro rail or AC buses reduce per-person vehicle emissions and roadside dust exposure.${budgetGoal ? " It also supports your goal to lower monthly fuel spend." : ""}`
        : `Replacing solo ${mode} trips${nearbyTransit ? " using your nearby bus or Metro link" : ""} reduces per-passenger fuel combustion and road congestion.${budgetGoal ? " Moving regular trips to transit also trims monthly travel costs." : ""}`,
      rationale: `Confirmed mode: ${mode}${nearbyTransit ? " · Nearby transit noted" : ""} · ${basis}`,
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
  household: RoutineHouseholdInput | undefined,
  sust: RoutineSustainabilityInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const mode = routine?.commuteMode;
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const carpoolGroup =
    sust?.communityResources?.includes("Neighborhood carpool group") ||
    routine?.carpoolAccess === "Available";
  const hasChildren = (household?.childrenCount ?? 0) > 0;

  if (routine?.carpoolAccess === "Unavailable") {
    return;
  }

  if (
    routine?.vehicleOwnership === "No personal vehicle" &&
    routine?.carpoolAccess !== "Available" &&
    (routine?.publicTransitAccess === "Available" || routine?.workModality === "Remote / Home")
  ) {
    return;
  }

  if (mode === "Private Car / Cab" || carpoolGroup) {
    out.push({
      id: "p3-carpool-car",
      ruleId: "p3-carpool-private-car",
      category: "carpool",
      severity: "moderate",
      priorityScore: carpoolGroup || hasChildren ? 88 : 84,
      title: hasChildren
        ? "Coordinate family or school-run carpools on overlapping corridors"
        : "Share rides through workplace or neighborhood carpooling",
      guidance: highBurden
        ? `Sharing a closed-cabin carpool${hasChildren ? " for family school or activity runs" : " via a shared group"} cuts per-person tailpipe emissions without adding open roadside exposure during haze.`
        : `Sharing regular trips${hasChildren ? " such as neighborhood school runs" : ""} lowers per-person vehicle emissions and monthly fuel spend cleanly.`,
      rationale: `${mode ? `Confirmed mode: ${mode}` : "Confirmed shared-ride interest"}${hasChildren ? " · Household children trips" : ""} · ${basis}`,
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

function resolveConsolidationGuidanceText(params: {
  singleDeliveries: boolean;
  carryingCargo: boolean | undefined;
  modality: string | undefined;
  highBurden: boolean;
  depNote: string;
}): string {
  if (params.singleDeliveries) {
    return `Shift frequent single-item orders to consolidated scheduled deliveries and batch groceries or pharmacy stops into one loop rather than launching extra short motor trips.${params.depNote}`;
  }
  if (params.carryingCargo) {
    return `When carrying groceries or family members makes walking impractical, combine weekly market stops into one planned single loop to eliminate multiple cold starts.${params.depNote}`;
  }
  if (params.modality === "Remote / Home" || params.modality === "Hybrid") {
    return `Batch groceries, pharmacy stops, and household pickups into one consolidated loop on planned outing days instead of running separate short drives.${params.depNote}`;
  }
  if (params.highBurden) {
    return "Combine errands onto your existing commute route rather than scheduling extra mid-day or evening road trips—reducing both vehicle emissions and outdoor exposure time.";
  }
  return "Link errands along a single loop before returning home to eliminate separate short motor trips and traffic idling.";
}

function addTripConsolidationRules(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  sust: RoutineSustainabilityInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const modality = routine?.workModality;
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const singleDeliveries =
    sust?.shoppingPreference === "Frequent single-item deliveries";
  const carryingCargo = sust?.practicalConstraints?.includes(
    "Carrying groceries or family passengers"
  );
  const depNote = routine?.departureWindow
    ? " Align consolidated errand loops right alongside your planned departure window."
    : "";

  const guidanceText = resolveConsolidationGuidanceText({
    singleDeliveries,
    carryingCargo,
    modality,
    highBurden,
    depNote,
  });

  const settingLabel =
    routine?.lifestyleCategory && routine.lifestyleCategory !== "Office worker"
      ? routine.lifestyleCategory
      : modality;

  out.push({
    id: "p3-trip-consolidation",
    ruleId: "p3-trip-batching",
    category: "trip_consolidation",
    severity: highBurden || singleDeliveries ? "high" : "moderate",
    priorityScore: highBurden || singleDeliveries ? 86 : 78,
    title: singleDeliveries
      ? "Consolidate household errands and single-item deliveries"
      : "Consolidate household errands into fewer planned trips",
    guidance: guidanceText,
    rationale: `${settingLabel ? `Confirmed setting: ${settingLabel}` : "Routine errands & shopping"}${
      singleDeliveries ? " · Frequent deliveries noted" : ""
    } · ${basis}`,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:trip-consolidation",
  });
}

function addSustainableHomeRules(
  ctx: AssembledRoutineContext,
  home: RoutineHomeInput | undefined,
  sust: RoutineSustainabilityInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const safeOutdoorEco = isSafeOutdoorEcoTier(ctx.severityTier);
  const purifierActive =
    home?.purifierStatus === "Yes, active" || home?.hasAirPurifier === true;
  const highAcLoad =
    sust?.energyUsageHabit === "High daytime AC / purifier load" ||
    sust?.sustainabilityGoals?.includes("Save home electricity");
  const minimalRecycling =
    sust?.wasteAndRecyclingHabit === "Minimal recycling today" ||
    sust?.communityResources?.includes("Society recycling / e-waste bin") ||
    sust?.sustainabilityGoals?.includes("Reduce plastic & delivery packaging");

  if (minimalRecycling) {
    out.push({
      id: "p3-home-waste-segregation",
      ruleId: "p3-home-waste-recycling",
      category: "sustainable_home",
      severity: "moderate",
      priorityScore: 77,
      title: "Set up wet/dry waste segregation and bulk-refill storage at home",
      guidance: sust?.communityResources?.includes(
        "Society recycling / e-waste bin"
      )
        ? "Separate dry recyclables and e-waste cleanly for your apartment/society collection bin, and switch staples to larger refill packs to cut single-use packaging."
        : "Separate kitchen wet scraps from clean dry paper, glass, and plastic recyclables and keep reusable cloth bags ready by the door.",
      rationale: `Confirmed waste/packaging context · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:sustainable-waste",
    });
  }

  if (highBurden && purifierActive) {
    out.push({
      id: "p3-home-safety-first-efficiency",
      ruleId: "p3-home-purifier-efficiency-safe",
      category: "sustainable_home",
      severity: "moderate",
      priorityScore: highAcLoad ? 78 : 72,
      title: "Keep air-quality protection first; focus energy efficiency on room sealing & idle plugs",
      guidance:
        "Keep active air purifiers running for indoor protection during high pollution; instead save electricity cleanly by closing doors to unoccupied rooms and switching off idle standby plugs.",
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
    priorityScore: highAcLoad ? 70 : 62,
    title: "Pair clean-air habits with low-waste home energy use",
    guidance: highBurden
      ? "Prioritize air-quality safety indoors while switching off idle standby appliances, geysers, and unneeded lighting in unoccupied rooms."
      : "Maximize natural daylight, switch off idle standby loads, and avoid unnecessary smoke-producing candles or incense indoors.",
    rationale: `${highAcLoad ? "Confirmed electricity goal · " : ""}${basis}`,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "p3:sustainable-home",
  });
}

function addLifestyleRules(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  sust: RoutineSustainabilityInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: SustainabilityRecommendation[]
): void {
  const safeOutdoorEco = isSafeOutdoorEcoTier(ctx.severityTier);
  const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
  const mode = routine?.commuteMode;
  const constraints = sust?.practicalConstraints ?? [];
  const activeBlockedByConstraint =
    constraints.includes("No safe footpath or cycle lane") ||
    constraints.includes("Carrying groceries or family passengers");

  if (safeOutdoorEco && !hasSensitivity && !activeBlockedByConstraint) {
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
  } else {
    out.push({
      id: "p3-lifestyle-low-waste-errands",
      ruleId: "p3-lifestyle-reusable-low-trip",
      category: "lifestyle",
      severity: "info",
      priorityScore: 60,
      title: "Adopt low-waste habits and bundle essential deliveries",
      guidance:
        "Keep reusable bottles, containers, and cloth bags ready for essential trips, and group online deliveries cleanly to cut extra courier trips and packaging.",
      rationale: activeBlockedByConstraint
        ? `Respects confirmed mobility/errand constraints · ${basis}`
        : basis,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:lifestyle",
    });
  }

  if (sust?.sustainabilityCustomNotes) {
    out.push({
      id: "p3-lifestyle-custom-goal",
      ruleId: "p3-sustainability-user-note",
      category: "lifestyle",
      severity: "info",
      priorityScore: 79,
      title: "Sustainable actions aligned to your stated goals and constraints",
      guidance: `Keep your practical steps grounded in zero-cost, high-impact shifts that respect your context: "${sust.sustainabilityCustomNotes.slice(0, 140)}".`,
      rationale: `Your sustainability note · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "p3:custom-note",
    });
  }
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
  home: RoutineHomeInput | undefined,
  sust: RoutineSustainabilityInput | undefined
): string[] {
  const inputs: string[] = [];
  if (routine?.commuteMode) inputs.push(`commuteMode:${routine.commuteMode}`);
  if (routine?.departureWindow) {
    inputs.push(`departureWindow:${routine.departureWindow}`);
  }
  if (routine?.workModality) inputs.push(`workModality:${routine.workModality}`);
  if (routine?.outdoorHabit) inputs.push(`outdoorHabit:${routine.outdoorHabit}`);
  if (home?.homeType) inputs.push(`homeType:${home.homeType}`);
  if (home?.ventilationPreference) {
    inputs.push(`ventilationPreference:${home.ventilationPreference}`);
  }
  if (home?.purifierStatus) inputs.push(`purifierStatus:${home.purifierStatus}`);
  if (sust?.willingAlternatives?.length) {
    inputs.push(`willingAlternatives:${sust.willingAlternatives.length}`);
  }
  if (sust?.wasteAndRecyclingHabit) {
    inputs.push(`wasteHabit:${sust.wasteAndRecyclingHabit}`);
  }
  if (sust?.energyUsageHabit) {
    inputs.push(`energyHabit:${sust.energyUsageHabit}`);
  }
  if (sust?.shoppingPreference) {
    inputs.push(`shopping:${sust.shoppingPreference}`);
  }
  if (sust?.sustainabilityGoals?.length) {
    inputs.push(`goals:${sust.sustainabilityGoals.length}`);
  }
  if (sust?.sustainabilityCustomNotes) {
    inputs.push("sustainabilityCustomNotes:provided");
  }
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
  const household = ctx.profile.skippedSteps.includes("household")
    ? undefined
    : ctx.profile.household;
  const sust = ctx.profile.skippedSteps.includes("routine")
    ? undefined
    : ctx.profile.sustainability;

  const confirmedInputs = collectConfirmedInputs(routine, home, sust);
  const contextStatus = resolveContextStatus(ctx, confirmedInputs);
  const basis = buildOutdoorContextBasis(ctx);
  const cautionTag = resolveCautionTag(ctx);

  const candidates: SustainabilityRecommendation[] = [];
  addPublicTransportRules(ctx, routine, sust, basis, cautionTag, candidates);
  addCarpoolRules(ctx, routine, household, sust, basis, cautionTag, candidates);
  addTripConsolidationRules(ctx, routine, sust, basis, cautionTag, candidates);
  addSustainableHomeRules(ctx, home, sust, basis, cautionTag, candidates);
  addLifestyleRules(ctx, routine, sust, basis, cautionTag, candidates);

  const recommendations =
    deduplicateAndRankSustainabilityRecommendations(candidates);

  const impactEstimate = calculateTransportImpactEstimate({
    commuteMode: routine?.commuteMode,
    workModality: routine?.workModality,
    skippedRoutine: ctx.profile.skippedSteps.includes("routine"),
    commuteDistanceKm:
      ctx.sustainabilityInput?.commuteDistanceKm ?? routine?.oneWayDistanceKm,
    isRoundTrip:
      ctx.sustainabilityInput?.isRoundTrip ?? routine?.isRoundTrip,
    carpoolOccupants:
      ctx.sustainabilityInput?.carpoolOccupants ??
      routine?.plannedCarpoolOccupants,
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
