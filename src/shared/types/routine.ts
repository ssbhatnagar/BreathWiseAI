import type { AirQualityResponse, PollutantId } from "@/shared/types/api";
import type { LocationGranularity, LocationSource, UserLocation } from "@/shared/types/location";

export const FIELD_PROVENANCE_VALUES = [
  "default_untouched",
  "user_modified",
  "user_confirmed",
  "skipped",
] as const;

export const MAX_HOUSEHOLD_MEMBERS = 20;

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

export const LIFESTYLE_CATEGORY_OPTIONS = [
  "Office worker",
  "Hybrid worker",
  "Remote worker",
  "Student",
  "Homemaker",
  "Retired",
  "Other",
] as const;

export type LifestyleCategoryOption =
  (typeof LIFESTYLE_CATEGORY_OPTIONS)[number];

export const REVISED_LIFESTYLE_CATEGORY_OPTIONS = [
  "Office Worker",
  "Remote Worker",
  "Student",
  "Homemaker",
  "Retired",
  "Outdoor Activities",
] as const;

export type RevisedLifestyleCategory =
  (typeof REVISED_LIFESTYLE_CATEGORY_OPTIONS)[number];

export interface LifestyleCategoryMemberAssignment {
  category: RevisedLifestyleCategory;
  memberIds: string[];
}

export const P1_MOBILITY_MODE_OPTIONS = [
  "Walking",
  "Cycling",
  "Metro / Rail",
  "Public Bus / Transit",
  "Two-Wheeler / Scooter",
  "Private Car / Cab",
  "Electric Vehicle",
  "Carpool",
  "Multiple Modes",
] as const;

export type P1MobilityModeOption = (typeof P1_MOBILITY_MODE_OPTIONS)[number];

export const VEHICLE_OWNERSHIP_OPTIONS = [
  "Own personal car",
  "Own two-wheeler",
  "Own electric vehicle",
  "Own car and two-wheeler",
  "No personal vehicle",
] as const;

export type VehicleOwnershipOption =
  (typeof VEHICLE_OWNERSHIP_OPTIONS)[number];

export const VEHICLE_FUEL_OPTIONS = [
  "Petrol",
  "Diesel",
  "CNG",
  "Electric",
  "Hybrid",
  "Not applicable",
] as const;

export type VehicleFuelOption = (typeof VEHICLE_FUEL_OPTIONS)[number];

export const RETURN_WINDOW_OPTIONS = [
  "Afternoon (Before 5:00 PM)",
  "Evening Peak (5:00 – 8:00 PM)",
  "Night / Late (After 8:00 PM)",
  "Varies / Irregular",
] as const;

export type ReturnWindowOption = (typeof RETURN_WINDOW_OPTIONS)[number];

export const TRANSPORT_ACCESS_OPTIONS = [
  "Available",
  "Unavailable",
  "Unsure",
] as const;

export type TransportAccessOption = (typeof TRANSPORT_ACCESS_OPTIONS)[number];

export const OUTDOOR_ACTIVITY_OPTIONS = [
  "Walking",
  "Jogging",
  "Cycling",
  "Sports",
  "Outdoor Exercise",
  "Regular Errands",
  "Other",
] as const;

export type OutdoorActivityOption = (typeof OUTDOOR_ACTIVITY_OPTIONS)[number];

export const ACTIVITY_FREQUENCY_OPTIONS = [
  "Daily",
  "3–4 times / week",
  "1–2 times / week",
  "Occasional",
] as const;

export type ActivityFrequencyOption =
  (typeof ACTIVITY_FREQUENCY_OPTIONS)[number];

export const ACTIVITY_TIME_WINDOW_OPTIONS = [
  "Early Morning",
  "Midday",
  "Late Afternoon / Evening",
  "Flexible",
] as const;

export type ActivityTimeWindowOption =
  (typeof ACTIVITY_TIME_WINDOW_OPTIONS)[number];

export const REGULAR_DESTINATION_CATEGORIES = [
  "office",
  "college",
  "errands",
  "community",
  "other",
] as const;

export type RegularDestinationCategory =
  (typeof REGULAR_DESTINATION_CATEGORIES)[number];

export interface RegularDestinationInput {
  status: "confirmed" | "skipped";
  category?: RegularDestinationCategory;
  label?: string;
  city?: string;
  state?: string;
}

export interface SavedHomePlaceInput {
  city?: string;
  state?: string;
  sourceLabel?: string;
}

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

