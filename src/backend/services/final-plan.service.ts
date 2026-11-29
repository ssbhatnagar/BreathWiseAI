import {
  requestGeminiStructuredGuidance,
  type GeminiProviderResult,
} from "@/backend/providers/gemini.provider";
import { buildDailyRoutinePlanFromContext } from "@/backend/services/daily-routine.service";
import {
  buildGeminiGroundingContext,
  violatesSafetyGuardrails,
} from "@/backend/services/gemini-routine.service";
import {
  assembleRoutineContext,
  type AssembleRoutineContextOptions,
  type AssembledRoutineContext,
} from "@/backend/services/routine-context.service";
import type {
  AiFallbackReason,
  DailyPlanSlotId,
  DailyRoutinePlanResponse,
  OptimizedFinalPlanAction,
  OptimizedFinalPlanResponse,
  OptimizedFinalPlanSlot,
  PillarKey,
  SelectedPillarRecommendationInput,
} from "@/shared/types/routine";
import { validateOptimizedFinalPlanRequest } from "@/shared/validators/routine.validator";

export interface BuildOptimizedFinalPlanOptions
  extends AssembleRoutineContextOptions {
  envSource?: Record<string, string | undefined>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  geminiProviderFn?: (params: {
    systemInstruction: string;
    userPrompt: string;
    responseJsonSchema?: Record<string, unknown>;
    maxOutputTokens?: number;
    envSource?: Record<string, string | undefined>;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }) => Promise<GeminiProviderResult>;
}

const VALID_SLOT_IDS: readonly DailyPlanSlotId[] = [
  "morning",
  "commute",
  "daytime",
  "evening",
];

export const GEMINI_FINAL_PLAN_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: [
    "headline",
    "executiveSummary",
    "environmentVsEmissionsNotice",
    "prioritizedActions",
    "dailySchedule",
  ],
  properties: {
    headline: { type: "string" },
    executiveSummary: { type: "string" },
    environmentVsEmissionsNotice: { type: "string" },
    conflictNotes: {
      type: "array",
      items: { type: "string" },
    },
    prioritizedActions: {
      type: "array",
      items: {
        type: "object",
        required: [
          "id",
          "pillar",
          "priority",
          "title",
          "action",
          "whyItFitsYou",
          "nextStep",
          "evidenceNote",
        ],
        properties: {
          id: { type: "string" },
          pillar: { type: "string", enum: ["p1", "p2", "p3"] },
          sourceRecommendationId: { type: "string" },
          priority: { type: "string", enum: ["high", "recommended", "optional"] },
          title: { type: "string" },
          action: { type: "string" },
          whyItFitsYou: { type: "string" },
          nextStep: { type: "string" },
          evidenceNote: { type: "string" },
          timingOrFrequency: { type: "string" },
          memberNames: { type: "array", items: { type: "string" } },
          limitationOrCondition: { type: "string" },
        },
      },
    },
    dailySchedule: {
      type: "array",
      items: {
        type: "object",
        required: [
          "slotId",
          "timeWindow",
          "label",
          "focus",
          "actions",
          "pillarOrigins",
        ],
        properties: {
          slotId: { type: "string", enum: [...VALID_SLOT_IDS] },
          timeWindow: { type: "string" },
          label: { type: "string" },
          focus: { type: "string" },
          actions: { type: "array", items: { type: "string" } },
          pillarOrigins: {
            type: "array",
            items: { type: "string", enum: ["p1", "p2", "p3"] },
          },
        },
      },
    },
  },
};

const FINAL_PLAN_SYSTEM_INSTRUCTION = [
  "You are BreatheWise AI creating ONE concise, practical final environmental action report from ONLY the user's selected recommendations.",
  "CRITICAL RULES:",
  "1. Combine only selected items under selectedRecommendations (p1, p2, p3). NEVER invent actions for any pillar whose array is empty.",
  "2. NEVER silently discard any user-selected action! Every item in selectedRecommendations must either appear cleanly in prioritizedActions (referencing its exact sourceRecommendationId) OR be explicitly explained in conflictNotes with a safer alternative.",
  "3. Keep action descriptions crisp, practical, and easy to read — include timingOrFrequency, memberNames (when relevant), and limitationOrCondition where helpful.",
  "4. Respect household member roles, constraints, and userEditNotes.",
  "5. Preserve clear distinction between outdoor air-quality exposure (CPCB telemetry) and operational emissions.",
  "6. Never fabricate AQI values, routes, ETAs, measured indoor AQI, medical diagnoses/prescriptions, or coordinates.",
  "Output strictly valid JSON matching the schema.",
].join(" ");

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveFallbackActionPriority(
  pillar: PillarKey,
  severityTier: string,
  index: number
): "high" | "recommended" | "optional" {
  if (pillar === "p1" || severityTier === "SEVERE") {
    return index < 3 ? "high" : "recommended";
  }
  return index < 4 ? "recommended" : "optional";
}

