import {
  createAction,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type { AirQualityResponse } from "@/shared/types/api";
import type { UserLocation } from "@/shared/types/location";
import type {
  ActivityFrequencyOption,
  ActivityTimeWindowOption,
  CleaningHabitOption,
  CoordinatedPillarBundleResponse,
  CrossVentilationOption,
  HouseholdMemberAgeGroup,
  HouseholdMemberInput,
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
  SavedHomePlaceInput,
  SensitivityOption,
  TransportAccessOption,
  VehicleFuelOption,
  VehicleOwnershipOption,
  KitchenExhaustOption,
  VentilationTimingOption,
  CommunityResourceOption,
  CurrentSustainableHabitOption,
  DailyActionStatusValue,
  EnergyHabitOption,
  ShoppingPreferenceOption,
  SustainabilityGoalOption,
  SustainabilityWillingnessOption,
  WasteRecyclingOption,
  HouseholdScheduleFocusOption,
} from "@/shared/types/routine";

export interface OnboardingVisualLocation {
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export type OnboardingLocationOrigin = "gps" | "manual_city_reference";

export const HYDRATE_PERSISTED_STATE = createAction<Partial<PersistedMvpPayload>>(
  "mvp/hydratePersistedState"
);

export const MARK_CLIENT_HYDRATED = createAction("mvp/markClientHydrated");

export const RESET_ALL_MVP_STATE = createAction("mvp/resetAll");

/* 1. Location Slice */
export interface LocationState {
  selectedLocation: UserLocation | null;
  locationOrigin: OnboardingLocationOrigin | null;
  latestAirQuality: AirQualityResponse | null;
  locationConfirmed: boolean;
  visualLocation: OnboardingVisualLocation | null;
}

export const initialLocationState: LocationState = {
  selectedLocation: null,
  locationOrigin: null,
  latestAirQuality: null,
  locationConfirmed: false,
  visualLocation: null,
};

export const locationSlice = createSlice({
  name: "location",
  initialState: initialLocationState,
  reducers: {
    setLocationContext(
      state,
      action: PayloadAction<{
        location: UserLocation | null;
        origin: OnboardingLocationOrigin | null;
        airQuality?: AirQualityResponse | null;
        confirmed?: boolean;
      }>
    ) {
      const { location, origin, airQuality, confirmed } = action.payload;
      const changed =
        state.selectedLocation?.latitude !== location?.latitude ||
        state.selectedLocation?.longitude !== location?.longitude ||
        state.selectedLocation?.city !== location?.city;

      state.selectedLocation = location;
      state.locationOrigin = origin;
      if (location) {
        state.visualLocation = {
          city: location.city ?? null,
          state: location.state ?? null,
          country: location.country ?? null,
        };
      }
      if (airQuality !== undefined) {
        state.latestAirQuality = airQuality;
      } else if (changed) {
        state.latestAirQuality = null;
      }
      if (confirmed !== undefined) {
        state.locationConfirmed = confirmed;
      } else if (changed || !location) {
        state.locationConfirmed = false;
      }
    },
    setVisualLocation(
      state,
      action: PayloadAction<OnboardingVisualLocation | null>
    ) {
      state.visualLocation = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.location) {
          return { ...state, ...action.payload.location };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialLocationState);
  },
});

/* 2. Individual Household Profiles Slice (newest member always added at top) */
export interface HouseholdState {
  members: HouseholdMemberInput[];
  hasPetsOrAllergens: boolean | null;
  skipped: boolean;
}

export const initialHouseholdState: HouseholdState = {
  members: [],
  hasPetsOrAllergens: null,
  skipped: false,
};

function sanitizeMemberSensitivities(
  ageGroup: HouseholdMemberAgeGroup,
  sensitivities: SensitivityOption[]
): SensitivityOption[] {
  if (ageGroup !== "child") {
    return sensitivities;
  }
  return sensitivities.filter((s) => s !== "Pregnancy Care");
}

export const householdSlice = createSlice({
  name: "household",
  initialState: initialHouseholdState,
  reducers: {
    addHouseholdMemberTop(
      state,
      action: PayloadAction<{ ageGroup: HouseholdMemberAgeGroup; id: string }>
    ) {
      const { ageGroup, id } = action.payload;
      const sameGroupCount =
        state.members.filter((m) => m.ageGroup === ageGroup).length + 1;
      const ageLabelMap: Record<HouseholdMemberAgeGroup, string> = {
        child: "Child",
        senior: "Senior",
        adult: "Adult",
      };
      const defaultName = `${ageLabelMap[ageGroup]} ${sameGroupCount}`;

      state.members = [
        {
          id,
          name: defaultName,
          ageGroup,
          sensitivities: [],
        },
        ...state.members,
      ];
      state.skipped = false;
    },
    updateHouseholdMember(
      state,
      action: PayloadAction<{
        id: string;
        patch: Partial<Omit<HouseholdMemberInput, "id" | "ageGroup">>;
      }>
    ) {
      const idx = state.members.findIndex((m) => m.id === action.payload.id);
      if (idx !== -1) {
        const current = state.members[idx];
        const nextSensitivities = action.payload.patch.sensitivities
          ? sanitizeMemberSensitivities(
              current.ageGroup,
              action.payload.patch.sensitivities
            )
          : current.sensitivities;
        state.members[idx] = {
          ...current,
          ...action.payload.patch,
          sensitivities: nextSensitivities,
        };
        state.skipped = false;
      }
    },
    removeHouseholdMember(state, action: PayloadAction<string>) {
      state.members = state.members.filter((m) => m.id !== action.payload);
      state.skipped = false;
    },
    setHouseholdPets(state, action: PayloadAction<boolean | null>) {
      state.hasPetsOrAllergens = action.payload;
      state.skipped = false;
    },
    setHouseholdSkipped(state, action: PayloadAction<boolean>) {
      state.skipped = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.household) {
          const merged = { ...state, ...action.payload.household };
          return {
            ...merged,
            members: Array.isArray(merged.members)
              ? merged.members.map((m) => ({
                  ...m,
                  sensitivities: sanitizeMemberSensitivities(
                    m.ageGroup,
                    Array.isArray(m.sensitivities) ? m.sensitivities : []
                  ),
                }))
              : [],
          };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialHouseholdState);
  },
});

/* 3. Home Context Slice (Strictly retained 4 cards: Layout/Rooms, Windows/Balcony/Ventilation, Kitchen/Sources, Cleaning/Plants) */
export interface HomeContextState {
  homeType: string;
  roomsCount: number | null;
  hasBalconyOrTerrace: boolean | null;
  crossVentilationSupport: CrossVentilationOption | null;
  ventilationPreference: string;
  indoorEmissions: string[];
  cleaningHabit: CleaningHabitOption | null;
  indoorPlantsPresent: boolean | null;
  modifiedFields: string[];
  skipped: boolean;
}

export const initialHomeContextState: HomeContextState = {
  homeType: "Apartment / High-Rise",
  roomsCount: null,
  hasBalconyOrTerrace: null,
  crossVentilationSupport: null,
  ventilationPreference: "Windows usually open",
  indoorEmissions: [],
  cleaningHabit: null,
  indoorPlantsPresent: null,
  modifiedFields: [],
  skipped: false,
};

export const homeSlice = createSlice({
  name: "home",
  initialState: initialHomeContextState,
  reducers: {
    patchHomeContext(state, action: PayloadAction<Partial<HomeContextState>>) {
      const keys = Object.keys(action.payload).filter(
        (k) => k !== "modifiedFields" && k !== "skipped"
      );
      Object.assign(state, action.payload);
      state.modifiedFields = Array.from(
        new Set([...state.modifiedFields, ...keys])
      );
      state.skipped = false;
    },
    setHomeSkipped(state, action: PayloadAction<boolean>) {
      state.skipped = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.home) {
          return { ...state, ...action.payload.home };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialHomeContextState);
  },
});

/* 4. Lifestyle Category-to-Member Associations & Adaptive Routine Slice */
export interface LifestyleState {
  selectedCategories: RevisedLifestyleCategory[];
  categoryMemberIds: Partial<Record<RevisedLifestyleCategory, string[]>>;
  commuteMode: string;
  departureWindow: string;
  primaryMobilityMode: P1MobilityModeOption | null;
  secondaryModes: P1MobilityModeOption[];
  commuteFrequencyDaysPerWeek: number | null;
  returnWindow: ReturnWindowOption | null;
  vehicleOwnership: VehicleOwnershipOption | null;
  vehicleFuelType: VehicleFuelOption | null;
  publicTransitAccess: TransportAccessOption | null;
  carpoolAccess: TransportAccessOption | null;
  evChargingAccess: TransportAccessOption | null;
  outdoorActivities: OutdoorActivityOption[];
  activityFrequency: ActivityFrequencyOption | null;
  activityTimeWindow: ActivityTimeWindowOption | null;
  practicalConstraints: PracticalConstraintOption[];
  routineCustomNotes: string;
  modifiedFields: string[];
  skipped: boolean;
}

export const initialLifestyleState: LifestyleState = {
  selectedCategories: [],
  categoryMemberIds: {},
  commuteMode: "Private Car / Cab",
  departureWindow: "8:00 – 10:00 AM",
  primaryMobilityMode: null,
  secondaryModes: [],
  commuteFrequencyDaysPerWeek: null,
  returnWindow: null,
  vehicleOwnership: null,
  vehicleFuelType: null,
  publicTransitAccess: null,
  carpoolAccess: null,
  evChargingAccess: null,
  outdoorActivities: [],
  activityFrequency: null,
  activityTimeWindow: null,
  practicalConstraints: [],
  routineCustomNotes: "",
  modifiedFields: [],
  skipped: false,
};

export const lifestyleSlice = createSlice({
  name: "lifestyle",
  initialState: initialLifestyleState,
  reducers: {
    toggleLifestyleCategory(
      state,
      action: PayloadAction<{
        category: RevisedLifestyleCategory;
        availableMemberIds: string[];
      }>
    ) {
      const { category, availableMemberIds } = action.payload;
      const exists = state.selectedCategories.includes(category);
      if (exists) {
        state.selectedCategories = state.selectedCategories.filter(
          (c) => c !== category
        );
      } else {
        state.selectedCategories = [...state.selectedCategories, category];
        // Pre-associate only when there is a single household member for zero friction
        if (
          availableMemberIds.length === 1 &&
          (!state.categoryMemberIds[category] ||
            state.categoryMemberIds[category]?.length === 0)
        ) {
          state.categoryMemberIds[category] = [availableMemberIds[0]];
        }
      }
      state.modifiedFields = Array.from(
        new Set([...state.modifiedFields, "lifestyleAssignments", "lifestyleCategory"])
      );
      state.skipped = false;
    },
    toggleCategoryMember(
      state,
      action: PayloadAction<{
        category: RevisedLifestyleCategory;
        memberId: string;
      }>
    ) {
      const { category, memberId } = action.payload;
      const existing = state.categoryMemberIds[category] ?? [];
      state.categoryMemberIds[category] = existing.includes(memberId)
        ? existing.filter((id) => id !== memberId)
        : [...existing, memberId];
      state.modifiedFields = Array.from(
        new Set([...state.modifiedFields, "lifestyleAssignments"])
      );
      state.skipped = false;
    },
    patchLifestyle(state, action: PayloadAction<Partial<LifestyleState>>) {
      const keys = Object.keys(action.payload).filter(
        (k) => k !== "modifiedFields" && k !== "skipped"
      );
      Object.assign(state, action.payload);
      if (action.payload.vehicleOwnership === "No personal vehicle") {
        state.vehicleFuelType = null;
        state.evChargingAccess = null;
      }
      state.modifiedFields = Array.from(
        new Set([...state.modifiedFields, ...keys])
      );
      state.skipped = false;
    },
    setLifestyleSkipped(state, action: PayloadAction<boolean>) {
      state.skipped = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.lifestyle) {
          const merged = { ...state, ...action.payload.lifestyle };
          return {
            ...merged,
            selectedCategories: Array.isArray(merged.selectedCategories)
              ? merged.selectedCategories
              : [],
            categoryMemberIds:
              merged.categoryMemberIds &&
              typeof merged.categoryMemberIds === "object"
                ? merged.categoryMemberIds
                : {},
            outdoorActivities: Array.isArray(merged.outdoorActivities)
              ? merged.outdoorActivities
              : [],
            practicalConstraints: Array.isArray(merged.practicalConstraints)
              ? merged.practicalConstraints
              : [],
            routineCustomNotes:
              typeof merged.routineCustomNotes === "string"
                ? merged.routineCustomNotes
                : "",
            modifiedFields: Array.isArray(merged.modifiedFields)
              ? merged.modifiedFields
              : [],
          };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialLifestyleState);
  },
});

/* 5 & 6. Generated Recommendation Bundle + Selections / Dropped Keys Slices */
export interface RecommendationBundleState {
  pillarBundle: CoordinatedPillarBundleResponse | null;
  bundleFingerprint: string | null;
  clientHydrated?: boolean;
}

export const initialRecommendationBundleState: RecommendationBundleState = {
  pillarBundle: null,
  bundleFingerprint: null,
  clientHydrated: false,
};

export const SET_COORDINATED_BUNDLE = createAction<{
  bundle: CoordinatedPillarBundleResponse;
  fingerprint: string;
  regenerateTarget: PillarKey | "all";
}>("recommendations/setCoordinatedBundle");

export const DROP_RECOMMENDATION_ITEM = createAction<{
  pillar: PillarKey;
  item: PillarRecommendationItem;
}>("recommendations/dropItem");

function isDroppedRec(
  item: PillarRecommendationItem,
  droppedKeys: readonly string[]
): boolean {
  const droppedSet = new Set(droppedKeys.map((k) => k.toLowerCase()));
  return (
    droppedSet.has(item.id.toLowerCase()) ||
    droppedSet.has(item.dropKey.toLowerCase())
  );
}

export const recommendationBundleSlice = createSlice({
  name: "recommendationBundle",
  initialState: initialRecommendationBundleState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(SET_COORDINATED_BUNDLE, (state, action) => {
        const { bundle, fingerprint, regenerateTarget } = action.payload;
        if (regenerateTarget === "all" || !state.pillarBundle) {
          state.pillarBundle = bundle;
        } else {
          const fieldMap: Record<
            PillarKey,
            "p1Recommendations" | "p2Recommendations" | "p3Recommendations"
          > = {
            p1: "p1Recommendations",
            p2: "p2Recommendations",
            p3: "p3Recommendations",
          };
          const field = fieldMap[regenerateTarget];
          state.pillarBundle = {
            ...bundle,
            p1Recommendations: state.pillarBundle.p1Recommendations,
            p2Recommendations: state.pillarBundle.p2Recommendations,
            p3Recommendations: state.pillarBundle.p3Recommendations,
            [field]: bundle[field],
          };
        }
        state.bundleFingerprint = fingerprint;
      })
      .addCase(DROP_RECOMMENDATION_ITEM, (state, action) => {
        if (!state.pillarBundle) return;
        const { pillar, item } = action.payload;
        const fieldMap: Record<
          PillarKey,
          "p1Recommendations" | "p2Recommendations" | "p3Recommendations"
        > = {
          p1: "p1Recommendations",
          p2: "p2Recommendations",
          p3: "p3Recommendations",
        };
        const field = fieldMap[pillar];
        state.pillarBundle[field] = state.pillarBundle[field].filter(
          (entry) => entry.id !== item.id
        );
      })
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.recommendationBundle) {
          return {
            ...state,
            ...action.payload.recommendationBundle,
            clientHydrated: true,
          };
        }
        state.clientHydrated = true;
      })
      .addCase(MARK_CLIENT_HYDRATED, (state) => {
        state.clientHydrated = true;
      })
      .addCase(RESET_ALL_MVP_STATE, () => ({
        ...initialRecommendationBundleState,
        clientHydrated: true,
      }));
  },
});

