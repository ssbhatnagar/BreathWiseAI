"use client";

import { useSyncExternalStore } from "react";
import {
  appStore,
  clearPersistedAndReset,
  DROP_RECOMMENDATION_ITEM,
  finalPlanEditsSlice,
  finalPlanSlice,
  homeSlice,
  householdSlice,
  lifestyleSlice,
  locationSlice,
  recommendationSelectionSlice,
  RESET_ALL_MVP_STATE,
  selectDerivedHouseholdSummary,
  SET_COORDINATED_BUNDLE,
  type OnboardingLocationOrigin,
  type OnboardingVisualLocation,
  type RootState,
} from "@/frontend/store";
import type { AirQualityResponse } from "@/shared/types/api";
import type { UserLocation } from "@/shared/types/location";
import type {
  ActivityFrequencyOption,
  ActivityTimeWindowOption,
  CleaningHabitOption,
  CommuteModeOption,
  CommunityResourceOption,
  CoordinatedPillarBundleResponse,
  CrossVentilationOption,
  CurrentSustainableHabitOption,
  DailyActionStatusValue,
  DepartureWindowOption,
  EnergyHabitOption,
  FieldProvenance,
  HomeTypeOption,
  HouseholdMemberInput,
  HouseholdScheduleFocusOption,
  IndoorEmissionOption,
  KitchenExhaustOption,
  LifestyleCategoryOption,
  OnboardingStepKey,
  OptimizedFinalPlanResponse,
  OutdoorActivityOption,
  P1MobilityModeOption,
  PillarKey,
  PillarRecommendationItem,
  PracticalConstraintOption,
  PurifierStatusOption,
  PurifierUsageOption,
  RegularDestinationInput,
  ReturnWindowOption,
  RevisedLifestyleCategory,
  RoutineHomeInput,
  RoutineHouseholdInput,
  RoutineLifestyleInput,
  RoutineProfileInput,
  RoutineSustainabilityInput,
  SavedHomePlaceInput,
  SelectedPillarRecommendationInput,
  SensitivityOption,
  ShoppingPreferenceOption,
  SustainabilityGoalOption,
  SustainabilityWillingnessOption,
  TransportAccessOption,
  VehicleFuelOption,
  VehicleOwnershipOption,
  VentilationPreferenceOption,
  VentilationTimingOption,
  WasteRecyclingOption,
  WorkModalityOption,
} from "@/shared/types/routine";

export type {
  OnboardingLocationOrigin,
  OnboardingVisualLocation,
  PurifierStatusOption,
};

export type OnboardingProfileFieldKey =
  | "childrenCount"
  | "seniorsCount"
  | "adultsCount"
  | "sensitivities"
  | "householdScheduleFocus"
  | "hasPetsOrAllergens"
  | "members"
  | "homeType"
  | "roomsCount"
  | "hasBalconyOrTerrace"
  | "crossVentilationSupport"
  | "ventilationPreference"
  | "kitchenExhaustStatus"
  | "purifierStatus"
  | "hasAirPurifier"
  | "purifierUsageHabit"
  | "indoorEmissions"
  | "indoorPlantsPresent"
  | "cleaningHabit"
  | "ventilationTimingHabit"
  | "homeCustomNotes"
  | "commuteMode"
  | "departureWindow"
  | "workModality"
  | "outdoorHabit"
  | "lifestyleCategory"
  | "lifestyleAssignments"
  | "primaryMobilityMode"
  | "secondaryModes"
  | "alternativeMode"
  | "vehicleOwnership"
  | "vehicleFuelType"
  | "commuteFrequencyDaysPerWeek"
  | "returnWindow"
  | "publicTransitAccess"
  | "carpoolAccess"
  | "evChargingAccess"
  | "outdoorActivities"
  | "activityFrequency"
  | "activityTimeWindow"
  | "savedHomeLocation"
  | "regularDestination"
  | "oneWayDistanceKm"
  | "isRoundTrip"
  | "plannedCarpoolOccupants"
  | "routineCustomNotes"
  | "willingAlternatives"
  | "currentSustainableHabits"
  | "wasteAndRecyclingHabit"
  | "energyUsageHabit"
  | "shoppingPreference"
  | "communityResources"
  | "practicalConstraints"
  | "sustainabilityGoals"
  | "sustainabilityCustomNotes";