export const HOUSEHOLD_SCHEDULE_FOCUS_OPTIONS = [
  "Young children school runs",
  "Older adults mostly indoors",
  "Work-from-home desk hours",
  "Outdoor domestic errands",
] as const;

export type HouseholdScheduleFocusOption =
  (typeof HOUSEHOLD_SCHEDULE_FOCUS_OPTIONS)[number];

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
  "Indoor Tobacco Smoking",
  "Mosquito Coils / Liquidators",
  "Scented Candles",
  "Solid Fuel / Space Heating",
  "Chemical Cleaners / Sprays",
  "Renovation / Paint / Construction Dust",
  "None of these",
] as const;

export type IndoorEmissionOption = (typeof INDOOR_EMISSION_OPTIONS)[number];

export const CROSS_VENTILATION_OPTIONS = [
  "Cross-breeze windows",
  "Single-side windows only",
  "Mechanical exhaust only",
] as const;

export type CrossVentilationOption =
  (typeof CROSS_VENTILATION_OPTIONS)[number];

export const KITCHEN_EXHAUST_OPTIONS = [
  "Vented chimney / exhaust fan",
  "Window only",
  "No exhaust",
] as const;

export type KitchenExhaustOption = (typeof KITCHEN_EXHAUST_OPTIONS)[number];

export const PURIFIER_USAGE_OPTIONS = [
  "Continuous on hazy days",
  "Sleeping hours only",
  "Occasional / Filter check needed",
  "Not applicable",
] as const;

export type PurifierUsageOption = (typeof PURIFIER_USAGE_OPTIONS)[number];

export const CLEANING_HABIT_OPTIONS = [
  "Wet mop & damp cloth",
  "Dry sweeping / broom",
  "Vacuum + damp wipe",
] as const;

export type CleaningHabitOption = (typeof CLEANING_HABIT_OPTIONS)[number];

export const VENTILATION_TIMING_OPTIONS = [
  "Morning & evening opening",
  "Midday only",
  "Keep mostly sealed",
] as const;

export type VentilationTimingOption =
  (typeof VENTILATION_TIMING_OPTIONS)[number];

export const SUSTAINABILITY_WILLINGNESS_OPTIONS = [
  "Public Transport (Metro / Bus)",
  "Carpooling / Shared Rides",
  "Walking",
  "Cycling",
  "Electric Vehicle Transition",
  "Trip Batching / Errand Loops",
  "Remote / Low-Travel Days",
] as const;

export type SustainabilityWillingnessOption =
  (typeof SUSTAINABILITY_WILLINGNESS_OPTIONS)[number];

export const CURRENT_SUSTAINABLE_HABIT_OPTIONS = [
  "Already use Metro / bus",
  "Walk or cycle short trips",
  "Segregate waste / recycle",
  "Compost organic waste",
  "Save standby electricity / LEDs",
  "Carry reusable bags / bottles",
  "Share household rides",
] as const;

export type CurrentSustainableHabitOption =
  (typeof CURRENT_SUSTAINABLE_HABIT_OPTIONS)[number];

export const WASTE_RECYCLING_OPTIONS = [
  "Segregate & recycle regularly",
  "Occasional recycling",
  "Minimal recycling today",
  "Composting at home",
] as const;

export type WasteRecyclingOption = (typeof WASTE_RECYCLING_OPTIONS)[number];

export const ENERGY_HABIT_OPTIONS = [
  "Actively limit AC & standby loads",
  "Daylight & fans first",
  "High daytime AC / purifier load",
  "Solar / inverter backup used",
] as const;

export type EnergyHabitOption = (typeof ENERGY_HABIT_OPTIONS)[number];

export const SHOPPING_PREFERENCE_OPTIONS = [
  "Local markets & bulk refills",
  "Consolidated scheduled deliveries",
  "Frequent single-item deliveries",
  "Secondhand / repair-first",
] as const;

export type ShoppingPreferenceOption =
  (typeof SHOPPING_PREFERENCE_OPTIONS)[number];

export const COMMUNITY_RESOURCE_OPTIONS = [
  "Nearby Metro / bus stop",
  "Apartment EV charger",
  "Society recycling / e-waste bin",
  "Safe walkable footpaths / cycle track",
  "Neighborhood carpool group",
] as const;

export type CommunityResourceOption =
  (typeof COMMUNITY_RESOURCE_OPTIONS)[number];

