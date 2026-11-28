"use client";

import { useSyncExternalStore } from "react";
import type { AirQualityResponse } from "@/shared/types/api";
import type { UserLocation } from "@/shared/types/location";
import type {
  CommuteModeOption,
  DepartureWindowOption,
  FieldProvenance,
  HomeTypeOption,
  IndoorEmissionOption,
  OnboardingStepKey,
  OutdoorHabitOption,
  PurifierStatusOption,
  RoutineHomeInput,
  RoutineHouseholdInput,
  RoutineLifestyleInput,
  RoutineProfileInput,
  SensitivityOption,
  VentilationPreferenceOption,
  WorkModalityOption,
} from "@/shared/types/routine";

export type { PurifierStatusOption };

export interface OnboardingVisualLocation {
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export type OnboardingLocationOrigin = "gps" | "manual_city_reference";

export type OnboardingProfileFieldKey =
  | "childrenCount"
  | "seniorsCount"
  | "adultsCount"
  | "sensitivities"
  | "homeType"
  | "ventilationPreference"
  | "purifierStatus"
  | "hasAirPurifier"
  | "indoorEmissions"
  | "commuteMode"
  | "departureWindow"
  | "workModality"
  | "outdoorHabit";

export interface OnboardingUiDraft {
  visualLocation: OnboardingVisualLocation | null;
  childrenCount: number;
  seniorsCount: number;
  adultsCount: number;
  sensitivities: string[];
  homeType: string;
  ventilationPreference: string;
  purifierStatus: PurifierStatusOption;
  hasAirPurifier: boolean;
  indoorEmissions: string[];
  commuteMode: string;
  departureWindow: string;
  workModality: string;
  outdoorHabit: string;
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
}

export const DEFAULT_ONBOARDING_DRAFT: OnboardingUiDraft = Object.freeze({
  visualLocation: null,
  childrenCount: 1,
  seniorsCount: 0,
  adultsCount: 2,
  sensitivities: ["Asthma / Sensitive Airways"],
  homeType: "Apartment / High-Rise",
  ventilationPreference: "Windows usually open",
  purifierStatus: "No purifier",
  hasAirPurifier: false,
  indoorEmissions: ["Gas / Open Flame Cooking"],
  commuteMode: "Private Car / Cab",
  departureWindow: "8:00 – 10:00 AM",
  workModality: "Hybrid",
  outdoorHabit: "Morning / Evening Exercise",
});

export const DEFAULT_ONBOARDING_SESSION: OnboardingSessionSnapshot =
  Object.freeze({
    draft: DEFAULT_ONBOARDING_DRAFT,
    selectedLocation: null,
    locationOrigin: null,
    latestAirQuality: null,
    locationConfirmed: false,
    touchedFields: [],
    confirmedFields: [],
    fieldProvenance: {},
    skippedSteps: [],
  });

const STEP_FIELDS: Readonly<
  Record<Exclude<OnboardingStepKey, "location">, readonly OnboardingProfileFieldKey[]>
> = {
  household: ["childrenCount", "seniorsCount", "adultsCount", "sensitivities"],
  home: [
    "homeType",
    "ventilationPreference",
    "purifierStatus",
    "hasAirPurifier",
    "indoorEmissions",
  ],
  routine: ["commuteMode", "departureWindow", "workModality", "outdoorHabit"],
};

const FIELD_TO_STEP: Readonly<
  Record<OnboardingProfileFieldKey, Exclude<OnboardingStepKey, "location">>
> = {
  childrenCount: "household",
  seniorsCount: "household",
  adultsCount: "household",
  sensitivities: "household",
  homeType: "home",
  ventilationPreference: "home",
  purifierStatus: "home",
  hasAirPurifier: "home",
  indoorEmissions: "home",
  commuteMode: "routine",
  departureWindow: "routine",
  workModality: "routine",
  outdoorHabit: "routine",
};

const listeners = new Set<() => void>();
let clientSession: OnboardingSessionSnapshot = DEFAULT_ONBOARDING_SESSION;

function isClientRuntime(): boolean {
  return typeof window !== "undefined";
}

function emitDraftChange() {
  for (const listener of listeners) {
    listener();
  }
}

function cloneVisualLocation(
  location: OnboardingVisualLocation | null | undefined
): OnboardingVisualLocation | null {
  if (!location) {
    return null;
  }
  return {
    city: location.city ?? null,
    state: location.state ?? null,
    country: location.country ?? null,
  };
}

function areVisualLocationsEqual(
  a: OnboardingVisualLocation | null,
  b: OnboardingVisualLocation | null
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return (
    (a.city ?? null) === (b.city ?? null) &&
    (a.state ?? null) === (b.state ?? null) &&
    (a.country ?? null) === (b.country ?? null)
  );
}

/**
 * Reads the current temporary in-memory onboarding visual draft on the client,
 * always returning the immutable default snapshot during SSR to guarantee request isolation.
 */
export function readOnboardingDraft(): OnboardingUiDraft {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_DRAFT;
  }
  return clientSession.draft;
}

