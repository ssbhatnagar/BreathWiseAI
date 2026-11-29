import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import {
  INDIA_TRANSPORT_EMISSION_FACTORS,
  divideVehicleFactorByOccupants,
  roundImpactKg,
} from "@/backend/services/sustainability.service";
import type {
  AirQualitySeverityTier,
  LifestyleCategoryOption,
  OutdoorActivityOption,
  P1ActionableRecommendation,
  P1EmissionsImpactSummary,
  P1LowEmissionGuidanceResponse,
  P1MobilityAlternativeRecommendation,
  P1MobilityModeOption,
  P1OutdoorContextSummary,
  P1RoutineSnapshotSummary,
  RoutineLifestyleInput,
  SustainabilityEmissionFactorReference,
  SustainabilityScenarioComparison,
} from "@/shared/types/routine";

export const SEPARATE_DIMENSIONS_NOTICE =
  "Lower vehicle CO2 emissions do not automatically mean lower personal pollution exposure along your travel route. Outdoor AQI and emissions are evaluated separately and never combined into one score.";

const HIGH_BURDEN_TIERS = new Set<AirQualitySeverityTier>([
  "POOR",
  "VERY_POOR",
  "SEVERE",
]);

function inferLifestyleCategory(
  routine: RoutineLifestyleInput | undefined
): LifestyleCategoryOption | null {
  if (!routine) {
    return null;
  }
  if (routine.lifestyleCategory) {
    return routine.lifestyleCategory;
  }
  if (routine.workModality === "Office") return "Office worker";
  if (routine.workModality === "Hybrid") return "Hybrid worker";
  if (routine.workModality === "Remote / Home") return "Remote worker";
  return null;
}

function buildSnapshot(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined
): P1RoutineSnapshotSummary {
  const lifestyleCategory = inferLifestyleCategory(routine);
  const primaryMode: P1MobilityModeOption | null =
    routine?.primaryMobilityMode ?? routine?.commuteMode ?? null;

  const modesSet = new Set<P1MobilityModeOption>();
  if (routine?.commuteMode) modesSet.add(routine.commuteMode);
  if (routine?.primaryMobilityMode && routine.primaryMobilityMode !== "Multiple Modes") {
    modesSet.add(routine.primaryMobilityMode);
  }
  for (const sec of routine?.secondaryModes ?? []) {
    modesSet.add(sec);
  }

  const currentLoc = ctx.locationContext;
  const currentLocationLabel = currentLoc.hasLocation
    ? `${[currentLoc.city, currentLoc.state].filter(Boolean).join(", ") || "GPS coordinates active"} (${currentLoc.source ?? "Session"})`
    : null;

  const homeLoc = routine?.savedHomeLocation;
  const homeLocationLabel =
    homeLoc && (homeLoc.city || homeLoc.state || homeLoc.sourceLabel)
      ? `${[homeLoc.city, homeLoc.state].filter(Boolean).join(", ") || homeLoc.sourceLabel} (Home)`
      : null;

  const dest = routine?.regularDestination;
  let regularDestinationLabel: string | null = null;
  if (dest?.status === "confirmed" && (dest.label || dest.city)) {
    const placeName =
      dest.label ?? [dest.city, dest.state].filter(Boolean).join(", ");
    const catSuffix = dest.category ? ` (${dest.category})` : "";
    regularDestinationLabel = `${placeName}${catSuffix}`;
  } else if (dest?.status === "skipped") {
    regularDestinationLabel = "Skipped (optional destination)";
  }

  const habitActivities: OutdoorActivityOption[] = [];
  if (routine?.outdoorHabit === "Morning / Evening Exercise") {
    habitActivities.push("Outdoor Exercise");
  } else if (routine?.outdoorHabit === "Errands on Foot") {
    habitActivities.push("Regular Errands");
  }

  const activities = Array.from(
    new Set<OutdoorActivityOption>([
      ...(routine?.outdoorActivities ?? []),
      ...habitActivities,
    ])
  );

  const confirmedFields = routine ? Object.keys(routine) : [];

  return {
    lifestyleCategory,
    primaryMode,
    mobilityModes: Array.from(modesSet),
    commuteFrequencyDaysPerWeek: routine?.commuteFrequencyDaysPerWeek ?? null,
    vehicleOwnership: routine?.vehicleOwnership ?? null,
    vehicleFuelType: routine?.vehicleFuelType ?? null,
    outdoorActivities: activities,
    activityFrequency: routine?.activityFrequency ?? null,
    activityTimeWindow: routine?.activityTimeWindow ?? null,
    currentLocationLabel,
    homeLocationLabel,
    regularDestinationLabel,
    regularDestinationCategory:
      dest?.status === "confirmed" ? (dest.category ?? null) : null,
    routineConfirmedFields: confirmedFields,
  };
}

