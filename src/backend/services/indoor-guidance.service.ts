import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type {
  AirQualitySeverityTier,
  DailyIndoorGuidanceResponse,
  HomeContextStatus,
  IndoorGuidanceCategory,
  IndoorGuidanceRecommendation,
  RecommendationCautionTag,
  RecommendationSeverity,
  RoutineHomeInput,
} from "@/shared/types/routine";

export const INDOOR_MEASUREMENT_NOTICE =
  "Outdoor telemetry only—no indoor air quality sensors or indoor measurements are active.";

const MAX_INDOOR_RECOMMENDATIONS = 6;

const SEVERITY_RANK: Record<RecommendationSeverity, number> = {
  critical: 4,
  high: 3,
  moderate: 2,
  info: 1,
};

const CATEGORY_RANK: Record<IndoorGuidanceCategory, number> = {
  general_precaution: 1,
  ventilation: 2,
  purifier: 3,
  emission_source: 4,
};

function isHighBurdenTier(tier: AirQualitySeverityTier): boolean {
  return tier === "POOR" || tier === "VERY_POOR" || tier === "SEVERE";
}

function buildOutdoorBasisLabel(ctx: AssembledRoutineContext): string {
  if (!ctx.locationContext.hasLocation || !ctx.airQuality) {
    return "No verified outdoor location or station telemetry active.";
  }
  if (ctx.airQualityState === "UNAVAILABLE") {
    return ctx.airQuality.reason ?? "Live CPCB outdoor AQI is currently unavailable.";
  }
  if (ctx.airQuality.aqiStatus === "SEVERE_THRESHOLD_EXCEEDED") {
    return "CPCB Severe threshold exceeded at nearby station.";
  }
  const stationName = ctx.airQuality.station?.name ?? "Nearest CPCB station";
  return `${stationName} · Outdoor AQI ${ctx.airQuality.aqi} (${ctx.severityTier.replace("_", " ")})`;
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

function getConfirmedHomeFields(home: RoutineHomeInput | undefined): string[] {
  if (!home) {
    return [];
  }
  const fields: string[] = [];
  if (home.homeType !== undefined) fields.push("homeType");
  if (home.ventilationPreference !== undefined) fields.push("ventilationPreference");
  if (home.purifierStatus !== undefined || home.hasAirPurifier !== undefined) {
    fields.push("purifierStatus");
  }
  if (home.indoorEmissions !== undefined) fields.push("indoorEmissions");
  if (home.roomsCount !== undefined) fields.push("roomsCount");
  if (home.crossVentilationSupport !== undefined) {
    fields.push("crossVentilationSupport");
  }
  if (home.kitchenExhaustStatus !== undefined) fields.push("kitchenExhaustStatus");
  if (home.cleaningHabit !== undefined) fields.push("cleaningHabit");
  if (home.indoorPlantsPresent !== undefined) fields.push("indoorPlantsPresent");
  if (home.homeCustomNotes !== undefined) fields.push("homeCustomNotes");
  return fields;
}

function resolveHomeContextStatus(
  home: RoutineHomeInput | undefined,
  skippedSteps: readonly string[],
  confirmedFields: readonly string[]
): HomeContextStatus {
  if (skippedSteps.includes("home")) {
    return "skipped";
  }
  if (!home || confirmedFields.length === 0) {
    return "not_provided";
  }
  return confirmedFields.length >= 4 ? "confirmed" : "partial";
}

const HOME_TYPE_SUFFIX: Record<string, string> = {
  "Balcony / Open Terrace":
    " Check balcony or sliding-door gaps where outdoor drafts enter.",
  "Independent House":
    " Keep exterior perimeter doors and ground-level openings snug.",
  "Apartment / High-Rise":
    " Keep hallway and utility-shaft openings minimized during outdoor spikes.",
};

function resolveHighBurdenGeneralScore(severityTier: string): number {
  if (severityTier === "SEVERE") return 112;
  if (severityTier === "VERY_POOR") return 96;
  return 84;
}

function resolveVentilationOpenScore(
  severityTier: string,
  hasSensitivity: boolean
): number {
  if (severityTier === "SEVERE") return 108;
  return hasSensitivity ? 94 : 89;
}

function resolveLayoutVentilationSuffix(home: RoutineHomeInput | undefined): string {
  if (home?.hasBalconyOrTerrace) {
    return " Seal balcony and sliding-door seams cleanly.";
  }
  if (home?.crossVentilationSupport === "Cross-breeze windows") {
    return " Open opposite windows briefly when outdoor air allows cross-breeze flushing.";
  }
  return "";
}

function addGeneralPrecautionRules(
  ctx: AssembledRoutineContext,
  home: RoutineHomeInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: IndoorGuidanceRecommendation[]
): void {
  const { severityTier, airQualityState } = ctx;
  const homeTypeSuffix = home?.homeType ? (HOME_TYPE_SUFFIX[home.homeType] ?? "") : "";

  if (airQualityState === "MISSING_LOCATION" || airQualityState === "UNAVAILABLE") {
    out.push({
      id: "indoor-general-unavailable",
      ruleId: "indoor-general-aqi-unavailable",
      category: "general_precaution",
      severity: "moderate",
      priorityScore: 72,
      title: "Keep indoor spaces protected until live outdoor air status updates",
      guidance:
        "Without verified current outdoor readings, avoid leaving rooms wide open to exterior air and prefer damp-wiping settled dust rather than dry sweeping.",
      rationale: basis,
      cautionTag: "aqi_unavailable",
      dedupeKey: "indoor:general-precaution",
    });
    return;
  }

  if (airQualityState === "STALE") {
    out.push({
      id: "indoor-general-stale",
      ruleId: "indoor-general-aqi-stale",
      category: "general_precaution",
      severity: isHighBurdenTier(severityTier) ? "high" : "moderate",
      priorityScore: isHighBurdenTier(severityTier) ? 88 : 68,
      title: "Refresh outdoor reading before flushing indoor rooms",
      guidance: `Available outdoor telemetry is between 2 and 3 hours old.${homeTypeSuffix} Keep exterior openings cautious until an updated station reading confirms conditions.`,
      rationale: basis,
      cautionTag: "stale_reading",
      dedupeKey: "indoor:general-precaution",
    });
    return;
  }

  if (severityTier === "SEVERE" || isHighBurdenTier(severityTier)) {
    out.push({
      id: "indoor-general-high-burden",
      ruleId: `indoor-general-${severityTier.toLowerCase()}`,
      category: "general_precaution",
      severity: severityTier === "SEVERE" ? "critical" : "high",
      priorityScore: resolveHighBurdenGeneralScore(severityTier),
      title:
        severityTier === "SEVERE"
          ? "Seal exterior gaps against Severe outdoor air"
          : "Limit outdoor air intrusion indoors today",
      guidance: `Keep exterior windows and doors closed during elevated outdoor pollution and damp-mop surfaces instead of dry sweeping to keep settled dust down.${homeTypeSuffix}`,
      rationale: basis,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:general-precaution",
    });
    return;
  }

  if (severityTier === "MODERATE") {
    const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
    out.push({
      id: "indoor-general-moderate",
      ruleId: "indoor-general-moderate",
      category: "general_precaution",
      severity: hasSensitivity ? "moderate" : "info",
      priorityScore: hasSensitivity ? 68 : 54,
      title: "Maintain steady indoor dust hygiene at Moderate outdoor AQI",
      guidance: `Moderate outdoor particulate levels warrant wiping dust with a damp cloth and moderating window drafts.${homeTypeSuffix}`,
      rationale: basis,
      dedupeKey: "indoor:general-precaution",
    });
    return;
  }

  out.push({
    id: "indoor-general-favorable",
    ruleId: `indoor-general-${severityTier.toLowerCase()}`,
    category: "general_precaution",
    severity: "info",
    priorityScore: 44,
    title: "Support comfortable indoor habits with favorable outdoor air",
    guidance: `Current outdoor telemetry shows ${severityTier.toLowerCase()} air burden; standard indoor housekeeping and natural comfort habits remain appropriate.${homeTypeSuffix}`,
    rationale: basis,
    dedupeKey: "indoor:general-precaution",
  });
}

function addVentilationRules(
  ctx: AssembledRoutineContext,
  home: RoutineHomeInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: IndoorGuidanceRecommendation[]
): void {
  const pref = home?.ventilationPreference;
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
  const sensitivityNote = hasSensitivity
    ? " Keep rooms accommodating children, older adults, or respiratory sensitivities especially protected from outdoor particulate drafts."
    : "";
  const layoutSuffix = resolveLayoutVentilationSuffix(home);

  if (pref === "Windows usually open") {
    if (highBurden || ctx.airQualityState !== "FRESH") {
      out.push({
        id: "indoor-vent-open-caution",
        ruleId: "indoor-ventilation-pause-open",
        category: "ventilation",
        severity: ctx.severityTier === "SEVERE" ? "critical" : "high",
        priorityScore: resolveVentilationOpenScore(ctx.severityTier, hasSensitivity),
        title: "Pause open-window cross-ventilation while outdoor air is burdened",
        guidance:
          `You confirmed windows are usually open, which can bring elevated outdoor particulates inside right now. Keep exterior windows shut until live CPCB conditions ease.${sensitivityNote}${layoutSuffix}`,
        rationale: `Confirmed ventilation: Windows usually open${hasSensitivity ? " + household sensitivities" : ""} · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "indoor:ventilation",
      });
      return;
    }

    if (ctx.severityTier === "GOOD" || ctx.severityTier === "SATISFACTORY") {
      out.push({
        id: "indoor-vent-open-supported",
        ruleId: "indoor-ventilation-open-favorable",
        category: "ventilation",
        severity: "info",
        priorityScore: 52,
        title: "Short natural cross-ventilation fits current conditions",
        guidance:
          `Because outdoor CPCB conditions are favorable and your preference favors open windows, brief natural airflow can refresh indoor spaces; close windows if outdoor haze appears.${layoutSuffix}`,
        rationale: `Confirmed ventilation: Windows usually open · ${basis}`,
        dedupeKey: "indoor:ventilation",
      });
      return;
    }

    out.push({
      id: "indoor-vent-open-moderate",
      ruleId: "indoor-ventilation-moderate-open",
      category: "ventilation",
      severity: hasSensitivity ? "high" : "moderate",
      priorityScore: hasSensitivity ? 76 : 64,
      title: "Limit wide open-window periods during Moderate outdoor AQI",
      guidance:
        `Keep window openings brief and watch for hazy roadside gusts rather than leaving exterior windows wide open all day.${sensitivityNote}${layoutSuffix}`,
      rationale: `Confirmed ventilation: Windows usually open · ${basis}`,
      dedupeKey: "indoor:ventilation",
    });
    return;
  }

  if (pref === "Sealed during smog") {
    if (
      ctx.airQualityState === "FRESH" &&
      (ctx.severityTier === "GOOD" || ctx.severityTier === "SATISFACTORY")
    ) {
      out.push({
        id: "indoor-vent-sealed-air-out",
        ruleId: "indoor-ventilation-sealed-favorable",
        category: "ventilation",
        severity: "info",
        priorityScore: 50,
        title: "Outdoor conditions support a brief fresh-air refresh",
        guidance:
          "You typically keep rooms sealed during smog; while live outdoor readings remain favorable, briefly cracking windows can relieve indoor stuffiness.",
        rationale: `Confirmed ventilation: Sealed during smog · ${basis}`,
        dedupeKey: "indoor:ventilation",
      });
      return;
    }

    out.push({
      id: "indoor-vent-sealed-maintain",
      ruleId: "indoor-ventilation-sealed-hold",
      category: "ventilation",
      severity: highBurden ? "high" : "moderate",
      priorityScore: highBurden ? 82 : 60,
      title: "Maintain your sealed-room approach today",
      guidance:
        "Keep exterior openings sealed against outdoor smoke or haze, and rely on local kitchen or bath exhausts briefly when venting cooking steam.",
      rationale: `Confirmed ventilation: Sealed during smog · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:ventilation",
    });
    return;
  }

  // Unconfirmed ventilation preference: provide general high-burden or favorable guidance only when actionable
  if (highBurden) {
    out.push({
      id: "indoor-vent-general-close",
      ruleId: "indoor-ventilation-general-high",
      category: "ventilation",
      severity: ctx.severityTier === "SEVERE" ? "critical" : "high",
      priorityScore: 78,
      title: "Keep exterior windows closed during elevated outdoor AQI",
      guidance:
        "Avoid prolonged natural cross-ventilation while outdoor particulate levels stay elevated; wait for improved live readings before airing rooms.",
      rationale: basis,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:ventilation",
    });
  }
}

function addPurifierRules(
  ctx: AssembledRoutineContext,
  home: RoutineHomeInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: IndoorGuidanceRecommendation[]
): void {
  const status = home?.purifierStatus;
  const hasPurifierFlag = home?.hasAirPurifier;

  if (status === undefined && hasPurifierFlag === undefined) {
    return;
  }

  const isActive = status === "Yes, active" || hasPurifierFlag === true;
  if (isActive) {
    out.push({
      id: "indoor-purifier-active",
      ruleId: "indoor-purifier-confirmed-active",
      category: "purifier",
      severity: isHighBurdenTier(ctx.severityTier) ? "high" : "info",
      priorityScore: isHighBurdenTier(ctx.severityTier) ? 86 : 48,
      title: "Use your active purifier inside closed rooms",
      guidance:
        "Keep room doors and exterior windows closed so the active purifier treats recirculated indoor air rather than continuous outside drafts, leave intake vents unobstructed, and follow manufacturer guidance for pre-filter cleaning. A purifier supports indoor comfort but cannot replace source control or exterior sealing.",
      rationale: `Confirmed air purifier: Yes, active · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:purifier",
    });
    return;
  }

  const shouldOfferNoPurifierFallback =
    ctx.severityTier !== "GOOD" && ctx.severityTier !== "SATISFACTORY";
  if (!shouldOfferNoPurifierFallback) {
    return;
  }

  out.push({
    id: "indoor-purifier-unavailable-alts",
    ruleId: "indoor-purifier-not-active-alternatives",
    category: "purifier",
    severity: isHighBurdenTier(ctx.severityTier) ? "high" : "moderate",
    priorityScore: isHighBurdenTier(ctx.severityTier) ? 80 : 58,
    title: "Practical indoor dust steps without an air purifier",
    guidance:
      status === "Planning to buy"
        ? "While planning an air purifier, reduce indoor dust buildup by damp-mopping floors, keeping exterior drafts sealed, and venting kitchen smoke promptly."
        : "With no air purifier in use, prioritize damp mopping instead of dry dusting, keep outer gaps sealed during pollution spikes, and avoid indoor smoke sources.",
    rationale: `Confirmed purifier status: ${status ?? "No purifier"} · ${basis}`,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "indoor:purifier",
  });
}

function addEmissionSourceRules(
  ctx: AssembledRoutineContext,
  home: RoutineHomeInput | undefined,
  basis: string,
  cautionTag: RecommendationCautionTag | undefined,
  out: IndoorGuidanceRecommendation[]
): void {
  const emissions = home?.indoorEmissions;
  const highBurden = isHighBurdenTier(ctx.severityTier);
  const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
  const sensitivityBonus = hasSensitivity ? 5 : 0;

  if (home?.cleaningHabit === "Dry sweeping / broom") {
    out.push({
      id: "indoor-cleaning-wet-mop",
      ruleId: "indoor-cleaning-damp-wipe",
      category: "general_precaution",
      severity: highBurden || hasSensitivity ? "high" : "moderate",
      priorityScore: (highBurden ? 88 : 65) + sensitivityBonus,
      title: "Replace dry broom sweeping with damp mopping and wet cloths",
      guidance:
        "Dry sweeping lifts settled dust and fine particulates back into breathing zones. Use a damp mop or wet microfiber cloth while keeping windows closed against haze.",
      rationale: `Confirmed cleaning habit: Dry sweeping / broom · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:cleaning-habit",
    });
  }

  if (home?.kitchenExhaustStatus === "No exhaust") {
    out.push({
      id: "indoor-kitchen-separation",
      ruleId: "indoor-kitchen-no-exhaust",
      category: "emission_source",
      severity: highBurden ? "high" : "moderate",
      priorityScore: (highBurden ? 84 : 66) + sensitivityBonus,
      title: "Separate kitchen doors and limit high-smoke frying without an exhaust",
      guidance:
        "Without a kitchen exhaust or chimney, cooking steam and fine particulates spread across rooms. Keep lids on cookware and close bedroom doors while cooking.",
      rationale: `Confirmed layout: Kitchen has no mechanical exhaust · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:emission:kitchen-exhaust",
    });
  }

  if (home?.roomsCount !== undefined && (home.purifierStatus === "Yes, active" || home.hasAirPurifier)) {
    const scopeNote =
      home.roomsCount >= 3
        ? `Across a ${home.roomsCount}-room layout, keep one bedroom or main living space doors shut so your purifier concentrates clean air where family sleeps or rests.`
        : `Focus your purifier inside occupied closed rooms in your ${home.roomsCount}-room layout.`;
    out.push({
      id: "indoor-purifier-room-focus",
      ruleId: "indoor-purifier-room-layout",
      category: "purifier",
      severity: highBurden ? "moderate" : "info",
      priorityScore: highBurden ? 79 : 46,
      title: "Match purifier placement to occupied rooms and closed doors",
      guidance: `${scopeNote}${home.purifierUsageHabit === "Sleeping hours only" ? " Pre-run the bedroom unit 30 minutes before bedtime with doors closed." : ""}`,
      rationale: `Confirmed layout: ${home.roomsCount} rooms · ${basis}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "indoor:purifier-room-focus",
    });
  }

  if (home?.indoorPlantsPresent) {
    out.push({
      id: "indoor-plants-honest-note",
      ruleId: "indoor-plants-biophilic-care",
      category: "general_precaution",
      severity: "info",
      priorityScore: 40,
      title: "Care for indoor plants calmly—never rely on them for smoke or PM2.5 removal",
      guidance:
        "Indoor plants support visual calm and household humidity comfort, but ordinary potted plants do not materially remove indoor particulate pollution. Keep doors sealed or filtration running on polluted days.",
      rationale: `Confirmed home note: Indoor plants present · ${basis}`,
      dedupeKey: "indoor:plants-notice",
    });
  }

  if (ctx.profile.household?.hasPetsOrAllergens) {
    out.push({
      id: "indoor-pets-allergen-hygiene",
      ruleId: "indoor-pets-hygiene",
      category: "emission_source",
      severity: hasSensitivity ? "moderate" : "info",
      priorityScore: hasSensitivity ? 75 : 55,
      title: "Wash pet bedding and use damp wipes to curb indoor dander dust",
      guidance:
        "When homes stay sealed against outdoor haze, indoor pet dander and tracked-in dust accumulate faster. Damp-wipe entry paws and wash bedding regularly.",
      rationale: `Confirmed household context: Pets or indoor allergens · ${basis}`,
      dedupeKey: "indoor:emission:pets",
    });
  }

  if (home?.homeCustomNotes) {
    out.push({
      id: "indoor-custom-context-acknowledged",
      ruleId: "indoor-user-custom-note",
      category: "general_precaution",
      severity: highBurden ? "moderate" : "info",
      priorityScore: 77,
      title: "Indoor precautions adapted to your home and household note",
      guidance: `Keep source reduction, sealed gaps during spikes, and low-dust cleaning aligned with your noted context: "${home.homeCustomNotes.slice(0, 140)}".`,
      rationale: `Your home & household note · ${basis}`,
      dedupeKey: "indoor:custom-note",
    });
  }

  if (!emissions || emissions.length === 0) {
    return;
  }

  for (const source of emissions) {
    if (source === "Gas / Open Flame Cooking") {
      out.push({
        id: "indoor-emission-cooking",
        ruleId: "indoor-emission-gas-cooking",
        category: "emission_source",
        severity: highBurden ? "high" : "moderate",
        priorityScore: (highBurden ? 83 : 62) + sensitivityBonus,
        title: "Vent cooking emissions locally while keeping rooms separated",
        guidance:
          "Use an externally vented kitchen exhaust or chimney while gas cooking, keep connecting bedroom doors closed during frying or tempering, and wipe stove grease cleanly.",
        rationale: `Confirmed source: Gas / Open Flame Cooking · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "indoor:emission:cooking",
      });
    } else if (source === "Incense / Dhoop" || source === "Scented Candles") {
      out.push({
        id: "indoor-emission-incense",
        ruleId: "indoor-emission-incense-dhoop",
        category: "emission_source",
        severity: highBurden ? "high" : "moderate",
        priorityScore: (highBurden ? 85 : 64) + sensitivityBonus,
        title: "Pause or limit indoor incense, dhoop, and scented candle smoke",
        guidance:
          "Smoke and soot from incense, dhoop, or scented candles concentrate indoors when exterior windows stay closed against outdoor haze; favor smoke-free alternatives while pollution remains elevated.",
        rationale: `Confirmed source: ${source} · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "indoor:emission:incense",
      });
    } else if (source === "Nearby Traffic / Smoke") {
      out.push({
        id: "indoor-emission-traffic",
        ruleId: "indoor-emission-nearby-traffic",
        category: "emission_source",
        severity: highBurden ? "high" : "moderate",
        priorityScore: (highBurden ? 87 : 66) + sensitivityBonus,
        title: "Buffer rooms against nearby road traffic and outdoor smoke",
        guidance:
          "Keep road-facing windows and doorway gaps sealed tightly, and spend prolonged seated or sleeping time in interior rooms furthest from heavy traffic plumes.",
        rationale: `Confirmed source: Nearby Traffic / Smoke · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "indoor:emission:traffic",
      });
    } else if (
      source === "Indoor Tobacco Smoking" ||
      source === "Solid Fuel / Space Heating"
    ) {
      out.push({
        id: `indoor-emission-${source === "Indoor Tobacco Smoking" ? "smoking" : "heating"}`,
        ruleId:
          source === "Indoor Tobacco Smoking"
            ? "indoor-emission-tobacco-smoke"
            : "indoor-emission-solid-fuel",
        category: "emission_source",
        severity: "high",
        priorityScore: 95 + sensitivityBonus,
        title: `Keep combustion smoke (${source}) strictly out of occupied rooms`,
        guidance:
          source === "Indoor Tobacco Smoking"
            ? "Eliminate indoor tobacco smoke completely—secondhand smoke lingers in closed rooms and cannot be fully cleared by brief window cracking or houseplants."
            : "Avoid unvented coal, wood, or biomass heating indoors; transition to enclosed electric or safe vented warmth so combustion particulates do not accumulate inside.",
        rationale: `Confirmed source: ${source} · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: `indoor:emission:${source === "Indoor Tobacco Smoking" ? "smoking" : "solid-fuel"}`,
      });
    } else if (
      source === "Mosquito Coils / Liquidators" ||
      source === "Chemical Cleaners / Sprays"
    ) {
      out.push({
        id: `indoor-emission-${source.startsWith("Mosquito") ? "coils" : "chemicals"}`,
        ruleId:
          source.startsWith("Mosquito")
            ? "indoor-emission-mosquito-coils"
            : "indoor-emission-chemical-sprays",
        category: "emission_source",
        severity: hasSensitivity || highBurden ? "high" : "moderate",
        priorityScore: 81 + sensitivityBonus,
        title: source.startsWith("Mosquito")
          ? "Swap burning mosquito coils for mesh screens or nets indoors"
          : "Avoid aerosol sprays and harsh fumes in sealed rooms",
        guidance: source.startsWith("Mosquito")
          ? "Burning mosquito coils releases continuous indoor smoke overnight. Use fitted window mesh or bed nets instead, especially when bedrooms stay closed."
          : "Switch from spray aerosols and strong chemical fragrances to unscented damp cleaning while outdoor haze limits full room airing.",
        rationale: `Confirmed source: ${source} · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: `indoor:emission:${source.startsWith("Mosquito") ? "coils" : "chemicals"}`,
      });
    } else if (source === "Renovation / Paint / Construction Dust") {
      out.push({
        id: "indoor-emission-renovation",
        ruleId: "indoor-emission-renovation-dust",
        category: "emission_source",
        severity: "high",
        priorityScore: 90 + sensitivityBonus,
        title: "Isolate renovation dust and schedule painting when rooms can air out",
        guidance:
          "Seal off active sanding or dust zones with wet door barriers, wipe surfaces damp rather than dry dusting, and keep sensitive family members in separate closed rooms.",
        rationale: `Confirmed source: ${source} · ${basis}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "indoor:emission:renovation",
      });
    }
  }
}

function compareIndoorRecommendations(
  a: IndoorGuidanceRecommendation,
  b: IndoorGuidanceRecommendation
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

function buildIndoorSummaryHeadline(
  ctx: AssembledRoutineContext,
  status: HomeContextStatus
): string {
  const place =
    ctx.locationContext.city ?? ctx.airQuality?.station?.city ?? "your area";
  if (status === "skipped" || status === "not_provided") {
    return `General indoor precautions grounded in ${place} outdoor telemetry.`;
  }
  if (isHighBurdenTier(ctx.severityTier)) {
    return `Indoor protection priorities tailored to your home profile and ${place} pollution levels.`;
  }
  return `Balanced indoor airflow and source guidance grounded in ${place} outdoor telemetry.`;
}

export function deduplicateAndRankIndoorRecommendations(
  candidates: IndoorGuidanceRecommendation[]
): IndoorGuidanceRecommendation[] {
  const deduped = new Map<string, IndoorGuidanceRecommendation>();
  for (const item of candidates) {
    const existing = deduped.get(item.dedupeKey);
    if (!existing || compareIndoorRecommendations(item, existing) < 0) {
      deduped.set(item.dedupeKey, item);
    }
  }

  return Array.from(deduped.values())
    .sort(compareIndoorRecommendations)
    .slice(0, MAX_INDOOR_RECOMMENDATIONS);
}

/**
 * Pure deterministic P2 indoor guidance engine producing balanced, non-measured
 * indoor environment precautions from verified outdoor telemetry and confirmed Home preferences.
 */
export function buildIndoorGuidance(
  ctx: AssembledRoutineContext
): DailyIndoorGuidanceResponse {
  const home = ctx.profile.skippedSteps.includes("home")
    ? undefined
    : ctx.profile.home;
  const confirmedHomeFields = getConfirmedHomeFields(home);
  const homeContextStatus = resolveHomeContextStatus(
    home,
    ctx.profile.skippedSteps,
    confirmedHomeFields
  );

  const basis = buildOutdoorBasisLabel(ctx);
  const cautionTag = resolveCautionTag(ctx);
  const candidates: IndoorGuidanceRecommendation[] = [];

  addGeneralPrecautionRules(ctx, home, basis, cautionTag, candidates);
  addVentilationRules(ctx, home, basis, cautionTag, candidates);
  addPurifierRules(ctx, home, basis, cautionTag, candidates);
  addEmissionSourceRules(ctx, home, basis, cautionTag, candidates);

  const recommendations = deduplicateAndRankIndoorRecommendations(candidates);

  return {
    engineVersion: "p2-deterministic-v1",
    summaryHeadline: buildIndoorSummaryHeadline(ctx, homeContextStatus),
    measurementNotice: INDOOR_MEASUREMENT_NOTICE,
    homeContextStatus,
    confirmedHomeFields,
    recommendations,
  };
}