/**
 * Reads the full client in-memory onboarding session including location and field provenance.
 */
export function readOnboardingSession(): OnboardingSessionSnapshot {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_SESSION;
  }
  return clientSession;
}

/**
 * Applies a partial UI draft update purely in client memory, marks modified profile fields
 * as user_modified, and notifies subscribers.
 */
export function writeOnboardingDraftPatch(
  patch: Partial<OnboardingUiDraft>
): OnboardingUiDraft {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_DRAFT;
  }

  const nextDraft: OnboardingUiDraft = {
    ...clientSession.draft,
    ...patch,
  };

  const touchedSet = new Set<OnboardingProfileFieldKey>(
    clientSession.touchedFields
  );
  const skippedSet = new Set<OnboardingStepKey>(clientSession.skippedSteps);
  const nextProvenance: Partial<
    Record<OnboardingProfileFieldKey, FieldProvenance>
  > = {
    ...clientSession.fieldProvenance,
  };

  for (const key of Object.keys(patch) as Array<keyof OnboardingUiDraft>) {
    if (key === "visualLocation") {
      continue;
    }
    const fieldKey = key as OnboardingProfileFieldKey;
    touchedSet.add(fieldKey);
    nextProvenance[fieldKey] = "user_modified";
    skippedSet.delete(FIELD_TO_STEP[fieldKey]);
  }

  clientSession = {
    ...clientSession,
    draft: nextDraft,
    touchedFields: Array.from(touchedSet),
    fieldProvenance: nextProvenance,
    skippedSteps: Array.from(skippedSet),
  };

  emitDraftChange();
  return clientSession.draft;
}

/**
 * Updates the temporary in-memory visual city metadata carried across client route transitions.
 */
export function writeOnboardingVisualLocation(
  location: OnboardingVisualLocation | null
): OnboardingUiDraft {
  const nextLocation = cloneVisualLocation(location);
  if (
    isClientRuntime() &&
    areVisualLocationsEqual(clientSession.draft.visualLocation, nextLocation)
  ) {
    return clientSession.draft;
  }
  return writeOnboardingDraftPatch({
    visualLocation: nextLocation,
  });
}

function areUserLocationsEqual(
  a: UserLocation | null,
  b: UserLocation | null
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return (
    a.source === b.source &&
    a.granularity === b.granularity &&
    a.latitude === b.latitude &&
    a.longitude === b.longitude &&
    (a.city ?? null) === (b.city ?? null) &&
    (a.state ?? null) === (b.state ?? null)
  );
}

/**
 * Stores the validated active UserLocation, origin, and optional P1-A AQI snapshot in client memory
 * so downstream views (e.g., /daily-plan) can consume them without browser persistence.
 */
