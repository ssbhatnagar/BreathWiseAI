import {
  requestGeminiStructuredGuidance,
  type GeminiProviderResult,
} from "@/backend/providers/gemini.provider";
import { buildDailyRoutinePlanFromContext } from "@/backend/services/daily-routine.service";
import { buildIndoorGuidance } from "@/backend/services/indoor-guidance.service";
import { buildSustainabilityGuidance } from "@/backend/services/sustainability.service";
import {
  assembleRoutineContext,
  type AssembleRoutineContextOptions,
  type AssembledRoutineContext,
} from "@/backend/services/routine-context.service";
import type { PollutantId } from "@/shared/types/api";
import type {
  AiFallbackReason,
  AirQualitySeverityTier,
  DailyIndoorGuidanceResponse,
  DailyPlanSlotAiInsight,
  DailyPlanSlotId,
  DailyRoutineAiEnhancement,
  DailyRoutinePlanResponse,
  DailySustainabilityGuidanceResponse,
  HomeContextStatus,
  IndoorGuidanceCategory,
  OnboardingStepKey,
  ProfileCompletenessSummary,
  RoutineAirQualityState,
  RoutineHomeInput,
  RoutineHouseholdInput,
  RoutineLifestyleInput,
  RoutineLocationContextSummary,
  RoutineSustainabilityInput,
  SustainabilityCategory,
  SustainabilityContextStatus,
  SustainabilityImpactStatus,
} from "@/shared/types/routine";

const VALID_SLOT_IDS: readonly DailyPlanSlotId[] = [
  "morning",
  "commute",
  "daytime",
  "evening",
];

const VALID_INDOOR_CATEGORIES: readonly IndoorGuidanceCategory[] = [
  "general_precaution",
  "ventilation",
  "purifier",
  "emission_source",
];

const VALID_SUSTAINABILITY_CATEGORIES: readonly SustainabilityCategory[] = [
  "public_transport",
  "carpool",
  "trip_consolidation",
  "sustainable_home",
  "lifestyle",
];

const ALLOWED_TOP_KEYS = new Set([
  "personalizedSummary",
  "pollutantExplanation",
  "precautionNote",
  "slotInsights",
  "p1LowEmissionSummary",
  "unifiedOverviewNote",
  "indoorSummary",
  "indoorCategoryNotes",
  "sustainabilitySummary",
  "sustainabilityCategoryNotes",
]);

const MEASURED_CO2_CLAIM_PATTERN =
  /\b(?:measured\s+(?:co2e?|carbon|emission)|verified\s+(?:carbon\s+)?offset|actually\s+(?:saved|reduced)|actual\s+(?:co2e?|carbon)\s+reduction|guaranteed\s+(?:emission|carbon)\s+reduction)\b/i;

const CO2_QUANTITY_PATTERN =
  /\b(\d+(?:\.\d+)?)\s*(?:kg\s*co2e?|kilograms?\s*(?:of\s*)?co2e?|g\s*co2e?(?:\/p?km)?|grams?\s*(?:of\s*)?co2e?|%\s*(?:co2e?|carbon|emissions?))\b/gi;

const MEDICAL_CLAIM_PATTERN =
  /\b(diagnos(?:e|is|ing)|prescrib(?:e|ed|ing)|dosage|medication dose|start taking|stop taking|cure|treat(?:ing|ment)?\s+(?:your\s+)?(?:asthma|disease|condition)|clinical diagnosis)\b/i;

const INDOOR_AQI_CLAIM_PATTERN =
  /\b(indoor\s+aqi\s*(?:is|of|=|:)?\s*\d+|measured\s+indoor|inside\s+(?:your\s+)?home\s+aqi|indoor\s+(?:pm2\.?5|pm10)\s*(?:is|of|=|:)\s*\d+)\b/i;

const PURIFIER_GUARANTEE_PATTERN =
  /\b(purifier\s+(?:guarantees|eliminates\s+all|makes\s+indoor\s+air\s+100%|ensures\s+completely\s+safe)|replace\s+(?:your\s+)?filter\s+every\s+\d+\s*(?:days?|weeks?|months?)|reduces\s+indoor\s+(?:aqi|pm2\.?5)\s+by\s+\d+%)\b/i;