export interface OnboardingUiDraft {
  visualLocation: OnboardingVisualLocation | null;
  childrenCount: number;
  seniorsCount: number;
  adultsCount: number;
  sensitivities: string[];
  householdScheduleFocus: HouseholdScheduleFocusOption[];
  hasPetsOrAllergens: boolean | null;
  householdMembers: HouseholdMemberInput[];
  homeType: string;
  roomsCount: number | null;
  hasBalconyOrTerrace: boolean | null;
  crossVentilationSupport: CrossVentilationOption | null;
  ventilationPreference: string;
  kitchenExhaustStatus: KitchenExhaustOption | null;
  purifierStatus: PurifierStatusOption;
  hasAirPurifier: boolean;
  purifierUsageHabit: PurifierUsageOption | null;
  indoorEmissions: string[];
  indoorPlantsPresent: boolean | null;
  cleaningHabit: CleaningHabitOption | null;
  ventilationTimingHabit: VentilationTimingOption | null;
  homeCustomNotes: string;
  commuteMode: string;
  departureWindow: string;
  workModality: string;
  outdoorHabit: string;
  lifestyleCategory: LifestyleCategoryOption | null;
  primaryMobilityMode: P1MobilityModeOption | null;
  secondaryModes: P1MobilityModeOption[];
  alternativeMode: P1MobilityModeOption | null;
  vehicleOwnership: VehicleOwnershipOption | null;
  vehicleFuelType: VehicleFuelOption | null;
  commuteFrequencyDaysPerWeek: number | null;
  returnWindow: ReturnWindowOption | null;
  publicTransitAccess: TransportAccessOption | null;
  carpoolAccess: TransportAccessOption | null;
  evChargingAccess: TransportAccessOption | null;
  outdoorActivities: OutdoorActivityOption[];
  activityFrequency: ActivityFrequencyOption | null;
  activityTimeWindow: ActivityTimeWindowOption | null;
  savedHomeLocation: SavedHomePlaceInput | null;
  regularDestination: RegularDestinationInput | null;
  oneWayDistanceKm: number | null;
  isRoundTrip: boolean | null;
  plannedCarpoolOccupants: number | null;
  routineCustomNotes: string;
  willingAlternatives: SustainabilityWillingnessOption[];
  currentSustainableHabits: CurrentSustainableHabitOption[];
  wasteAndRecyclingHabit: WasteRecyclingOption | null;
  energyUsageHabit: EnergyHabitOption | null;
  shoppingPreference: ShoppingPreferenceOption | null;
  communityResources: CommunityResourceOption[];
  practicalConstraints: PracticalConstraintOption[];
  sustainabilityGoals: SustainabilityGoalOption[];
  sustainabilityCustomNotes: string;
}

export interface OnboardingSessionSnapshot {
  draft: OnboardingUiDraft;
  selectedLocation: UserLocation | null;
  locationOrigin: OnboardingLocationOrigin | null;
  latestAirQuality: AirQualityResponse | null;
  locationConfirmed: boolean;
  touchedFields: OnboardingProfileFieldKey[];
  confirmedFields: OnboardingProfileFieldKey[];
  fieldProvenance: Partial<Record<OnboardingProfileFieldKey, FieldProvenance>>;
  skippedSteps: OnboardingStepKey[];
  dailyActionStatuses: Record<string, DailyActionStatusValue>;
  pillarBundle: CoordinatedPillarBundleResponse | null;
  pillarBundleSignature: string | null;
  selectedPillarIds: Record<PillarKey, string[]>;
  droppedRecommendationKeys: Record<PillarKey, string[]>;
  finalPlan: OptimizedFinalPlanResponse | null;
  removedFinalActionIds: string[];
  finalActionNotes: Record<string, string>;
}