export function writeOnboardingLocationContext(params: {
  location: UserLocation | null;
  origin: OnboardingLocationOrigin | null;
  airQuality?: AirQualityResponse | null;
  confirmed?: boolean;
}): OnboardingSessionSnapshot {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_SESSION;
  }

  const locationChanged = !areUserLocationsEqual(
    clientSession.selectedLocation,
    params.location
  );

  const nextVisual = params.location
    ? {
        city: params.location.city ?? null,
        state: params.location.state ?? null,
        country: params.location.country ?? null,
      }
    : clientSession.draft.visualLocation;

  const skippedSet = new Set<OnboardingStepKey>(clientSession.skippedSteps);
  if (params.location) {
    skippedSet.delete("location");
  }

  clientSession = {
    ...clientSession,
    draft: {
      ...clientSession.draft,
      visualLocation: nextVisual,
    },
    selectedLocation: params.location,
    locationOrigin: params.origin,
    latestAirQuality:
      params.airQuality !== undefined
        ? params.airQuality
        : locationChanged
          ? null
          : clientSession.latestAirQuality,
    locationConfirmed:
      params.confirmed !== undefined
        ? params.confirmed
        : locationChanged || !params.location
          ? false
          : clientSession.locationConfirmed,
    skippedSteps: Array.from(skippedSet),
  };

  emitDraftChange();
  return clientSession;
}

/**
 * Marks a specific onboarding step as explicitly skipped, preventing its fields from being
 * sent as confirmed P1-C facts.
 */
export function skipOnboardingStep(
  step: OnboardingStepKey
): OnboardingSessionSnapshot {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_SESSION;
  }

  const skippedSet = new Set<OnboardingStepKey>(clientSession.skippedSteps);
  skippedSet.add(step);

  const nextProvenance = { ...clientSession.fieldProvenance };
  const touchedSet = new Set<OnboardingProfileFieldKey>(
    clientSession.touchedFields
  );
  const confirmedSet = new Set<OnboardingProfileFieldKey>(
    clientSession.confirmedFields
  );

  if (step !== "location") {
    for (const field of STEP_FIELDS[step]) {
      nextProvenance[field] = "skipped";
      touchedSet.delete(field);
      confirmedSet.delete(field);
    }
  }

  clientSession = {
    ...clientSession,
    touchedFields: Array.from(touchedSet),
    confirmedFields: Array.from(confirmedSet),
    fieldProvenance: nextProvenance,
    skippedSteps: Array.from(skippedSet),
  };

  emitDraftChange();
  return clientSession;
}

/**
 * Records explicit review confirmation ONLY for fields that are already user_modified
 * or user_confirmed. Never promotes untouched defaults to user_confirmed and never
 * clears skipped status on previously skipped steps.
 */
export function confirmReviewedFields(
  fields: readonly OnboardingProfileFieldKey[]
): OnboardingSessionSnapshot {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_SESSION;
  }

  const skippedSet = new Set<OnboardingStepKey>(clientSession.skippedSteps);
  const confirmedSet = new Set<OnboardingProfileFieldKey>(
    clientSession.confirmedFields
  );
  const nextProvenance = { ...clientSession.fieldProvenance };

  for (const field of fields) {
    const step = FIELD_TO_STEP[field];
    if (skippedSet.has(step)) {
      continue;
    }
    const current = nextProvenance[field];
    if (current === "user_modified" || current === "user_confirmed") {
      confirmedSet.add(field);
    } else {
      nextProvenance[field] = "default_untouched";
    }
  }

  clientSession = {
    ...clientSession,
    confirmedFields: Array.from(confirmedSet),
    fieldProvenance: nextProvenance,
  };

  emitDraftChange();
  return clientSession;
}

/**
 * Builds a sanitized P1-C profile payload containing ONLY fields genuinely modified or
 * explicitly confirmed by the user, excluding untouched defaults and skipped steps.
 */
