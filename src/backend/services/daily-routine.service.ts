import {
  assembleRoutineContext,
  type AssembleRoutineContextOptions,
  type AssembledRoutineContext,
} from "@/backend/services/routine-context.service";
import { buildIndoorGuidance } from "@/backend/services/indoor-guidance.service";
import { buildP1LowEmissionGuidance } from "@/backend/services/p1-routine.service";
import { evaluateRoutineRecommendations } from "@/backend/services/routine-rules.service";
import { buildSustainabilityGuidance } from "@/backend/services/sustainability.service";
import { buildUnifiedActionPlan } from "@/backend/services/unified-plan.service";
import type {
  DailyPlanSlot,
  DailyPlanSlotId,
  DailyRoutinePlanResponse,
  RecommendationCategory,
  RecommendationItem,
  RecommendationSeverity,
} from "@/shared/types/routine";

const SLOT_DEFINITIONS: ReadonlyArray<{
  slotId: DailyPlanSlotId;
  label: string;
  emptyStateNote: string;
}> = [
  {
    slotId: "morning",
    label: "Morning & Preparation",
    emptyStateNote: "No morning-specific adjustment needed right now.",
  },
  {
    slotId: "commute",
    label: "Commute & Transit",
    emptyStateNote:
      "No commute-specific action needed until commute or location context is provided.",
  },
  {
    slotId: "daytime",
    label: "Daytime & Errands",
    emptyStateNote: "No additional daytime adjustment triggered.",
  },
  {
    slotId: "evening",
    label: "Evening & Outdoor Habits",
    emptyStateNote: "No evening activity adjustment triggered.",
  },
];

const SEVERITY_RANK: Record<RecommendationSeverity, number> = {
  critical: 4,
  high: 3,
  moderate: 2,
  info: 1,
};

const CATEGORY_RANK: Record<RecommendationCategory, number> = {
  aqi_safety: 1,
  telemetry_status: 2,
  commute: 3,
  household_precaution: 4,
  outdoor_activity: 5,
  pollutant_context: 6,
  profile_setup: 7,
};

const NON_MEDICAL_DISCLAIMER =
  "Practical exposure guidance grounded in CPCB outdoor telemetry and your confirmed preferences—not medical advice or clinical diagnosis.";

const MAX_SUPPORTING_PER_SLOT = 2;
const MAX_CONTEXTUAL_CARDS = 5;

function compareRecommendations(
  a: RecommendationItem,
  b: RecommendationItem
): number {
  if (a.priorityScore !== b.priorityScore) {
    return b.priorityScore - a.priorityScore;
  }
  const severityDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  if (severityDiff !== 0) {
    return severityDiff;
  }
  const categoryDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
  if (categoryDiff !== 0) {
    return categoryDiff;
  }
  return a.id.localeCompare(b.id);
}

export function deduplicateAndSortRecommendations(
  items: RecommendationItem[]
): RecommendationItem[] {
  const bestByKey = new Map<string, RecommendationItem>();
  for (const item of items) {
    const existing = bestByKey.get(item.dedupeKey);
    if (!existing || compareRecommendations(item, existing) < 0) {
      bestByKey.set(item.dedupeKey, item);
    }
  }
  return Array.from(bestByKey.values()).sort(compareRecommendations);
}

function buildSummaryHeadline(ctx: AssembledRoutineContext): string {
  const place =
    ctx.locationContext.city ??
    ctx.airQuality?.station?.city ??
    "your selected location";

  if (ctx.airQualityState === "MISSING_LOCATION") {
    return "Select an Indian city or GPS location to ground your daily air-quality action plan.";
  }
  if (ctx.severityTier === "SEVERE") {
    return `Severe air-quality precautions active for ${place}.`;
  }
  if (ctx.airQualityState === "UNAVAILABLE") {
    return `Live CPCB AQI is currently unavailable for ${place}; cautious guidance is active.`;
  }
  const stalePrefix =
    ctx.airQualityState === "STALE" ? "Stale reading (>2h) · " : "";
  return `${stalePrefix}Daily air-quality plan for ${place} (${ctx.severityTier.replace("_", " ")} tier).`;
}

/**
 * Builds the pure deterministic P1-C routine response from an already assembled routine context.
 */
export function buildDailyRoutinePlanFromContext(
  context: AssembledRoutineContext,
  options?: Pick<AssembleRoutineContextOptions, "now">
): DailyRoutinePlanResponse {
  const generatedAtIso = (options?.now ? options.now() : new Date()).toISOString();

  const candidates = evaluateRoutineRecommendations(context);
  const ranked = deduplicateAndSortRecommendations(candidates);
  const usedIds = new Set<string>();

  const slots: DailyPlanSlot[] = SLOT_DEFINITIONS.map((def) => {
    const matching = ranked.filter(
      (item) => item.targetSlot === def.slotId && !usedIds.has(item.id)
    );
    const primaryAction = matching[0] ?? null;
    if (primaryAction) {
      usedIds.add(primaryAction.id);
    }
    const supportingActions = matching.slice(1, 1 + MAX_SUPPORTING_PER_SLOT);
    for (const sup of supportingActions) {
      usedIds.add(sup.id);
    }

    return {
      slotId: def.slotId,
      label: def.label,
      primaryAction,
      supportingActions,
      emptyStateNote: primaryAction ? null : def.emptyStateNote,
    };
  });

  const contextualRecommendations = ranked
    .filter((item) => !usedIds.has(item.id))
    .slice(0, MAX_CONTEXTUAL_CARDS);

  const p1Guidance = buildP1LowEmissionGuidance(context);
  const indoorGuidance = buildIndoorGuidance(context);
  const sustainabilityGuidance = buildSustainabilityGuidance(context);
  const unifiedPlan = buildUnifiedActionPlan({
    context,
    p1Guidance,
    indoorGuidance,
    sustainabilityGuidance,
    slots,
    contextualRecommendations,
  });

  return {
    engineVersion: "p1c-deterministic-v1",
    generatedAtIso,
    locationContext: context.locationContext,
    airQuality: context.airQuality,
    airQualityState: context.airQualityState,
    severityTier: context.severityTier,
    dominantPollutant: context.airQuality?.dominantPollutant ?? null,
    profileCompleteness: context.profileCompleteness,
    dailyPlan: {
      summaryHeadline: buildSummaryHeadline(context),
      nonMedicalDisclaimer: NON_MEDICAL_DISCLAIMER,
      slots,
    },
    contextualRecommendations,
    unifiedPlan,
    p1Guidance,
    indoorGuidance,
    sustainabilityGuidance,
  };
}

/**
 * Orchestrates P1-C context assembly, deterministic rule evaluation, deduplication,
 * 4-slot daily action plan generation, and capped contextual recommendation output.
 */
export async function buildDailyRoutinePlan(
  rawInput: unknown,
  options?: AssembleRoutineContextOptions
): Promise<DailyRoutinePlanResponse> {
  const context = await assembleRoutineContext(rawInput, options);
  return buildDailyRoutinePlanFromContext(context, options);
}