const DEFAULT_DRAFT: OnboardingUiDraft = Object.freeze({
  visualLocation: null,
  childrenCount: 0,
  seniorsCount: 0,
  adultsCount: 0,
  sensitivities: [],
  householdScheduleFocus: [],
  hasPetsOrAllergens: null,
  householdMembers: [],
  homeType: "Apartment / High-Rise",
  roomsCount: null,
  hasBalconyOrTerrace: null,
  crossVentilationSupport: null,
  ventilationPreference: "Windows usually open",
  kitchenExhaustStatus: null,
  purifierStatus: "No purifier",
  hasAirPurifier: false,
  purifierUsageHabit: null,
  indoorEmissions: [],
  indoorPlantsPresent: null,
  cleaningHabit: null,
  ventilationTimingHabit: null,
  homeCustomNotes: "",
  commuteMode: "Private Car / Cab",
  departureWindow: "8:00 – 10:00 AM",
  workModality: "Hybrid",
  outdoorHabit: "Morning / Evening Exercise",
  lifestyleCategory: null,
  primaryMobilityMode: null,
  secondaryModes: [],
  alternativeMode: null,
  vehicleOwnership: null,
  vehicleFuelType: null,
  commuteFrequencyDaysPerWeek: null,
  returnWindow: null,
  publicTransitAccess: null,
  carpoolAccess: null,
  evChargingAccess: null,
  outdoorActivities: [],
  activityFrequency: null,
  activityTimeWindow: null,
  savedHomeLocation: null,
  regularDestination: null,
  oneWayDistanceKm: null,
  isRoundTrip: null,
  plannedCarpoolOccupants: null,
  routineCustomNotes: "",
  willingAlternatives: [],
  currentSustainableHabits: [],
  wasteAndRecyclingHabit: null,
  energyUsageHabit: null,
  shoppingPreference: null,
  communityResources: [],
  practicalConstraints: [],
  sustainabilityGoals: [],
  sustainabilityCustomNotes: "",
});

export const DEFAULT_ONBOARDING_DRAFT = DEFAULT_DRAFT;

export const DEFAULT_ONBOARDING_SESSION: OnboardingSessionSnapshot =
  Object.freeze({
    draft: DEFAULT_DRAFT,
    selectedLocation: null,
    locationOrigin: null,
    latestAirQuality: null,
    locationConfirmed: false,
    touchedFields: [],
    confirmedFields: [],
    fieldProvenance: {},
    skippedSteps: [],
    dailyActionStatuses: {},
    pillarBundle: null,
    pillarBundleSignature: null,
    selectedPillarIds: { p1: [], p2: [], p3: [] },
    droppedRecommendationKeys: { p1: [], p2: [], p3: [] },
    finalPlan: null,
    removedFinalActionIds: [],
    finalActionNotes: {},
  });

function resolvePrimaryLegacyCategory(
  categories: readonly RevisedLifestyleCategory[]
): { category: LifestyleCategoryOption | null; modality: WorkModalityOption } {
  if (categories.includes("Office Worker")) {
    return { category: "Office worker", modality: "Office" };
  }
  if (categories.includes("Student")) {
    return { category: "Student", modality: "Office" };
  }
  if (categories.includes("Remote Worker")) {
    return { category: "Remote worker", modality: "Remote / Home" };
  }
  if (categories.includes("Homemaker")) {
    return { category: "Homemaker", modality: "Remote / Home" };
  }
  if (categories.includes("Retired")) {
    return { category: "Retired", modality: "Remote / Home" };
  }
  if (categories.includes("Outdoor Activities")) {
    return { category: "Other", modality: "Remote / Home" };
  }
  return { category: null, modality: "Hybrid" };
}

