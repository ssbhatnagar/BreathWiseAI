/** @jest-environment node */

import {
  DEFAULT_ONBOARDING_DRAFT,
  readOnboardingDraft,
  resetOnboardingDraft,
  writeOnboardingDraftPatch,
  writeOnboardingVisualLocation,
} from "@/frontend/services/onboarding-context.client";

describe("Slice 2 Checkpoint B Correction — SSR Node Environment Isolation", () => {
  it("never mutates shared state on the server when window is undefined", () => {
    expect(typeof window).toBe("undefined");
    expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);

    expect(
      writeOnboardingVisualLocation({
        city: "Jaipur",
        state: "Rajasthan",
        country: "India",
      })
    ).toEqual(DEFAULT_ONBOARDING_DRAFT);

    expect(
      writeOnboardingDraftPatch({ childrenCount: 4, hasAirPurifier: true })
    ).toEqual(DEFAULT_ONBOARDING_DRAFT);

    expect(resetOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
    expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
  });
});
