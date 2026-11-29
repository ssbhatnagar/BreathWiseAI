import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Provider } from "react-redux";
import { LocationOnboardingView } from "@/frontend/components/location/LocationOnboardingView";
import {
  OnboardingHouseholdView,
  OnboardingHomeView,
  OnboardingRoutineView,
} from "@/frontend/components/onboarding";
import {
  FinalPlanWorkspace,
  RecommendationGenerationView,
  UnifiedPillarWorkspace,
} from "@/frontend/components/recommendations";
import {
  computeProfileFingerprintFromRedux,
  readOnboardingSession,
  removeFinalAction,
  resetOnboardingDraft,
  setDailyActionStatus,
  storeFinalPlan,
  storePillarBundle,
  toggleRecommendationSelection,
  updateFinalActionNote,
} from "@/frontend/services/onboarding-context.client";
import {
  fetchCoordinatedPillarBundle,
  fetchOptimizedFinalPlan,
} from "@/frontend/services/pillar-journey.client";
import {
  appStore,
  householdSlice,
  makeMvpStore,
  ReduxProvider,
  selectDerivedHouseholdSummary,
} from "@/frontend/store";
import {
  clearPersistedMvpState,
  loadPersistedMvpState,
  savePersistedMvpState,
} from "@/frontend/store/persistence";
import { ROUTES } from "@/shared/constants/app";
import type {
  CoordinatedPillarBundleResponse,
  OptimizedFinalPlanResponse,
} from "@/shared/types/routine";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function renderWithRedux(ui: ReactNode) {
  return render(<ReduxProvider>{ui}</ReduxProvider>);
}

function makeSampleBundle(): CoordinatedPillarBundleResponse {
  return {
    engineVersion: "pillar-bundle-v1",
    generatedAtIso: "2026-11-29T10:00:00.000Z",
    generationMode: "gemini",
    model: "gemini-flash-lite-latest",
    fallbackReason: null,
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "Jaipur",
      state: "Rajasthan",
    },
    profileCompleteness: {
      status: "partial",
      confirmedDomains: ["location", "home", "routine"],
      missingDomains: ["household"],
      skippedSteps: [],
    },
    airQuality: {
      status: "fresh",
      freshness: "FRESH",
      aqi: 142,
      aqiCategory: "Moderate",
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      dominantPollutant: "PM10",
      station: {
        name: "Adarsh Nagar, Jaipur",
        city: "Jaipur",
        state: "Rajasthan",
        distanceKm: 1.5,
        latitude: 26.9,
        longitude: 75.8,
        observedAt: "2026-11-29T09:00:00.000Z",
      },
      pollutants: [],
      source: "CPCB (data.gov.in)",
    },
    airQualityState: "FRESH",
    severityTier: "MODERATE",
    dominantPollutant: "PM10",
    p1Recommendations: [
      {
        id: "p1-rec-1",
        dropKey: "p1:timing:walk",
        pillar: "p1",
        tier: "primary",
        category: "exposure_timing",
        priority: "high",
        title: "Shift brisk walks past 9:30 AM",
        recommendation: "Move morning walk past peak traffic dispersion window.",
        whyItMatches: "Jaipur PM10 peaks around morning rush hour.",
        nextStep: "Schedule walk after 9:30 AM.",
        defaultSelected: true,
        sourceMode: "gemini",
      },
      {
        id: "p1-rec-2",
        dropKey: "p1:commute:metro",
        pillar: "p1",
        tier: "primary",
        category: "commute_exposure",
        priority: "recommended",
        title: "Use main arterial transit stop",
        recommendation: "Prefer sheltered waiting bays away from idling traffic.",
        whyItMatches: "Reduces direct kerbside PM exposure.",
        nextStep: "Wait 5m inside shelter.",
        defaultSelected: true,
        sourceMode: "rule_based",
      },
    ],
    p2Recommendations: [
      {
        id: "p2-rec-1",
        dropKey: "p2:kitchen:exhaust",
        pillar: "p2",
        tier: "primary",
        category: "kitchen_exhaust",
        priority: "high",
        title: "Run kitchen exhaust during frying",
        recommendation: "Turn on chimney or exhaust fan continuously while cooking.",
        whyItMatches: "Gas cooking spikes ultrafine particles indoors.",
        nextStep: "Run fan 10 minutes post-cooking.",
        defaultSelected: true,
        sourceMode: "gemini",
      },
    ],
    p3Recommendations: [
      {
        id: "p3-rec-1",
        dropKey: "p3:mobility:combine",
        pillar: "p3",
        tier: "primary",
        category: "trip_consolidation",
        priority: "optional",
        title: "Combine evening errands",
        recommendation: "Batch local pharmacy and produce stops into one trip.",
        whyItMatches: "Reduces unnecessary cold-start trips.",
        nextStep: "Write a shared shopping note.",
        defaultSelected: true,
        sourceMode: "gemini",
      },
    ],
    pillarOverviewNotes: {
      p1: "Timed to lower ambient exposure windows.",
      p2: "Kitchen exhaust and dust sealing prioritized.",
      p3: "Low-friction errands consolidation.",
    },
    basePlan: {
      engineVersion: "p1c-deterministic-v1",
      generatedAtIso: "2026-11-29T10:00:00.000Z",
      locationContext: {
        hasLocation: true,
        source: "MANUAL",
        granularity: "CITY",
        city: "Jaipur",
        state: "Rajasthan",
      },
      airQuality: null,
      airQualityState: "FRESH",
      severityTier: "MODERATE",
      dominantPollutant: "PM10",
      profileCompleteness: {
        status: "partial",
        confirmedDomains: ["location", "home", "routine"],
        missingDomains: ["household"],
        skippedSteps: [],
      },
      dailyPlan: {
        summaryHeadline: "Jaipur plan",
        nonMedicalDisclaimer: "Non-medical guidance",
        slots: [],
      },
      contextualRecommendations: [],
    },
  };
}

