import type { AssembledRoutineContext } from "@/backend/services/routine-context.service";
import type {
  DailyIndoorGuidanceResponse,
  DailyPlanSlot,
  DailySustainabilityGuidanceResponse,
  P1LowEmissionGuidanceResponse,
  RecommendationItem,
  UnifiedActionItem,
  UnifiedActionPlanResponse,
  UnifiedImprovementOpportunity,
  UnifiedRecognizedCustomNote,
} from "@/shared/types/routine";

function resolveMappedSustainabilityKey(rec: {
  category: string;
  dedupeKey: string;
}): string {
  if (rec.category === "public_transport") return "mobility:public_transport";
  if (rec.category === "carpool") return "mobility:carpool";
  return `sust:${rec.dedupeKey}`;
}

function buildEnvironmentalContextSummary(
  context: AssembledRoutineContext,
  place: string,
  aqiTier: string
): string {
  if (context.airQualityState === "MISSING_LOCATION") {
    return "Location unverified: confirm a GPS point or Indian city to load nearby CPCB monitoring readings.";
  }
  if (context.airQualityState === "UNAVAILABLE" || !context.airQuality) {
    return `Live CPCB station telemetry unavailable for ${place}; safety-first precautions stay active.`;
  }
  const stalePrefix = context.airQualityState === "STALE" ? "Stale (>2h) · " : "";
  const stationName = context.airQuality.station?.name ?? "Nearby CPCB station";
  const distKm = context.airQuality.station?.distanceKm ?? "?";
  const aqiText =
    context.airQuality.aqi !== null
      ? `AQI ${context.airQuality.aqi}`
      : aqiTier.replace("_", " ");
  const polSuffix = context.airQuality.dominantPollutant
    ? ` driven by ${context.airQuality.dominantPollutant}`
    : "";
  return `${stalePrefix}${stationName} (${distKm} km away) reported ${aqiText} (${aqiTier.replace("_", " ")})${polSuffix}.`;
}

/**
 * Synthesizes verified Foundation telemetry alongside confirmed P1, P2, P3 preferences
 * and all custom free-text notes into a single conflict-free, prioritized action plan.
 */