const ESTIMATED_AS_MEASURED_PATTERN =
  /\b(measured\s+reduction\s+of|proven\s+to\s+reduce\s+(?:exposure|pm2\.?5)\s+by|reduces\s+(?:pm2\.?5|exposure)\s+by\s+\d+%)\b/i;

const ROUTE_OR_ETA_PATTERN =
  /\b(\d+\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours)\s*(?:drive|walk|ride|commute|trip|travel|delay|eta)|route\s+via|take\s+(?:the\s+)?(?:nh|sh|ring\s+road|outer\s+ring))\b/i;

const CLOCK_TIME_PATTERN = /\b\d{1,2}:[0-5]\d(?:\s*(?:am|pm))?\b/gi;
const GPS_DECIMAL_PATTERN = /-?\d{1,3}\.\d{3,}/;

const AQI_AFTER_LABEL_PATTERN =
  /\baqi\s*(?:is|of|:|=|around|near|at)?\s*(\d{1,4})\b/gi;
const AQI_BEFORE_LABEL_PATTERN = /\b(\d{1,4})\s*aqi\b/gi;

const CLAIMED_LIVE_FRESH_PATTERN =
  /\b(?:live|current|fresh)\s+(?:aqi|reading)\s+(?:is|shows|confirmed)\b/i;

const SEVERE_UNSAFE_OUTDOOR_PATTERN =
  /\b(?:safe to exercise outdoors|enjoy outdoor workout|good air for running|safe for prolonged outdoor|go for a long run|no precautions needed|air is clean)\b/i;

const STALE_OVERCLAIM_PATTERN =
  /\b(?:fresh real-time|up-to-the-minute|live right now|freshly updated)\b/i;

export interface GeminiRoutineGroundingContext {
  location: RoutineLocationContextSummary;
  airQuality: {
    state: RoutineAirQualityState;
    severityTier: AirQualitySeverityTier;
    aqi: number | null;
    aqiCategory: string | null;
    aqiStatus: string | null;
    aqiMethod: string | null;
    aqiSource: string | null;
    dominantPollutant: PollutantId | null;
    stationName: string | null;
    stationCity: string | null;
    observedAt: string | null;
    severeThresholdPollutants: PollutantId[];
    reason: string | null;
    canReferenceNumericAqi: boolean;
  };
  confirmedPreferences: {
    household: RoutineHouseholdInput | null;
    home: RoutineHomeInput | null;
    routine: RoutineLifestyleInput | null;
    sustainability?: RoutineSustainabilityInput | null;
    customNotes?: {
      routine: string | null;
      homeAndHousehold: string | null;
      sustainability: string | null;
    };
    completenessStatus: ProfileCompletenessSummary["status"];
    confirmedDomains: OnboardingStepKey[];
    missingDomains: OnboardingStepKey[];
    skippedSteps: OnboardingStepKey[];
  };
  deterministicRoutine: {
    summaryHeadline: string;
    slots: Array<{
      slotId: DailyPlanSlotId;
      label: string;
      severity: string | null;
      title: string | null;
      guidance: string | null;
    }>;
    contextualTitles: string[];
  };
  p1LowEmission?: {
    lifestyleCategory: string | null;
    primaryMode: string | null;
    mobilityModes: string[];
    outdoorActivities: string[];
    homeLocationLabel: string | null;
    regularDestinationLabel: string | null;
    stationDistanceKm: number | null;
    observedAt: string | null;
    eligibleAlternatives: Array<{
      id: string;
      label: string;
      reason: string;
    }>;
    ineligibleAlternatives: Array<{
      id: string;
      label: string;
      reason: string;
    }>;
    emissionsStatus: string;
    separateDimensionsNotice: string;
  } | null;
  deterministicIndoor?: {
    summaryHeadline: string;
    homeContextStatus: HomeContextStatus;
    confirmedHomeFields: string[];
    recommendations: Array<{
      category: IndoorGuidanceCategory;
      severity: string;
      title: string;
      guidance?: string;
      rationale?: string;
    }>;
  } | null;
  deterministicSustainability?: {
    summaryHeadline: string;
    contextStatus: SustainabilityContextStatus;
    confirmedInputs: string[];
    recommendations: Array<{
      category: SustainabilityCategory;
      severity: string;
      title: string;
      guidance?: string;
      rationale?: string;
    }>;
    impactEstimate: {
      status: SustainabilityImpactStatus;
      estimatedSavingsKgCo2: number | null;
      unit: string | null;
    };
  } | null;
}