function buildOutdoorContext(
  ctx: AssembledRoutineContext
): P1OutdoorContextSummary {
  const aq = ctx.airQuality;
  const station = aq?.station ?? null;
  const limitations: string[] = [
    "Nearest station readings represent an area monitor and are not a street-level or route-specific measurement.",
  ];

  if (ctx.airQualityState === "MISSING_LOCATION") {
    limitations.push("No active city or GPS location has been confirmed yet.");
    return {
      aqi: null,
      aqiCategory: null,
      severityTier: ctx.severityTier,
      dominantPollutant: null,
      freshness: ctx.airQualityState,
      stationName: null,
      stationCity: null,
      stationDistanceKm: null,
      observedAt: null,
      source: null,
      summary:
        "Outdoor air quality is unverified because no city or GPS location is active.",
      limitations,
    };
  }

  if (ctx.airQualityState === "UNAVAILABLE" || !aq) {
    limitations.push(
      aq?.reason ?? "Live CPCB station telemetry is currently unavailable."
    );
    return {
      aqi: null,
      aqiCategory: null,
      severityTier: ctx.severityTier,
      dominantPollutant: null,
      freshness: "UNAVAILABLE",
      stationName: station?.name ?? null,
      stationCity: station?.city ?? ctx.locationContext.city,
      stationDistanceKm: station?.distanceKm ?? null,
      observedAt: station?.observedAt ?? null,
      source: aq?.source ?? null,
      summary:
        "Live CPCB outdoor reading is currently unavailable; avoid assuming air is clear for vigorous outdoor activity.",
      limitations,
    };
  }

  if (ctx.airQualityState === "STALE") {
    limitations.push(
      "Observation is stale (between 2 and 3 hours old); refresh before making time-sensitive outdoor decisions."
    );
  }

  const availablePollutants = (aq.pollutants ?? []).filter(
    (p) => p.status === "available" && p.value !== null
  );
  if (availablePollutants.length === 0) {
    limitations.push(
      "Detailed per-pollutant breakdown is unavailable or incomplete for this station snapshot."
    );
  }

  const distText =
    station?.distanceKm !== undefined ? ` (${station.distanceKm} km away)` : "";
  const aqiText = aq.aqi !== null ? `AQI ${aq.aqi}` : ctx.severityTier;

  return {
    aqi: aq.aqi,
    aqiCategory: aq.aqiCategory,
    severityTier: ctx.severityTier,
    dominantPollutant: aq.dominantPollutant,
    freshness: ctx.airQualityState,
    stationName: station?.name ?? null,
    stationCity: station?.city ?? ctx.locationContext.city,
    stationDistanceKm: station?.distanceKm ?? null,
    observedAt: station?.observedAt ?? null,
    source: aq.source,
    summary: `${aqiText} (${ctx.severityTier.replace("_", " ")}) near ${
      station?.name ?? ctx.locationContext.city ?? "selected location"
    }${distText}.`,
    limitations,
  };
}

