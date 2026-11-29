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
  CoordinatedPillarBundleResponse,
  DailyRoutinePlanResponse,
  PillarKey,
  PillarRecommendationItem,
} from "@/shared/types/routine";
import { validateCoordinatedPillarBundleRequest } from "@/shared/validators/routine.validator";

export interface BuildCoordinatedPillarBundleOptions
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

const GEMINI_PILLAR_ITEM_SCHEMA = {
  type: "object",
  required: [
    "id",
    "category",
    "title",
    "recommendation",
    "whyItMatches",
    "nextStep",
    "priority",
    "tier",
    "defaultSelected",
  ],
  properties: {
    id: { type: "string" },
    category: { type: "string" },
    title: { type: "string" },
    recommendation: { type: "string" },
    whyItMatches: { type: "string" },
    nextStep: { type: "string" },
    cautionOrLimit: { type: "string" },
    memberNames: { type: "array", items: { type: "string" } },
    priority: { type: "string", enum: ["high", "recommended", "optional"] },
    tier: { type: "string", enum: ["primary", "additional"] },
    defaultSelected: { type: "boolean" },
  },
};

export const GEMINI_PILLAR_BUNDLE_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: [
    "pillarOverviewNotes",
    "p1Recommendations",
    "p2Recommendations",
    "p3Recommendations",
  ],
  properties: {
    pillarOverviewNotes: {
      type: "object",
      required: ["p1", "p2", "p3"],
      properties: {
        p1: { type: "string" },
        p2: { type: "string" },
        p3: { type: "string" },
      },
    },
    p1Recommendations: {
      type: "array",
      items: GEMINI_PILLAR_ITEM_SCHEMA,
    },
    p2Recommendations: {
      type: "array",
      items: GEMINI_PILLAR_ITEM_SCHEMA,
    },
    p3Recommendations: {
      type: "array",
      items: GEMINI_PILLAR_ITEM_SCHEMA,
    },
  },
};