function buildDeterministicFinalPlanFallback(params: {
  context: AssembledRoutineContext;
  basePlan: DailyRoutinePlanResponse;
  selectedP1: SelectedPillarRecommendationInput[];
  selectedP2: SelectedPillarRecommendationInput[];
  selectedP3: SelectedPillarRecommendationInput[];
  includedPillars: PillarKey[];
  model: string | null;
  fallbackReason: AiFallbackReason | null;
}): OptimizedFinalPlanResponse {
  const {
    context,
    basePlan,
    selectedP1,
    selectedP2,
    selectedP3,
    includedPillars,
    model,
    fallbackReason,
  } = params;

  const combined: SelectedPillarRecommendationInput[] = [
    ...selectedP1,
    ...selectedP2,
    ...selectedP3,
  ];

  const seenTitles = new Set<string>();
  const prioritizedActions: OptimizedFinalPlanAction[] = [];
  for (const [idx, item] of combined.entries()) {
    const key = item.title.trim().toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    prioritizedActions.push({
      id: `final-${item.pillar}-${idx + 1}`,
      pillar: item.pillar,
      sourceRecommendationId: item.id,
      priority: resolveFallbackActionPriority(
        item.pillar,
        context.severityTier,
        idx
      ),
      title: item.title,
      action: item.recommendation,
      whyItFitsYou: item.whyItMatches,
      nextStep: item.nextStep,
      evidenceNote:
        item.cautionOrLimit ??
        (item.pillar === "p3"
          ? "Supports lower operational emissions; distinct from direct outdoor AQI exposure."
          : "Grounded in verified outdoor telemetry and your confirmed profile."),
    });
  }

  const slotBuckets: Record<
    DailyPlanSlotId,
    { label: string; timeWindow: string; actions: string[]; pillars: Set<PillarKey> }
  > = {
    morning: {
      label: "Morning Check & Home Prep",
      timeWindow: "Morning",
      actions: [],
      pillars: new Set(),
    },
    commute: {
      label: "Travel & Daily Mobility",
      timeWindow: "Travel Window",
      actions: [],
      pillars: new Set(),
    },
    daytime: {
      label: "Daytime Indoors & Errands",
      timeWindow: "Daytime",
      actions: [],
      pillars: new Set(),
    },
    evening: {
      label: "Evening Wind-Down & Recovery",
      timeWindow: "Evening",
      actions: [],
      pillars: new Set(),
    },
  };

  for (const item of prioritizedActions) {
    if (item.pillar === "p1") {
      slotBuckets.commute.actions.push(item.title);
      slotBuckets.commute.pillars.add("p1");
    } else if (item.pillar === "p2") {
      slotBuckets.morning.actions.push(item.title);
      slotBuckets.morning.pillars.add("p2");
    } else {
      slotBuckets.daytime.actions.push(item.title);
      slotBuckets.daytime.pillars.add("p3");
    }
  }

  const dailySchedule: OptimizedFinalPlanSlot[] = VALID_SLOT_IDS.map((slotId) => {
    const bucket = slotBuckets[slotId];
    return {
      slotId,
      timeWindow: bucket.timeWindow,
      label: bucket.label,
      focus:
        bucket.actions.length > 0
          ? "Based on your selected recommendations."
          : "No selected items assigned to this time block.",
      actions: bucket.actions,
      pillarOrigins: Array.from(bucket.pillars),
    };
  }).filter((slot) => slot.actions.length > 0);

  const emptyNames: string[] = [];
  if (selectedP1.length === 0) emptyNames.push("Daily Routine");
  if (selectedP2.length === 0) emptyNames.push("Home & Indoor Protection");
  if (selectedP3.length === 0) emptyNames.push("Sustainability");

  return {
    engineVersion: "final-plan-v1",
    generatedAtIso: basePlan.generatedAtIso,
    mode: "deterministic_fallback",
    model,
    fallbackReason,
    locationContext: basePlan.locationContext,
    airQuality: basePlan.airQuality,
    airQualityState: basePlan.airQualityState,
    severityTier: basePlan.severityTier,
    dominantPollutant: basePlan.dominantPollutant,
    headline:
      prioritizedActions.length > 0
        ? `Your Personalized Daily Environmental Plan (${basePlan.locationContext.city ?? "Active Location"})`
        : "No Recommendations Currently Selected",
    executiveSummary:
      prioritizedActions.length > 0
        ? `Organized ${prioritizedActions.length} selected action${prioritizedActions.length === 1 ? "" : "s"} across ${includedPillars.length} pillar${includedPillars.length === 1 ? "" : "s"}, tailored to ${basePlan.airQualityState === "FRESH" && basePlan.airQuality?.aqi !== null ? `observed AQI ${basePlan.airQuality?.aqi}` : "current outdoor telemetry"}.`
        : "Select one or more recommendations from Daily Routine, Home Protection, or Sustainability to build your final daily plan.",
    environmentVsEmissionsNotice:
      "Outdoor air-quality guidance reduces personal pollutant inhalation based on CPCB station telemetry, while sustainability actions estimate operational emissions separately and are never mixed as real-time AQI measurements.",
    includedPillars,
    prioritizedActions,
    dailySchedule,
    emptyPillarNotice:
      emptyNames.length > 0
        ? `No selections included from ${emptyNames.join(", ")} — add items there anytime if you would like them included.`
        : null,
  };
}