function projectReduxToSnapshot(state: RootState): OnboardingSessionSnapshot {
  const derivedHousehold = selectDerivedHouseholdSummary(state);
  const { category: mappedCategory, modality: mappedModality } =
    resolvePrimaryLegacyCategory(state.lifestyle.selectedCategories);

  const skippedSteps: OnboardingStepKey[] = [];
  if (state.household.skipped) skippedSteps.push("household");
  if (state.home.skipped) skippedSteps.push("home");
  if (state.lifestyle.skipped) skippedSteps.push("routine");

  const provenance: Partial<Record<OnboardingProfileFieldKey, FieldProvenance>> =
    {};
  if (state.household.members.length > 0 && !state.household.skipped) {
    provenance.members = "user_modified";
    provenance.childrenCount = "user_modified";
    provenance.seniorsCount = "user_modified";
    provenance.adultsCount = "user_modified";
    if (derivedHousehold.sensitivities.length > 0) {
      provenance.sensitivities = "user_modified";
    }
  }
  if (state.household.hasPetsOrAllergens !== null && !state.household.skipped) {
    provenance.hasPetsOrAllergens = "user_modified";
  }

  for (const field of state.home.modifiedFields) {
    provenance[field as OnboardingProfileFieldKey] = "user_modified";
  }

  for (const field of state.lifestyle.modifiedFields) {
    provenance[field as OnboardingProfileFieldKey] = "user_modified";
  }
  if (
    state.lifestyle.selectedCategories.length > 0 &&
    !state.lifestyle.skipped
  ) {
    provenance.lifestyleCategory = "user_modified";
    provenance.lifestyleAssignments = "user_modified";
    provenance.workModality = "user_modified";
  }
  if (
    state.lifestyle.practicalConstraints.length > 0 &&
    !state.lifestyle.skipped
  ) {
    provenance.practicalConstraints = "user_modified";
  }

  const dailyActionStatuses: Record<string, DailyActionStatusValue> = {};
  for (const id of state.finalPlanEdits.plannedActionIds ?? []) {
    dailyActionStatuses[id] = "planned";
  }
  for (const id of state.finalPlanEdits.completedActionIds) {
    dailyActionStatuses[id] = "completed";
  }

  return {
    draft: {
      ...DEFAULT_DRAFT,
      visualLocation: state.location.visualLocation,
      childrenCount: derivedHousehold.childrenCount,
      seniorsCount: derivedHousehold.seniorsCount,
      adultsCount: derivedHousehold.adultsCount,
      sensitivities: derivedHousehold.sensitivities,
      hasPetsOrAllergens: state.household.hasPetsOrAllergens,
      householdMembers: state.household.members,
      homeType: state.home.homeType,
      roomsCount: state.home.roomsCount,
      hasBalconyOrTerrace: state.home.hasBalconyOrTerrace,
      crossVentilationSupport: state.home.crossVentilationSupport,
      ventilationPreference: state.home.ventilationPreference,
      indoorEmissions: state.home.indoorEmissions,
      cleaningHabit: state.home.cleaningHabit,
      indoorPlantsPresent: state.home.indoorPlantsPresent,
      commuteMode: state.lifestyle.commuteMode,
      departureWindow: state.lifestyle.departureWindow,
      workModality: mappedModality,
      lifestyleCategory: mappedCategory,
      primaryMobilityMode: state.lifestyle.primaryMobilityMode,
      secondaryModes: state.lifestyle.secondaryModes,
      commuteFrequencyDaysPerWeek: state.lifestyle.commuteFrequencyDaysPerWeek,
      returnWindow: state.lifestyle.returnWindow,
      vehicleOwnership: state.lifestyle.vehicleOwnership,
      vehicleFuelType: state.lifestyle.vehicleFuelType,
      publicTransitAccess: state.lifestyle.publicTransitAccess,
      carpoolAccess: state.lifestyle.carpoolAccess,
      evChargingAccess: state.lifestyle.evChargingAccess,
      outdoorActivities: state.lifestyle.outdoorActivities,
      activityFrequency: state.lifestyle.activityFrequency,
      activityTimeWindow: state.lifestyle.activityTimeWindow,
      practicalConstraints: state.lifestyle.practicalConstraints,
      routineCustomNotes: state.lifestyle.routineCustomNotes,
    },
    selectedLocation: state.location.selectedLocation,
    locationOrigin: state.location.locationOrigin,
    latestAirQuality: state.location.latestAirQuality,
    locationConfirmed: state.location.locationConfirmed,
    touchedFields: Object.keys(provenance) as OnboardingProfileFieldKey[],
    confirmedFields: Object.keys(provenance) as OnboardingProfileFieldKey[],
    fieldProvenance: provenance,
    skippedSteps,
    dailyActionStatuses,
    pillarBundle: state.recommendationBundle.pillarBundle,
    pillarBundleSignature: state.recommendationBundle.bundleFingerprint,
    selectedPillarIds: state.recommendationSelection.selectedIds,
    droppedRecommendationKeys: state.recommendationSelection.droppedKeys,
    finalPlan: state.finalPlan.report,
    removedFinalActionIds: state.finalPlanEdits.removedActionIds,
    finalActionNotes: state.finalPlanEdits.actionNotes,
  };
}

