import fs from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import OnboardingWelcomePage from "@/app/onboarding/welcome/page";
import OnboardingCompletionPage from "@/app/onboarding/completion/page";
import { resolveCityLandmark } from "@/frontend/constants/city-landmarks";
import {
  DEFAULT_ONBOARDING_DRAFT,
  readOnboardingDraft,
  resetOnboardingDraft,
  subscribeOnboardingDraft,
  writeOnboardingDraftPatch,
  writeOnboardingVisualLocation,
} from "@/frontend/services/onboarding-context.client";

describe("Slice 2 Checkpoint B Correction — In-memory onboarding visual store (no browser persistence)", () => {
  beforeEach(() => {
    resetOnboardingDraft();
  });

  it("never calls localStorage or sessionStorage during reads, updates, or resets", () => {
    const localGet = jest.spyOn(Storage.prototype, "getItem");
    const localSet = jest.spyOn(Storage.prototype, "setItem");

    try {
      expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
      writeOnboardingVisualLocation({
        city: "Jaipur",
        state: "Rajasthan",
        country: "India",
      });
      writeOnboardingDraftPatch({ childrenCount: 2, hasAirPurifier: true });
      expect(readOnboardingDraft().visualLocation?.city).toBe("Jaipur");
      expect(readOnboardingDraft().childrenCount).toBe(2);

      resetOnboardingDraft();
      expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);

      expect(localGet).not.toHaveBeenCalled();
      expect(localSet).not.toHaveBeenCalled();
    } finally {
      localGet.mockRestore();
      localSet.mockRestore();
    }
  });

  it("contains zero browser persistence APIs in onboarding-context.client.ts source", () => {
    const filePath = path.resolve(
      process.cwd(),
      "src/frontend/services/onboarding-context.client.ts"
    );
    const source = fs.readFileSync(filePath, "utf8");
    expect(source).not.toMatch(
      /localStorage|sessionStorage|document\.cookie|indexedDB/
    );
  });

  it("notifies store subscribers on mutations and stops notifying after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeOnboardingDraft(listener);

    writeOnboardingVisualLocation({
      city: "Bengaluru",
      state: "Karnataka",
      country: "India",
    });
    expect(listener).toHaveBeenCalledTimes(1);

    writeOnboardingDraftPatch({ commuteMode: "Metro / Public Transit" });
    expect(listener).toHaveBeenCalledTimes(2);

    resetOnboardingDraft();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    writeOnboardingDraftPatch({ adultsCount: 3 });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("resolves unknown or null city metadata to the generic skyline", () => {
    writeOnboardingVisualLocation({
      city: "Nagpur",
      state: "Maharashtra",
      country: "India",
    });
    expect(resolveCityLandmark(readOnboardingDraft().visualLocation).id).toBe(
      "indian-skyline"
    );

    resetOnboardingDraft();
    expect(resolveCityLandmark(readOnboardingDraft().visualLocation).id).toBe(
      "indian-skyline"
    );
  });

  it("renders deterministically on the server without leaking client in-memory state across SSR renders", () => {
    writeOnboardingVisualLocation({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    });

    const htmlWelcome = renderToString(createElement(OnboardingWelcomePage));
    const htmlCompletion = renderToString(
      createElement(OnboardingCompletionPage)
    );

    // Server snapshot uses DEFAULT_ONBOARDING_DRAFT (generic skyline), never client Jaipur state
    expect(htmlWelcome).toContain('data-landmark="indian-skyline"');
    expect(htmlWelcome).not.toContain('data-landmark="hawa-mahal"');
    expect(htmlCompletion).toContain('data-landmark="indian-skyline"');
  });
});
