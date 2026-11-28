/** @jest-environment node */

import {
  buildConfirmedRoutineProfileInput,
  confirmReviewedFields,
  DEFAULT_ONBOARDING_DRAFT,
  DEFAULT_ONBOARDING_SESSION,
  readOnboardingDraft,
  readOnboardingSession,
  resetOnboardingDraft,
  skipOnboardingStep,
  writeOnboardingDraftPatch,
  writeOnboardingLocationContext,
  writeOnboardingVisualLocation,
} from "@/frontend/services/onboarding-context.client";

describe("Slice 2 Checkpoint B Correction — SSR Node Environment Isolation", () => {
  it("never mutates shared state on the server when window is undefined", () => {
    expect(typeof window).toBe("undefined");
    expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
    expect(readOnboardingSession()).toEqual(DEFAULT_ONBOARDING_SESSION);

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

    expect(
      writeOnboardingLocationContext({
        location: null,
        origin: null,
      })
    ).toEqual(DEFAULT_ONBOARDING_SESSION);
    expect(skipOnboardingStep("household")).toEqual(DEFAULT_ONBOARDING_SESSION);
    expect(confirmReviewedFields(["commuteMode"])).toEqual(
      DEFAULT_ONBOARDING_SESSION
    );
    expect(buildConfirmedRoutineProfileInput()).toEqual({
      skippedSteps: [],
      fieldProvenance: {},
    });

    expect(resetOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
    expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
  });
});
