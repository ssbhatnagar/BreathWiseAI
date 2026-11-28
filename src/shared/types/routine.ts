import type { AirQualityResponse, PollutantId } from "@/shared/types/api";
import type { LocationGranularity, LocationSource, UserLocation } from "@/shared/types/location";

export const FIELD_PROVENANCE_VALUES = [
  "default_untouched",
  "user_modified",
  "user_confirmed",
  "skipped",
] as const;

export type FieldProvenance = (typeof FIELD_PROVENANCE_VALUES)[number];

export const ONBOARDING_STEP_KEYS = [
  "location",
  "household",
  "home",
  "routine",
] as const;

export type OnboardingStepKey = (typeof ONBOARDING_STEP_KEYS)[number];

export type AirQualitySeverityTier =
  | "GOOD"
  | "SATISFACTORY"
  | "MODERATE"
  | "POOR"
  | "VERY_POOR"
  | "SEVERE"
  | "UNAVAILABLE";

export const COMMUTE_MODE_OPTIONS = [
  "Walking",
  "Cycling",
  "Metro / Rail",
  "Public Bus / Transit",
  "Two-Wheeler / Scooter",
  "Private Car / Cab",
] as const;

export type CommuteModeOption = (typeof COMMUTE_MODE_OPTIONS)[number];

export const DEPARTURE_WINDOW_OPTIONS = [
  "Before 8:00 AM",
  "8:00 – 10:00 AM",
  "Flexible / Post 10:00 AM",
] as const;

export type DepartureWindowOption = (typeof DEPARTURE_WINDOW_OPTIONS)[number];

export const WORK_MODALITY_OPTIONS = [
  "Office",
  "Hybrid",
  "Remote / Home",
] as const;

export type WorkModalityOption = (typeof WORK_MODALITY_OPTIONS)[number];

export const OUTDOOR_HABIT_OPTIONS = [
  "Morning / Evening Exercise",
  "Errands on Foot",
  "Mostly Indoors",
] as const;

export type OutdoorHabitOption = (typeof OUTDOOR_HABIT_OPTIONS)[number];

export const SENSITIVITY_OPTIONS = [
  "Asthma / Sensitive Airways",
  "Cardiac Sensitivity",
  "Seasonal Allergies",
  "Pregnancy Care",
  "Prefer not to say",
] as const;

export type SensitivityOption = (typeof SENSITIVITY_OPTIONS)[number];

export interface RoutineHouseholdInput {
  childrenCount?: number;
  seniorsCount?: number;
  adultsCount?: number;
  sensitivities?: SensitivityOption[];
}

export interface RoutineLifestyleInput {
  commuteMode?: CommuteModeOption;
  departureWindow?: DepartureWindowOption;
  workModality?: WorkModalityOption;
  outdoorHabit?: OutdoorHabitOption;
}

export interface RoutineProfileInput {
  household?: RoutineHouseholdInput;
  routine?: RoutineLifestyleInput;
  skippedSteps?: OnboardingStepKey[];
  fieldProvenance?: Partial<Record<string, FieldProvenance>>;
}

export interface DailyRoutinePlanRequest {
  location?: UserLocation | null;
  profile?: RoutineProfileInput | null;
}

export type DailyPlanSlotId = "morning" | "commute" | "daytime" | "evening";

export type RecommendationCategory =
  | "aqi_safety"
  | "commute"
  | "outdoor_activity"
  | "household_precaution"
  | "pollutant_context"
  | "telemetry_status"
  | "profile_setup";

export type RecommendationSeverity = "critical" | "high" | "moderate" | "info";

export type RecommendationCautionTag =
  | "stale_reading"
  | "aqi_unavailable"
  | "non_medical_notice";

export interface RecommendationItem {
  id: string;
  ruleId: string;
  category: RecommendationCategory;
  targetSlot?: DailyPlanSlotId;
  severity: RecommendationSeverity;
  priorityScore: number;
  title: string;
  guidance: string;
  rationale: string;
  cautionTag?: RecommendationCautionTag;
  dedupeKey: string;
}

export interface DailyPlanSlot {
  slotId: DailyPlanSlotId;
  label: string;
  primaryAction: RecommendationItem | null;
  supportingActions: RecommendationItem[];
  emptyStateNote: string | null;
}

export type RoutineAirQualityState =
  | "FRESH"
  | "STALE"
  | "UNAVAILABLE"
  | "MISSING_LOCATION";

export interface RoutineLocationContextSummary {
  hasLocation: boolean;
  source: LocationSource | null;
  granularity: LocationGranularity | null;
  city: string | null;
  state: string | null;
}

export interface ProfileCompletenessSummary {
  status: "complete" | "partial" | "minimal";
  confirmedDomains: OnboardingStepKey[];
  missingDomains: OnboardingStepKey[];
  skippedSteps: OnboardingStepKey[];
}

export type GuidanceMode = "ai_enhanced" | "deterministic_fallback";

export type AiFallbackReason =
  | "missing_api_key"
  | "timeout"
  | "upstream_error"
  | "invalid_json"
  | "schema_validation_failed"
  | "safety_guardrail_rejected";

export interface DailyPlanSlotAiInsight {
  slotId: DailyPlanSlotId;
  headline: string;
  guidance: string;
}

export interface DailyRoutineAiEnhancement {
  mode: GuidanceMode;
  provider: "gemini" | null;
  model: string | null;
  fallbackReason: AiFallbackReason | null;
  personalizedSummary: string | null;
  pollutantExplanation: string | null;
  precautionNote: string | null;
  slotInsights: Partial<Record<DailyPlanSlotId, DailyPlanSlotAiInsight>>;
}

export interface DailyRoutinePlanResponse {
  engineVersion: "p1c-deterministic-v1";
  generatedAtIso: string;
  locationContext: RoutineLocationContextSummary;
  airQuality: AirQualityResponse | null;
  airQualityState: RoutineAirQualityState;
  severityTier: AirQualitySeverityTier;
  dominantPollutant: PollutantId | null;
  profileCompleteness: ProfileCompletenessSummary;
  dailyPlan: {
    summaryHeadline: string;
    nonMedicalDisclaimer: string;
    slots: DailyPlanSlot[];
  };
  contextualRecommendations: RecommendationItem[];
  aiEnhancement?: DailyRoutineAiEnhancement;
}