const COORDINATED_SYSTEM_INSTRUCTION = [
  "You are BreatheWise AI generating a single coordinated three-pillar environmental recommendation set.",
  "Return strictly valid JSON with exact top-level keys pillarOverviewNotes ({p1,p2,p3}), p1Recommendations, p2Recommendations, and p3Recommendations.",
  "Each item object must use exact keys: id, category, title, recommendation (>=12 chars), whyItMatches (>=8 chars), nextStep (>=6 chars), optional cautionOrLimit, optional memberNames, priority ('high'|'recommended'|'optional'), tier ('primary'|'additional'), defaultSelected (boolean).",
  "Keep cards concise and practical: recommend roughly 3-5 strong primary actions per pillar where justified and optionally up to 3 additional suggestions (do NOT pad irrelevant filler if a pillar has fewer relevant actions).",
  "Personalize strictly using confirmedPreferences and memberLifestyleRoles (including each individual household member's sensitivities, assigned lifestyle roles, home layout/ventilation/sources/cleaning/plants, and verified airQuality).",
  "Respect scenario guardrails: if no member commutes to work/school (e.g. Remote Worker only), NEVER recommend office-commute tips. If vehicleOwnership is 'No personal vehicle', NEVER recommend EV replacement or carpool-from-driving swaps. If publicTransitAccess is 'Unavailable' or 'Unsure', NEVER assume transit exists.",
  "Set memberNames to relevant household members' names when an action applies specifically to them, without revealing unnecessary medical jargon.",
  "Never regenerate topics listed inside excludedDropKeys.",
  "Safety rules: Never claim measured indoor AQI without sensors, never make medical diagnoses/prescriptions, never imply indoor plants alone purify PM2.5, never invent numeric AQI values when canReferenceNumericAqi is false, never invent alternative AQI threshold numbers, never claim traffic/ETA/minute durations or unconfirmed clock times, never invent CO2 numbers, and never print latitude/longitude.",
].join(" ");

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildDropKey(pillar: PillarKey, category: string, title: string): string {
  const normalizedTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${pillar}:${category.toLowerCase().trim()}:${normalizedTitle}`;
}

function filterDropped<T extends { id: string; dropKey: string }>(
  items: T[],
  droppedList: readonly string[] | undefined
): T[] {
  if (!droppedList || droppedList.length === 0) {
    return items;
  }
  const droppedSet = new Set(droppedList.map((entry) => entry.toLowerCase()));
  return items.filter(
    (item) =>
      !droppedSet.has(item.id.toLowerCase()) &&
      !droppedSet.has(item.dropKey.toLowerCase())
  );
}

function buildFallbackP1Items(
  context: AssembledRoutineContext,
  basePlan: DailyRoutinePlanResponse
): PillarRecommendationItem[] {
  const items: PillarRecommendationItem[] = [];
  const members = context.profile.household?.members ?? [];
  const sensitiveMembers = members
    .filter((m) => m.sensitivities.length > 0 && !m.sensitivities.includes("Prefer not to say"))
    .map((m) => `${m.name} (${m.sensitivities[0]})`);

  const p1 = basePlan.p1Guidance;
  if (p1) {
    for (const [idx, rec] of p1.outdoorActivityGuidance.entries()) {
      items.push({
        id: `p1-rule-activity-${idx + 1}`,
        dropKey: buildDropKey("p1", "outdoor_activity", rec.title),
        pillar: "p1",
        category: "outdoor_activity",
        title: rec.title,
        recommendation: rec.whatToDo,
        whyItMatches:
          sensitiveMembers.length > 0
            ? `${rec.whyRelevant} Prioritized around ${sensitiveMembers.join(", ")}.`
            : rec.whyRelevant,
        nextStep: rec.nextStep,
        ...(rec.assumptionsAndLimitations
          ? { cautionOrLimit: rec.assumptionsAndLimitations }
          : {}),
        priority: context.severityTier === "SEVERE" || context.severityTier === "VERY_POOR" ? "high" : "recommended",
        tier: idx < 2 ? "primary" : "additional",
        defaultSelected: idx < 2,
        sourceMode: "rule_based",
      });
    }

    for (const alt of p1.mobilityAlternatives) {
      if (alt.eligibility !== "eligible") continue;
      items.push({
        id: `p1-rule-mobility-${alt.alternativeId}`,
        dropKey: buildDropKey("p1", "mobility", alt.label),
        pillar: "p1",
        category: "mobility",
        title: alt.label,
        recommendation: alt.whatToDo,
        whyItMatches: alt.whyRelevant || alt.eligibilityReason,
        nextStep:
          alt.nextStep ||
          `Try switching ${p1.snapshot.primaryMode ?? "your next commute"} to ${alt.label} on an upcoming trip.`,
        ...(alt.assumptionsAndLimitations
          ? { cautionOrLimit: alt.assumptionsAndLimitations }
          : {}),
        priority: items.length < 3 ? "high" : "recommended",
        tier: items.length < 3 ? "primary" : "additional",
        defaultSelected: items.length < 3,
        sourceMode: "rule_based",
      });
    }
  }

  const assignments = context.profile.routine?.lifestyleAssignments;
  const hasCommuterAssignment =
    assignments === undefined
      ? context.profile.routine?.workModality !== "Remote / Home"
      : assignments.some(
          (a) => a.category === "Office Worker" || a.category === "Student"
        );

  for (const [idx, slot] of basePlan.dailyPlan.slots.entries()) {
    if (!slot.primaryAction) continue;
    if (!hasCommuterAssignment && slot.slotId === "commute") continue;
    const title = `${slot.label}: ${slot.primaryAction.title}`;
    const dropKey = buildDropKey("p1", "daily_slot", title);
    if (items.some((existing) => existing.dropKey === dropKey)) continue;
    items.push({
      id: `p1-rule-slot-${slot.slotId}`,
      dropKey,
      pillar: "p1",
      category: "daily_slot",
      title,
      recommendation: slot.primaryAction.guidance,
      whyItMatches: slot.primaryAction.rationale,
      nextStep: `Review before your ${slot.label.toLowerCase()} block.`,
      ...(sensitiveMembers.length > 0
        ? {
            memberNames: members
              .filter(
                (m) =>
                  m.sensitivities.length > 0 &&
                  !m.sensitivities.includes("Prefer not to say")
              )
              .map((m) => m.name),
          }
        : {}),
      priority: idx === 0 ? "recommended" : "optional",
      tier: items.length < 3 ? "primary" : "additional",
      defaultSelected: items.length < 2,
      sourceMode: "rule_based",
    });
  }

  return items.slice(0, 6);
}

function buildFallbackP2Items(
  context: AssembledRoutineContext,
  basePlan: DailyRoutinePlanResponse
): PillarRecommendationItem[] {
  const items: PillarRecommendationItem[] = [];
  const members = context.profile.household?.members ?? [];
  const seniorOrChild = members.find(
    (m) => m.ageGroup === "senior" || m.ageGroup === "child"
  );

  for (const [idx, rec] of (basePlan.indoorGuidance?.recommendations ?? []).entries()) {
    items.push({
      id: rec.id,
      dropKey: buildDropKey("p2", rec.category, rec.title),
      pillar: "p2",
      category: rec.category,
      title: rec.title,
      recommendation: rec.guidance,
      whyItMatches: seniorOrChild
        ? `${rec.rationale} Supports sensitive spaces used by ${seniorOrChild.name}.`
        : rec.rationale,
      nextStep: "Set this as your indoor routine baseline today.",
      cautionOrLimit:
        "Guidance is grounded in outdoor AQI and your home inputs (no indoor air sensors measured).",
      priority:
        rec.severity === "critical" || rec.severity === "high"
          ? "high"
          : "recommended",
      tier: idx < 3 ? "primary" : "additional",
      defaultSelected: idx < 3,
      sourceMode: "rule_based",
    });
  }

  return items.slice(0, 6);
}

function buildFallbackP3Items(
  basePlan: DailyRoutinePlanResponse
): PillarRecommendationItem[] {
  const items: PillarRecommendationItem[] = [];
  for (const [idx, rec] of (basePlan.sustainabilityGuidance?.recommendations ?? []).entries()) {
    items.push({
      id: rec.id,
      dropKey: buildDropKey("p3", rec.category, rec.title),
      pillar: "p3",
      category: rec.category,
      title: rec.title,
      recommendation: rec.guidance,
      whyItMatches: rec.rationale,
      nextStep: "Pick one low-friction day this week to practice this habit.",
      cautionOrLimit:
        "Operational emissions are estimated from standard factors and remain distinct from outdoor AQI exposure.",
      priority: rec.severity === "high" || idx === 0 ? "high" : resolveParsedPriority(undefined, idx),
      tier: idx < 3 ? "primary" : "additional",
      defaultSelected: idx < 3,
      sourceMode: "rule_based",
    });
  }
  return items.slice(0, 6);
}

function resolveParsedPriority(
  rawPriority: unknown,
  idx: number
): "high" | "recommended" | "optional" {
  if (
    rawPriority === "high" ||
    rawPriority === "recommended" ||
    rawPriority === "optional"
  ) {
    return rawPriority;
  }
  return idx < 2 ? "recommended" : "optional";
}

function resolveParsedTier(rawTier: unknown, idx: number): "primary" | "additional" {
  if (rawTier === "primary" || rawTier === "additional") {
    return rawTier;
  }
  return idx < 3 ? "primary" : "additional";
}

function resolveBundleFallbackReason(
  anyAiSuccess: boolean,
  totalGuardrailRejects: number
): "safety_guardrail_rejected" | "schema_validation_failed" | null {
  if (anyAiSuccess) return null;
  return totalGuardrailRejects > 0
    ? "safety_guardrail_rejected"
    : "schema_validation_failed";
}

function parseValidatedPillarItems(
  rawList: unknown,
  pillar: PillarKey,
  context: AssembledRoutineContext,
  basePlan: DailyRoutinePlanResponse
): { items: PillarRecommendationItem[]; rejectedByGuardrail: number; rejectedBySchema: number } {
  if (!Array.isArray(rawList)) {
    return { items: [], rejectedByGuardrail: 0, rejectedBySchema: rawList === undefined ? 0 : 1 };
  }

  const parsed: PillarRecommendationItem[] = [];
  const seenDropKeys = new Set<string>();
  let rejectedByGuardrail = 0;
  let rejectedBySchema = 0;

  for (const [idx, entry] of rawList.slice(0, 6).entries()) {
    if (!isPlainRecord(entry)) {
      rejectedBySchema += 1;
      continue;
    }
    const category =
      typeof entry.category === "string" && entry.category.trim().length > 0
        ? entry.category.trim().slice(0, 50)
        : pillar;
    const title =
      typeof entry.title === "string" ? entry.title.trim().slice(0, 120) : "";
    const recommendation =
      typeof entry.recommendation === "string"
        ? entry.recommendation.trim().slice(0, 420)
        : "";
    const whyItMatches =
      typeof entry.whyItMatches === "string"
        ? entry.whyItMatches.trim().slice(0, 260)
        : "";
    const nextStep =
      typeof entry.nextStep === "string"
        ? entry.nextStep.trim().slice(0, 220)
        : "";
    const cautionOrLimit =
      typeof entry.cautionOrLimit === "string" &&
      entry.cautionOrLimit.trim().length > 0
        ? entry.cautionOrLimit.trim().slice(0, 220)
        : undefined;

    if (
      title.length < 4 ||
      recommendation.length < 12 ||
      whyItMatches.length < 8 ||
      nextStep.length < 6
    ) {
      rejectedBySchema += 1;
      continue;
    }

    const texts = [
      title,
      recommendation,
      whyItMatches,
      nextStep,
      ...(cautionOrLimit ? [cautionOrLimit] : []),
    ];

    if (
      violatesSafetyGuardrails(
        texts,
        context,
        basePlan.sustainabilityGuidance
      )
    ) {
      rejectedByGuardrail += 1;
      continue;
    }

    const dropKey = buildDropKey(pillar, category, title);
    if (seenDropKeys.has(dropKey)) continue;
    seenDropKeys.add(dropKey);

    const priority = resolveParsedPriority(entry.priority, idx);
    const tier = resolveParsedTier(entry.tier, idx);
    const defaultSelected =
      typeof entry.defaultSelected === "boolean"
        ? entry.defaultSelected
        : tier === "primary";

    const memberNames = Array.isArray(entry.memberNames)
      ? entry.memberNames
          .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
          .map((n) => n.trim().slice(0, 40))
          .slice(0, 6)
      : undefined;

    parsed.push({
      id:
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? `${pillar}-${entry.id.trim().slice(0, 60)}`
          : `${pillar}-ai-${idx + 1}`,
      dropKey,
      pillar,
      category,
      title,
      recommendation,
      whyItMatches,
      nextStep,
      ...(cautionOrLimit ? { cautionOrLimit } : {}),
      ...(memberNames && memberNames.length > 0 ? { memberNames } : {}),
      priority,
      tier,
      defaultSelected,
      sourceMode: "gemini",
    });
  }

  return { items: parsed, rejectedByGuardrail, rejectedBySchema };
}

function mergeWithRuleFallback(
  geminiItems: PillarRecommendationItem[],
  fallbackItems: PillarRecommendationItem[],
  droppedList: readonly string[] | undefined,
  aiIntentionallyEmpty: boolean
): PillarRecommendationItem[] {
  const safeGemini = filterDropped(geminiItems, droppedList);
  const safeFallback = filterDropped(fallbackItems, droppedList);

  if (safeGemini.length > 0) {
    return safeGemini.slice(0, 6);
  }

  // Respect when Gemini intentionally returns [] for an irrelevant pillar.
  if (aiIntentionallyEmpty) {
    return [];
  }

  return safeFallback.slice(0, 6);
}

function buildMemberLifestyleRolesSummary(
  context: AssembledRoutineContext
): Array<{ category: string; members: Array<{ name: string; ageGroup: string; sensitivities: string[] }> }> {
  const members = context.profile.household?.members ?? [];
  const assignments = context.profile.routine?.lifestyleAssignments ?? [];
  const memberById = new Map(members.map((m) => [m.id, m]));

  return assignments.map((assignment) => ({
    category: assignment.category,
    members: assignment.memberIds
      .map((id) => memberById.get(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => ({
        name: m.name,
        ageGroup: m.ageGroup,
        sensitivities: m.sensitivities,
      })),
  }));
}

/**
 * Stage 1 Coordinated Generator: executes ONE Gemini generation call covering P1, P2, and P3
 * grounded in individual household members, home, routine, sustainability, custom notes, and CPCB telemetry,
 * preserving rule-based fallback and never restoring explicitly dropped recommendations.
 */
export async function generateCoordinatedPillarBundle(
  rawInput: unknown,
  options?: BuildCoordinatedPillarBundleOptions
): Promise<CoordinatedPillarBundleResponse> {
  const validated = validateCoordinatedPillarBundleRequest(rawInput);
  const context = await assembleRoutineContext(validated, options);
  const basePlan = buildDailyRoutinePlanFromContext(context, options);

  const fallbackP1 = buildFallbackP1Items(context, basePlan);
  const fallbackP2 = buildFallbackP2Items(context, basePlan);
  const fallbackP3 = buildFallbackP3Items(basePlan);

  const grounding = {
    ...buildGeminiGroundingContext(
      context,
      basePlan,
      basePlan.indoorGuidance,
      basePlan.sustainabilityGuidance
    ),
    memberLifestyleRoles: buildMemberLifestyleRolesSummary(context),
    regenerateFocus: validated.regenerateTarget,
    excludedDropKeys: validated.droppedKeys,
  };

  const defaultOverviews: Record<PillarKey, string> = {
    p1: basePlan.dailyPlan.summaryHeadline,
    p2:
      basePlan.indoorGuidance?.summaryHeadline ??
      "Practical indoor protection tailored to your confirmed home profile.",
    p3:
      basePlan.sustainabilityGuidance?.summaryHeadline ??
      "Realistic lower-emission actions suited to your daily life.",
  };

  const callProvider =
    options?.geminiProviderFn ?? requestGeminiStructuredGuidance;

  const providerResult = await callProvider({
    systemInstruction: COORDINATED_SYSTEM_INSTRUCTION,
    userPrompt: JSON.stringify(grounding),
    responseJsonSchema: GEMINI_PILLAR_BUNDLE_SCHEMA,
    maxOutputTokens: 2400,
    envSource: options?.envSource,
    timeoutMs: options?.timeoutMs,
    fetchImpl: options?.fetchImpl,
  });

  if (!providerResult.ok) {
    return {
      engineVersion: "pillar-bundle-v1",
      generatedAtIso: basePlan.generatedAtIso,
      generationMode: "deterministic_fallback",
      model: providerResult.model,
      fallbackReason: providerResult.reason,
      locationContext: basePlan.locationContext,
      airQuality: basePlan.airQuality,
      airQualityState: basePlan.airQualityState,
      severityTier: basePlan.severityTier,
      dominantPollutant: basePlan.dominantPollutant,
      profileCompleteness: basePlan.profileCompleteness,
      pillarOverviewNotes: defaultOverviews,
      p1Recommendations: filterDropped(fallbackP1, validated.droppedKeys.p1),
      p2Recommendations: filterDropped(fallbackP2, validated.droppedKeys.p2),
      p3Recommendations: filterDropped(fallbackP3, validated.droppedKeys.p3),
      basePlan,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(providerResult.rawText.trim());
  } catch {
    return {
      engineVersion: "pillar-bundle-v1",
      generatedAtIso: basePlan.generatedAtIso,
      generationMode: "deterministic_fallback",
      model: providerResult.model,
      fallbackReason: "invalid_json",
      locationContext: basePlan.locationContext,
      airQuality: basePlan.airQuality,
      airQualityState: basePlan.airQualityState,
      severityTier: basePlan.severityTier,
      dominantPollutant: basePlan.dominantPollutant,
      profileCompleteness: basePlan.profileCompleteness,
      pillarOverviewNotes: defaultOverviews,
      p1Recommendations: filterDropped(fallbackP1, validated.droppedKeys.p1),
      p2Recommendations: filterDropped(fallbackP2, validated.droppedKeys.p2),
      p3Recommendations: filterDropped(fallbackP3, validated.droppedKeys.p3),
      basePlan,
    };
  }

  if (!isPlainRecord(parsed)) {
    return {
      engineVersion: "pillar-bundle-v1",
      generatedAtIso: basePlan.generatedAtIso,
      generationMode: "deterministic_fallback",
      model: providerResult.model,
      fallbackReason: "schema_validation_failed",
      locationContext: basePlan.locationContext,
      airQuality: basePlan.airQuality,
      airQualityState: basePlan.airQualityState,
      severityTier: basePlan.severityTier,
      dominantPollutant: basePlan.dominantPollutant,
      profileCompleteness: basePlan.profileCompleteness,
      pillarOverviewNotes: defaultOverviews,
      p1Recommendations: filterDropped(fallbackP1, validated.droppedKeys.p1),
      p2Recommendations: filterDropped(fallbackP2, validated.droppedKeys.p2),
      p3Recommendations: filterDropped(fallbackP3, validated.droppedKeys.p3),
      basePlan,
    };
  }

  const p1Res = parseValidatedPillarItems(
    parsed.p1Recommendations,
    "p1",
    context,
    basePlan
  );
  const p2Res = parseValidatedPillarItems(
    parsed.p2Recommendations,
    "p2",
    context,
    basePlan
  );
  const p3Res = parseValidatedPillarItems(
    parsed.p3Recommendations,
    "p3",
    context,
    basePlan
  );
  const aiP1 = p1Res.items;
  const aiP2 = p2Res.items;
  const aiP3 = p3Res.items;
  const totalGuardrailRejects =
    p1Res.rejectedByGuardrail + p2Res.rejectedByGuardrail + p3Res.rejectedByGuardrail;

  const rawOverviews = isPlainRecord(parsed.pillarOverviewNotes)
    ? parsed.pillarOverviewNotes
    : {};
  const safeOverview = (rawVal: unknown, fallback: string): string => {
    if (typeof rawVal !== "string") return fallback;
    const trimmed = rawVal.trim().slice(0, 320);
    if (
      trimmed.length < 10 ||
      violatesSafetyGuardrails([trimmed], context, basePlan.sustainabilityGuidance)
    ) {
      return fallback;
    }
    return trimmed;
  };

  const anyAiSuccess = aiP1.length > 0 || aiP2.length > 0 || aiP3.length > 0;

  return {
    engineVersion: "pillar-bundle-v1",
    generatedAtIso: basePlan.generatedAtIso,
    generationMode: anyAiSuccess ? "gemini" : "deterministic_fallback",
    model: providerResult.model,
    fallbackReason: resolveBundleFallbackReason(
      anyAiSuccess,
      totalGuardrailRejects
    ),
    locationContext: basePlan.locationContext,
    airQuality: basePlan.airQuality,
    airQualityState: basePlan.airQualityState,
    severityTier: basePlan.severityTier,
    dominantPollutant: basePlan.dominantPollutant,
    profileCompleteness: basePlan.profileCompleteness,
    pillarOverviewNotes: {
      p1: safeOverview(rawOverviews.p1, defaultOverviews.p1),
      p2: safeOverview(rawOverviews.p2, defaultOverviews.p2),
      p3: safeOverview(rawOverviews.p3, defaultOverviews.p3),
    },
    p1Recommendations: mergeWithRuleFallback(
      aiP1,
      fallbackP1,
      validated.droppedKeys.p1,
      Array.isArray(parsed.p1Recommendations) &&
        parsed.p1Recommendations.length === 0
    ),
    p2Recommendations: mergeWithRuleFallback(
      aiP2,
      fallbackP2,
      validated.droppedKeys.p2,
      Array.isArray(parsed.p2Recommendations) &&
        parsed.p2Recommendations.length === 0
    ),
    p3Recommendations: mergeWithRuleFallback(
      aiP3,
      fallbackP3,
      validated.droppedKeys.p3,
      Array.isArray(parsed.p3Recommendations) &&
        parsed.p3Recommendations.length === 0
    ),
    basePlan,
  };
}
