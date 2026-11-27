"use client";

import { useSyncExternalStore } from "react";

export interface OnboardingVisualLocation {
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export type PurifierStatusOption =
  | "Yes, active"
  | "Planning to buy"
  | "No purifier";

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

const listeners = new Set<() => void>();
let clientDraft: OnboardingUiDraft = DEFAULT_ONBOARDING_DRAFT;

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
  return clientDraft;
}

/**
 * Applies a partial UI draft update purely in client memory and notifies subscribers.
 */
export function writeOnboardingDraftPatch(
  patch: Partial<OnboardingUiDraft>
): OnboardingUiDraft {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_DRAFT;
  }
  clientDraft = {
    ...clientDraft,
    ...patch,
  };
  emitDraftChange();
  return clientDraft;
}

/**
 * Updates the temporary in-memory visual city metadata carried across client route transitions.
 */
export function writeOnboardingVisualLocation(
  location: OnboardingVisualLocation | null
): OnboardingUiDraft {
  const nextLocation = cloneVisualLocation(location);
  if (isClientRuntime() && areVisualLocationsEqual(clientDraft.visualLocation, nextLocation)) {
    return clientDraft;
  }
  return writeOnboardingDraftPatch({
    visualLocation: nextLocation,
  });
}

/**
 * Resets client in-memory onboarding visual state back to defaults.
 */
export function resetOnboardingDraft(): OnboardingUiDraft {
  if (!isClientRuntime()) {
    return DEFAULT_ONBOARDING_DRAFT;
  }
  clientDraft = DEFAULT_ONBOARDING_DRAFT;
  emitDraftChange();
  return clientDraft;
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