let cachedStoreState: RootState | null = null;
let cachedSnapshot: OnboardingSessionSnapshot = DEFAULT_ONBOARDING_SESSION;

export function readOnboardingSession(): OnboardingSessionSnapshot {
  if (typeof window === "undefined") {
    return DEFAULT_ONBOARDING_SESSION;
  }
  const currentState = appStore.getState();
  if (cachedStoreState !== currentState) {
    cachedStoreState = currentState;
    cachedSnapshot = projectReduxToSnapshot(currentState);
  }
  return cachedSnapshot;
}

export function readOnboardingDraft(): OnboardingUiDraft {
  return readOnboardingSession().draft;
}

export function subscribeOnboardingDraft(
  onStoreChange: () => void
): () => void {
  return appStore.subscribe(onStoreChange);
}

export function useOnboardingSession(): OnboardingSessionSnapshot {
  return useSyncExternalStore(
    subscribeOnboardingDraft,
    readOnboardingSession,
    () => DEFAULT_ONBOARDING_SESSION
  );
}

export function useOnboardingVisualDraft(): OnboardingUiDraft {
  return useOnboardingSession().draft;
}

export function writeOnboardingVisualLocation(
  location: OnboardingVisualLocation | null
): OnboardingUiDraft {
  if (typeof window === "undefined") {
    return readOnboardingDraft();
  }
  appStore.dispatch(locationSlice.actions.setVisualLocation(location));
  return readOnboardingDraft();
}

export function writeOnboardingLocationContext(params: {
  location: UserLocation | null;
  origin: OnboardingLocationOrigin | null;
  airQuality?: AirQualityResponse | null;
  confirmed?: boolean;
}): OnboardingSessionSnapshot {
  if (typeof window === "undefined") {
    return readOnboardingSession();
  }
  appStore.dispatch(locationSlice.actions.setLocationContext(params));
  return readOnboardingSession();
}

export function writeOnboardingDraftPatch(
  patch: Partial<OnboardingUiDraft>
): OnboardingUiDraft {
  if (typeof window === "undefined") {
    return readOnboardingDraft();
  }
  if (patch.visualLocation !== undefined) {
    appStore.dispatch(
      locationSlice.actions.setVisualLocation(patch.visualLocation)
    );
  }
  const homeKeys = new Set([
    "homeType",
    "roomsCount",
    "hasBalconyOrTerrace",
    "crossVentilationSupport",
    "ventilationPreference",
    "indoorEmissions",
    "cleaningHabit",
    "indoorPlantsPresent",
  ]);
  const homePatch: Record<string, unknown> = {};
  const lifestylePatch: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(patch)) {
    if (key === "visualLocation") continue;
    if (homeKeys.has(key)) {
      homePatch[key] = val;
    } else if (key === "hasPetsOrAllergens") {
      appStore.dispatch(
        householdSlice.actions.setHouseholdPets(val as boolean | null)
      );
    } else {
      lifestylePatch[key] = val;
    }
  }

  if (Object.keys(homePatch).length > 0) {
    appStore.dispatch(homeSlice.actions.patchHomeContext(homePatch));
  }
  if (Object.keys(lifestylePatch).length > 0) {
    appStore.dispatch(lifestyleSlice.actions.patchLifestyle(lifestylePatch));
  }

  return readOnboardingDraft();
}

export function skipOnboardingStep(
  step: OnboardingStepKey
): OnboardingSessionSnapshot {
  if (typeof window === "undefined") {
    return readOnboardingSession();
  }
  if (step === "household") {
    appStore.dispatch(householdSlice.actions.setHouseholdSkipped(true));
  } else if (step === "home") {
    appStore.dispatch(homeSlice.actions.setHomeSkipped(true));
  } else if (step === "routine") {
    appStore.dispatch(lifestyleSlice.actions.setLifestyleSkipped(true));
  }
  return readOnboardingSession();
}

export function confirmReviewedFields(
  fields?: readonly OnboardingProfileFieldKey[]
): OnboardingSessionSnapshot {
  void fields;
  return readOnboardingSession();
}

export function resetOnboardingDraft(): OnboardingUiDraft {
  if (typeof window === "undefined") {
    return DEFAULT_DRAFT;
  }
  appStore.dispatch(RESET_ALL_MVP_STATE());
  clearPersistedAndReset();
  return readOnboardingDraft();
}