function buildOutdoorActivityGuidance(
  ctx: AssembledRoutineContext,
  snapshot: P1RoutineSnapshotSummary,
  outdoor: P1OutdoorContextSummary,
  routine: RoutineLifestyleInput | undefined
): P1ActionableRecommendation[] {
  const activities = snapshot.outdoorActivities;
  const activityLabel =
    activities.length > 0 ? activities.join(", ") : "outdoor trips";
  const timingContext = [
    snapshot.activityFrequency,
    snapshot.activityTimeWindow,
  ]
    .filter(Boolean)
    .join(" · ");
  const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
  const supportBase = outdoor.stationName
    ? `${outdoor.stationName}${
        outdoor.stationDistanceKm !== null
          ? ` (${outdoor.stationDistanceKm} km away)`
          : ""
      }${outdoor.observedAt ? ` at ${outdoor.observedAt}` : ""}`
    : outdoor.summary;

  if (
    ctx.airQualityState === "MISSING_LOCATION" ||
    ctx.airQualityState === "UNAVAILABLE"
  ) {
    return [
      {
        id: "p1-outdoor-unverified",
        title: `Verify live outdoor air before extended ${activityLabel}`,
        whatToDo:
          "Keep intensity moderate and wait to schedule sustained exertion until a fresh station observation is loaded.",
        whyRelevant:
          activities.length > 0
            ? `Your profile includes ${activityLabel}${timingContext ? ` (${timingContext})` : ""}.`
            : "Your profile leaves active outdoor habits unverified or unscheduled.",
        supportingInfo: supportBase,
        nextStep:
          ctx.airQualityState === "MISSING_LOCATION"
            ? "Select your city or GPS location on the Location step."
            : "Tap Refresh Plan before heading outside to check whether station telemetry recovers.",
        assumptionsAndLimitations:
          "Without a verified live observation, no safe outdoor exercise window can be claimed or guaranteed.",
      },
    ];
  }

  if (HIGH_BURDEN_TIERS.has(ctx.severityTier)) {
    return [
      {
        id: "p1-outdoor-high-burden",
        title: `Scale back vigorous outdoor ${activities.length > 0 ? activityLabel : "activity"} today`,
        whatToDo:
          "Move high-effort workouts (such as jogging, cycling, or sports) indoors and combine essential neighborhood errands into one brief trip.",
        whyRelevant: `${
          snapshot.lifestyleCategory
            ? `Aligned to your ${snapshot.lifestyleCategory} schedule`
            : "Based on your current routine"
        }${hasSensitivity ? " and confirmed household sensitivity" : ""}${
          timingContext ? ` (${timingContext})` : ""
        }.`,
        supportingInfo: `${supportBase} · ${
          outdoor.dominantPollutant
            ? `Dominant pollutant: ${outdoor.dominantPollutant}`
            : `Tier: ${ctx.severityTier.replace("_", " ")}`
        }.`,
        nextStep:
          "Use indoor mobility or postpone heavy outdoor training until CPCB readings drop out of the Poor/Severe band.",
        assumptionsAndLimitations:
          "Nearby CPCB monitoring does not guarantee exact street-level conditions or provide medical predictions.",
      },
    ];
  }

  if (ctx.severityTier === "MODERATE") {
    return [
      {
        id: "p1-outdoor-moderate-paced",
        title: `Keep ${activities.length > 0 ? activityLabel : "outdoor walks and errands"} paced away from traffic`,
        whatToDo: hasSensitivity
          ? "Shorten vigorous outdoor sessions and favor calmer residential streets during Moderate air quality."
          : "Keep routines lighter near heavy traffic arteries and pay attention to any airway irritation.",
        whyRelevant: `Matches confirmed routine${
          activities.length > 0 ? ` (${activityLabel})` : ""
        }${timingContext ? ` around ${timingContext}` : ""}.`,
        supportingInfo: supportBase,
        nextStep:
          routine?.departureWindow === "Flexible / Post 10:00 AM"
            ? "Use your flexible timing to refresh CPCB readings just before leaving."
            : "Choose parks or low-traffic lanes for walks rather than main roads.",
        assumptionsAndLimitations:
          "Area monitor readings may under-represent exhaust right beside busy intersections.",
      },
    ];
  }

  return [
    {
      id: "p1-outdoor-favorable",
      title: `Current conditions support planned ${
        activities.length > 0 ? activityLabel : "outdoor movement"
      }`,
      whatToDo:
        "Proceed comfortably with walking, cycling, sports, or neighborhood errands while monitoring fresh CPCB readings.",
      whyRelevant: `Confirmed activity profile${
        activities.length > 0 ? ` (${activityLabel})` : ""
      }${timingContext ? ` (${timingContext})` : ""}.`,
      supportingInfo: supportBase,
      nextStep:
        ctx.airQualityState === "STALE"
          ? "Refresh the plan before starting since the station reading is more than 2 hours old."
          : "Swap one short motorized errand for walking or cycling today if safe along calmer lanes.",
      assumptionsAndLimitations:
        "Area monitor averages do not measure dust plumes at specific roadworks or busy junctions.",
    },
  ];
}

function resolveBaselineEmissionMode(
  routine: RoutineLifestyleInput | undefined
): P1MobilityModeOption | null {
  if (routine?.primaryMobilityMode) {
    return routine.primaryMobilityMode;
  }
  if (routine?.commuteMode) {
    return routine.commuteMode;
  }
  if (
    routine?.vehicleOwnership === "Own personal car" ||
    routine?.vehicleOwnership === "Own car and two-wheeler"
  ) {
    return "Private Car / Cab";
  }
  return null;
}