/**
 * Stage 2 Generator: runs the SECOND Gemini generation request combining ONLY the user's
 * explicitly selected P1, P2, and P3 recommendations into an editable, unified daily plan.
 */
export async function generateOptimizedFinalPlan(
  rawInput: unknown,
  options?: BuildOptimizedFinalPlanOptions
): Promise<OptimizedFinalPlanResponse> {
  const validated = validateOptimizedFinalPlanRequest(rawInput);
  const context = await assembleRoutineContext(validated, options);
  const basePlan = buildDailyRoutinePlanFromContext(context, options);

  const includedPillars: PillarKey[] = [];
  if (validated.selectedP1.length > 0) includedPillars.push("p1");
  if (validated.selectedP2.length > 0) includedPillars.push("p2");
  if (validated.selectedP3.length > 0) includedPillars.push("p3");

  if (includedPillars.length === 0) {
    return buildDeterministicFinalPlanFallback({
      context,
      basePlan,
      selectedP1: validated.selectedP1,
      selectedP2: validated.selectedP2,
      selectedP3: validated.selectedP3,
      includedPillars,
      model: null,
      fallbackReason: null,
    });
  }

  const grounding = {
    ...buildGeminiGroundingContext(
      context,
      basePlan,
      basePlan.indoorGuidance,
      basePlan.sustainabilityGuidance
    ),
    selectedRecommendations: {
      p1: validated.selectedP1,
      p2: validated.selectedP2,
      p3: validated.selectedP3,
    },
    allowedPillars: includedPillars,
    userEditNotes: validated.userEditNotes ?? null,
  };

  const callProvider =
    options?.geminiProviderFn ?? requestGeminiStructuredGuidance;

  const providerResult = await callProvider({
    systemInstruction: FINAL_PLAN_SYSTEM_INSTRUCTION,
    userPrompt: JSON.stringify(grounding),
    responseJsonSchema: GEMINI_FINAL_PLAN_SCHEMA,
    maxOutputTokens: 2000,
    envSource: options?.envSource,
    timeoutMs: options?.timeoutMs,
    fetchImpl: options?.fetchImpl,
  });

  if (!providerResult.ok) {
    return buildDeterministicFinalPlanFallback({
      context,
      basePlan,
      selectedP1: validated.selectedP1,
      selectedP2: validated.selectedP2,
      selectedP3: validated.selectedP3,
      includedPillars,
      model: providerResult.model,
      fallbackReason: providerResult.reason,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(providerResult.rawText.trim());
  } catch {
    return buildDeterministicFinalPlanFallback({
      context,
      basePlan,
      selectedP1: validated.selectedP1,
      selectedP2: validated.selectedP2,
      selectedP3: validated.selectedP3,
      includedPillars,
      model: providerResult.model,
      fallbackReason: "invalid_json",
    });
  }

  if (!isPlainRecord(parsed)) {
    return buildDeterministicFinalPlanFallback({
      context,
      basePlan,
      selectedP1: validated.selectedP1,
      selectedP2: validated.selectedP2,
      selectedP3: validated.selectedP3,
      includedPillars,
      model: providerResult.model,
      fallbackReason: "schema_validation_failed",
    });
  }

  const allowedSet = new Set<PillarKey>(includedPillars);
  const rawActions = Array.isArray(parsed.prioritizedActions)
    ? parsed.prioritizedActions
    : [];

  const sanitizedActions: OptimizedFinalPlanAction[] = [];
  for (const [idx, entry] of rawActions.slice(0, 12).entries()) {
    if (!isPlainRecord(entry)) continue;
    const pillar = entry.pillar as PillarKey;
    if (!allowedSet.has(pillar)) continue;

    const title =
      typeof entry.title === "string" ? entry.title.trim().slice(0, 140) : "";
    const action =
      typeof entry.action === "string" ? entry.action.trim().slice(0, 420) : "";
    const whyItFitsYou =
      typeof entry.whyItFitsYou === "string"
        ? entry.whyItFitsYou.trim().slice(0, 280)
        : "";
    const nextStep =
      typeof entry.nextStep === "string"
        ? entry.nextStep.trim().slice(0, 240)
        : "";
    const evidenceNote =
      typeof entry.evidenceNote === "string"
        ? entry.evidenceNote.trim().slice(0, 240)
        : "";

    if (
      title.length < 4 ||
      action.length < 10 ||
      whyItFitsYou.length < 8 ||
      nextStep.length < 6
    ) {
      continue;
    }

    if (
      violatesSafetyGuardrails(
        [title, action, whyItFitsYou, nextStep, evidenceNote],
        context,
        basePlan.sustainabilityGuidance
      )
    ) {
      continue;
    }

    sanitizedActions.push({
      id:
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 80)
          : `final-ai-${pillar}-${idx + 1}`,
      pillar,
      ...(typeof entry.sourceRecommendationId === "string" &&
      entry.sourceRecommendationId.trim().length > 0
        ? { sourceRecommendationId: entry.sourceRecommendationId.trim().slice(0, 80) }
        : {}),
      priority:
        entry.priority === "high" ||
        entry.priority === "recommended" ||
        entry.priority === "optional"
          ? entry.priority
          : "recommended",
      title,
      action,
      whyItFitsYou,
      nextStep,
      evidenceNote:
        evidenceNote ||
        "Grounded in verified environmental context and your selected profile inputs.",
      ...(typeof entry.timingOrFrequency === "string" &&
      entry.timingOrFrequency.trim().length > 0 &&
      !violatesSafetyGuardrails([entry.timingOrFrequency], context, basePlan.sustainabilityGuidance)
        ? { timingOrFrequency: entry.timingOrFrequency.trim().slice(0, 80) }
        : {}),
      ...(Array.isArray(entry.memberNames)
        ? {
            memberNames: entry.memberNames
              .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
              .map((m) => m.trim().slice(0, 40))
              .slice(0, 6),
          }
        : {}),
      ...(typeof entry.limitationOrCondition === "string" &&
      entry.limitationOrCondition.trim().length > 0 &&
      !violatesSafetyGuardrails([entry.limitationOrCondition], context, basePlan.sustainabilityGuidance)
        ? { limitationOrCondition: entry.limitationOrCondition.trim().slice(0, 220) }
        : {}),
    });
  }

  // Enforce Section 8.3 strictly: NEVER silently discard any user-selected recommendation!
  const preservedSourceIds = new Set(
    sanitizedActions
      .map((a) => a.sourceRecommendationId)
      .filter((id): id is string => typeof id === "string")
  );
  const allSelectedInputs = [
    ...validated.selectedP1,
    ...validated.selectedP2,
    ...validated.selectedP3,
  ];
  for (const selected of allSelectedInputs) {
    if (preservedSourceIds.has(selected.id)) {
      continue;
    }
    const alreadyCoveredByTitle = sanitizedActions.some(
      (a) =>
        a.pillar === selected.pillar &&
        a.title.toLowerCase() === selected.title.toLowerCase()
    );
    if (!alreadyCoveredByTitle) {
      sanitizedActions.push({
        id: `final-preserved-${selected.pillar}-${selected.id}`,
        pillar: selected.pillar,
        sourceRecommendationId: selected.id,
        priority: "recommended",
        title: selected.title,
        action: selected.recommendation,
        whyItFitsYou: selected.whyItMatches,
        nextStep: selected.nextStep,
        evidenceNote:
          selected.cautionOrLimit ??
          "Included directly from your selected recommendations.",
        ...(selected.cautionOrLimit
          ? { limitationOrCondition: selected.cautionOrLimit }
          : {}),
      });
    }
  }

  const conflictNotes = Array.isArray(parsed.conflictNotes)
    ? parsed.conflictNotes
        .filter((n): n is string => typeof n === "string" && n.trim().length > 6)
        .map((n) => n.trim().slice(0, 260))
        .filter(
          (n) =>
            !violatesSafetyGuardrails([n], context, basePlan.sustainabilityGuidance)
        )
        .slice(0, 4)
    : [];

  if (sanitizedActions.length === 0) {
    return buildDeterministicFinalPlanFallback({
      context,
      basePlan,
      selectedP1: validated.selectedP1,
      selectedP2: validated.selectedP2,
      selectedP3: validated.selectedP3,
      includedPillars,
      model: providerResult.model,
      fallbackReason: "safety_guardrail_rejected",
    });
  }

  const rawSchedule = Array.isArray(parsed.dailySchedule)
    ? parsed.dailySchedule
    : [];
  const dailySchedule: OptimizedFinalPlanSlot[] = [];
  for (const entry of rawSchedule.slice(0, 4)) {
    if (!isPlainRecord(entry)) continue;
    const slotId = entry.slotId as DailyPlanSlotId;
    if (!VALID_SLOT_IDS.includes(slotId)) continue;
    const timeWindow =
      typeof entry.timeWindow === "string"
        ? entry.timeWindow.trim().slice(0, 60)
        : slotId;
    const label =
      typeof entry.label === "string" ? entry.label.trim().slice(0, 80) : slotId;
    const focus =
      typeof entry.focus === "string" ? entry.focus.trim().slice(0, 220) : "";
    const actions = Array.isArray(entry.actions)
      ? entry.actions
          .filter((a): a is string => typeof a === "string" && a.trim().length > 0)
          .map((a) => a.trim().slice(0, 220))
          .filter(
            (a) =>
              !violatesSafetyGuardrails(
                [a],
                context,
                basePlan.sustainabilityGuidance
              )
          )
      : [];
    const pillarOrigins = Array.isArray(entry.pillarOrigins)
      ? entry.pillarOrigins.filter((p): p is PillarKey => allowedSet.has(p as PillarKey))
      : [];
    if (
      actions.length === 0 ||
      violatesSafetyGuardrails(
        [label, focus],
        context,
        basePlan.sustainabilityGuidance
      )
    ) {
      continue;
    }
    dailySchedule.push({
      slotId,
      timeWindow,
      label,
      focus,
      actions,
      pillarOrigins: pillarOrigins.length > 0 ? pillarOrigins : includedPillars,
    });
  }

  const fallback = buildDeterministicFinalPlanFallback({
    context,
    basePlan,
    selectedP1: validated.selectedP1,
    selectedP2: validated.selectedP2,
    selectedP3: validated.selectedP3,
    includedPillars,
    model: providerResult.model,
    fallbackReason: null,
  });

  const headline =
    typeof parsed.headline === "string" &&
    parsed.headline.trim().length >= 8 &&
    !violatesSafetyGuardrails(
      [parsed.headline],
      context,
      basePlan.sustainabilityGuidance
    )
      ? parsed.headline.trim().slice(0, 160)
      : fallback.headline;

  const executiveSummary =
    typeof parsed.executiveSummary === "string" &&
    parsed.executiveSummary.trim().length >= 16 &&
    !violatesSafetyGuardrails(
      [parsed.executiveSummary],
      context,
      basePlan.sustainabilityGuidance
    )
      ? parsed.executiveSummary.trim().slice(0, 500)
      : fallback.executiveSummary;

  const environmentVsEmissionsNotice =
    typeof parsed.environmentVsEmissionsNotice === "string" &&
    parsed.environmentVsEmissionsNotice.trim().length >= 16 &&
    !violatesSafetyGuardrails(
      [parsed.environmentVsEmissionsNotice],
      context,
      basePlan.sustainabilityGuidance
    )
      ? parsed.environmentVsEmissionsNotice.trim().slice(0, 400)
      : fallback.environmentVsEmissionsNotice;

  return {
    ...fallback,
    mode: "ai_enhanced",
    headline,
    executiveSummary,
    environmentVsEmissionsNotice,
    prioritizedActions: sanitizedActions,
    dailySchedule:
      dailySchedule.length > 0 ? dailySchedule : fallback.dailySchedule,
    ...(conflictNotes.length > 0 ? { conflictNotes } : {}),
  };
}