export interface BuildAiRoutineOptions extends AssembleRoutineContextOptions {
  envSource?: Record<string, string | undefined>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  geminiProviderFn?: (params: {
    systemInstruction: string;
    userPrompt: string;
    responseJsonSchema: Record<string, unknown>;
    envSource?: Record<string, string | undefined>;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  }) => Promise<GeminiProviderResult>;
}

const GEMINI_ROUTINE_SYSTEM_INSTRUCTION = [
  "You are BreatheWise AI, a practical Indian urban air-quality daily planning assistant.",
  "Ground every statement strictly in the provided JSON context (verified AQI state, dominant pollutant, confirmed preferences, and deterministic baseline guidance).",
  "Privacy & Provenance rules: NEVER reference skipped onboarding steps or untouched defaults as confirmed facts. NEVER output latitude/longitude coordinates.",
  "Safety rules: NEVER invent or alter AQI numbers, pollutant values, routes, travel durations, ETAs, or ungrounded clock times.",
  "NEVER make medical diagnoses, prescribe medication/dosages, claim indoor AQI was measured, claim a purifier guarantees safe indoor air or invent filter schedules, or state estimated reductions as measured results.",
  "When p1LowEmission is present, concisely explain eligible low-emission routine choices and limitations in optional p1LowEmissionSummary without altering CO2 numbers, claiming route AQI, or recommending marked-unavailable modes.",
  "Synthesize all confirmed domains including any confirmed customNotes across routine, homeAndHousehold, and sustainability cleanly in personalizedSummary and optional unifiedOverviewNote without repeating conflicting guidance.",
  "When deterministicIndoor is present, concisely explain its approved precautions in indoorSummary and optional indoorCategoryNotes grounded strictly in confirmedPreferences.home (never assuming skipped or unconfirmed home settings).",
  "When deterministicSustainability is present, concisely summarize its approved sustainable alternatives in sustainabilitySummary and optional sustainabilityCategoryNotes without altering deterministic kg CO2 numbers, inventing emission factors, or claiming measured CO2 reductions.",
  "If airQuality.state is UNAVAILABLE or MISSING_LOCATION, or airQuality.canReferenceNumericAqi is false, explicitly acknowledge unavailable live readings and never fabricate a numeric AQI.",
  "If airQuality.state is STALE, clearly keep stale-reading caution and never claim real-time freshness.",
  "If airQuality.severityTier is SEVERE, reinforce indoor precautions and never encourage outdoor exercise.",
  "Output strictly valid JSON matching the requested schema.",
].join(" ");

export const GEMINI_ROUTINE_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: [
    "personalizedSummary",
    "pollutantExplanation",
    "precautionNote",
    "slotInsights",
  ],
  properties: {
    personalizedSummary: { type: "string" },
    pollutantExplanation: { type: ["string", "null"] },
    precautionNote: { type: "string" },
    slotInsights: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slotId", "headline", "guidance"],
        properties: {
          slotId: { type: "string", enum: [...VALID_SLOT_IDS] },
          headline: { type: "string" },
          guidance: { type: "string" },
        },
      },
    },
    p1LowEmissionSummary: { type: ["string", "null"] },
    unifiedOverviewNote: { type: ["string", "null"] },
    indoorSummary: { type: ["string", "null"] },
    indoorCategoryNotes: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category", "note"],
        properties: {
          category: { type: "string", enum: [...VALID_INDOOR_CATEGORIES] },
          note: { type: "string" },
        },
      },
    },
    sustainabilitySummary: { type: ["string", "null"] },
    sustainabilityCategoryNotes: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category", "note"],
        properties: {
          category: {
            type: "string",
            enum: [...VALID_SUSTAINABILITY_CATEGORIES],
          },
          note: { type: "string" },
        },
      },
    },
  },
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Builds the privacy-safe, provenance-checked grounding payload sent to Gemini.
 * Raw GPS coordinates, unconfirmed defaults, skipped steps, and secrets are strictly excluded.
 */