function buildEmissionsImpact(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined
): P1EmissionsImpactSummary {
  const baselineMode = resolveBaselineEmissionMode(routine);
  const distanceKm =
    routine?.oneWayDistanceKm ?? ctx.sustainabilityInput?.commuteDistanceKm;
  const isRoundTrip =
    routine?.isRoundTrip ?? Boolean(ctx.sustainabilityInput?.isRoundTrip);
  const carpoolOccupants =
    routine?.plannedCarpoolOccupants ??
    ctx.sustainabilityInput?.carpoolOccupants ??
    null;

  const baseEmpty = (
    status: P1EmissionsImpactSummary["status"],
    unavailableReasons: string[]
  ): P1EmissionsImpactSummary => ({
    status,
    isEstimate: true,
    separateFromAqiNotice: SEPARATE_DIMENSIONS_NOTICE,
    baselineMode,
    effectiveDistanceKm: null,
    isRoundTrip,
    baselineOccupants: 1,
    carpoolOccupants,
    scenarios: [],
    unavailableReasons,
    assumptions: [
      "Distances and passenger occupancy are never fabricated or guessed.",
    ],
    factorReferences: [],
  });

  if (ctx.profile.skippedSteps.includes("routine") || !baselineMode) {
    return baseEmpty("missing_commute_mode", [
      "Confirm a travel mode or vehicle profile in Daily Routine to evaluate baseline emissions.",
    ]);
  }

  if (
    baselineMode === "Walking" ||
    baselineMode === "Cycling" ||
    baselineMode === "Public Bus / Transit"
  ) {
    return baseEmpty("already_low_emission", [
      `${baselineMode} already operates with lower tailpipe emissions than a solo petrol car.`,
    ]);
  }

  const carFactor = INDIA_TRANSPORT_EMISSION_FACTORS["Private Car / Cab"];
  const busFactor = INDIA_TRANSPORT_EMISSION_FACTORS["Public Bus / Transit"];

  const usesPrivateCar =
    baselineMode === "Private Car / Cab" ||
    (baselineMode === "Multiple Modes" &&
      Boolean(routine?.secondaryModes?.includes("Private Car / Cab")));
  const baselineFactor = usesPrivateCar ? carFactor : undefined;

  if (!baselineFactor || !busFactor) {
    return baseEmpty("missing_emission_factor", [
      `Operational emission factor is unavailable for ${baselineMode}; generic blended estimates are intentionally omitted rather than invented.`,
    ]);
  }

  if (distanceKm === undefined) {
    return baseEmpty("missing_distance", [
      "Enter a one-way trip distance (km) to calculate operational CO2 differences—no default distance is assumed.",
    ]);
  }

  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return baseEmpty("zero_or_invalid_distance", [
      "Trip distance must be greater than 0 km to estimate potential CO2 savings.",
    ]);
  }

  const effectiveDistanceKm = roundImpactKg(
    isRoundTrip ? distanceKm * 2 : distanceKm
  );
  const baselineSingleRider = divideVehicleFactorByOccupants(baselineFactor, 1);
  const scenarios: SustainabilityScenarioComparison[] = [];
  const unavailableReasons: string[] = [];
  const references: SustainabilityEmissionFactorReference[] = [
    { ...baselineFactor },
    { ...busFactor },
  ];

  const busSavings = roundImpactKg(
    effectiveDistanceKm * (baselineSingleRider - busFactor.factorKgCo2PerKm)
  );
  scenarios.push({
    id: "public_transit",
    label: "Shift trip to Intracity Public Bus",
    baselineScenario: `Solo Petrol Car (<1400 CC assumed, ${effectiveDistanceKm} km)`,
    alternativeScenario: `Intracity Public Bus (STUs average, ${effectiveDistanceKm} km)`,
    baselineFactorKgPerKm: baselineSingleRider,
    alternativeFactorKgPerKm: busFactor.factorKgCo2PerKm,
    baselineUnit: "kg CO2 / vehicle-km",
    alternativeUnit: "kg CO2 / pax-km",
    estimatedSavingsKgCo2: busSavings,
    unit: "kg CO2",
    explanation: `${effectiveDistanceKm} km × (${baselineSingleRider} kg CO2/vehicle-km − ${busFactor.factorKgCo2PerKm} kg CO2/pax-km) = ${busSavings} kg CO2`,
  });

  if (
    carpoolOccupants !== null &&
    Number.isInteger(carpoolOccupants) &&
    carpoolOccupants >= 2 &&
    carpoolOccupants <= 6
  ) {
    const carpoolPaxFactor = divideVehicleFactorByOccupants(
      baselineFactor,
      carpoolOccupants
    );
    const carpoolSavings = roundImpactKg(
      effectiveDistanceKm * (baselineSingleRider - carpoolPaxFactor)
    );
    scenarios.push({
      id: "carpool",
      label: `Carpool with ${carpoolOccupants} riders`,
      baselineScenario: `1 rider per car (${effectiveDistanceKm} km)`,
      alternativeScenario: `${carpoolOccupants} riders sharing 1 car (${effectiveDistanceKm} km)`,
      baselineFactorKgPerKm: baselineSingleRider,
      alternativeFactorKgPerKm: carpoolPaxFactor,
      baselineUnit: "kg CO2 / vehicle-km",
      alternativeUnit: "kg CO2 / pax-km",
      estimatedSavingsKgCo2: carpoolSavings,
      unit: "kg CO2",
      explanation: `${effectiveDistanceKm} km × (${baselineSingleRider} − ${baselineSingleRider}/${carpoolOccupants}) kg CO2/pax-km = ${carpoolSavings} kg CO2`,
    });
  } else {
    unavailableReasons.push(
      "Carpool estimate unavailable: provide carpool rider occupancy (2–6) rather than assuming occupancy."
    );
  }

  const tripAvoidanceSavings = roundImpactKg(
    effectiveDistanceKm * baselineFactor.factorKgCo2PerKm
  );
  scenarios.push({
    id: "trip_avoidance",
    label: "Consolidate or skip a separate motor trip",
    baselineScenario: `Separate car trip (${effectiveDistanceKm} km)`,
    alternativeScenario: "Combined with existing errands or avoided",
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
    separateFromAqiNotice: SEPARATE_DIMENSIONS_NOTICE,
    baselineMode,
    effectiveDistanceKm,
    isRoundTrip,
    baselineOccupants: 1,
    carpoolOccupants,
    scenarios,
    unavailableReasons,
    assumptions: [
      "Operational fuel-combustion (tank-to-wheel) CO2 comparison using WRI India 2015 emission factors; lifecycle fuel/vehicle manufacturing and measured fuel burn are excluded.",
      "Solo petrol hatchback (<1400 CC) baseline assumes 1 rider unless carpool occupancy is explicitly supplied.",
    ],
    factorReferences: references,
  };
}