export interface RecommendationSelectionState {
  selectedIds: Record<PillarKey, string[]>;
  droppedKeys: Record<PillarKey, string[]>;
}

export const initialRecommendationSelectionState: RecommendationSelectionState = {
  selectedIds: { p1: [], p2: [], p3: [] },
  droppedKeys: { p1: [], p2: [], p3: [] },
};

export const recommendationSelectionSlice = createSlice({
  name: "recommendationSelection",
  initialState: initialRecommendationSelectionState,
  reducers: {
    toggleSelectRecommendation(
      state,
      action: PayloadAction<{ pillar: PillarKey; id: string }>
    ) {
      const { pillar, id } = action.payload;
      const current = state.selectedIds[pillar];
      state.selectedIds[pillar] = current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id];
    },
    clearAllDroppedInPillar(state, action: PayloadAction<PillarKey>) {
      state.droppedKeys[action.payload] = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(SET_COORDINATED_BUNDLE, (state, action) => {
        const { bundle, regenerateTarget } = action.payload;
        const pickDefaults = (
          items: PillarRecommendationItem[],
          pillar: PillarKey
        ) =>
          items
            .filter((item) => !isDroppedRec(item, state.droppedKeys[pillar]))
            .filter((item) => item.defaultSelected)
            .map((item) => item.id);

        if (regenerateTarget === "all" || regenerateTarget === "p1") {
          state.selectedIds.p1 = pickDefaults(bundle.p1Recommendations, "p1");
        }
        if (regenerateTarget === "all" || regenerateTarget === "p2") {
          state.selectedIds.p2 = pickDefaults(bundle.p2Recommendations, "p2");
        }
        if (regenerateTarget === "all" || regenerateTarget === "p3") {
          state.selectedIds.p3 = pickDefaults(bundle.p3Recommendations, "p3");
        }
      })
      .addCase(DROP_RECOMMENDATION_ITEM, (state, action) => {
        const { pillar, item } = action.payload;
        state.droppedKeys[pillar] = Array.from(
          new Set([...state.droppedKeys[pillar], item.id, item.dropKey])
        );
        state.selectedIds[pillar] = state.selectedIds[pillar].filter(
          (id) => id !== item.id
        );
      })
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.recommendationSelection) {
          return { ...state, ...action.payload.recommendationSelection };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialRecommendationSelectionState);
  },
});