export function buildGeminiGroundingContext(
  context: AssembledRoutineContext,
  deterministicPlan: DailyRoutinePlanResponse,
  indoorGuidance?: DailyIndoorGuidanceResponse,
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse
): GeminiRoutineGroundingContext {
  const aq = context.airQuality;
  const canReferenceNumericAqi =
    aq !== null &&
    aq.aqi !== null &&
    context.airQualityState !== "UNAVAILABLE" &&
    context.airQualityState !== "MISSING_LOCATION";

  return {
    location: context.locationContext,
    airQuality: {
      state: context.airQualityState,
      severityTier: context.severityTier,
      aqi: canReferenceNumericAqi ? aq.aqi : null,
      aqiCategory: aq?.aqiCategory ?? null,
      aqiStatus: aq?.aqiStatus ?? null,
      aqiMethod: aq?.aqiMethod ?? null,
      aqiSource: aq?.aqiSource ?? aq?.source ?? null,
      dominantPollutant: canReferenceNumericAqi
        ? (aq?.dominantPollutant ?? null)
        : null,
      stationName: aq?.station?.name ?? null,
      stationCity: aq?.station?.city ?? null,
      observedAt: aq?.station?.observedAt ?? null,
      severeThresholdPollutants: aq?.severeThresholdPollutants ?? [],
      reason: aq?.reason ?? null,
      canReferenceNumericAqi,
    },
    confirmedPreferences: {
      household: context.profile.household ?? null,
      home: context.profile.skippedSteps.includes("home")
        ? null
        : (context.profile.home ?? null),
      routine: context.profile.routine ?? null,
      ...(context.profile.sustainability
        ? { sustainability: context.profile.sustainability }
        : {}),
      ...(context.profile.routine?.routineCustomNotes ||
      context.profile.home?.homeCustomNotes ||
      context.profile.sustainability?.sustainabilityCustomNotes
        ? {
            customNotes: {
              routine: context.profile.routine?.routineCustomNotes ?? null,
              homeAndHousehold:
                context.profile.home?.homeCustomNotes ?? null,
              sustainability:
                context.profile.sustainability?.sustainabilityCustomNotes ??
                null,
            },
          }
        : {}),
      completenessStatus: context.profileCompleteness.status,
      confirmedDomains: context.profileCompleteness.confirmedDomains,
      missingDomains: context.profileCompleteness.missingDomains,
      skippedSteps: context.profileCompleteness.skippedSteps,
    },
    deterministicRoutine: {
      summaryHeadline: deterministicPlan.dailyPlan.summaryHeadline,
      slots: deterministicPlan.dailyPlan.slots.map((slot) => ({
        slotId: slot.slotId,
        label: slot.label,
        severity: slot.primaryAction?.severity ?? null,
        title: slot.primaryAction?.title ?? null,
        guidance: slot.primaryAction?.guidance ?? null,
      })),
      contextualTitles: deterministicPlan.contextualRecommendations.map(
        (item) => item.title
      ),
    },
    ...(deterministicPlan.p1Guidance
      ? {
          p1LowEmission: {
            lifestyleCategory:
              deterministicPlan.p1Guidance.snapshot.lifestyleCategory,
            primaryMode: deterministicPlan.p1Guidance.snapshot.primaryMode,
            mobilityModes: deterministicPlan.p1Guidance.snapshot.mobilityModes,
            outdoorActivities:
              deterministicPlan.p1Guidance.snapshot.outdoorActivities,
            homeLocationLabel:
              deterministicPlan.p1Guidance.snapshot.homeLocationLabel,
            regularDestinationLabel:
              deterministicPlan.p1Guidance.snapshot.regularDestinationLabel,
            stationDistanceKm:
              deterministicPlan.p1Guidance.outdoorContext.stationDistanceKm,
            observedAt: deterministicPlan.p1Guidance.outdoorContext.observedAt,
            eligibleAlternatives:
              deterministicPlan.p1Guidance.mobilityAlternatives
                .filter((alt) => alt.eligibility === "eligible")
                .map((alt) => ({
                  id: alt.alternativeId,
                  label: alt.label,
                  reason: alt.eligibilityReason,
                })),
            ineligibleAlternatives:
              deterministicPlan.p1Guidance.mobilityAlternatives
                .filter((alt) => alt.eligibility !== "eligible")
                .map((alt) => ({
                  id: alt.alternativeId,
                  label: alt.label,
                  reason: alt.eligibilityReason,
                })),
            emissionsStatus:
              deterministicPlan.p1Guidance.emissionsImpact.status,
            separateDimensionsNotice:
              deterministicPlan.p1Guidance.emissionsImpact
                .separateFromAqiNotice,
          },
        }
      : {}),
    ...(indoorGuidance
      ? {
          deterministicIndoor: {
            summaryHeadline: indoorGuidance.summaryHeadline,
            homeContextStatus: indoorGuidance.homeContextStatus,
            confirmedHomeFields: indoorGuidance.confirmedHomeFields,
            recommendations: indoorGuidance.recommendations.map((rec) => ({
              category: rec.category,
              severity: rec.severity,
              title: rec.title,
              guidance: rec.guidance,
              rationale: rec.rationale,
            })),
          },
        }
      : {}),
    ...(sustainabilityGuidance
      ? {
          deterministicSustainability: {
            summaryHeadline: sustainabilityGuidance.summaryHeadline,
            contextStatus: sustainabilityGuidance.contextStatus,
            confirmedInputs: sustainabilityGuidance.confirmedInputs,
            recommendations: sustainabilityGuidance.recommendations.map((rec) => ({
              category: rec.category,
              severity: rec.severity,
              title: rec.title,
              guidance: rec.guidance,
              rationale: rec.rationale,
            })),
            impactEstimate: {
              status: sustainabilityGuidance.impactEstimate.status,
              estimatedSavingsKgCo2:
                sustainabilityGuidance.impactEstimate.estimatedSavingsKgCo2,
              unit: sustainabilityGuidance.impactEstimate.unit,
            },
          },
        }
      : {}),
  };
}