interface TriStateCopySet {
  unavailable: string;
  eligible: string;
  unverified: string;
}

function selectTriStateText(
  isUnavailable: boolean,
  isEligible: boolean,
  copy: TriStateCopySet
): string {
  if (isUnavailable) return copy.unavailable;
  if (isEligible) return copy.eligible;
  return copy.unverified;
}

function resolveActiveTravelEligibilityReason(params: {
  hasFootpathBarrier: boolean;
  activeUnsuitableForAqi: boolean;
  severityTier: string;
  distanceOverWalkCycleLimit: boolean;
  airQualityState: string;
}): string {
  if (params.hasFootpathBarrier) {
    return "Skipped because confirmed practical constraints note heavy cargo/family errands or lacking safe footpaths.";
  }
  if (params.activeUnsuitableForAqi) {
    return `Outdoor air is ${params.severityTier.replace("_", " ")}; open-air exertion along roads is discouraged.`;
  }
  if (params.distanceOverWalkCycleLimit) {
    return "One-way corridor distance exceeds practical walking/cycling range.";
  }
  if (
    params.airQualityState === "MISSING_LOCATION" ||
    params.airQualityState === "UNAVAILABLE"
  ) {
    return "Live CPCB outdoor verification is unavailable; avoid assuming active travel is low-exposure.";
  }
  return "Outdoor AQI and local constraints allow short neighborhood walking or cycling.";
}

function resolveActiveTravelAction(
  activeEligible: boolean,
  isPersonalVehicleUser: boolean
): string {
  if (!activeEligible) {
    return "Keep heavy loads, missing footpaths, long corridors, or polluted days enclosed rather than forcing open-air travel.";
  }
  return isPersonalVehicleUser
    ? "Walk or cycle short neighborhood errands instead of taking short cold-start petrol trips."
    : "Walk or cycle short neighborhood errands along calm lanes instead of booking extra cab or motor rides.";
}

function resolveTripConsolidationAction(
  lifestyleCategory: string | null | undefined,
  isPersonalVehicleUser: boolean
): string {
  const staysHomeFocused =
    lifestyleCategory === "Remote worker" ||
    lifestyleCategory === "Homemaker" ||
    lifestyleCategory === "Retired";
  if (staysHomeFocused) {
    return isPersonalVehicleUser
      ? "Combine groceries, pharmacy stops, and household pickups into a single planned outing rather than separate personal car drives."
      : "Combine groceries, pharmacy stops, and household pickups into a single planned outing rather than separate cab or delivery trips.";
  }
  return isPersonalVehicleUser
    ? "Chain groceries and pickups onto an existing commute leg instead of launching extra cold-start drives."
    : "Chain groceries and pickups onto an existing commute leg instead of launching extra motorized cab or errand trips.";
}