/**
 * Builds the validated server RoutineProfileInput directly from centralized Redux state,
 * computing counts strictly from individual household members and passing category-member mappings.
 */
export function buildConfirmedRoutineProfileInputFromRedux(
  state: RootState = appStore.getState()
): RoutineProfileInput {
  const skippedSteps: OnboardingStepKey[] = [];
  if (state.household.skipped) skippedSteps.push("household");
  if (state.home.skipped) skippedSteps.push("home");
  if (state.lifestyle.skipped) skippedSteps.push("routine");

  const provenance: Partial<Record<string, FieldProvenance>> = {};
  const household: RoutineHouseholdInput = {};
  const derived = selectDerivedHouseholdSummary(state);

  if (!state.household.skipped && state.household.members.length > 0) {
    household.members = state.household.members;
    household.childrenCount = derived.childrenCount;
    household.seniorsCount = derived.seniorsCount;
    household.adultsCount = derived.adultsCount;
    provenance.members = "user_modified";
    provenance.childrenCount = "user_modified";
    provenance.seniorsCount = "user_modified";
    provenance.adultsCount = "user_modified";
    if (derived.sensitivities.length > 0) {
      household.sensitivities = derived.sensitivities as SensitivityOption[];
      provenance.sensitivities = "user_modified";
    }
  }
  if (!state.household.skipped && state.household.hasPetsOrAllergens !== null) {
    household.hasPetsOrAllergens = state.household.hasPetsOrAllergens;
    provenance.hasPetsOrAllergens = "user_modified";
  }

  const home: RoutineHomeInput = {};
  if (!state.home.skipped) {
    const homeModified = new Set(state.home.modifiedFields);
    if (homeModified.has("homeType")) {
      home.homeType = state.home.homeType as HomeTypeOption;
      provenance.homeType = "user_modified";
    }
    if (homeModified.has("roomsCount") && state.home.roomsCount !== null) {
      home.roomsCount = state.home.roomsCount;
      provenance.roomsCount = "user_modified";
    }
    if (
      homeModified.has("hasBalconyOrTerrace") &&
      state.home.hasBalconyOrTerrace !== null
    ) {
      home.hasBalconyOrTerrace = state.home.hasBalconyOrTerrace;
      provenance.hasBalconyOrTerrace = "user_modified";
    }
    if (
      homeModified.has("crossVentilationSupport") &&
      state.home.crossVentilationSupport
    ) {
      home.crossVentilationSupport = state.home.crossVentilationSupport;
      provenance.crossVentilationSupport = "user_modified";
    }
    if (homeModified.has("ventilationPreference")) {
      home.ventilationPreference = state.home
        .ventilationPreference as VentilationPreferenceOption;
      provenance.ventilationPreference = "user_modified";
    }
    if (homeModified.has("indoorEmissions")) {
      home.indoorEmissions = state.home
        .indoorEmissions as IndoorEmissionOption[];
      provenance.indoorEmissions = "user_modified";
    }
    if (homeModified.has("cleaningHabit") && state.home.cleaningHabit) {
      home.cleaningHabit = state.home.cleaningHabit;
      provenance.cleaningHabit = "user_modified";
    }
    if (
      homeModified.has("indoorPlantsPresent") &&
      state.home.indoorPlantsPresent !== null
    ) {
      home.indoorPlantsPresent = state.home.indoorPlantsPresent;
      provenance.indoorPlantsPresent = "user_modified";
    }
  }

  const routine: RoutineLifestyleInput = {};
  const sustainability: RoutineSustainabilityInput = {};

  if (!state.lifestyle.skipped) {
    const lsModified = new Set(state.lifestyle.modifiedFields);
    const activeCats = state.lifestyle.selectedCategories;
    const { category, modality } = resolvePrimaryLegacyCategory(activeCats);

    if (activeCats.length > 0) {
      routine.lifestyleAssignments = activeCats.map((cat) => ({
        category: cat,
        memberIds: state.lifestyle.categoryMemberIds[cat] ?? [],
      }));
      provenance.lifestyleAssignments = "user_modified";
      if (category) {
        routine.lifestyleCategory = category;
        provenance.lifestyleCategory = "user_modified";
      }
      routine.workModality = modality;
      provenance.workModality = "user_modified";
    }

    const hasCommuterRole =
      activeCats.includes("Office Worker") || activeCats.includes("Student");

    if (hasCommuterRole && lsModified.has("commuteMode")) {
      routine.commuteMode = state.lifestyle.commuteMode as CommuteModeOption;
      provenance.commuteMode = "user_modified";
    }
    if (
      hasCommuterRole &&
      lsModified.has("primaryMobilityMode") &&
      state.lifestyle.primaryMobilityMode
    ) {
      routine.primaryMobilityMode = state.lifestyle.primaryMobilityMode;
      provenance.primaryMobilityMode = "user_modified";
    }
    if (hasCommuterRole && lsModified.has("secondaryModes")) {
      routine.secondaryModes = state.lifestyle.secondaryModes;
      provenance.secondaryModes = "user_modified";
    }
    if (hasCommuterRole && lsModified.has("departureWindow")) {
      routine.departureWindow = state.lifestyle
        .departureWindow as DepartureWindowOption;
      provenance.departureWindow = "user_modified";
    }
    if (
      hasCommuterRole &&
      lsModified.has("commuteFrequencyDaysPerWeek") &&
      state.lifestyle.commuteFrequencyDaysPerWeek !== null
    ) {
      routine.commuteFrequencyDaysPerWeek =
        state.lifestyle.commuteFrequencyDaysPerWeek;
      provenance.commuteFrequencyDaysPerWeek = "user_modified";
    }
    if (hasCommuterRole && lsModified.has("returnWindow") && state.lifestyle.returnWindow) {
      routine.returnWindow = state.lifestyle.returnWindow;
      provenance.returnWindow = "user_modified";
    }

    if (lsModified.has("vehicleOwnership") && state.lifestyle.vehicleOwnership) {
      routine.vehicleOwnership = state.lifestyle.vehicleOwnership;
      provenance.vehicleOwnership = "user_modified";
    }
    if (
      state.lifestyle.vehicleOwnership !== "No personal vehicle" &&
      lsModified.has("vehicleFuelType") &&
      state.lifestyle.vehicleFuelType
    ) {
      routine.vehicleFuelType = state.lifestyle.vehicleFuelType;
      provenance.vehicleFuelType = "user_modified";
    }
    if (
      lsModified.has("publicTransitAccess") &&
      state.lifestyle.publicTransitAccess
    ) {
      routine.publicTransitAccess = state.lifestyle.publicTransitAccess;
      provenance.publicTransitAccess = "user_modified";
    }
    if (lsModified.has("carpoolAccess") && state.lifestyle.carpoolAccess) {
      routine.carpoolAccess = state.lifestyle.carpoolAccess;
      provenance.carpoolAccess = "user_modified";
    }
    if (
      state.lifestyle.vehicleOwnership !== "No personal vehicle" &&
      lsModified.has("evChargingAccess") &&
      state.lifestyle.evChargingAccess
    ) {
      routine.evChargingAccess = state.lifestyle.evChargingAccess;
      provenance.evChargingAccess = "user_modified";
    }

    if (
      activeCats.includes("Outdoor Activities") &&
      lsModified.has("outdoorActivities") &&
      state.lifestyle.outdoorActivities.length > 0
    ) {
      routine.outdoorActivities = state.lifestyle.outdoorActivities;
      provenance.outdoorActivities = "user_modified";
    }
    if (
      activeCats.includes("Outdoor Activities") &&
      lsModified.has("activityTimeWindow") &&
      state.lifestyle.activityTimeWindow
    ) {
      routine.activityTimeWindow = state.lifestyle.activityTimeWindow;
      provenance.activityTimeWindow = "user_modified";
    }

    const trimmedNote = state.lifestyle.routineCustomNotes.trim();
    if (trimmedNote.length > 0) {
      routine.routineCustomNotes = trimmedNote;
      provenance.routineCustomNotes = "user_modified";
    }

    if (state.lifestyle.practicalConstraints.length > 0) {
      sustainability.practicalConstraints =
        state.lifestyle.practicalConstraints;
      provenance.practicalConstraints = "user_modified";
    }
  }

  return {
    ...(Object.keys(household).length > 0 ? { household } : {}),
    ...(Object.keys(home).length > 0 ? { home } : {}),
    ...(Object.keys(routine).length > 0 ? { routine } : {}),
    ...(Object.keys(sustainability).length > 0 ? { sustainability } : {}),
    skippedSteps,
    fieldProvenance: provenance,
  };
}