export const PRACTICAL_CONSTRAINT_OPTIONS = [
  "Budget-conscious options preferred",
  "Tight schedule / time-limited",
  "Carrying groceries or family passengers",
  "No safe footpath or cycle lane",
  "Irregular working hours",
  "Safety or late-evening lighting concern",
] as const;

export type PracticalConstraintOption =
  (typeof PRACTICAL_CONSTRAINT_OPTIONS)[number];

export const SUSTAINABILITY_GOAL_OPTIONS = [
  "Cut monthly fuel & cab spend",
  "Lower household carbon footprint",
  "Reduce plastic & delivery packaging",
  "Save home electricity",
  "Adopt healthier active errands",
] as const;

export type SustainabilityGoalOption =
  (typeof SUSTAINABILITY_GOAL_OPTIONS)[number];

export const MAX_CUSTOM_NOTE_LENGTH = 500;

export interface RoutineHomeInput {
  homeType?: HomeTypeOption;
  ventilationPreference?: VentilationPreferenceOption;
  purifierStatus?: PurifierStatusOption;
  hasAirPurifier?: boolean;
  indoorEmissions?: IndoorEmissionOption[];
  roomsCount?: number;
  hasBalconyOrTerrace?: boolean;
  crossVentilationSupport?: CrossVentilationOption;
  kitchenExhaustStatus?: KitchenExhaustOption;
  purifierUsageHabit?: PurifierUsageOption;
  indoorPlantsPresent?: boolean;
  cleaningHabit?: CleaningHabitOption;
  ventilationTimingHabit?: VentilationTimingOption;
  homeCustomNotes?: string;
}

export const HOUSEHOLD_MEMBER_AGE_GROUPS = [
  "child",
  "adult",
  "senior",
] as const;

export type HouseholdMemberAgeGroup =
  (typeof HOUSEHOLD_MEMBER_AGE_GROUPS)[number];

export interface HouseholdMemberInput {
  id: string;
  name: string;
  ageGroup: HouseholdMemberAgeGroup;
  sensitivities: SensitivityOption[];
  scheduleFocus?: HouseholdScheduleFocusOption;
  notes?: string;
}

export interface RoutineHouseholdInput {
  childrenCount?: number;
  seniorsCount?: number;
  adultsCount?: number;
  sensitivities?: SensitivityOption[];
  householdScheduleFocus?: HouseholdScheduleFocusOption[];
  hasPetsOrAllergens?: boolean;
  members?: HouseholdMemberInput[];
}

export interface RoutineSustainabilityInput {
  willingAlternatives?: SustainabilityWillingnessOption[];
  currentSustainableHabits?: CurrentSustainableHabitOption[];
  wasteAndRecyclingHabit?: WasteRecyclingOption;
  energyUsageHabit?: EnergyHabitOption;
  shoppingPreference?: ShoppingPreferenceOption;
  communityResources?: CommunityResourceOption[];
  practicalConstraints?: PracticalConstraintOption[];
  sustainabilityGoals?: SustainabilityGoalOption[];
  sustainabilityCustomNotes?: string;
}

export interface RoutineLifestyleInput {
  commuteMode?: CommuteModeOption;
  departureWindow?: DepartureWindowOption;
  workModality?: WorkModalityOption;
  outdoorHabit?: OutdoorHabitOption;
  lifestyleCategory?: LifestyleCategoryOption;
  primaryMobilityMode?: P1MobilityModeOption;
  secondaryModes?: P1MobilityModeOption[];
  alternativeMode?: P1MobilityModeOption;
  vehicleOwnership?: VehicleOwnershipOption;
  vehicleFuelType?: VehicleFuelOption;
  commuteFrequencyDaysPerWeek?: number;
  returnWindow?: ReturnWindowOption;
  publicTransitAccess?: TransportAccessOption;
  carpoolAccess?: TransportAccessOption;
  evChargingAccess?: TransportAccessOption;
  outdoorActivities?: OutdoorActivityOption[];
  activityFrequency?: ActivityFrequencyOption;
  activityTimeWindow?: ActivityTimeWindowOption;
  savedHomeLocation?: SavedHomePlaceInput;
  regularDestination?: RegularDestinationInput;
  oneWayDistanceKm?: number;
  isRoundTrip?: boolean;
  plannedCarpoolOccupants?: number;
  routineCustomNotes?: string;
  lifestyleAssignments?: LifestyleCategoryMemberAssignment[];
}