function buildMobilityAlternatives(
  ctx: AssembledRoutineContext,
  routine: RoutineLifestyleInput | undefined,
  snapshot: P1RoutineSnapshotSummary,
  emissions: P1EmissionsImpactSummary
): P1MobilityAlternativeRecommendation[] {
  const mode = snapshot.primaryMode;
  const sust = ctx.profile.skippedSteps.includes("routine")
    ? undefined
    : ctx.profile.sustainability;
  const constraints = sust?.practicalConstraints ?? [];
  const willing = sust?.willingAlternatives ?? [];
  const hasFootpathBarrier =
    constraints.includes("No safe footpath or cycle lane") ||
    constraints.includes("Carrying groceries or family passengers");
  const customNoteSnippet = routine?.routineCustomNotes
    ? ` · Your routine note: "${routine.routineCustomNotes.slice(0, 120)}"`
    : "";
  const transitScenario = emissions.scenarios.find(
    (s) => s.id === "public_transit"
  );
  const carpoolScenario = emissions.scenarios.find((s) => s.id === "carpool");
  const isPersonalVehicleUser =
    mode === "Private Car / Cab" ||
    mode === "Two-Wheeler / Scooter" ||
    snapshot.vehicleOwnership === "Own personal car" ||
    snapshot.vehicleOwnership === "Own two-wheeler" ||
    snapshot.vehicleOwnership === "Own car and two-wheeler" ||
    snapshot.mobilityModes.includes("Private Car / Cab") ||
    snapshot.mobilityModes.includes("Two-Wheeler / Scooter");
  const isRegularCorridorTraveler =
    snapshot.lifestyleCategory === "Office worker" ||
    snapshot.lifestyleCategory === "Hybrid worker" ||
    snapshot.lifestyleCategory === "Student" ||
    routine?.workModality === "Office" ||
    routine?.workModality === "Hybrid";

  const alternatives: P1MobilityAlternativeRecommendation[] = [];

  // 1. Public Transport — only eligible when transit access is Available or user already uses Metro/Bus
  const transitConfirmed =
    (isPersonalVehicleUser || isRegularCorridorTraveler) &&
    (routine?.publicTransitAccess === "Available" ||
      willing.includes("Public Transport (Metro / Bus)") ||
      mode === "Metro / Rail" ||
      mode === "Public Bus / Transit");
  const transitUnavailable = routine?.publicTransitAccess === "Unavailable";
  alternatives.push({
    id: "p1-alt-public-transport",
    alternativeId: "public_transport",
    label: "Public Transport (Metro / Intracity Bus)",
    eligibility:
      transitConfirmed && !transitUnavailable
        ? "eligible"
        : "ineligible_or_unverified",
    eligibilityReason: selectTriStateText(transitUnavailable, transitConfirmed, {
      unavailable: "Public transit access was marked unavailable for this corridor.",
      eligible: "Confirmed public transit availability along your travel routine.",
      unverified: "Public transit availability has not been confirmed yet.",
    }),
    title: selectTriStateText(transitUnavailable, transitConfirmed, {
      unavailable: "Public transit not recommended right now (marked unavailable)",
      eligible: "Shift recurring motor trips onto Metro or public bus legs",
      unverified: "Confirm whether public transit serves your route",
    }),
    whatToDo: selectTriStateText(transitUnavailable, transitConfirmed, {
      unavailable:
        "Use trip consolidation or carpooling instead until reliable transit connections serve your corridor.",
      eligible:
        "Replace one or more weekly solo motor trips with your accessible Metro or city bus link.",
      unverified:
        "Check if bus or Metro stops connect your origin and regular destination before switching.",
    }),
    whyRelevant: `Lifestyle profile: ${
      snapshot.lifestyleCategory ?? "General routine"
    }${
      snapshot.regularDestinationLabel
        ? ` · Destination: ${snapshot.regularDestinationLabel}`
        : ""
    }.`,
    supportingInfo: transitScenario
      ? `Operational estimate: ~${transitScenario.estimatedSavingsKgCo2} kg CO2 potential savings per trip (${transitScenario.explanation}).`
      : "No fabricated distance/factor savings claimed when corridor inputs are incomplete.",
    nextStep: transitConfirmed
      ? "Pick 1–2 repeating days this week to test a bus or Metro leg."
      : "Update Public Transit Access in Routine setup if you want route-fit guidance.",
    assumptionsAndLimitations:
      "Does not generate live transit schedules, ETAs, or route pollution scores.",
  });

  // 2. Carpooling — requires compatible personal car corridor OR confirmed carpoolAccess === "Available"
  const carpoolEligible =
    routine?.carpoolAccess === "Available" ||
    mode === "Carpool" ||
    (routine?.carpoolAccess !== "Unavailable" &&
      mode === "Private Car / Cab" &&
      isRegularCorridorTraveler);
  alternatives.push({
    id: "p1-alt-carpool",
    alternativeId: "carpool",
    label: "Carpooling / Shared Ride",
    eligibility: carpoolEligible ? "eligible" : "ineligible_or_unverified",
    eligibilityReason: selectTriStateText(
      routine?.carpoolAccess === "Unavailable",
      carpoolEligible,
      {
        unavailable: "Carpool opportunity was marked unavailable.",
        eligible: "Compatible car corridor or confirmed carpool access.",
        unverified: "No compatible solo-car corridor or confirmed carpool option.",
      }
    ),
    title: carpoolEligible
      ? "Share recurring drives with 2+ riders on overlapping schedules"
      : "Carpooling omitted or needs a compatible shared-drive corridor",
    whatToDo: carpoolEligible
      ? "Coordinate shared rides with coworkers, classmates, or neighborhood contacts on common travel days."
      : "Focus on trip chaining or local alternatives rather than unverified carpool assumptions.",
    whyRelevant: `Current mode: ${mode ?? "Unspecified"}${
      routine?.departureWindow ? ` · ${routine.departureWindow}` : ""
    }.`,
    supportingInfo: carpoolScenario
      ? `Operational estimate: ~${carpoolScenario.estimatedSavingsKgCo2} kg CO2 potential savings at ${emissions.carpoolOccupants} riders.`
      : "Occupancy is never guessed; add 2–6 riders in your routine to calculate per-passenger carpool savings.",
    nextStep: carpoolEligible
      ? "Confirm rider count (2–6) and align one shared departure day."
      : "Only enable Carpool Access in Routine setup if a real shared-ride match exists.",
    assumptionsAndLimitations:
      "Car-sharing comparisons apply Petrol Hatchback (<1400 CC) baseline assumptions unless specified.",
  });

  // 3. Electric Vehicle — must consider ownership AND charging access
  const evEligible =
    mode === "Electric Vehicle" ||
    snapshot.vehicleOwnership === "Own electric vehicle" ||
    (isPersonalVehicleUser && routine?.evChargingAccess === "Available");
  alternatives.push({
    id: "p1-alt-ev",
    alternativeId: "electric_vehicle",
    label: "Electric Vehicle Usage",
    eligibility: evEligible ? "eligible" : "ineligible_or_unverified",
    eligibilityReason: selectTriStateText(
      routine?.evChargingAccess === "Unavailable",
      evEligible,
      {
        unavailable:
          "EV charging access is unavailable, so EV transitions are not practical right now.",
        eligible:
          "EV ownership or confirmed charging access supports zero-tailpipe trips.",
        unverified: "No confirmed EV ownership or reliable charging access.",
      }
    ),
    title: evEligible
      ? "Prioritize electric trips where reliable charging is confirmed"
      : "EV transition skipped until charging access and vehicle fit are confirmed",
    whatToDo: evEligible
      ? "Assign high-frequency short and medium trips to an electric vehicle charged during off-peak hours."
      : "Do not assume EV feasibility without dependable home or workplace charging.",
    whyRelevant: `Vehicle ownership: ${
      snapshot.vehicleOwnership ?? "Not specified"
    } · Charging: ${routine?.evChargingAccess ?? "Not confirmed"}.`,
    supportingInfo:
      "Electric drivetrains eliminate local tailpipe exhaust along streets, while grid & battery manufacturing lifecycle impacts vary.",
    nextStep: evEligible
      ? "Pair zero-tailpipe EV trips with errand batching to lower total kilometers driven."
      : "Confirm home/work charging availability before prioritizing an EV switch.",
    assumptionsAndLimitations:
      "EV grid-electricity emission factors vary regionally and are not approximated with synthetic tailpipe figures.",
  });

  // 4. Walking / Cycling — only eligible when AQI isn't high-burden AND distance is short/unspecified & compatible
  const distanceOverWalkCycleLimit =
    emissions.effectiveDistanceKm !== null &&
    emissions.effectiveDistanceKm > 20;
  const activeUnsuitableForAqi = HIGH_BURDEN_TIERS.has(ctx.severityTier);
  const activeEligible =
    !activeUnsuitableForAqi &&
    !distanceOverWalkCycleLimit &&
    !hasFootpathBarrier &&
    ctx.airQualityState !== "UNAVAILABLE" &&
    ctx.airQualityState !== "MISSING_LOCATION";

  alternatives.push({
    id: "p1-alt-active-travel",
    alternativeId: "active_travel",
    label: "Walking & Cycling",
    eligibility: activeEligible ? "eligible" : "ineligible_or_unverified",
    eligibilityReason: resolveActiveTravelEligibilityReason({
      hasFootpathBarrier,
      activeUnsuitableForAqi,
      severityTier: ctx.severityTier,
      distanceOverWalkCycleLimit,
      airQualityState: ctx.airQualityState,
    }),
    title: activeEligible
      ? "Replace short motor hops with walking or cycling on calm lanes"
      : "Skip active open-air travel substitutions under current constraints or AQI limits",
    whatToDo: resolveActiveTravelAction(activeEligible, isPersonalVehicleUser),
    whyRelevant: `Current outdoor tier: ${ctx.severityTier.replace("_", " ")}${
      routine?.oneWayDistanceKm ? ` · Trip distance: ${routine.oneWayDistanceKm} km` : ""
    }${customNoteSnippet}.`,
    supportingInfo:
      "Walking and cycling produce zero tailpipe fuel combustion, though personal breathing exposure still depends on local AQI.",
    nextStep: activeEligible
      ? "Pick calm side streets away from heavy buses and trucks for short errands."
      : "Wait for better outdoor AQI or keep longer trips on enclosed transit.",
    assumptionsAndLimitations:
      "Zero operational fuel combustion excludes equipment manufacturing; roadside exposure is separate from carbon savings.",
  });

  // 5. Trip Consolidation & Reduced Unnecessary Journeys
  const consolidationEligible = Boolean(
    isPersonalVehicleUser ||
      snapshot.lifestyleCategory === "Remote worker" ||
      snapshot.lifestyleCategory === "Homemaker" ||
      snapshot.lifestyleCategory === "Retired" ||
      snapshot.lifestyleCategory === "Hybrid worker" ||
      snapshot.outdoorActivities.includes("Regular Errands")
  );
  alternatives.push({
    id: "p1-alt-trip-consolidation",
    alternativeId: "trip_consolidation",
    label: "Trip Consolidation & Avoiding Extra Journeys",
    eligibility: consolidationEligible
      ? "eligible"
      : "ineligible_or_unverified",
    eligibilityReason: consolidationEligible
      ? "Matches confirmed errands, remote/hybrid flexibility, or motor vehicle trips."
      : "No motorized or errand consolidation context confirmed yet.",
    title: "Bundle multiple errands into one combined loop",
    whatToDo: resolveTripConsolidationAction(
      snapshot.lifestyleCategory,
      isPersonalVehicleUser
    ),
    whyRelevant: `Adapted for ${
      snapshot.lifestyleCategory ?? "your daily schedule"
    } (${mode ?? "flexible travel"}).`,
    supportingInfo:
      emissions.scenarios.find((s) => s.id === "trip_avoidance")?.explanation ??
      "Eliminating one separate solo motor trip avoids 100% of that leg's operational fuel combustion.",
    nextStep:
      "List tomorrow's errands tonight and group stops sitting on one neighborhood loop.",
    assumptionsAndLimitations:
      "Estimates compare avoiding a single trip cleanly without assuming delivery courier emissions.",
  });

  return alternatives;
}

/**
 * Pure deterministic P1 Low-Emission Daily Routines engine.
 * Keeps outdoor AQI context and operational CO2 emissions strictly separate,
 * distinguishes current/home/destination locations, and never fabricates inputs.
 */
export function buildP1LowEmissionGuidance(
  ctx: AssembledRoutineContext
): P1LowEmissionGuidanceResponse {
  const routine = ctx.profile.skippedSteps.includes("routine")
    ? undefined
    : ctx.profile.routine;

  const snapshot = buildSnapshot(ctx, routine);
  const outdoorContext = buildOutdoorContext(ctx);
  const emissionsImpact = buildEmissionsImpact(ctx, routine);
  const outdoorActivityGuidance = buildOutdoorActivityGuidance(
    ctx,
    snapshot,
    outdoorContext,
    routine
  );
  const mobilityAlternatives = buildMobilityAlternatives(
    ctx,
    routine,
    snapshot,
    emissionsImpact
  );

  return {
    engineVersion: "p1-low-emission-v1",
    snapshot,
    outdoorContext,
    outdoorActivityGuidance,
    mobilityAlternatives,
    emissionsImpact,
  };
}