/* 7. Final Generated Report Slice */
export interface FinalPlanState {
  report: OptimizedFinalPlanResponse | null;
  lastSelectionSignature: string | null;
}

export const initialFinalPlanState: FinalPlanState = {
  report: null,
  lastSelectionSignature: null,
};

export const finalPlanSlice = createSlice({
  name: "finalPlan",
  initialState: initialFinalPlanState,
  reducers: {
    setFinalPlanReport(
      state,
      action: PayloadAction<{
        report: OptimizedFinalPlanResponse;
        selectionSignature: string;
      }>
    ) {
      state.report = action.payload.report;
      state.lastSelectionSignature = action.payload.selectionSignature;
    },
    clearFinalPlanReport(state) {
      state.report = null;
      state.lastSelectionSignature = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.finalPlan) {
          return { ...state, ...action.payload.finalPlan };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialFinalPlanState);
  },
});

/* 8. User Edits to Final Report Slice (Reorder, Done, Inline Action Text, Notes, Remove) */
export interface FinalPlanEditsState {
  orderedActionIds: string[];
  removedActionIds: string[];
  completedActionIds: string[];
  plannedActionIds: string[];
  editedActionTitles: Record<string, string>;
  editedActionDetails: Record<string, string>;
  actionNotes: Record<string, string>;
  regenerationNotes: string;
}