export function buildUnifiedActionPlan(params: {
  context: AssembledRoutineContext;
  p1Guidance: P1LowEmissionGuidanceResponse;
  indoorGuidance?: DailyIndoorGuidanceResponse;
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse;
  slots: DailyPlanSlot[];
  contextualRecommendations: RecommendationItem[];
}): UnifiedActionPlanResponse {
  const { context, p1Guidance, indoorGuidance, sustainabilityGuidance, slots } =
    params;

  const routine = context.profile.skippedSteps.includes("routine")
    ? undefined
    : context.profile.routine;
  const home = context.profile.skippedSteps.includes("home")
    ? undefined
    : context.profile.home;
  const household = context.profile.skippedSteps.includes("household")
    ? undefined
    : context.profile.household;
  const sust = context.profile.skippedSteps.includes("routine")
    ? undefined
    : context.profile.sustainability;

  const recognizedCustomNotes: UnifiedRecognizedCustomNote[] = [];
  if (routine?.routineCustomNotes) {
    recognizedCustomNotes.push({
      domain: "routine",
      label: "Daily routine note",
      excerpt: routine.routineCustomNotes,
    });
  }
  if (home?.homeCustomNotes) {
    recognizedCustomNotes.push({
      domain: "indoor",
      label: "Home & household note",
      excerpt: home.homeCustomNotes,
    });
  }
  if (sust?.sustainabilityCustomNotes) {
    recognizedCustomNotes.push({
      domain: "sustainability",
      label: "Sustainability habits & goals note",
      excerpt: sust.sustainabilityCustomNotes,
    });
  }

  const place =
    context.locationContext.city ??
    context.airQuality?.station?.city ??
    "your selected location";
  const aqiTier = context.severityTier;
  const isHighBurden =
    aqiTier === "POOR" || aqiTier === "VERY_POOR" || aqiTier === "SEVERE";

  const environmentalContextSummary = buildEnvironmentalContextSummary(
    context,
    place,
    aqiTier
  );

  const profileBits: string[] = [];
  if (p1Guidance.snapshot.lifestyleCategory) {
    profileBits.push(p1Guidance.snapshot.lifestyleCategory);
  }
  if (p1Guidance.snapshot.primaryMode) {
    profileBits.push(`travels primarily by ${p1Guidance.snapshot.primaryMode}`);
  }
  if (home?.homeType) {
    profileBits.push(`lives in ${home.homeType}`);
  }
  if (Object.values(context.sensitiveGroupFlags).some(Boolean)) {
    profileBits.push("with sensitive household members");
  }
  if (sust?.sustainabilityGoals?.length) {
    profileBits.push(`aiming to ${sust.sustainabilityGoals[0].toLowerCase()}`);
  }

  const situationOverview =
    profileBits.length > 0
      ? `Personalized environmental action plan for ${place}: ${profileBits.join(
          ", "
        )}. Recommendations prioritize immediate air-quality protection first, followed by practical low-emission and home habits suited to your constraints.`
      : `Environmental action plan for ${place}. Confirm more routine, home, and sustainability preferences to tailor specific lifestyle steps without guesswork.`;

  const conflictResolutionsApplied: string[] = [];
  if (isHighBurden) {
    conflictResolutionsApplied.push(
      "Elevated outdoor AQI suppressed passive window-opening and open-air walking/cycling swaps so exposure safety overrides general eco tips."
    );
  }
  if (
    sust?.practicalConstraints?.includes("No safe footpath or cycle lane") ||
    sust?.practicalConstraints?.includes("Carrying groceries or family passengers")
  ) {
    conflictResolutionsApplied.push(
      "Confirmed travel constraints prioritized enclosed transit, carpools, and errand batching over unfeasible walking or cycling swaps."
    );
  }

  const opportunities: UnifiedImprovementOpportunity[] = [];
  const actions: UnifiedActionItem[] = [];
  const seenKeys = new Set<string>();

  const pushAction = (item: UnifiedActionItem, dedupeKey: string) => {
    if (seenKeys.has(dedupeKey)) {
      return;
    }
    seenKeys.add(dedupeKey);
    actions.push(item);
  };

  // High-leverage Indoor urgent checks (P2)
  const indoorItems = indoorGuidance?.recommendations ?? [];
  const urgentIndoor = indoorItems.find(
    (rec) => rec.severity === "critical" || rec.severity === "high"
  );
  if (urgentIndoor) {
    opportunities.push({
      id: "opp-indoor-priority",
      pillar: "indoor",
      headline: urgentIndoor.title,
      rationale: urgentIndoor.rationale,
      feasibility:
        home?.homeCustomNotes
          ? `Tailored around your home setup & note ("${home.homeCustomNotes.slice(0, 80)}").`
          : "Immediate zero-equipment or existing-home adjustment.",
    });
  }

  // High-leverage Routine & Mobility opportunity (P1)
  const eligibleMobility = p1Guidance.mobilityAlternatives.find(
    (alt) => alt.eligibility === "eligible"
  );
  if (eligibleMobility) {
    opportunities.push({
      id: "opp-routine-mobility",
      pillar: "routine",
      headline: eligibleMobility.title,
      rationale: eligibleMobility.whyRelevant,
      feasibility: eligibleMobility.eligibilityReason,
    });
  }

  // High-leverage Sustainability habit/constraint opportunity (P3)
  const topSust = sustainabilityGuidance?.recommendations[0];
  if (topSust) {
    opportunities.push({
      id: "opp-sustainability-priority",
      pillar: "sustainability",
      headline: topSust.title,
      rationale: topSust.rationale,
      feasibility:
        sust?.practicalConstraints?.length
          ? `Respects confirmed constraint: ${sust.practicalConstraints[0]}.`
          : "Matches confirmed daily lifestyle & community context.",
    });
  }

  // Merge P1 outdoor & mobility actions cleanly
  for (const act of p1Guidance.outdoorActivityGuidance) {
    pushAction(
      {
        id: `unified-${act.id}`,
        pillar: "routine",
        priority: isHighBurden ? "urgent" : "recommended",
        title: act.title,
        action: act.whatToDo,
        whyRelevant: act.whyRelevant,
        supportingEvidence: {
          sourceTag: "both",
          detail: act.supportingInfo,
        },
        nextStep: act.nextStep,
        limitations: act.assumptionsAndLimitations,
      },
      `p1:${act.id}`
    );
  }

  for (const alt of p1Guidance.mobilityAlternatives.filter(
    (item) => item.eligibility === "eligible"
  )) {
    pushAction(
      {
        id: `unified-${alt.id}`,
        pillar: "routine",
        priority: "recommended",
        title: alt.title,
        action: alt.whatToDo,
        whyRelevant: alt.whyRelevant,
        supportingEvidence: {
          sourceTag: "both",
          detail: alt.supportingInfo,
        },
        nextStep: alt.nextStep,
        limitations: alt.assumptionsAndLimitations,
      },
      `mobility:${alt.alternativeId}`
    );
  }

  // Merge P2 indoor actions cleanly (excluding duplicate air-quality caution if identical)
  for (const rec of indoorItems.slice(0, 4)) {
    const key =
      rec.category === "ventilation"
        ? "indoor:ventilation"
        : `indoor:${rec.dedupeKey}`;
    pushAction(
      {
        id: `unified-${rec.id}`,
        pillar: "indoor",
        priority:
          rec.severity === "critical" || rec.severity === "high"
            ? "urgent"
            : "recommended",
        title: rec.title,
        action: rec.guidance,
        whyRelevant: rec.rationale,
        supportingEvidence: {
          sourceTag: "both",
          detail:
            indoorGuidance?.measurementNotice ??
            "Outdoor monitoring only; indoor levels are not directly measured.",
        },
        nextStep: "Apply this check in your main living or sleeping rooms today.",
        limitations:
          "Outdoor monitor readings do not directly measure room-level indoor concentrations.",
      },
      key
    );
  }

  // Merge P3 sustainability actions cleanly without contradicting outdoor/mobility safety
  for (const rec of (sustainabilityGuidance?.recommendations ?? []).slice(0, 4)) {
    const mappedKey = resolveMappedSustainabilityKey(rec);
    const priority =
      rec.severity === "high" || Boolean(sust?.sustainabilityGoals?.length)
        ? "recommended"
        : "optional";
    pushAction(
      {
        id: `unified-${rec.id}`,
        pillar: "sustainability",
        priority,
        title: rec.title,
        action: rec.guidance,
        whyRelevant: rec.rationale,
        supportingEvidence: {
          sourceTag: "user_profile",
          detail:
            sustainabilityGuidance?.estimateDisclaimer ??
            "Grounded in confirmed preferences and operational emission references.",
        },
        nextStep: "Mark this step Planned or Done to track your focus today.",
        limitations:
          "Operational comparisons never substitute for personal exposure protection on polluted days.",
      },
      mappedKey
    );
  }

  // Include primary P1 slot safety actions if not yet represented
  for (const slot of slots) {
    if (
      slot.primaryAction &&
      slot.primaryAction.category === "aqi_safety" &&
      actions.length < 10
    ) {
      pushAction(
        {
          id: `unified-slot-${slot.slotId}`,
          pillar: "routine",
          priority:
            slot.primaryAction.severity === "critical" ||
            slot.primaryAction.severity === "high"
              ? "urgent"
              : "recommended",
          title: slot.primaryAction.title,
          action: slot.primaryAction.guidance,
          whyRelevant: slot.primaryAction.rationale,
          supportingEvidence: {
            sourceTag: "verified_environment",
            detail: environmentalContextSummary,
          },
          nextStep: "Check station freshness before starting outdoor schedules.",
          limitations:
            "General exposure guidance only—not clinical or medical advice.",
        },
        `slot:${slot.slotId}:aqi_safety`
      );
    }
  }

  // Prioritize urgent first, then recommended, then optional
  const priorityOrder = { urgent: 0, recommended: 1, optional: 2 } as const;
  const prioritizedActions = [...actions].sort(
    (a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]
  );

  const missingInformationNotices: string[] = [];
  if (!context.locationContext.hasLocation) {
    missingInformationNotices.push(
      "Location: Set GPS or an Indian city so outdoor exposure advice uses live monitoring rather than general defaults."
    );
  }
  if (!household || context.profile.skippedSteps.includes("household")) {
    missingInformationNotices.push(
      "Household: Family age groups or respiratory sensitivities remain unconfirmed, so sensitivity alerts use general assumptions."
    );
  }
  if (!home || context.profile.skippedSteps.includes("home")) {
    missingInformationNotices.push(
      "Home Environment: Home ventilation, purifier, and indoor smoke triggers were not confirmed; general room sealing applies."
    );
  }
  if (!routine || context.profile.skippedSteps.includes("routine")) {
    missingInformationNotices.push(
      "Routine & Sustainability: Daily travel modes, outdoor activities, and sustainability constraints were not confirmed."
    );
  }
  if (
    p1Guidance.emissionsImpact.status === "missing_distance" ||
    p1Guidance.emissionsImpact.unavailableReasons.some((r) =>
      /occupancy/i.test(r)
    )
  ) {
    missingInformationNotices.push(
      "Trip Distance / Occupancy: Optional distance or carpool rider count was not supplied, so uncertain savings figures were intentionally omitted."
    );
  }

  return {
    engineVersion: "unified-mvp-v1",
    situationOverview,
    environmentalContextSummary,
    improvementOpportunities: opportunities.slice(0, 4),
    prioritizedActions: prioritizedActions.slice(0, 9),
    recognizedCustomNotes,
    missingInformationNotices,
    conflictResolutionsApplied,
  };
}