export function buildConfirmedRoutineProfileInput(
  session: OnboardingSessionSnapshot = readOnboardingSession()
): RoutineProfileInput {
  const skippedSet = new Set<OnboardingStepKey>(session.skippedSteps);
  const isConfirmed = (
    field: OnboardingProfileFieldKey,
    step: Exclude<OnboardingStepKey, "location">
  ): boolean => {
    if (skippedSet.has(step)) {
      return false;
    }
    const prov = session.fieldProvenance[field];
    return prov === "user_modified" || prov === "user_confirmed";
  };

  const household: RoutineHouseholdInput = {};
  if (isConfirmed("childrenCount", "household")) {
    household.childrenCount = session.draft.childrenCount;
  }
  if (isConfirmed("seniorsCount", "household")) {
    household.seniorsCount = session.draft.seniorsCount;
  }
  if (isConfirmed("adultsCount", "household")) {
    household.adultsCount = session.draft.adultsCount;
  }
  if (isConfirmed("sensitivities", "household")) {
    household.sensitivities = session.draft.sensitivities as SensitivityOption[];
  }

  const home: RoutineHomeInput = {};
  if (isConfirmed("homeType", "home")) {
    home.homeType = session.draft.homeType as HomeTypeOption;
  }
  if (isConfirmed("ventilationPreference", "home")) {
    home.ventilationPreference = session.draft
      .ventilationPreference as VentilationPreferenceOption;
  }
  if (isConfirmed("purifierStatus", "home")) {
    home.purifierStatus = session.draft.purifierStatus;
  }
  if (isConfirmed("hasAirPurifier", "home")) {
    home.hasAirPurifier = session.draft.hasAirPurifier;
  }
  if (isConfirmed("indoorEmissions", "home")) {
    home.indoorEmissions = session.draft
      .indoorEmissions as IndoorEmissionOption[];
  }

  const routine: RoutineLifestyleInput = {};
  if (isConfirmed("commuteMode", "routine")) {
    routine.commuteMode = session.draft.commuteMode as CommuteModeOption;
  }
  if (isConfirmed("departureWindow", "routine")) {
    routine.departureWindow = session.draft
      .departureWindow as DepartureWindowOption;
  }
  if (isConfirmed("workModality", "routine")) {
    routine.workModality = session.draft.workModality as WorkModalityOption;
  }
  if (isConfirmed("outdoorHabit", "routine")) {
    routine.outdoorHabit = session.draft.outdoorHabit as OutdoorHabitOption;
  }

  const filteredProvenance: Partial<Record<string, FieldProvenance>> = {};
  for (const [key, value] of Object.entries(session.fieldProvenance)) {
    if (value) {
      filteredProvenance[key] = value;
    }
  }

  return {
    ...(Object.keys(household).length > 0 ? { household } : {}),
    ...(Object.keys(home).length > 0 ? { home } : {}),
    ...(Object.keys(routine).length > 0 ? { routine } : {}),
    skippedSteps: [...session.skippedSteps],
    fieldProvenance: filteredProvenance,
  };
}

/**
 * Resets client in-memory onboarding visual and provenance state back to defaults.
 */
export function resetOnboardingDraft(): OnboardingUiDraft {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_DRAFT;
  }
  clientSession = DEFAULT_ONBOARDING_SESSION;
  emitDraftChange();
  return clientSession.draft;
}

/**
 * Subscribes a listener to client in-memory onboarding draft updates.
 */
export function subscribeOnboardingDraft(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

/**
 * React hook reading temporary in-memory onboarding visual preferences and city metadata safely across SSR and hydration.
 */
export function useOnboardingVisualDraft(): OnboardingUiDraft {
  return useSyncExternalStore(
    subscribeOnboardingDraft,
    readOnboardingDraft,
    () => DEFAULT_ONBOARDING_DRAFT
  );
}

/**
 * React hook reading the full temporary in-memory onboarding session across SSR and hydration.
 */
export function useOnboardingSession(): OnboardingSessionSnapshot {
  return useSyncExternalStore(
    subscribeOnboardingDraft,
    readOnboardingSession,
    () => DEFAULT_ONBOARDING_SESSION
  );
}