export interface RoutineProfileInput {
  household?: RoutineHouseholdInput;
  home?: RoutineHomeInput;
  routine?: RoutineLifestyleInput;
  sustainability?: RoutineSustainabilityInput;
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

export interface P1ActionableRecommendation {
  id: string;
  title: string;
  whatToDo: string;
  whyRelevant: string;
  supportingInfo: string;
  nextStep: string;
  assumptionsAndLimitations: string;
}

export type P1AlternativeId =
  | "public_transport"
  | "carpool"
  | "active_travel"
  | "electric_vehicle"
  | "trip_consolidation";

export interface P1MobilityAlternativeRecommendation
  extends P1ActionableRecommendation {
  alternativeId: P1AlternativeId;
  label: string;
  eligibility: "eligible" | "ineligible_or_unverified";
  eligibilityReason: string;
}

export interface P1RoutineSnapshotSummary {
  lifestyleCategory: LifestyleCategoryOption | null;
  primaryMode: P1MobilityModeOption | null;
  mobilityModes: P1MobilityModeOption[];
  commuteFrequencyDaysPerWeek: number | null;
  vehicleOwnership: VehicleOwnershipOption | null;
  vehicleFuelType: VehicleFuelOption | null;
  outdoorActivities: OutdoorActivityOption[];
  activityFrequency: ActivityFrequencyOption | null;
  activityTimeWindow: ActivityTimeWindowOption | null;
  currentLocationLabel: string | null;
  homeLocationLabel: string | null;
  regularDestinationLabel: string | null;
  regularDestinationCategory: RegularDestinationCategory | null;
  routineConfirmedFields: string[];
}

export interface P1OutdoorContextSummary {
  aqi: number | null;
  aqiCategory: string | null;
  severityTier: AirQualitySeverityTier;
  dominantPollutant: PollutantId | null;
  freshness: RoutineAirQualityState;
  stationName: string | null;
  stationCity: string | null;
  stationDistanceKm: number | null;
  observedAt: string | null;
  source: string | null;
  summary: string;
  limitations: string[];
}

export interface P1EmissionsImpactSummary {
  status: SustainabilityImpactStatus | "missing_occupancy";
  isEstimate: true;
  separateFromAqiNotice: string;
  baselineMode: P1MobilityModeOption | null;
  effectiveDistanceKm: number | null;
  isRoundTrip: boolean;
  baselineOccupants: number;
  carpoolOccupants: number | null;
  scenarios: SustainabilityScenarioComparison[];
  unavailableReasons: string[];
  assumptions: string[];
  factorReferences: SustainabilityEmissionFactorReference[];
}

export interface P1LowEmissionGuidanceResponse {
  engineVersion: "p1-low-emission-v1";
  snapshot: P1RoutineSnapshotSummary;
  outdoorContext: P1OutdoorContextSummary;
  outdoorActivityGuidance: P1ActionableRecommendation[];
  mobilityAlternatives: P1MobilityAlternativeRecommendation[];
  emissionsImpact: P1EmissionsImpactSummary;
}

export type UnifiedPillarTag = "routine" | "indoor" | "sustainability";

export type UnifiedPriorityLevel = "urgent" | "recommended" | "optional";

export type UnifiedEvidenceSourceTag =
  | "verified_environment"
  | "user_profile"
  | "both";

export interface UnifiedRecognizedCustomNote {
  domain: UnifiedPillarTag;
  label: string;
  excerpt: string;
}

export interface UnifiedImprovementOpportunity {
  id: string;
  pillar: UnifiedPillarTag;
  headline: string;
  rationale: string;
  feasibility: string;
}

export interface UnifiedActionItem {
  id: string;
  pillar: UnifiedPillarTag;
  priority: UnifiedPriorityLevel;
  title: string;
  action: string;
  whyRelevant: string;
  supportingEvidence: {
    sourceTag: UnifiedEvidenceSourceTag;
    detail: string;
  };
  nextStep: string;
  limitations: string;
}

export interface UnifiedActionPlanResponse {
  engineVersion: "unified-mvp-v1";
  situationOverview: string;
  environmentalContextSummary: string;
  improvementOpportunities: UnifiedImprovementOpportunity[];
  prioritizedActions: UnifiedActionItem[];
  recognizedCustomNotes: UnifiedRecognizedCustomNote[];
  missingInformationNotices: string[];
  conflictResolutionsApplied: string[];
}

export type DailyActionStatusValue = "planned" | "completed" | "skipped";

export interface DailyRoutineAiEnhancement {
  mode: GuidanceMode;
  provider: "gemini" | null;
  model: string | null;
  fallbackReason: AiFallbackReason | null;
  personalizedSummary: string | null;
  pollutantExplanation: string | null;
  precautionNote: string | null;
  slotInsights: Partial<Record<DailyPlanSlotId, DailyPlanSlotAiInsight>>;
  p1LowEmissionSummary?: string | null;
  unifiedOverviewNote?: string | null;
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
  unifiedPlan?: UnifiedActionPlanResponse;
  p1Guidance?: P1LowEmissionGuidanceResponse;
  indoorGuidance?: DailyIndoorGuidanceResponse;
  sustainabilityGuidance?: DailySustainabilityGuidanceResponse;
  aiEnhancement?: DailyRoutineAiEnhancement;
}

export const PILLAR_KEYS = ["p1", "p2", "p3"] as const;

export type PillarKey = (typeof PILLAR_KEYS)[number];

export interface PillarRecommendationItem {
  id: string;
  dropKey: string;
  pillar: PillarKey;
  category: string;
  title: string;
  recommendation: string;
  whyItMatches: string;
  nextStep: string;
  cautionOrLimit?: string;
  memberNames?: string[];
  priority: "high" | "recommended" | "optional";
  tier: "primary" | "additional";
  defaultSelected: boolean;
  sourceMode: "gemini" | "rule_based";
}

export interface CoordinatedPillarBundleRequest
  extends DailyRoutinePlanRequest {
  droppedKeys?: Partial<Record<PillarKey, string[]>>;
  regenerateTarget?: PillarKey | "all";
}

export interface CoordinatedPillarBundleResponse {
  engineVersion: "pillar-bundle-v1";
  generatedAtIso: string;
  generationMode: "gemini" | "deterministic_fallback";
  model: string | null;
  fallbackReason: AiFallbackReason | null;
  locationContext: RoutineLocationContextSummary;
  airQuality: AirQualityResponse | null;
  airQualityState: RoutineAirQualityState;
  severityTier: AirQualitySeverityTier;
  dominantPollutant: PollutantId | null;
  profileCompleteness: ProfileCompletenessSummary;
  pillarOverviewNotes: Record<PillarKey, string>;
  p1Recommendations: PillarRecommendationItem[];
  p2Recommendations: PillarRecommendationItem[];
  p3Recommendations: PillarRecommendationItem[];
  basePlan: DailyRoutinePlanResponse;
}

export interface SelectedPillarRecommendationInput {
  id: string;
  dropKey?: string;
  pillar: PillarKey;
  category: string;
  title: string;
  recommendation: string;
  whyItMatches: string;
  nextStep: string;
  cautionOrLimit?: string;
}

export interface OptimizedFinalPlanRequest {
  location?: UserLocation | null;
  profile?: RoutineProfileInput | null;
  sustainabilityInput?: SustainabilityInput | null;
  selectedP1: SelectedPillarRecommendationInput[];
  selectedP2: SelectedPillarRecommendationInput[];
  selectedP3: SelectedPillarRecommendationInput[];
  droppedKeys?: Partial<Record<PillarKey, string[]>>;
  userEditNotes?: string;
}

export interface OptimizedFinalPlanAction {
  id: string;
  pillar: PillarKey;
  sourceRecommendationId?: string;
  priority: "high" | "recommended" | "optional";
  title: string;
  action: string;
  whyItFitsYou: string;
  nextStep: string;
  evidenceNote: string;
  timingOrFrequency?: string;
  memberNames?: string[];
  limitationOrCondition?: string;
}

export interface OptimizedFinalPlanSlot {
  slotId: DailyPlanSlotId;
  timeWindow: string;
  label: string;
  focus: string;
  actions: string[];
  pillarOrigins: PillarKey[];
}

export interface OptimizedFinalPlanResponse {
  engineVersion: "final-plan-v1";
  generatedAtIso: string;
  mode: GuidanceMode;
  model: string | null;
  fallbackReason: AiFallbackReason | null;
  locationContext: RoutineLocationContextSummary;
  airQuality: AirQualityResponse | null;
  airQualityState: RoutineAirQualityState;
  severityTier: AirQualitySeverityTier;
  dominantPollutant: PollutantId | null;
  headline: string;
  executiveSummary: string;
  environmentVsEmissionsNotice: string;
  includedPillars: PillarKey[];
  prioritizedActions: OptimizedFinalPlanAction[];
  dailySchedule: OptimizedFinalPlanSlot[];
  conflictNotes?: string[];
  emptyPillarNotice?: string | null;
}
