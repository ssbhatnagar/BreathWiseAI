import fs from "node:fs";
import path from "node:path";
import { renderToString } from "react-dom/server";
import { createElement, type ComponentType, type ReactNode } from "react";
import { Provider } from "react-redux";
import { render } from "@testing-library/react";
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
import {
  appStore,
  householdSlice,
  makeMvpStore,
  ReduxProvider,
} from "@/frontend/store";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

describe("Slice 2 Checkpoint B Correction — Redux-backed onboarding store & SSR isolation", () => {
  beforeEach(() => {
    resetOnboardingDraft();
  });

  it("never calls sessionStorage during updates and persists only non-secret Redux key in localStorage after client mount", () => {
    window.sessionStorage.clear();
    expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);

    render(createElement(ReduxProvider, null, createElement("div")));

    writeOnboardingVisualLocation({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
    });
    appStore.dispatch(
      householdSlice.actions.addHouseholdMemberTop({
        ageGroup: "child",
        id: "c-test-1",
      })
    );
    appStore.dispatch(
      householdSlice.actions.addHouseholdMemberTop({
        ageGroup: "child",
        id: "c-test-2",
      })
    );
    expect(readOnboardingDraft().visualLocation?.city).toBe("Jaipur");
    expect(readOnboardingDraft().childrenCount).toBe(2);

    const stored = window.localStorage.getItem("breathewise.mvp.state.v1");
    expect(stored).not.toBeNull();
    expect(stored).toContain('"city":"Jaipur"');

    resetOnboardingDraft();
    expect(readOnboardingDraft()).toEqual(DEFAULT_ONBOARDING_DRAFT);
    expect(window.localStorage.getItem("breathewise.mvp.state.v1")).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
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

    const ReduxTestProvider = Provider as unknown as ComponentType<{
      store: ReturnType<typeof makeMvpStore>;
      children?: ReactNode;
    }>;
    const htmlWelcome = renderToString(
      createElement(
        ReduxTestProvider,
        { store: makeMvpStore() },
        createElement(OnboardingWelcomePage)
      )
    );
    const htmlCompletion = renderToString(
      createElement(
        ReduxTestProvider,
        { store: makeMvpStore() },
        createElement(OnboardingCompletionPage)
      )
    );

    // Server per-request store uses initial state (generic skyline), never client Jaipur state
    expect(htmlWelcome).toContain('data-landmark="indian-skyline"');
    expect(htmlWelcome).not.toContain('data-landmark="hawa-mahal"');
    expect(htmlCompletion).toContain("Generating Your Personal Report");
  });
});
