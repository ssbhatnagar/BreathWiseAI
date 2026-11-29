import {
  combineReducers,
  configureStore,
  createSelector,
} from "@reduxjs/toolkit";
import {
  clearPersistedMvpState,
  savePersistedMvpState,
} from "./persistence";
import {
  finalPlanEditsSlice,
  finalPlanSlice,
  homeSlice,
  householdSlice,
  lifestyleSlice,
  locationSlice,
  recommendationBundleSlice,
  recommendationSelectionSlice,
  type PersistedMvpPayload,
} from "./slices";

const rootReducer = combineReducers({
  location: locationSlice.reducer,
  household: householdSlice.reducer,
  home: homeSlice.reducer,
  lifestyle: lifestyleSlice.reducer,
  recommendationBundle: recommendationBundleSlice.reducer,
  recommendationSelection: recommendationSelectionSlice.reducer,
  finalPlan: finalPlanSlice.reducer,
  finalPlanEdits: finalPlanEditsSlice.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

export function makeMvpStore() {
  return configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
      }),
  });
}

export const appStore = makeMvpStore();
export type AppDispatch = typeof appStore.dispatch;

let persistenceInitialized = false;
let hydrationCompleted = false;

export function markHydrationComplete() {
  hydrationCompleted = true;
}

export function initClientPersistence() {
  if (persistenceInitialized || typeof window === "undefined") {
    return;
  }
  persistenceInitialized = true;

  appStore.subscribe(() => {
    if (!hydrationCompleted) {
      return;
    }
    const state: PersistedMvpPayload = appStore.getState();
    savePersistedMvpState(state);
  });
}

export function clearPersistedAndReset() {
  clearPersistedMvpState();
}

/**
 * Derives aggregate household counts & unique sensitivities purely from individual member cards.
 */
export const selectDerivedHouseholdSummary = createSelector(
  [(state: RootState) => state.household.members],
  (members) => {
    const childrenCount = members.filter((m) => m.ageGroup === "child").length;
    const seniorsCount = members.filter((m) => m.ageGroup === "senior").length;
    const adultsCount = members.filter((m) => m.ageGroup === "adult").length;
    const sensitivities = Array.from(
      new Set(
        members
          .flatMap((m) => m.sensitivities)
          .filter((s) => s !== "Prefer not to say")
      )
    );
    return {
      totalMembers: members.length,
      childrenCount,
      seniorsCount,
      adultsCount,
      sensitivities,
    };
  }
);