export function buildConfirmedRoutineProfileInput(
  session?: OnboardingSessionSnapshot
): RoutineProfileInput {
  if (typeof window === "undefined" && session === DEFAULT_ONBOARDING_SESSION) {
    return { skippedSteps: [], fieldProvenance: {} };
  }
  return buildConfirmedRoutineProfileInputFromRedux(appStore.getState());
}

export function computeProfileFingerprintFromRedux(
  state: RootState = appStore.getState()
): string {
  const profile = buildConfirmedRoutineProfileInputFromRedux(state);
  return JSON.stringify({
    loc: state.location.selectedLocation
      ? {
          lat: state.location.selectedLocation.latitude,
          lon: state.location.selectedLocation.longitude,
          city: state.location.selectedLocation.city ?? null,
        }
      : null,
    profile,
  });
}

export function computeProfileFingerprint(
  session?: OnboardingSessionSnapshot
): string {
  void session;
  return computeProfileFingerprintFromRedux(appStore.getState());
}

export function getSelectedRecommendationsForPillar(
  session: OnboardingSessionSnapshot,
  pillar: PillarKey
): SelectedPillarRecommendationInput[] {
  const bundle = session.pillarBundle;
  if (!bundle) return [];
  const listByPillar: Record<PillarKey, typeof bundle.p1Recommendations> = {
    p1: bundle.p1Recommendations,
    p2: bundle.p2Recommendations,
    p3: bundle.p3Recommendations,
  };
  const list = listByPillar[pillar];
  const selectedSet = new Set(session.selectedPillarIds[pillar]);
  return list
    .filter((item) => selectedSet.has(item.id))
    .map((item) => ({
      id: item.id,
      dropKey: item.dropKey,
      pillar: item.pillar,
      category: item.category,
      title: item.title,
      recommendation: item.recommendation,
      whyItMatches: item.whyItMatches,
      nextStep: item.nextStep,
      ...(item.cautionOrLimit ? { cautionOrLimit: item.cautionOrLimit } : {}),
    }));
}