function makeSampleFinalReport(includedPillars: ("p1" | "p2" | "p3")[] = ["p1", "p2"]): OptimizedFinalPlanResponse {
  return {
    engineVersion: "final-plan-v1",
    generatedAtIso: "2026-11-29T10:05:00.000Z",
    mode: "ai_enhanced",
    model: "gemini-flash-lite-latest",
    fallbackReason: null,
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "Jaipur",
      state: "Rajasthan",
    },
    airQuality: null,
    airQualityState: "FRESH",
    severityTier: "MODERATE",
    dominantPollutant: "PM10",
    headline: "Your Clean-Air Routine for Jaipur",
    executiveSummary: "Focused on lower-exposure walks and clean indoor cooking.",
    environmentVsEmissionsNotice:
      "Ambient protection guidance is separated from personal emission habits.",
    includedPillars,
    emptyPillarNotice: !includedPillars.includes("p3")
      ? "Prepared without P3 alternatives based on your explicit choices."
      : undefined,
    prioritizedActions: [
      {
        id: "final-p1-1",
        pillar: "p1",
        priority: "high",
        title: "Shift brisk walks past 9:30 AM",
        action: "Move outdoor walking to later morning when traffic dust clears.",
        whyItFitsYou: "Selected by you in P1 workspace for Jaipur.",
        nextStep: "Set reminder for 9:30 AM.",
        evidenceNote: "Grounded in CPCB morning dispersion curves.",
        timingOrFrequency: "Daily morning",
        memberNames: ["Adult 1"],
      },
      {
        id: "final-p2-1",
        pillar: "p2",
        priority: "recommended",
        title: "Run kitchen exhaust during frying",
        action: "Keep kitchen ventilation active while gas burners run.",
        whyItFitsYou: "Selected by you in P2 workspace.",
        nextStep: "Open back window slightly for make-up air.",
        evidenceNote: "Reduces indoor cooking PM2.5 buildup.",
      },
    ],
    dailySchedule: [
      {
        slotId: "morning",
        label: "Morning",
        timeWindow: "7:00 - 10:30 AM",
        focus: "Kitchen airflow & morning transit timing",
        actions: ["Run kitchen exhaust during breakfast prep."],
        pillarOrigins: ["p2"],
      },
    ],
    conflictNotes: ["Avoid heavy window airing during high road dust gusts."],
  };
}