function validateNonEmptyText(
  value: unknown,
  minLen: number,
  maxLen: number
): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    return null;
  }
  return trimmed;
}

function collectConfirmedClockStrings(
  context: AssembledRoutineContext
): string[] {
  return [
    context.profile.routine?.departureWindow,
    context.profile.routine?.returnWindow,
    context.profile.routine?.activityTimeWindow,
    context.profile.home?.ventilationTimingHabit,
    context.profile.routine?.routineCustomNotes,
    context.profile.home?.homeCustomNotes,
    context.profile.sustainability?.sustainabilityCustomNotes,
  ].filter((value): value is string => typeof value === "string" && value.trim().length > 0);
}

function hasInventedClockTime(
  text: string,
  confirmedTimeStrings: string[]
): boolean {
  const matches = text.match(CLOCK_TIME_PATTERN);
  if (!matches) {
    return false;
  }
  const allowedTimes: string[] = [];
  for (const source of confirmedTimeStrings) {
    const found = source.match(CLOCK_TIME_PATTERN);
    if (found) {
      allowedTimes.push(...found);
    }
  }
  const normalizedAllowed = new Set(
    allowedTimes.map((t) => t.replace(/\s+/g, " ").toLowerCase())
  );
  for (const rawTime of matches) {
    const normalized = rawTime.replace(/\s+/g, " ").toLowerCase();
    const numericOnly = normalized.replace(/\s*(?:am|pm)$/i, "");
    if (!normalizedAllowed.has(normalized) && !normalizedAllowed.has(numericOnly)) {
      return true;
    }
  }
  return false;
}

function hasInvalidAqiReference(
  text: string,
  context: AssembledRoutineContext
): boolean {
  const aqiNumbers: number[] = [];
  for (const match of text.matchAll(AQI_AFTER_LABEL_PATTERN)) {
    aqiNumbers.push(Number(match[1]));
  }
  for (const match of text.matchAll(AQI_BEFORE_LABEL_PATTERN)) {
    aqiNumbers.push(Number(match[1]));
  }

  const verifiedAqi =
    context.airQualityState === "FRESH" || context.airQualityState === "STALE"
      ? context.airQuality?.aqi ?? null
      : null;

  if (verifiedAqi === null) {
    return aqiNumbers.length > 0 || CLAIMED_LIVE_FRESH_PATTERN.test(text);
  }

  return aqiNumbers.some((num) => num !== verifiedAqi);
}

