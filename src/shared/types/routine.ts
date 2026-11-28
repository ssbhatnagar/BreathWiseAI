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

export const HOME_TYPE_OPTIONS = [
  "Apartment / High-Rise",
  "Independent House",
  "Other / Multi-level Studio",
  "Balcony / Open Terrace",
] as const;

export type HomeTypeOption = (typeof HOME_TYPE_OPTIONS)[number];

export const VENTILATION_PREFERENCE_OPTIONS = [
  "Windows usually open",
  "Sealed during smog",
] as const;

export type VentilationPreferenceOption =
  (typeof VENTILATION_PREFERENCE_OPTIONS)[number];

export const PURIFIER_STATUS_OPTIONS = [
  "Yes, active",
  "Planning to buy",
  "No purifier",
] as const;

export type PurifierStatusOption = (typeof PURIFIER_STATUS_OPTIONS)[number];

export const INDOOR_EMISSION_OPTIONS = [
  "Gas / Open Flame Cooking",
  "Incense / Dhoop",
  "Nearby Traffic / Smoke",
  "None of these",
] as const;

export type IndoorEmissionOption = (typeof INDOOR_EMISSION_OPTIONS)[number];

export interface RoutineHomeInput {
  homeType?: HomeTypeOption;
  ventilationPreference?: VentilationPreferenceOption;
  purifierStatus?: PurifierStatusOption;
  hasAirPurifier?: boolean;
  indoorEmissions?: IndoorEmissionOption[];
}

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
  home?: RoutineHomeInput;
  routine?: RoutineLifestyleInput;
  skippedSteps?: OnboardingStepKey[];
  fieldProvenance?: Partial<Record<string, FieldProvenance>>;
}

export interface DailyRoutinePlanRequest {
  location?: UserLocation | null;
  profile?: RoutineProfileInput | null;
  sustainabilityInput?: SustainabilityInput | null;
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

export type IndoorGuidanceCategory =
  | "general_precaution"
  | "ventilation"
  | "purifier"
  | "emission_source";

export interface IndoorGuidanceRecommendation {
  id: string;
  ruleId: string;
  category: IndoorGuidanceCategory;
  severity: RecommendationSeverity;
  priorityScore: number;
  title: string;
  guidance: string;
  rationale: string;
  cautionTag?: RecommendationCautionTag;
  dedupeKey: string;
}

export type HomeContextStatus =
  | "confirmed"
  | "partial"
  | "skipped"
  | "not_provided";

export interface DailyIndoorGuidanceResponse {
  engineVersion: "p2-deterministic-v1";
  summaryHeadline: string;
  measurementNotice: string;
  homeContextStatus: HomeContextStatus;
  confirmedHomeFields: string[];
  recommendations: IndoorGuidanceRecommendation[];
}

export type SustainabilityCategory =
  | "public_transport"
  | "carpool"
  | "trip_consolidation"
  | "sustainable_home"
  | "lifestyle";

export interface SustainabilityRecommendation {
  id: string;
  ruleId: string;
  category: SustainabilityCategory;
  severity: RecommendationSeverity;
  priorityScore: number;
  title: string;
  guidance: string;
  rationale: string;
  cautionTag?: RecommendationCautionTag;
  dedupeKey: string;
}

export type SustainabilityContextStatus =
  | "confirmed"
  | "partial"
  | "skipped"
  | "not_provided";

export type SustainabilityImpactStatus =
  | "calculated"
  | "missing_distance"
  | "zero_or_invalid_distance"
  | "missing_commute_mode"
  | "already_low_emission"
  | "missing_emission_factor";

export interface SustainabilityInput {
  commuteDistanceKm?: number;
  isRoundTrip?: boolean;
  carpoolOccupants?: number;
}

export interface SustainabilityEmissionFactorReference {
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

export interface SustainabilityScenarioComparison {
  id: "public_transit" | "carpool" | "trip_avoidance";
  label: string;
  baselineScenario: string;
  alternativeScenario: string;
  baselineFactorKgPerKm: number;
  alternativeFactorKgPerKm: number;
  baselineUnit: "kg CO2 / vehicle-km" | "kg CO2 / pax-km";
  alternativeUnit: "kg CO2 / vehicle-km" | "kg CO2 / pax-km";
  estimatedSavingsKgCo2: number;
  unit: "kg CO2";
  explanation: string;
}

export interface SustainabilityImpactEstimate {
  status: SustainabilityImpactStatus;
  isEstimate: true;
  measurementLabel: "Estimated Potential Savings — Not Measured CO2 Reduction";
  reason: string | null;
  baselineMode: CommuteModeOption | null;
  effectiveDistanceKm: number | null;
  isRoundTrip: boolean;
  carpoolOccupants: number;
  primaryScenarioId: SustainabilityScenarioComparison["id"] | null;
  estimatedSavingsKgCo2: number | null;
  unit: "kg CO2" | null;
  assumptions: string[];
  factorReferences: SustainabilityEmissionFactorReference[];
  scenarios: SustainabilityScenarioComparison[];
}

export interface DailySustainabilityGuidanceResponse {
  engineVersion: "p3-deterministic-v1";
  summaryHeadline: string;
  estimateDisclaimer: string;
  contextStatus: SustainabilityContextStatus;
  confirmedInputs: string[];
  recommendations: SustainabilityRecommendation[];
  impactEstimate: SustainabilityImpactEstimate;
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
  indoorSummary?: string | null;
  indoorCategoryNotes?: Partial<Record<IndoorGuidanceCategory, string>>;
  sustainabilitySummary?: string | null;
  sustainabilityCategoryNotes?: Partial<Record<SustainabilityCategory, string>>;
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
  indoorGuidance?: DailyIndoorGuidanceResponse;
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse;
  aiEnhancement?: DailyRoutineAiEnhancement;
}