export const initialFinalPlanEditsState: FinalPlanEditsState = {
  orderedActionIds: [],
  removedActionIds: [],
  completedActionIds: [],
  plannedActionIds: [],
  editedActionTitles: {},
  editedActionDetails: {},
  actionNotes: {},
  regenerationNotes: "",
};

export const finalPlanEditsSlice = createSlice({
  name: "finalPlanEdits",
  initialState: initialFinalPlanEditsState,
  reducers: {
    syncOrderFromReport(state, action: PayloadAction<string[]>) {
      state.orderedActionIds = action.payload;
      state.removedActionIds = [];
    },
    moveFinalAction(
      state,
      action: PayloadAction<{
        actionId: string;
        direction: "up" | "down";
        fallbackOrder: string[];
      }>
    ) {
      const base =
        state.orderedActionIds.length > 0
          ? [...state.orderedActionIds]
          : [...action.payload.fallbackOrder];
      const idx = base.indexOf(action.payload.actionId);
      if (idx === -1) return;
      const targetIdx =
        action.payload.direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= base.length) return;
      [base[idx], base[targetIdx]] = [base[targetIdx], base[idx]];
      state.orderedActionIds = base;
    },
    toggleFinalActionDone(state, action: PayloadAction<string>) {
      const id = action.payload;
      state.completedActionIds = state.completedActionIds.includes(id)
        ? state.completedActionIds.filter((x) => x !== id)
        : [...state.completedActionIds, id];
      state.plannedActionIds = state.plannedActionIds.filter((x) => x !== id);
    },
    setFinalActionDailyStatus(
      state,
      action: PayloadAction<{ id: string; status: DailyActionStatusValue | null }>
    ) {
      const { id, status } = action.payload;
      state.plannedActionIds = state.plannedActionIds.filter((x) => x !== id);
      state.completedActionIds = state.completedActionIds.filter((x) => x !== id);
      if (status === "planned") {
        state.plannedActionIds = [...state.plannedActionIds, id];
      } else if (status === "completed") {
        state.completedActionIds = [...state.completedActionIds, id];
      }
    },
    removeFinalPlanAction(state, action: PayloadAction<string>) {
      const id = action.payload;
      if (!state.removedActionIds.includes(id)) {
        state.removedActionIds = [...state.removedActionIds, id];
      }
    },
    updateFinalActionEdit(
      state,
      action: PayloadAction<{ id: string; title?: string; actionText?: string }>
    ) {
      const { id, title, actionText } = action.payload;
      if (title !== undefined) {
        state.editedActionTitles[id] = title.slice(0, 140);
      }
      if (actionText !== undefined) {
        state.editedActionDetails[id] = actionText.slice(0, 420);
      }
    },
    updateFinalPlanActionNote(
      state,
      action: PayloadAction<{ id: string; note: string }>
    ) {
      state.actionNotes[action.payload.id] = action.payload.note.slice(0, 300);
    },
    setRegenerationNotes(state, action: PayloadAction<string>) {
      state.regenerationNotes = action.payload.slice(0, 400);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(HYDRATE_PERSISTED_STATE, (state, action) => {
        if (action.payload.finalPlanEdits) {
          return { ...state, ...action.payload.finalPlanEdits };
        }
      })
      .addCase(RESET_ALL_MVP_STATE, () => initialFinalPlanEditsState);
  },
});

export interface PersistedMvpPayload {
  location: LocationState;
  household: HouseholdState;
  home: HomeContextState;
  lifestyle: LifestyleState;
  recommendationBundle: RecommendationBundleState;
  recommendationSelection: RecommendationSelectionState;
  finalPlan: FinalPlanState;
  finalPlanEdits: FinalPlanEditsState;
}

// Re-export legacy optional types for compatibility if referenced elsewhere
export type {
  CommunityResourceOption,
  CurrentSustainableHabitOption,
  DailyActionStatusValue,
  EnergyHabitOption,
  HouseholdScheduleFocusOption,
  KitchenExhaustOption,
  PurifierStatusOption,
  PurifierUsageOption,
  RegularDestinationInput,
  SavedHomePlaceInput,
  ShoppingPreferenceOption,
  SustainabilityGoalOption,
  SustainabilityWillingnessOption,
  VentilationTimingOption,
  WasteRecyclingOption,
};