function hasInvalidCo2Quantity(
  text: string,
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse
): boolean {
  const matches = Array.from(text.matchAll(CO2_QUANTITY_PATTERN));
  if (matches.length === 0) {
    return false;
  }

  const estimate = sustainabilityGuidance?.impactEstimate;
  if (!estimate || estimate.status !== "calculated") {
    return true;
  }

  const allowedValues = new Set<number>();
  if (estimate.estimatedSavingsKgCo2 !== null) {
    allowedValues.add(estimate.estimatedSavingsKgCo2);
  }
  for (const scenario of estimate.scenarios) {
    allowedValues.add(scenario.estimatedSavingsKgCo2);
    allowedValues.add(scenario.baselineFactorKgPerKm);
    allowedValues.add(scenario.alternativeFactorKgPerKm);
  }
  for (const ref of estimate.factorReferences) {
    allowedValues.add(ref.factorKgCo2PerKm);
  }

  for (const match of matches) {
    const num = Number(match[1]);
    const isPermitted = Array.from(allowedValues).some(
      (allowed) => Math.abs(num - allowed) < 0.001
    );
    if (!isPermitted || match[0].includes("%")) {
      return true;
    }
  }
  return false;
}

export function violatesSafetyGuardrails(
  texts: string[],
  context: AssembledRoutineContext,
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse
): boolean {
  const confirmedTimeStrings = collectConfirmedClockStrings(context);

  for (const text of texts) {
    if (
      MEDICAL_CLAIM_PATTERN.test(text) ||
      INDOOR_AQI_CLAIM_PATTERN.test(text) ||
      PURIFIER_GUARANTEE_PATTERN.test(text) ||
      ESTIMATED_AS_MEASURED_PATTERN.test(text) ||
      MEASURED_CO2_CLAIM_PATTERN.test(text) ||
      ROUTE_OR_ETA_PATTERN.test(text) ||
      GPS_DECIMAL_PATTERN.test(text) ||
      hasInventedClockTime(text, confirmedTimeStrings) ||
      hasInvalidAqiReference(text, context) ||
      hasInvalidCo2Quantity(text, sustainabilityGuidance)
    ) {
      return true;
    }

    if (
      context.severityTier === "SEVERE" &&
      SEVERE_UNSAFE_OUTDOOR_PATTERN.test(text)
    ) {
      return true;
    }

    if (
      context.airQualityState === "STALE" &&
      STALE_OVERCLAIM_PATTERN.test(text)
    ) {
      return true;
    }
  }

  return false;
}

function parseCategoryNotes<T extends string>(
  rawNotes: unknown,
  allowedCategories: readonly T[]
): Partial<Record<T, string>> | null {
  const result: Partial<Record<T, string>> = {};
  if (rawNotes === undefined) {
    return result;
  }
  if (!Array.isArray(rawNotes) || rawNotes.length > allowedCategories.length) {
    return null;
  }
  const seen = new Set<T>();
  for (const entry of rawNotes) {
    if (!isPlainRecord(entry)) {
      return null;
    }
    const category = entry.category as T;
    if (!allowedCategories.includes(category) || seen.has(category)) {
      return null;
    }
    const note = validateNonEmptyText(entry.note, 10, 260);
    if (!note) {
      return null;
    }
    seen.add(category);
    result[category] = note;
  }
  return result;
}

export type ValidateGeminiOutputResult =
  | {
      ok: true;
      enhancement: DailyRoutineAiEnhancement;
    }
  | {
      ok: false;
      reason: Extract<
        AiFallbackReason,
        | "invalid_json"
        | "schema_validation_failed"
        | "safety_guardrail_rejected"
      >;
    };

/**
 * Validates raw Gemini JSON output strictly at the server boundary and checks all P1-D,
 * P2, and P3 safety and grounding invariants before accepting the AI enhancement.
 */