export function storePillarBundle(
  bundle: CoordinatedPillarBundleResponse,
  signature: string,
  regenerateTarget: PillarKey | "all" = "all"
) {
  appStore.dispatch(
    SET_COORDINATED_BUNDLE({
      bundle,
      fingerprint: signature,
      regenerateTarget,
    })
  );
}

export function toggleRecommendationSelection(pillar: PillarKey, id: string) {
  appStore.dispatch(
    recommendationSelectionSlice.actions.toggleSelectRecommendation({
      pillar,
      id,
    })
  );
}

export function dropPillarRecommendation(
  pillar: PillarKey,
  item: PillarRecommendationItem
) {
  appStore.dispatch(DROP_RECOMMENDATION_ITEM({ pillar, item }));
}

export function storeFinalPlan(report: OptimizedFinalPlanResponse) {
  const selectedIds = appStore.getState().recommendationSelection.selectedIds;
  appStore.dispatch(
    finalPlanSlice.actions.setFinalPlanReport({
      report,
      selectionSignature: JSON.stringify(selectedIds),
    })
  );
  appStore.dispatch(
    finalPlanEditsSlice.actions.syncOrderFromReport(
      report.prioritizedActions.map((a) => a.id)
    )
  );
}

export function setDailyActionStatus(
  actionId: string,
  status: DailyActionStatusValue | null
) {
  if (typeof window === "undefined") {
    return;
  }
  appStore.dispatch(
    finalPlanEditsSlice.actions.setFinalActionDailyStatus({
      id: actionId,
      status,
    })
  );
}

export function removeFinalAction(actionId: string) {
  appStore.dispatch(finalPlanEditsSlice.actions.removeFinalPlanAction(actionId));
}

export function updateFinalActionNote(actionId: string, note: string) {
  appStore.dispatch(
    finalPlanEditsSlice.actions.updateFinalPlanActionNote({
      id: actionId,
      note,
    })
  );
}
