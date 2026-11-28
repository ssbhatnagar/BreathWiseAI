import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type {
  AirQualitySeverityTier,
  RecommendationCautionTag,
  RecommendationItem,
} from "@/shared/types/routine";

const BASE_SEVERITY_WEIGHT: Record<AirQualitySeverityTier, number> = {
  SEVERE: 100,
  VERY_POOR: 85,
  POOR: 70,
  UNAVAILABLE: 65,
  MODERATE: 50,
  SATISFACTORY: 30,
  GOOD: 15,
};

const OPEN_AIR_MODES = new Set([
  "Walking",
  "Cycling",
  "Two-Wheeler / Scooter",
]);

function isHighBurdenTier(tier: AirQualitySeverityTier): boolean {
  return tier === "POOR" || tier === "VERY_POOR" || tier === "SEVERE";
}

function buildAqiEvidenceLabel(ctx: AssembledRoutineContext): string {
  if (!ctx.locationContext.hasLocation) {
    return "No active location selected yet.";
  }
  if (!ctx.airQuality || ctx.airQualityState === "UNAVAILABLE") {
    return ctx.airQuality?.reason ?? "Live CPCB AQI is currently unavailable.";
  }
  if (ctx.airQuality.aqiStatus === "SEVERE_THRESHOLD_EXCEEDED") {
    const pollutants = ctx.airQuality.severeThresholdPollutants?.join(", ");
    return pollutants
      ? `CPCB open-ended Severe threshold exceeded (${pollutants}).`
      : "CPCB open-ended Severe threshold exceeded.";
  }
  const stationName = ctx.airQuality.station?.name ?? "Nearest CPCB station";
  const pollutantPart = ctx.airQuality.dominantPollutant
    ? ` · Dominant: ${ctx.airQuality.dominantPollutant}`
    : "";
  return `${stationName} · AQI ${ctx.airQuality.aqi} (${ctx.severityTier.replace("_", " ")})${pollutantPart}`;
}

function defaultCautionTag(ctx: AssembledRoutineContext): RecommendationCautionTag | undefined {
  if (ctx.airQualityState === "STALE") {
    return "stale_reading";
  }
  if (ctx.airQualityState === "UNAVAILABLE" || ctx.airQualityState === "MISSING_LOCATION") {
    return "aqi_unavailable";
  }
  return undefined;
}

function scorePriority(
  tier: AirQualitySeverityTier,
  domainBonus: number,
  confirmedBonus: number
): number {
  return BASE_SEVERITY_WEIGHT[tier] + domainBonus + confirmedBonus;
}

function addBaselineAqiRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[],
  rationale: string,
  cautionTag?: RecommendationCautionTag
): void {
  const { severityTier, airQualityState } = ctx;

  if (severityTier === "SEVERE") {
    out.push({
      id: "aqi-severe-morning",
      ruleId: "aqi-severity-severe",
      category: "aqi_safety",
      targetSlot: "morning",
      severity: "critical",
      priorityScore: scorePriority(severityTier, 25, 10),
      title: "Pause non-essential outdoor exposure today",
      guidance:
        "Outdoor air quality is in the Severe tier. Keep non-essential trips, outdoor workouts, and prolonged exterior time paused until CPCB conditions improve.",
      rationale,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "aqi:baseline-exposure",
    });
    return;
  }

  if (severityTier === "VERY_POOR" || severityTier === "POOR") {
    out.push({
      id: "aqi-poor-morning",
      ruleId: `aqi-severity-${severityTier.toLowerCase()}`,
      category: "aqi_safety",
      targetSlot: "morning",
      severity: "high",
      priorityScore: scorePriority(severityTier, 15, 5),
      title: "Limit sustained outdoor exertion",
      guidance:
        severityTier === "VERY_POOR"
          ? "Avoid strenuous outdoor activity and keep unavoidable trips brief while air quality remains Very Poor."
          : "Shorten prolonged outdoor tasks and favor indoor spaces for sustained physical activity.",
      rationale,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "aqi:baseline-exposure",
    });
    return;
  }

  if (severityTier === "MODERATE") {
    const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);
    out.push({
      id: "aqi-moderate-morning",
      ruleId: "aqi-severity-moderate",
      category: "aqi_safety",
      targetSlot: "morning",
      severity: hasSensitivity ? "moderate" : "info",
      priorityScore: scorePriority(severityTier, hasSensitivity ? 18 : 5, 5),
      title: hasSensitivity
        ? "Pace outdoor activity cautiously"
        : "Routine outdoor tasks tolerable with awareness",
      guidance: hasSensitivity
        ? "Moderate particulate levels can bother sensitive airways. Keep outdoor exertion paced and watch for physical discomfort."
        : "Routine short trips are generally manageable; consider lighter pacing during heavy outdoor exertion.",
      rationale,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "aqi:baseline-exposure",
    });
    return;
  }

  if (severityTier === "SATISFACTORY" || severityTier === "GOOD") {
    out.push({
      id: "aqi-favorable-morning",
      ruleId: `aqi-severity-${severityTier.toLowerCase()}`,
      category: "aqi_safety",
      targetSlot: "morning",
      severity: "info",
      priorityScore: scorePriority(severityTier, 5, 5),
      title:
        severityTier === "GOOD"
          ? "Conditions support regular outdoor plans"
          : "Acceptable outdoor air for daily plans",
      guidance:
        severityTier === "GOOD"
          ? "Live CPCB readings indicate minimal outdoor air burden for standard routines."
          : "Regular outdoor routines are supported; monitor for discomfort if household sensitivities apply.",
      rationale,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "aqi:baseline-exposure",
    });
    return;
  }

  out.push({
    id: "aqi-unavailable-morning",
    ruleId:
      airQualityState === "MISSING_LOCATION"
        ? "aqi-missing-location"
        : "aqi-telemetry-unavailable",
    category: "aqi_safety",
    targetSlot: "morning",
    severity: "moderate",
    priorityScore: scorePriority("UNAVAILABLE", 10, 0),
    title:
      airQualityState === "MISSING_LOCATION"
        ? "Set location to load live CPCB guidance"
        : "Check local conditions before prolonged outdoor plans",
    guidance:
      airQualityState === "MISSING_LOCATION"
        ? "Without an active GPS or GeoNames city location, outdoor air quality cannot be verified. Do not assume outdoor air is clean."
        : "Verified live AQI is currently unavailable. Avoid assuming air is safe for intense outdoor exertion until CPCB telemetry updates.",
    rationale,
    cautionTag: "aqi_unavailable",
    dedupeKey: "aqi:baseline-exposure",
  });
}

function addFreshnessRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[],
  rationale: string
): void {
  if (ctx.airQualityState === "STALE") {
    out.push({
      id: "telemetry-stale-refresh",
      ruleId: "freshness-stale-caution",
      category: "telemetry_status",
      severity: "high",
      priorityScore: scorePriority(ctx.severityTier, 18, 10),
      title: "Refresh outdoor reading before heading out",
      guidance:
        "The latest station observation is between 2 and 3 hours old. Refresh CPCB telemetry before making time-sensitive outdoor decisions.",
      rationale,
      cautionTag: "stale_reading",
      dedupeKey: "telemetry:stale-reading",
    });
  } else if (ctx.airQualityState === "UNAVAILABLE") {
    out.push({
      id: "telemetry-unavailable-notice",
      ruleId: "freshness-unavailable-caution",
      category: "telemetry_status",
      severity: "moderate",
      priorityScore: scorePriority("UNAVAILABLE", 12, 5),
      title: "Live station telemetry unavailable",
      guidance:
        "Station data is either older than 3 hours, missing required CPCB metadata, or outside the 25 km lookup radius.",
      rationale,
      cautionTag: "aqi_unavailable",
      dedupeKey: "telemetry:unavailable-reading",
    });
  }
}

function addCommuteRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[],
  rationale: string,
  cautionTag?: RecommendationCautionTag
): void {
  const routine = ctx.profile.routine;
  if (!routine) {
    return;
  }

  if (routine.workModality === "Remote / Home") {
    out.push({
      id: "commute-remote-baseline",
      ruleId: "commute-remote-baseline",
      category: "commute",
      targetSlot: "commute",
      severity: "info",
      priorityScore: scorePriority("GOOD", 10, 10),
      title: "Remote schedule avoids daily commute exposure",
      guidance:
        "Confirmed Remote / Home modality keeps work-commute roadside exposure minimal today.",
      rationale: `Confirmed work modality: Remote / Home · ${rationale}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "commute:modality",
    });
    return;
  }

  const mode = routine.commuteMode;
  if (mode) {
    const isOpenAir = OPEN_AIR_MODES.has(mode);
    if (isOpenAir && isHighBurdenTier(ctx.severityTier)) {
      out.push({
        id: "commute-open-air-high",
        ruleId: "commute-open-air-high-aqi",
        category: "commute",
        targetSlot: "commute",
        severity: ctx.severityTier === "SEVERE" ? "critical" : "high",
        priorityScore: scorePriority(ctx.severityTier, 20, 10),
        title: `Protect against open-air exposure during ${mode}`,
        guidance:
          "Switch to enclosed transit when feasible, or keep unavoidable open-air trips as brief as possible and avoid lingering along heavy-traffic corridors.",
        rationale: `Confirmed commute mode: ${mode} · ${rationale}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "commute:mode-exposure",
      });
    } else if (isOpenAir && ctx.severityTier === "MODERATE") {
      out.push({
        id: "commute-open-air-moderate",
        ruleId: "commute-open-air-moderate-aqi",
        category: "commute",
        targetSlot: "commute",
        severity: "moderate",
        priorityScore: scorePriority(ctx.severityTier, 15, 10),
        title: `Moderate roadside exposure during ${mode}`,
        guidance:
          "Favor calmer back-streets over heavy-traffic arteries when convenient, and break up extended open-air travel when conditions look hazy.",
        rationale: `Confirmed commute mode: ${mode} · ${rationale}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "commute:mode-exposure",
      });
    } else if (!isOpenAir && isHighBurdenTier(ctx.severityTier)) {
      out.push({
        id: "commute-enclosed-high",
        ruleId: "commute-enclosed-high-aqi",
        category: "commute",
        targetSlot: "commute",
        severity: "moderate",
        priorityScore: scorePriority(ctx.severityTier, 12, 10),
        title: `Keep ${mode} cabin/wait exposure enclosed`,
        guidance:
          mode === "Private Car / Cab"
            ? "Prefer closed-cabin ventilation with interior air recirculation along congested corridors."
            : "Minimize prolonged open curbside waiting between transit connections.",
        rationale: `Confirmed commute mode: ${mode} · ${rationale}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "commute:mode-exposure",
      });
    } else if (ctx.severityTier === "UNAVAILABLE") {
      out.push({
        id: "commute-unavailable-check",
        ruleId: "commute-unavailable-caution",
        category: "commute",
        targetSlot: "commute",
        severity: "info",
        priorityScore: scorePriority("UNAVAILABLE", 10, 10),
        title: `Verify local conditions before ${mode}`,
        guidance: isOpenAir
          ? "Check current CPCB status before an extended open-air trip, and limit roadside dwell time if haze is visible."
          : "Re-check live local station readings when available before planning extended outdoor stops.",
        rationale: `Confirmed commute mode: ${mode} · ${rationale}`,
        cautionTag: "aqi_unavailable",
        dedupeKey: "commute:mode-exposure",
      });
    }
  }

  // Condition-grounded flexibility notice only; never assumes safer clock times
  if (
    routine.departureWindow === "Flexible / Post 10:00 AM" &&
    isHighBurdenTier(ctx.severityTier)
  ) {
    out.push({
      id: "commute-flexible-recheck",
      ruleId: "commute-flexible-live-recheck",
      category: "commute",
      targetSlot: "daytime",
      severity: "info",
      priorityScore: scorePriority(ctx.severityTier, 8, 10),
      title: "Use flexible timing to re-check live CPCB telemetry",
      guidance:
        "Because your departure schedule is flexible, refresh live CPCB station readings right before leaving rather than relying on a fixed hour.",
      rationale: `Confirmed flexible schedule · ${rationale}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "commute:live-recheck",
    });
  }
}

function addOutdoorActivityRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[],
  rationale: string,
  cautionTag?: RecommendationCautionTag
): void {
  const habit = ctx.profile.routine?.outdoorHabit;
  if (!habit) {
    return;
  }

  const hasSensitivity = Object.values(ctx.sensitiveGroupFlags).some(Boolean);

  if (habit === "Morning / Evening Exercise") {
    if (
      isHighBurdenTier(ctx.severityTier) ||
      (ctx.severityTier === "MODERATE" && hasSensitivity)
    ) {
      out.push({
        id: "outdoor-exercise-shift",
        ruleId: "outdoor-exercise-indoor-shift",
        category: "outdoor_activity",
        targetSlot: "evening",
        severity: ctx.severityTier === "SEVERE" ? "critical" : "high",
        priorityScore: scorePriority(ctx.severityTier, 18, 10),
        title: "Move vigorous exercise indoors today",
        guidance:
          "Higher breathing rates increase particulate intake during heavy exercise. Swap outdoor workouts for gentle indoor mobility or stretching until live CPCB air improves.",
        rationale: `Confirmed habit: Morning / Evening Exercise · ${rationale}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "outdoor:exercise",
      });
    } else if (
      ctx.severityTier === "GOOD" ||
      ctx.severityTier === "SATISFACTORY"
    ) {
      out.push({
        id: "outdoor-exercise-supported",
        ruleId: "outdoor-exercise-supported",
        category: "outdoor_activity",
        targetSlot: "evening",
        severity: "info",
        priorityScore: scorePriority(ctx.severityTier, 8, 10),
        title: "Outdoor exercise supported by current AQI",
        guidance:
          "Current CPCB telemetry supports regular outdoor walks or workouts; hydrate well and ease off if any airway discomfort develops.",
        rationale: `Confirmed habit: Morning / Evening Exercise · ${rationale}`,
        ...(cautionTag ? { cautionTag } : {}),
        dedupeKey: "outdoor:exercise",
      });
    }
    return;
  }

  if (habit === "Errands on Foot" && isHighBurdenTier(ctx.severityTier)) {
    out.push({
      id: "outdoor-errands-consolidate",
      ruleId: "outdoor-errands-consolidate",
      category: "outdoor_activity",
      targetSlot: "daytime",
      severity: "moderate",
      priorityScore: scorePriority(ctx.severityTier, 14, 10),
      title: "Consolidate walking errands into brief trips",
      guidance:
        "Combine essential errands into a single short outing and avoid lingering alongside heavy roadside traffic.",
      rationale: `Confirmed habit: Errands on Foot · ${rationale}`,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "outdoor:errands",
    });
    return;
  }
}

function addHouseholdRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[],
  rationale: string
): void {
  const { hasChildren, hasSeniors, hasAsthma, hasCardiacOrAllergies } =
    ctx.sensitiveGroupFlags;
  const anyFlag =
    hasChildren || hasSeniors || hasAsthma || hasCardiacOrAllergies;

  if (!anyFlag) {
    return;
  }

  const shouldHighlight =
    ctx.severityTier === "MODERATE" ||
    isHighBurdenTier(ctx.severityTier) ||
    ctx.severityTier === "UNAVAILABLE";

  if (!shouldHighlight) {
    return;
  }

  if (hasAsthma || hasCardiacOrAllergies) {
    const groups: string[] = [];
    if (hasAsthma) groups.push("sensitive airways");
    if (hasCardiacOrAllergies) groups.push("cardiac/allergy sensitivities");

    out.push({
      id: "household-sensitivity-precaution",
      ruleId: "household-confirmed-sensitivity",
      category: "household_precaution",
      severity: isHighBurdenTier(ctx.severityTier) ? "high" : "moderate",
      priorityScore: scorePriority(ctx.severityTier, 22, 10),
      title: "Extra outdoor precaution for confirmed household sensitivities",
      guidance:
        "Because your household profile notes sensitivity, prioritize shorter outdoor exposure and keep your clinician-provided personal care plan handy. Seek qualified medical care if symptoms occur.",
      rationale: `Confirmed household context (${groups.join(", ")}) · ${rationale}`,
      cautionTag: "non_medical_notice",
      dedupeKey: "household:sensitivity",
    });
  }

  if (hasChildren || hasSeniors) {
    const cohorts: string[] = [];
    if (hasChildren) cohorts.push("children");
    if (hasSeniors) cohorts.push("seniors");

    out.push({
      id: "household-cohort-precaution",
      ruleId: "household-confirmed-cohorts",
      category: "household_precaution",
      targetSlot: "evening",
      severity: isHighBurdenTier(ctx.severityTier) ? "high" : "moderate",
      priorityScore: scorePriority(ctx.severityTier, 19, 10),
      title: `Prioritize low-exertion indoor time for ${cohorts.join(" & ")}`,
      guidance: isHighBurdenTier(ctx.severityTier)
        ? "Favor indoor play and gentle indoor movement while outdoor CPCB levels remain elevated."
        : "Keep outdoor time calm and pause early if anyone shows fatigue or irritation.",
      rationale: `Confirmed household members (${cohorts.join(", ")}) · ${rationale}`,
      cautionTag: "non_medical_notice",
      dedupeKey: "household:cohort",
    });
  }
}

function addPollutantContextRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[],
  rationale: string,
  cautionTag?: RecommendationCautionTag
): void {
  const dominant = ctx.airQuality?.dominantPollutant;
  if (
    !dominant ||
    ctx.airQualityState === "UNAVAILABLE" ||
    ctx.airQualityState === "MISSING_LOCATION"
  ) {
    return;
  }

  if (dominant === "PM2.5" || dominant === "PM10") {
    out.push({
      id: `pollutant-${dominant.toLowerCase()}`,
      ruleId: "pollutant-particulate-context",
      category: "pollutant_context",
      severity: isHighBurdenTier(ctx.severityTier) ? "moderate" : "info",
      priorityScore: scorePriority(ctx.severityTier, 10, 5),
      title:
        dominant === "PM2.5"
          ? "Fine particulate (PM2.5) is the primary station driver"
          : "Coarse dust particulate (PM10) is the primary station driver",
      guidance:
        dominant === "PM2.5"
          ? "Minimize prolonged stays near high-traffic exhaust zones where fine particles accumulate."
          : "Avoid dusty roadside shoulders, unpaved sweeping areas, and active construction corridors.",
      rationale,
      ...(cautionTag ? { cautionTag } : {}),
      dedupeKey: "pollutant:dominant",
    });
    return;
  }

  out.push({
    id: `pollutant-${dominant.toLowerCase()}`,
    ruleId: "pollutant-gas-context",
    category: "pollutant_context",
    severity: isHighBurdenTier(ctx.severityTier) ? "moderate" : "info",
    priorityScore: scorePriority(ctx.severityTier, 8, 5),
    title: `${dominant} is the dominant measured CPCB pollutant`,
    guidance: `Station telemetry identifies ${dominant} as the highest sub-index driver; keep prolonged roadside exertion limited when levels rise.`,
    rationale,
    ...(cautionTag ? { cautionTag } : {}),
    dedupeKey: "pollutant:dominant",
  });
}

function addProfileCompletenessRules(
  ctx: AssembledRoutineContext,
  out: RecommendationItem[]
): void {
  const { missingDomains, skippedSteps } = ctx.profileCompleteness;

  if (missingDomains.length > 0) {
    out.push({
      id: "profile-incomplete-nudge",
      ruleId: "profile-missing-domains",
      category: "profile_setup",
      severity: "info",
      priorityScore: 42,
      title: "Personalize your daily plan with missing details",
      guidance: `Add ${missingDomains.join(", ")} preferences to tailor commute, household, and activity guidance without altering measured AQI.`,
      rationale: `Missing domains: ${missingDomains.join(", ")}. Default onboarding previews are never treated as confirmed facts.`,
      dedupeKey: "profile:completeness",
    });
  } else if (skippedSteps.length > 0) {
    out.push({
      id: "profile-skipped-notice",
      ruleId: "profile-skipped-acknowledgment",
      category: "profile_setup",
      severity: "info",
      priorityScore: 35,
      title: "General guidance shown for skipped steps",
      guidance:
        "You skipped optional profile steps, so recommendations avoid assuming household or commute specifics.",
      rationale: `Skipped steps: ${skippedSteps.join(", ")}.`,
      dedupeKey: "profile:skipped",
    });
  }
}

/**
 * Pure deterministic P1-C rule engine converting assembled AQI and confirmed profile context
 * into grounded, non-medical, non-fabricated recommendations.
 */
export function evaluateRoutineRecommendations(
  ctx: AssembledRoutineContext
): RecommendationItem[] {
  const items: RecommendationItem[] = [];
  const rationale = buildAqiEvidenceLabel(ctx);
  const cautionTag = defaultCautionTag(ctx);

  addBaselineAqiRules(ctx, items, rationale, cautionTag);
  addFreshnessRules(ctx, items, rationale);
  addCommuteRules(ctx, items, rationale, cautionTag);
  addOutdoorActivityRules(ctx, items, rationale, cautionTag);
  addHouseholdRules(ctx, items, rationale);
  addPollutantContextRules(ctx, items, rationale, cautionTag);
  addProfileCompletenessRules(ctx, items);

  return items;
}