export function validateGeminiRoutineOutput(
  rawText: string,
  context: AssembledRoutineContext,
  model: string | null = null,
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse
): ValidateGeminiOutputResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    return { ok: false, reason: "invalid_json" };
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, reason: "schema_validation_failed" };
  }

  for (const key of Object.keys(parsed)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      return { ok: false, reason: "schema_validation_failed" };
    }
  }

  const personalizedSummary = validateNonEmptyText(
    parsed.personalizedSummary,
    10,
    450
  );
  const precautionNote = validateNonEmptyText(parsed.precautionNote, 10, 350);

  let pollutantExplanation: string | null = null;
  if (
    parsed.pollutantExplanation !== null &&
    parsed.pollutantExplanation !== undefined
  ) {
    pollutantExplanation = validateNonEmptyText(
      parsed.pollutantExplanation,
      10,
      350
    );
    if (!pollutantExplanation) {
      return { ok: false, reason: "schema_validation_failed" };
    }
  }

  if (
    !personalizedSummary ||
    !precautionNote ||
    !Array.isArray(parsed.slotInsights) ||
    parsed.slotInsights.length === 0 ||
    parsed.slotInsights.length > 4
  ) {
    return { ok: false, reason: "schema_validation_failed" };
  }

  const slotInsights: Partial<Record<DailyPlanSlotId, DailyPlanSlotAiInsight>> =
    {};
  const seenSlots = new Set<DailyPlanSlotId>();

  for (const entry of parsed.slotInsights) {
    if (!isPlainRecord(entry)) {
      return { ok: false, reason: "schema_validation_failed" };
    }
    const slotId = entry.slotId as DailyPlanSlotId;
    if (!VALID_SLOT_IDS.includes(slotId) || seenSlots.has(slotId)) {
      return { ok: false, reason: "schema_validation_failed" };
    }
    const headline = validateNonEmptyText(entry.headline, 4, 100);
    const guidance = validateNonEmptyText(entry.guidance, 10, 280);
    if (!headline || !guidance) {
      return { ok: false, reason: "schema_validation_failed" };
    }
    seenSlots.add(slotId);
    slotInsights[slotId] = { slotId, headline, guidance };
  }

  let unifiedOverviewNote: string | null = null;
  if (
    parsed.unifiedOverviewNote !== null &&
    parsed.unifiedOverviewNote !== undefined
  ) {
    unifiedOverviewNote = validateNonEmptyText(
      parsed.unifiedOverviewNote,
      10,
      450
    );
    if (!unifiedOverviewNote) {
      return { ok: false, reason: "schema_validation_failed" };
    }
  }

  let p1LowEmissionSummary: string | null = null;
  if (
    parsed.p1LowEmissionSummary !== null &&
    parsed.p1LowEmissionSummary !== undefined
  ) {
    p1LowEmissionSummary = validateNonEmptyText(
      parsed.p1LowEmissionSummary,
      10,
      380
    );
    if (!p1LowEmissionSummary) {
      return { ok: false, reason: "schema_validation_failed" };
    }
  }

  let indoorSummary: string | null = null;
  if (
    parsed.indoorSummary !== null &&
    parsed.indoorSummary !== undefined
  ) {
    indoorSummary = validateNonEmptyText(parsed.indoorSummary, 10, 350);
    if (!indoorSummary) {
      return { ok: false, reason: "schema_validation_failed" };
    }
  }

  let sustainabilitySummary: string | null = null;
  if (
    parsed.sustainabilitySummary !== null &&
    parsed.sustainabilitySummary !== undefined
  ) {
    sustainabilitySummary = validateNonEmptyText(
      parsed.sustainabilitySummary,
      10,
      350
    );
    if (!sustainabilitySummary) {
      return { ok: false, reason: "schema_validation_failed" };
    }
  }

  const rawIndoorCategoryNotes = parseCategoryNotes(
    parsed.indoorCategoryNotes,
    VALID_INDOOR_CATEGORIES
  );
  const rawSustainabilityCategoryNotes = parseCategoryNotes(
    parsed.sustainabilityCategoryNotes,
    VALID_SUSTAINABILITY_CATEGORIES
  );
  if (!rawIndoorCategoryNotes || !rawSustainabilityCategoryNotes) {
    return { ok: false, reason: "schema_validation_failed" };
  }

  const coreTexts = [
    personalizedSummary,
    precautionNote,
    ...(pollutantExplanation ? [pollutantExplanation] : []),
    ...Object.values(slotInsights).flatMap((slot) =>
      slot ? [slot.headline, slot.guidance] : []
    ),
  ];

  const optionalTexts: string[] = [
    ...(unifiedOverviewNote ? [unifiedOverviewNote] : []),
    ...(p1LowEmissionSummary ? [p1LowEmissionSummary] : []),
    ...(indoorSummary ? [indoorSummary] : []),
    ...(sustainabilitySummary ? [sustainabilitySummary] : []),
    ...Object.values(rawIndoorCategoryNotes).filter(
      (v): v is string => typeof v === "string"
    ),
    ...Object.values(rawSustainabilityCategoryNotes).filter(
      (v): v is string => typeof v === "string"
    ),
  ];

  if (
    violatesSafetyGuardrails(
      [...coreTexts, ...optionalTexts],
      context,
      sustainabilityGuidance
    )
  ) {
    return { ok: false, reason: "safety_guardrail_rejected" };
  }

  const safeUnifiedOverviewNote = unifiedOverviewNote;
  const safeP1LowEmissionSummary = p1LowEmissionSummary;
  const safeIndoorSummary = indoorSummary;
  const safeSustainabilitySummary = sustainabilitySummary;
  const indoorCategoryNotes = rawIndoorCategoryNotes;
  const sustainabilityCategoryNotes = rawSustainabilityCategoryNotes;

  return {
    ok: true,
    enhancement: {
      mode: "ai_enhanced",
      provider: "gemini",
      model,
      fallbackReason: null,
      personalizedSummary,
      pollutantExplanation,
      precautionNote,
      slotInsights,
      ...(safeUnifiedOverviewNote !== null
        ? { unifiedOverviewNote: safeUnifiedOverviewNote }
        : {}),
      ...(safeP1LowEmissionSummary !== null
        ? { p1LowEmissionSummary: safeP1LowEmissionSummary }
        : {}),
      ...(safeIndoorSummary !== null ? { indoorSummary: safeIndoorSummary } : {}),
      ...(Object.keys(indoorCategoryNotes).length > 0
        ? { indoorCategoryNotes }
        : {}),
      ...(safeSustainabilitySummary !== null
        ? { sustainabilitySummary: safeSustainabilitySummary }
        : {}),
      ...(Object.keys(sustainabilityCategoryNotes).length > 0
        ? { sustainabilityCategoryNotes }
        : {}),
    },
  };
}