describe("Revised MVP Workspaces, Redux Persistence, SSR Hydration, Keys & Scenarios", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetOnboardingDraft();
    mockPush.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("DEF-03: persistence handles corrupt JSON / wrong schema safely and selectDerivedHouseholdSummary memoizes", () => {
    window.localStorage.setItem("breathewise.mvp.state.v1", "{bad-json");
    expect(loadPersistedMvpState()).toBeNull();

    window.localStorage.setItem(
      "breathewise.mvp.state.v1",
      JSON.stringify({ version: 2, data: {} })
    );
    expect(loadPersistedMvpState()).toBeNull();

    savePersistedMvpState(appStore.getState());
    expect(loadPersistedMvpState()).not.toBeNull();
    clearPersistedMvpState();
    expect(loadPersistedMvpState()).toBeNull();

    appStore.dispatch(
      householdSlice.actions.addHouseholdMemberTop({
        ageGroup: "senior",
        id: "sr-1",
      })
    );
    const s1 = selectDerivedHouseholdSummary(appStore.getState());
    const s2 = selectDerivedHouseholdSummary(appStore.getState());
    expect(s1).toBe(s2);
    expect(s1.seniorsCount).toBe(1);
  });

  it("covers pillar-journey.client fetch deduplication, timeout/error handling, and envelope checks", async () => {
    const bundle = makeSampleBundle();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: bundle }),
      } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        json: async () => ({
          ok: false,
          error: { message: "Upstream temporarily busy." },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: { invalid: true } }),
      } as Response)
      .mockRejectedValueOnce(new Error("Network down"));

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const reqPayload = {
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      droppedKeys: {},
      regenerateTarget: "all" as const,
    };

    // Concurrent identical requests deduplicate into single network call
    const [r1, r2] = await Promise.all([
      fetchCoordinatedPillarBundle(reqPayload),
      fetchCoordinatedPillarBundle(reqPayload),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);

    // Server error message surfaces cleanly
    const errRes = await fetchOptimizedFinalPlan({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      selectedP1: [],
      selectedP2: [],
      selectedP3: [],
      droppedKeys: {},
    });
    expect(errRes).toEqual({
      ok: false,
      kind: "provider_error",
      reason: "Upstream temporarily busy.",
    });

    // Incomplete payload flagged cleanly
    const malformedRes = await fetchCoordinatedPillarBundle({
      ...reqPayload,
      regenerateTarget: "p1",
    });
    expect(malformedRes.ok).toBe(false);
    if (!malformedRes.ok) {
      expect(malformedRes.kind).toBe("provider_error");
    }

    // Network rejection
    const netErr = await fetchCoordinatedPillarBundle({
      ...reqPayload,
      regenerateTarget: "p2",
    });
    expect(netErr.ok).toBe(false);
    if (!netErr.ok) {
      expect(netErr.kind).toBe("network_error");
    }
  });

  it("Screen 4.5 Generation View triggers single Stage 1 call, auto-navigates, and recovers via Retry", async () => {
    const bundle = makeSampleBundle();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({
          ok: false,
          error: { message: "Temporary preparation hiccup" },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: bundle }),
      } as Response);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    renderWithRedux(<RecommendationGenerationView />);
    expect(
      screen.getByRole("heading", { name: /Generating Your Personal Report/i })
    ).toBeInTheDocument();

    await waitFor(
      () => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Temporary preparation hiccup"
        );
      },
      { timeout: 3000 }
    );

    fireEvent.click(screen.getByRole("button", { name: /Retry Generation/i }));

    await waitFor(
      () => {
        expect(mockPush).toHaveBeenCalledWith(ROUTES.RECOMMENDATIONS);
      },
      { timeout: 3000 }
    );
  });

  it("DEF-03 & Screen 5 UnifiedPillarWorkspace: SSR matches initial client output, supports 0 P3 selection and Drop", () => {
    const bundle = makeSampleBundle();
    storePillarBundle(bundle, computeProfileFingerprintFromRedux(appStore.getState()));

    // Server store starts pre-hydration (`clientHydrated = false`) -> zero leaked client counts
    const ssrHtml = renderToString(
      <Provider store={makeMvpStore()}>
        <UnifiedPillarWorkspace />
      </Provider>
    );
    expect(ssrHtml).toContain("Loading your prepared recommendations");
    expect(ssrHtml).toMatch(/Generate My Final Plan \(/);
    expect(ssrHtml).not.toContain("Shift brisk walks past 9:30 AM");

    renderWithRedux(<UnifiedPillarWorkspace />);

    expect(
      screen.getAllByRole("link", { name: /Generate My Final Plan \(4\)/i }).length
    ).toBeGreaterThanOrEqual(1);

    // Unselect P3 item -> 0 P3 selected is allowed cleanly (3 total selected)
    const selectedBtns = screen.getAllByRole("button", { name: /Selected ✓/i });
    fireEvent.click(selectedBtns[selectedBtns.length - 1]);
    expect(
      screen.getAllByRole("link", { name: /Generate My Final Plan \(3\)/i }).length
    ).toBeGreaterThanOrEqual(1);

    // Drop first card
    const dropBtns = screen.getAllByRole("button", { name: /^Drop$/i });
    fireEvent.click(dropBtns[0]);
    expect(
      appStore.getState().recommendationSelection.droppedKeys.p1
    ).toContain("p1:timing:walk");
    expect(screen.getByText(/dropped/i)).toBeInTheDocument();
  });

  it("Screen 6 FinalPlanWorkspace & Redux tracking: renders 0 P3 read-only report, handles empty & error states", async () => {
    // 1. Cold direct visit
    const { unmount: unmountCold } = renderWithRedux(<FinalPlanWorkspace />);
    await waitFor(() => {
      expect(
        screen.getByText(/No recommendations prepared yet/i)
      ).toBeInTheDocument();
    });
    unmountCold();

    // 2. Bundle present, unselect all actions -> 0 selected actions
    const bundle = makeSampleBundle();
    storePillarBundle(bundle, "fp-empty");
    toggleRecommendationSelection("p1", "p1-rec-1");
    toggleRecommendationSelection("p1", "p1-rec-2");
    toggleRecommendationSelection("p2", "p2-rec-1");
    toggleRecommendationSelection("p3", "p3-rec-1");
    const { unmount: unmountZero } = renderWithRedux(<FinalPlanWorkspace />);
    await waitFor(() => {
      expect(screen.getByText(/No recommendations selected/i)).toBeInTheDocument();
    });
    unmountZero();

    // 3. Selected P1 + P2 (0 P3) -> Stage 2 report renders read-only
    toggleRecommendationSelection("p1", "p1-rec-1");
    toggleRecommendationSelection("p2", "p2-rec-1");
    const report = makeSampleFinalReport(["p1", "p2"]);
    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, data: report }),
    })) as unknown as typeof fetch;

    renderWithRedux(<FinalPlanWorkspace />);

    await waitFor(
      () => {
        expect(
          screen.getByText(/Your Personal Air Quality Action Plan Is Ready!/i)
        ).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
    expect(screen.getByText(/Read-Only Summary/i)).toBeInTheDocument();
    expect(screen.getByText(/Prepared without P3 alternatives/i)).toBeInTheDocument();
    expect(screen.getByText(/Suggested Daily Flow/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /Regenerate Final Plan/i }).length
    ).toBeGreaterThanOrEqual(1);

    // Exercise Redux status/edit actions cleanly
    act(() => {
      storeFinalPlan(report);
      setDailyActionStatus("final-p1-1", "planned");
    });
    expect(readOnboardingSession().dailyActionStatuses["final-p1-1"]).toBe("planned");
    act(() => {
      setDailyActionStatus("final-p1-1", "completed");
    });
    expect(readOnboardingSession().dailyActionStatuses["final-p1-1"]).toBe("completed");
    act(() => {
      setDailyActionStatus("final-p1-1", null);
      updateFinalActionNote("final-p1-1", "Before 10 AM preferred");
      removeFinalAction("final-p2-1");
    });
    expect(readOnboardingSession().dailyActionStatuses["final-p1-1"]).toBeUndefined();
  });

  it("DEF-05: renders all onboarding & recommendation screens without missing React key errors or selector warnings", () => {
    const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

    const bundle = makeSampleBundle();
    storePillarBundle(bundle, "fp-keys");
    storeFinalPlan(makeSampleFinalReport(["p1", "p2", "p3"]));

    act(() => {
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({
          ageGroup: "adult",
          id: "k-1",
        })
      );
    });

    renderWithRedux(<LocationOnboardingView />);
    renderWithRedux(<OnboardingHouseholdView />);
    renderWithRedux(<OnboardingHomeView />);
    renderWithRedux(<OnboardingRoutineView />);
    renderWithRedux(<UnifiedPillarWorkspace />);

    const keyErrors = errSpy.mock.calls
      .map((args) => args.map(String).join(" "))
      .filter((msg) => /unique "key" prop/i.test(msg));
    expect(keyErrors).toEqual([]);

    const selectorWarnings = warnSpy.mock.calls
      .map((args) => args.map(String).join(" "))
      .filter((msg) => /selectDerivedHouseholdSummary/i.test(msg));
    expect(selectorWarnings).toEqual([]);
  });
});