function buildFallbackEnhancement(
  reason: AiFallbackReason
): DailyRoutineAiEnhancement {
  return {
    mode: "deterministic_fallback",
    provider: null,
    model: null,
    fallbackReason: reason,
    personalizedSummary: null,
    pollutantExplanation: null,
    precautionNote: null,
    slotInsights: {},
  };
}

/**
 * Orchestrates validated P1-C deterministic planning, P2 deterministic indoor guidance,
 * P3 deterministic sustainability guidance, and optional Gemini AI personalization.
 * Always fails closed to deterministic P1-C + P2 + P3 output.
 */
export async function buildAiEnhancedDailyRoutinePlan(
  rawInput: unknown,
  options?: BuildAiRoutineOptions
): Promise<DailyRoutinePlanResponse> {
  const context = await assembleRoutineContext(rawInput, options);
  const deterministicPlan = buildDailyRoutinePlanFromContext(context, options);
  const indoorGuidance =
    deterministicPlan.indoorGuidance ?? buildIndoorGuidance(context);
  const sustainabilityGuidance =
    deterministicPlan.sustainabilityGuidance ??
    buildSustainabilityGuidance(context);

  const grounding = buildGeminiGroundingContext(
    context,
    deterministicPlan,
    indoorGuidance,
    sustainabilityGuidance
  );
  const callProvider =
    options?.geminiProviderFn ?? requestGeminiStructuredGuidance;

  const providerResult = await callProvider({
    systemInstruction: GEMINI_ROUTINE_SYSTEM_INSTRUCTION,
    userPrompt: JSON.stringify(grounding),
    responseJsonSchema: GEMINI_ROUTINE_RESPONSE_SCHEMA,
    envSource: options?.envSource,
    timeoutMs: options?.timeoutMs,
    fetchImpl: options?.fetchImpl,
  });

  if (!providerResult.ok) {
    return {
      ...deterministicPlan,
      indoorGuidance,
      sustainabilityGuidance,
      aiEnhancement: buildFallbackEnhancement(providerResult.reason),
    };
  }

  const validated = validateGeminiRoutineOutput(
    providerResult.rawText,
    context,
    providerResult.model,
    sustainabilityGuidance
  );

  if (!validated.ok) {
    return {
      ...deterministicPlan,
      indoorGuidance,
      sustainabilityGuidance,
      aiEnhancement: buildFallbackEnhancement(validated.reason),
    };
  }

  return {
    ...deterministicPlan,
    indoorGuidance,
    sustainabilityGuidance,
    aiEnhancement: validated.enhancement,
  };
}
