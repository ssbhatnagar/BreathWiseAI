import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Provider } from "react-redux";
import {
  FinalPlanWorkspace,
  PillarRecommendationWorkspace,
  RecommendationGenerationView,
  UnifiedPillarWorkspace,
} from "@/frontend/components/recommendations";
import { UnifiedActionPlanSection } from "@/frontend/components/routine/UnifiedActionPlanSection";
import { fetchDailyRoutinePlan } from "@/frontend/services/daily-routine.client";
import { enrichGpsLocationWithMetadata } from "@/frontend/services/reverse-geocode.client";
import {
  computeProfileFingerprint,
  readOnboardingSession,
  resetOnboardingDraft,
  skipOnboardingStep,
  storeFinalPlan,
  storePillarBundle,
  toggleRecommendationSelection,
  writeOnboardingDraftPatch,
} from "@/frontend/services/onboarding-context.client";
import {
  fetchCoordinatedPillarBundle,
  fetchOptimizedFinalPlan,
} from "@/frontend/services/pillar-journey.client";
import {
  appStore,
  clearPersistedAndReset,
  DROP_RECOMMENDATION_ITEM,
  finalPlanEditsSlice,
  finalPlanSlice,
  householdSlice,
  HYDRATE_PERSISTED_STATE,
  lifestyleSlice,
  loadPersistedMvpState,
  locationSlice,
  makeMvpStore,
  ReduxProvider,
  RESET_ALL_MVP_STATE,
  savePersistedMvpState,
  SET_COORDINATED_BUNDLE,
} from "@/frontend/store";
import type {
  CoordinatedPillarBundleResponse,
  OptimizedFinalPlanResponse,
  PillarRecommendationItem,
  UnifiedActionPlanResponse,
} from "@/shared/types/routine";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

jest.mock("@/frontend/services/pillar-journey.client", () => {
  const actual = jest.requireActual("@/frontend/services/pillar-journey.client");
  return {
    __esModule: true,
    ...actual,
    fetchCoordinatedPillarBundle: jest.fn(),
    fetchOptimizedFinalPlan: jest.fn(),
  };
});

const mockedFetchBundle = jest.mocked(fetchCoordinatedPillarBundle);
const mockedFetchFinalPlan = jest.mocked(fetchOptimizedFinalPlan);
const actualPillarClient = jest.requireActual(
  "@/frontend/services/pillar-journey.client"
) as typeof import("@/frontend/services/pillar-journey.client");

function renderWithRedux(ui: ReactNode) {
  return render(<ReduxProvider>{ui}</ReduxProvider>);
}

function makeItem(
  pillar: "p1" | "p2" | "p3",
  id: string,
  title: string,
  tier: "primary" | "additional" = "primary",
  priority: "high" | "recommended" | "optional" = "recommended"
): PillarRecommendationItem {
  return {
    id,
    dropKey: `${pillar}::${id}`,
    pillar,
    category: pillar === "p1" ? "mobility" : pillar === "p2" ? "ventilation" : "energy",
    title,
    recommendation: `${title} actionable guidance.`,
    whyItMatches: `Matches ${pillar.toUpperCase()} household inputs.`,
    nextStep: `Execute ${title} today.`,
    cautionOrLimit: "Monitor local conditions.",
    priority,
    tier,
    defaultSelected: tier === "primary",
    sourceMode: tier === "primary" ? "gemini" : "rule_based",
  };
}

function makeBundle(
  airQualityState: "FRESH" | "STALE" | "UNAVAILABLE" | "MISSING_LOCATION" = "STALE"
): CoordinatedPillarBundleResponse {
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
      city: "Delhi",
      state: "Delhi",
    },
    airQuality:
      airQualityState === "MISSING_LOCATION"
        ? null
        : {
            status: airQualityState === "FRESH" ? "fresh" : "stale",
            freshness: airQualityState,
            aqi: airQualityState === "UNAVAILABLE" ? null : 215,
            aqiCategory: airQualityState === "UNAVAILABLE" ? null : "Poor",
            aqiStatus: airQualityState === "UNAVAILABLE" ? "UNAVAILABLE" : "CALCULATED",
            aqiMethod: "official_cpcb",
            aqiSource: "CPCB (data.gov.in)",
            dominantPollutant: "PM2.5",
            station:
              airQualityState === "UNAVAILABLE"
                ? null
                : {
                    name: "Mandir Marg",
                    city: "Delhi",
                    state: "Delhi",
                    distanceKm: 1.8,
                    latitude: 28.63,
                    longitude: 77.2,
                    observedAt: "2026-11-29T08:00:00.000Z",
                  },
            pollutants: [],
            source: "CPCB (data.gov.in)",
          },
    airQualityState,
    severityTier: airQualityState === "UNAVAILABLE" ? "UNAVAILABLE" : "POOR",
    dominantPollutant: "PM2.5",
    profileCompleteness: {
      status: "complete",
      confirmedDomains: ["location", "household", "home", "routine"],
      missingDomains: [],
      skippedSteps: [],
    },
    pillarOverviewNotes: {
      p1: "Routine overview note.",
      p2: "Indoor overview note.",
      p3: "Sustainability overview note.",
    },
    p1Recommendations: [
      makeItem("p1", "p1-main", "Metro Shift", "primary", "high"),
      makeItem("p1", "p1-extra", "Morning Jog Window", "additional", "optional"),
    ],
    p2Recommendations: [
      makeItem("p2", "p2-main", "Close Traffic Windows", "primary", "high"),
    ],
    p3Recommendations: [
      makeItem("p3", "p3-main", "Consolidated Grocery Run", "primary", "recommended"),
    ],
    basePlan: {} as CoordinatedPillarBundleResponse["basePlan"],
  };
}

describe("Recommendations Workspaces, Final Plan, Clients & Redux Slices Branch Coverage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    act(() => {
      resetOnboardingDraft();
    });
  });

  it("exercises UnifiedPillarWorkspace cold/needsPreparation, STALE AQI, card expand, additional toggle, and regenerate error branches", async () => {
    const coldView = renderWithRedux(<UnifiedPillarWorkspace />);
    expect(
      screen.getByRole("heading", { name: /Generate Your Personal Report First/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Generating Your Personal Report/i })
    ).toBeInTheDocument();
    coldView.unmount();

    const staleBundle = makeBundle("STALE");
    const fp = computeProfileFingerprint(readOnboardingSession());
    act(() => {
      storePillarBundle(staleBundle, fp, "all");
    });

    mockedFetchBundle.mockResolvedValue({
      ok: false,
      kind: "provider_error",
      reason: "Rate limit hit",
    });

    const activeView = renderWithRedux(<UnifiedPillarWorkspace />);
    expect(screen.getByText(/Recent CPCB AQI 215/i)).toBeInTheDocument();

    const moreBtn = screen.getByRole("button", { name: /More suggestions/i });
    fireEvent.click(moreBtn);
    expect(screen.getAllByText(/Morning Jog Window/i).length).toBeGreaterThan(0);
    fireEvent.click(moreBtn);

    const detailBtn = screen.getAllByRole("button", { name: /Next step & limits/i })[0];
    fireEvent.click(detailBtn);
    expect(screen.getAllByText(/Hide step & limits/i).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Hide step & limits/i })[0]);

    fireEvent.click(screen.getByRole("button", { name: /Regenerate Recommendations/i }));
    await waitFor(() => {
      expect(mockedFetchBundle).toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(/Rate limit hit/i);
    });
    activeView.unmount();
  });

  it("exercises FinalPlanWorkspace, PillarRecommendationWorkspace, RecommendationGenerationView, and UnifiedActionPlanSection branches", async () => {
    const unavailBundle = makeBundle("UNAVAILABLE");
    const fp = computeProfileFingerprint(readOnboardingSession());
    act(() => {
      storePillarBundle(unavailBundle, fp, "all");
      toggleRecommendationSelection("p1", "p1-main");
      toggleRecommendationSelection("p2", "p2-main");
      toggleRecommendationSelection("p3", "p3-main");
    });

    const zeroSelView = renderWithRedux(<FinalPlanWorkspace />);
    expect(screen.getByText(/No recommendations selected/i)).toBeInTheDocument();
    zeroSelView.unmount();

    const freshBundle = makeBundle("FRESH");
    act(() => {
      storePillarBundle(freshBundle, fp, "all");
    });
    const report: OptimizedFinalPlanResponse = {
      engineVersion: "final-plan-v1",
      generatedAtIso: "2026-11-29T10:05:00.000Z",
      mode: "ai_enhanced",
      model: "gemini-flash-lite-latest",
      fallbackReason: null,
      locationContext: {
        hasLocation: true,
        source: "MANUAL",
        granularity: "CITY",
        city: "Delhi",
        state: "Delhi",
      },
      airQuality: null,
      airQualityState: "FRESH",
      severityTier: "POOR",
      dominantPollutant: "PM2.5",
      headline: "Final Action Report",
      executiveSummary: "Tailored family action plan across selected pillars.",
      environmentVsEmissionsNotice: "Outdoor exposure guidance separated from operational CO2.",
      conflictNotes: ["Keep windows sealed during peak evening traffic."],
      includedPillars: ["p1", "p2"],
      prioritizedActions: [
        {
          id: "fa-1",
          pillar: "p1",
          sourceRecommendationId: "p1-main",
          priority: "high",
          title: "Metro Shift",
          action: "Use metro for morning commute.",
          whyItFitsYou: "Avoids arterial exhaust corridor.",
          nextStep: "Board station train at 8 AM.",
          evidenceNote: "Grounded in commute input.",
          timingOrFrequency: "Weekdays",
          memberNames: ["Meera"],
          limitationOrCondition: "Mask on crowded platforms.",
        },
      ],
      dailySchedule: [
        {
          slotId: "morning",
          label: "Morning Setup",
          timeWindow: "07:00-09:00",
          focus: "Commute protection",
          pillarOrigins: ["p1"],
          actions: ["Check AQI & carry N95."],
        },
      ],
    };
    act(() => {
      storeFinalPlan(report);
    });

    mockedFetchFinalPlan.mockResolvedValue({ ok: true, data: report });

    const readyFinalView = renderWithRedux(<FinalPlanWorkspace />);
    expect(screen.getByText(/Conflict & Safety Notes:/i)).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("button", { name: /Regenerate Final Plan/i })[0]
    );
    await waitFor(() => {
      expect(mockedFetchFinalPlan).toHaveBeenCalled();
    });
    readyFinalView.unmount();

    const pillarView = renderWithRedux(<PillarRecommendationWorkspace pillar="p1" />);
    expect(screen.getByText(/Observed AQI 215/i)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Drop/i })[0]);
    pillarView.unmount();

    act(() => {
      storePillarBundle(freshBundle, computeProfileFingerprint(readOnboardingSession()), "all");
    });
    const genView = renderWithRedux(<RecommendationGenerationView />);
    expect(
      screen.getByRole("link", { name: /Open Recommendations Workspace/i })
    ).toBeInTheDocument();
    genView.unmount();

    const unifiedPlan: UnifiedActionPlanResponse = {
      engineVersion: "unified-mvp-v1",
      situationOverview: "Afternoon AQI remains poor.",
      environmentalContextSummary: "PM2.5 dominant across Delhi.",
      recognizedCustomNotes: [
        {
          domain: "indoor",
          label: "Kitchen",
          excerpt: "Open east balcony after 8 AM",
        },
      ],
      conflictResolutionsApplied: ["Coordinate ventilation around evening rush."],
      improvementOpportunities: [
        {
          id: "opp-1",
          pillar: "indoor",
          headline: "Kitchen exhaust upgrade",
          rationale: "Window only exhaust increases particulate buildup.",
          feasibility: "Run table fan toward window.",
        },
      ],
      prioritizedActions: [
        {
          id: "ua-1",
          pillar: "routine",
          priority: "urgent",
          title: "Mask on outdoor errands",
          action: "Use fitted N95 outdoors.",
          whyRelevant: "Sensitive airways in household.",
          supportingEvidence: {
            sourceTag: "both",
            detail: "Matches outdoor PM2.5 + asthma sensitivity.",
          },
          nextStep: "Keep fitted N95 near entry door.",
          limitations: "Check mask seal fit.",
        },
      ],
      missingInformationNotices: ["Optional kitchen exhaust type not specified."],
    };
    const unifiedView = renderWithRedux(<UnifiedActionPlanSection unifiedPlan={unifiedPlan} />);
    expect(screen.getByText(/Verified Rule-Based Synthesis/i)).toBeInTheDocument();
    const planBtn = screen.getByRole("button", { name: "Plan" });
    fireEvent.click(planBtn);
    fireEvent.click(screen.getByRole("button", { name: /Planned/i }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    unifiedView.unmount();

    // StrictMode double-mount Generation screen test: never stays stuck on Queued!
    act(() => {
      resetOnboardingDraft();
    });
    mockedFetchBundle.mockResolvedValue({ ok: true, data: freshBundle });
    const strictGen = render(
      <StrictMode>
        <ReduxProvider>
          <RecommendationGenerationView />
        </ReduxProvider>
      </StrictMode>
    );
    await waitFor(() => {
      expect(mockedFetchBundle).toHaveBeenCalled();
      expect(screen.getAllByText(/Ready ✓/i).length).toBeGreaterThanOrEqual(3);
    });
    strictGen.unmount();
  });

  it("exercises pillar-journey.client, daily-routine.client error paths, and Redux slices partial updates", async () => {
    const controller = new AbortController();
    controller.abort();

    const abortBundle = await actualPillarClient.fetchCoordinatedPillarBundle(
      { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
      controller.signal
    );
    expect(abortBundle.ok).toBe(false);

    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("bad json");
      },
    });
    const badJsonBundle = await actualPillarClient.fetchCoordinatedPillarBundle({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
    });
    expect(badJsonBundle.ok).toBe(false);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => null,
    });
    const nullBundle = await actualPillarClient.fetchCoordinatedPillarBundle({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
    });
    expect(nullBundle.ok).toBe(false);

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: "Server failure" }),
    });
    const errFinal = await actualPillarClient.fetchOptimizedFinalPlan({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      selectedP1: [makeItem("p1", "x", "Test Item")],
      selectedP2: [],
      selectedP3: [],
    });
    expect(errFinal.ok).toBe(false);

    const dailyAbort = await fetchDailyRoutinePlan(
      { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
      { signal: controller.signal }
    );
    expect(dailyAbort.ok).toBe(false);

    fetchMock.mockRejectedValueOnce(new Error("Network offline"));
    const dailyNetErr = await fetchDailyRoutinePlan({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
    });
    expect(dailyNetErr.ok).toBe(false);

    act(() => {
      appStore.dispatch(RESET_ALL_MVP_STATE());
      appStore.dispatch({
        type: DROP_RECOMMENDATION_ITEM.type,
        payload: { pillar: "p1", item: makeItem("p1", "noop", "Noop") },
      });
      const b1 = makeBundle("FRESH");
      appStore.dispatch({
        type: SET_COORDINATED_BUNDLE.type,
        payload: { bundle: b1, fingerprint: "fp1", regenerateTarget: "all" },
      });
      appStore.dispatch({
        type: SET_COORDINATED_BUNDLE.type,
        payload: { bundle: b1, fingerprint: "fp2", regenerateTarget: "p2" },
      });
      appStore.dispatch(householdSlice.actions.addHouseholdMemberTop({ ageGroup: "child", id: "c1" }));
      appStore.dispatch(householdSlice.actions.removeHouseholdMember("c1"));
      appStore.dispatch(
        locationSlice.actions.setLocationContext({
          location: null,
          origin: null,
          confirmed: true,
        })
      );
      appStore.dispatch(locationSlice.actions.setVisualLocation(null));
    });

    // UnifiedPillarWorkspace FRESH AQI + empty columns + drop + successful regenerate
    const minimalBundle: CoordinatedPillarBundleResponse = {
      ...makeBundle("FRESH"),
      p2Recommendations: [],
      p3Recommendations: [],
    };
    act(() => {
      resetOnboardingDraft();
      const fpMinimal = computeProfileFingerprint(readOnboardingSession());
      storePillarBundle(minimalBundle, fpMinimal, "all");
    });
    mockedFetchBundle.mockResolvedValue({ ok: true, data: minimalBundle });

    const freshWorkspace = renderWithRedux(<UnifiedPillarWorkspace />);
    expect(screen.getByText(/CPCB AQI 215 \(POOR\)/i)).toBeInTheDocument();
    expect(screen.getByText(/No extra indoor actions flagged right now/i)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Drop/i })[0]);
    expect(screen.getByText(/dropped/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Regenerate Recommendations/i }));
    await waitFor(() => {
      expect(mockedFetchBundle).toHaveBeenCalled();
    });
    freshWorkspace.unmount();

    // FinalPlanWorkspace: deterministic_fallback + empty conflictNotes + error+retry + MISSING_LOCATION
    act(() => {
      resetOnboardingDraft();
      const missingBundle = makeBundle("MISSING_LOCATION");
      const fpMiss = computeProfileFingerprint(readOnboardingSession());
      storePillarBundle(missingBundle, fpMiss, "all");
    });
    mockedFetchFinalPlan.mockResolvedValueOnce({
      ok: false,
      kind: "network_error",
      reason: "Upstream final plan timeout",
    });
    const failFinalView = renderWithRedux(<FinalPlanWorkspace />);
    await waitFor(() => {
      expect(screen.getByText(/Upstream final plan timeout/i)).toBeInTheDocument();
    });
    const fallbackReport: OptimizedFinalPlanResponse = {
      engineVersion: "final-plan-v1",
      generatedAtIso: "2026-11-29T10:15:00.000Z",
      mode: "deterministic_fallback",
      model: "rule-based",
      fallbackReason: "timeout",
      locationContext: {
        hasLocation: false,
        source: null,
        granularity: null,
        city: null,
        state: null,
      },
      airQuality: null,
      airQualityState: "MISSING_LOCATION",
      severityTier: "UNAVAILABLE",
      dominantPollutant: null,
      headline: "Rule-Based Report",
      executiveSummary: "Deterministic rule-based final report ready.",
      environmentVsEmissionsNotice: "Separated domains notice.",
      includedPillars: ["p1"],
      prioritizedActions: [
        {
          id: "fa-fallback-1",
          pillar: "p1",
          sourceRecommendationId: "p1-main",
          priority: "optional",
          title: "Fallback Walk",
          action: "Short walk indoors.",
          whyItFitsYou: "Safe option.",
          nextStep: "Try today.",
          evidenceNote: "Grounded in indoor fallback.",
        },
      ],
      dailySchedule: [],
    };
    mockedFetchFinalPlan.mockResolvedValueOnce({
      ok: true,
      data: fallbackReport,
    });
    fireEvent.click(screen.getByRole("button", { name: /Retry Final Plan/i }));
    await waitFor(() => {
      expect(screen.getByText(/Rule-Based Fallback · Ready/i)).toBeInTheDocument();
    });
    failFinalView.unmount();

    // pillar-journey.client deduplicated concurrent requests + empty error message fallback + invalid final-plan JSON
    fetchMock.mockReset();
    let resolveSlow!: (v: unknown) => void;
    fetchMock.mockReturnValueOnce(
      new Promise((res) => {
        resolveSlow = res;
      })
    );
    const req = {
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      droppedKeys: { p1: [], p2: [], p3: [] },
      regenerateTarget: "all" as const,
    };
    const pA = actualPillarClient.fetchCoordinatedPillarBundle(req);
    const pB = actualPillarClient.fetchCoordinatedPillarBundle(req);
    resolveSlow({
      ok: false,
      status: 502,
      json: async () => ({ ok: false, error: {} }),
    });
    const [rA, rB] = await Promise.all([pA, pB]);
    expect(rA.ok).toBe(false);
    expect(rB.ok).toBe(false);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("bad json");
      },
    });
    const finalBadJson = await actualPillarClient.fetchOptimizedFinalPlan({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      selectedP1: [makeItem("p1", "y", "Item Y")],
      selectedP2: [],
      selectedP3: [],
    });
    expect(finalBadJson.ok).toBe(false);

    // P2 & P3 workspaces + STALE AQI + MISSING_LOCATION + SSR FinalPlanWorkspace
    act(() => {
      resetOnboardingDraft();
      const stalePillarBundle = makeBundle("STALE");
      storePillarBundle(stalePillarBundle, computeProfileFingerprint(readOnboardingSession()), "all");
    });
    const p2View = renderWithRedux(<PillarRecommendationWorkspace pillar="p2" />);
    expect(screen.getByText(/Recent AQI 215/i)).toBeInTheDocument();
    p2View.unmount();

    const p3View = renderWithRedux(<PillarRecommendationWorkspace pillar="p3" />);
    fireEvent.click(screen.getAllByRole("button", { name: /Selected ✓|Select Action/i })[0]);
    p3View.unmount();

    const ssrFinalHtml = renderToString(
      <Provider store={makeMvpStore()}>
        <FinalPlanWorkspace />
      </Provider>
    );
    expect(ssrFinalHtml).toContain("Loading your report");

    // UnifiedActionPlanSection empty arrays + AI overview + status toggle branches
    const emptyUnified: UnifiedActionPlanResponse = {
      engineVersion: "unified-mvp-v1",
      situationOverview: "Moderate ambient dust.",
      environmentalContextSummary: "Dry breezy afternoon.",
      recognizedCustomNotes: [],
      conflictResolutionsApplied: [],
      improvementOpportunities: [],
      prioritizedActions: [],
      missingInformationNotices: [],
    };
    const emptyUnifiedView = renderWithRedux(
      <UnifiedActionPlanSection
        unifiedPlan={emptyUnified}
        aiEnhancement={{
          mode: "ai_enhanced",
          provider: "gemini",
          model: "gemini-flash-lite-latest",
          fallbackReason: null,
          unifiedOverviewNote: "AI overview tailored cleanly.",
          personalizedSummary: "Personalized summary",
          precautionNote: "Precaution note",
          pollutantExplanation: null,
          slotInsights: {},
          indoorCategoryNotes: {},
          sustainabilityCategoryNotes: {},
        }}
      />
    );
    expect(screen.getByText(/Rule-Based \+ AI Synthesis/i)).toBeInTheDocument();
    emptyUnifiedView.unmount();

    // daily-routine.client schema validation branches
    const invalidBodies = [
      { ok: true, data: null },
      { ok: true, data: { engineVersion: "p1c-deterministic-v1", aiEnhancement: [] } },
      {
        ok: true,
        data: {
          engineVersion: "p1c-deterministic-v1",
          generatedAtIso: "x",
          locationContext: {},
          dailyPlan: {},
          aiEnhancement: { mode: "bad" },
        },
      },
      {
        ok: true,
        data: {
          engineVersion: "p1c-deterministic-v1",
          generatedAtIso: "x",
          locationContext: {},
          dailyPlan: {},
          indoorGuidance: { engineVersion: "wrong" },
        },
      },
      {
        ok: true,
        data: {
          engineVersion: "p1c-deterministic-v1",
          generatedAtIso: "x",
          locationContext: {},
          dailyPlan: {},
          sustainabilityGuidance: { engineVersion: "wrong" },
        },
      },
      {
        ok: true,
        data: {
          engineVersion: "p1c-deterministic-v1",
          generatedAtIso: "x",
          locationContext: {},
          dailyPlan: {},
          unifiedPlan: { engineVersion: "wrong" },
        },
      },
    ];
    for (const payload of invalidBodies) {
      const r = await fetchDailyRoutinePlan(
        { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
        {
          fetchImpl: async () =>
            ({
              ok: true,
              status: 200,
              json: async () => payload,
            }) as unknown as Response,
        }
      );
      expect(r.ok).toBe(false);
    }

    // writeOnboardingDraftPatch & skipOnboardingStep & slices p1/p3 regenerate + dropItem by dropKey
    act(() => {
      writeOnboardingDraftPatch({
        visualLocation: { city: "Pune", state: "Maharashtra", country: "India" },
        homeType: "Apartment / High-Rise",
        hasPetsOrAllergens: true,
        departureWindow: "Before 8:00 AM",
      });
      skipOnboardingStep("household");
      skipOnboardingStep("home");
      skipOnboardingStep("routine");
      const b2 = makeBundle("FRESH");
      appStore.dispatch({
        type: SET_COORDINATED_BUNDLE.type,
        payload: { bundle: b2, fingerprint: "f-p1", regenerateTarget: "p1" },
      });
      appStore.dispatch({
        type: SET_COORDINATED_BUNDLE.type,
        payload: { bundle: b2, fingerprint: "f-p3", regenerateTarget: "p3" },
      });
      appStore.dispatch({
        type: DROP_RECOMMENDATION_ITEM.type,
        payload: { pillar: "p2", item: makeItem("p2", "p2-main", "Close Traffic Windows") },
      });
      appStore.dispatch({
        type: DROP_RECOMMENDATION_ITEM.type,
        payload: { pillar: "p3", item: makeItem("p3", "p3-main", "Consolidated Grocery Run") },
      });
    });

    // RecommendationGenerationView incomplete bundle error branch
    act(() => {
      resetOnboardingDraft();
    });
    mockedFetchBundle.mockResolvedValue({
      ok: true,
      data: { engineVersion: "incomplete" } as unknown as CoordinatedPillarBundleResponse,
    });
    const incompleteGen = renderWithRedux(<RecommendationGenerationView />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Received incomplete recommendation data/i
      );
    });
    incompleteGen.unmount();

    // UnifiedPillarWorkspace SSR pre-hydration + memberNames badge + city fallback + double-regenerate dedup
    const ssrUnifiedHtml = renderToString(
      <Provider store={makeMvpStore()}>
        <UnifiedPillarWorkspace />
      </Provider>
    );
    expect(ssrUnifiedHtml).toContain("Loading your prepared recommendations");

    act(() => {
      resetOnboardingDraft();
      appStore.dispatch(
        locationSlice.actions.setLocationContext({
          location: {
            source: "MANUAL",
            granularity: "CITY",
            latitude: 28.53,
            longitude: 77.39,
            accuracyMeters: null,
            city: "Noida",
          },
          origin: "manual_city_reference",
          confirmed: true,
        })
      );
      appStore.dispatch(locationSlice.actions.setVisualLocation(null));
      const memberBundle: CoordinatedPillarBundleResponse = {
        ...makeBundle("FRESH"),
        locationContext: { hasLocation: true, source: "GPS", granularity: "PRECISE", city: null, state: null },
        p1Recommendations: [
          {
            ...makeItem("p1", "p1-member", "Family Walk Time", "primary", "high"),
            memberNames: ["Meera", "Aarav"],
          },
        ],
      };
      storePillarBundle(memberBundle, computeProfileFingerprint(readOnboardingSession()), "all");
    });

    let resolveFirst!: (val: { ok: true; data: CoordinatedPillarBundleResponse }) => void;
    mockedFetchBundle.mockClear();
    mockedFetchBundle.mockReturnValueOnce(
      new Promise((r) => {
        resolveFirst = r;
      })
    );

    const memberWorkspace = renderWithRedux(<UnifiedPillarWorkspace />);
    expect(screen.getByText(/For: Meera, Aarav/i)).toBeInTheDocument();
    const regenBtn = screen.getByRole("button", { name: /Regenerate Recommendations/i });
    fireEvent.click(regenBtn);
    resolveFirst({ ok: true, data: makeBundle("FRESH") });
    await waitFor(() => {
      expect(mockedFetchBundle).toHaveBeenCalledTimes(1);
    });
    memberWorkspace.unmount();

    // reverse-geocode.client branches (invalid record, blank strings, district only)
    const gpsInput = {
      source: "GPS" as const,
      granularity: "PRECISE" as const,
      latitude: 28.61,
      longitude: 77.21,
      accuracyMeters: 20,
    };
    const revBad = await enrichGpsLocationWithMetadata(gpsInput, {
      timeoutMs: 100,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            data: { resolutionStatus: "resolved", metadata: "bad" },
          }),
        }) as unknown as Response,
    });
    expect(revBad.metadata).toBeNull();

    const revBlank = await enrichGpsLocationWithMetadata(gpsInput, {
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            data: { resolutionStatus: "resolved", metadata: { city: " ", state: 42 } },
          }),
        }) as unknown as Response,
    });
    expect(revBlank.metadata).toBeNull();

    const revDist = await enrichGpsLocationWithMetadata(gpsInput, {
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            data: { resolutionStatus: "resolved", metadata: { district: "New Delhi" } },
          }),
        }) as unknown as Response,
    });
    expect(revDist.metadata?.district).toBe("New Delhi");

    // slices.ts empty HYDRATE + adult member + No personal vehicle + clearFinalPlanReport
    act(() => {
      appStore.dispatch(HYDRATE_PERSISTED_STATE({}));
      appStore.dispatch(finalPlanSlice.actions.clearFinalPlanReport());
      appStore.dispatch(
        householdSlice.actions.addHouseholdMemberTop({ ageGroup: "adult", id: "ad-branch-1" })
      );
      appStore.dispatch(
        lifestyleSlice.actions.patchLifestyle({ vehicleOwnership: "No personal vehicle" })
      );
    });

    // pillar-journey.client timeout + mid-flight abort + invalid FinalPlan data
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const midAbortCtrl = new AbortController();
    fetchSpy.mockImplementationOnce(
      (_url: string, opts?: RequestInit) =>
        new Promise((_res, rej) => {
          opts?.signal?.addEventListener("abort", () => rej(new Error("Aborted")));
        })
    );
    const pendingAbort = actualPillarClient.fetchCoordinatedPillarBundle(
      { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
      midAbortCtrl.signal
    );
    midAbortCtrl.abort();
    const abortedRes = await pendingAbort;
    expect(abortedRes.ok).toBe(false);

    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { engineVersion: "wrong-version" } }),
    });
    const invalidFinalSchema = await actualPillarClient.fetchOptimizedFinalPlan({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      selectedP1: [makeItem("p1", "z", "Item Z")],
      selectedP2: [],
      selectedP3: [],
    });
    expect(invalidFinalSchema.ok).toBe(false);

    jest.useFakeTimers();
    fetchSpy.mockImplementationOnce(
      (_url: string, opts?: RequestInit) =>
        new Promise((_res, rej) => {
          opts?.signal?.addEventListener("abort", () => rej(new Error("Timed out")));
        })
    );
    const timeoutPromise = actualPillarClient.fetchCoordinatedPillarBundle({
      location: null,
      profile: { skippedSteps: [], fieldProvenance: {} },
      regenerateTarget: "p1",
    });
    jest.advanceTimersByTime(26000);
    const timeoutRes = await timeoutPromise;
    expect(timeoutRes.ok).toBe(false);

    // daily-routine.client valid full response + non-array slots + timeout + catch storage errors
    fetchSpy.mockImplementationOnce(
      (_url: string, opts?: RequestInit) =>
        new Promise((_res, rej) => {
          opts?.signal?.addEventListener("abort", () => rej(new Error("Timed out")));
        })
    );
    const drTimeoutPromise = fetchDailyRoutinePlan(
      { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
      { fetchImpl: fetchSpy as unknown as typeof fetch, timeoutMs: 200 }
    );
    jest.advanceTimersByTime(250);
    const drTimeoutRes = await drTimeoutPromise;
    expect(drTimeoutRes.ok).toBe(false);
    jest.useRealTimers();

    const fullValidPlan = await fetchDailyRoutinePlan(
      { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
      {
        fetchImpl: async () =>
          ({
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              data: {
                engineVersion: "p1c-deterministic-v1",
                generatedAtIso: "2026-11-29T10:00:00.000Z",
                locationContext: {},
                dailyPlan: { slots: [] },
                contextualRecommendations: [],
                aiEnhancement: {
                  mode: "ai_enhanced",
                  slotInsights: {},
                },
                unifiedPlan: {
                  engineVersion: "unified-mvp-v1",
                  prioritizedActions: [],
                },
                indoorGuidance: {
                  engineVersion: "p2-deterministic-v1",
                  recommendations: [],
                },
                sustainabilityGuidance: {
                  engineVersion: "p3-deterministic-v1",
                  recommendations: [],
                  impactEstimate: { status: "missing_commute_mode" },
                },
              },
            }),
          }) as unknown as Response,
      }
    );
    expect(fullValidPlan.ok).toBe(true);

    const setSpy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Quota");
    });
    const remSpy = jest.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("Blocked");
    });
    expect(() => savePersistedMvpState(appStore.getState())).not.toThrow();
    expect(() => clearPersistedAndReset()).not.toThrow();
    setSpy.mockRestore();
    remSpy.mockRestore();

    const getSpy = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Blocked");
    });
    expect(loadPersistedMvpState()).toBeNull();
    getSpy.mockRestore();

    // daily-routine.client: minimal valid response omitting optional sections + invalid nested types
    const minimalDr = await fetchDailyRoutinePlan(
      { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
      {
        fetchImpl: async () =>
          ({
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              data: {
                engineVersion: "p1c-deterministic-v1",
                generatedAtIso: "2026-11-29T10:00:00.000Z",
                locationContext: {},
                dailyPlan: { slots: [] },
                contextualRecommendations: [],
              },
            }),
          }) as unknown as Response,
      }
    );
    expect(minimalDr.ok).toBe(true);

    for (const badNested of [
      { sustainabilityGuidance: "bad" },
      { unifiedPlan: "bad" },
      { indoorGuidance: "bad" },
    ]) {
      const resNested = await fetchDailyRoutinePlan(
        { location: null, profile: { skippedSteps: [], fieldProvenance: {} } },
        {
          fetchImpl: async () =>
            ({
              ok: true,
              status: 200,
              json: async () => ({
                ok: true,
                data: {
                  engineVersion: "p1c-deterministic-v1",
                  dailyPlan: { slots: [] },
                  contextualRecommendations: [],
                  ...badNested,
                },
              }),
            }) as unknown as Response,
        }
      );
      expect(resNested.ok).toBe(false);
    }

    // slices HYDRATE_PERSISTED_STATE with household child-pregnancy sanitization + recommendationBundle
    act(() => {
      appStore.dispatch(
        HYDRATE_PERSISTED_STATE({
          household: {
            members: [
              {
                id: "m-child",
                name: "Child 1",
                ageGroup: "child",
                sensitivities: ["Pregnancy Care", "Seasonal Allergies"],
              },
              {
                id: "m-adult",
                name: "Adult 1",
                ageGroup: "adult",
                sensitivities: ["Pregnancy Care"],
              },
            ],
            hasPetsOrAllergens: false,
            skipped: false,
          },
          recommendationBundle: {
            pillarBundle: null,
            bundleFingerprint: null,
            clientHydrated: true,
          },
        })
      );
    });
    expect(
      appStore.getState().household.members[0].sensitivities
    ).toEqual(["Seasonal Allergies"]);

    // finalPlanEditsSlice reducers & hydration branches
    act(() => {
      appStore.dispatch(
        finalPlanEditsSlice.actions.moveFinalAction({
          actionId: "a1",
          direction: "down",
          fallbackOrder: ["a1", "a2"],
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.moveFinalAction({
          actionId: "missing",
          direction: "up",
          fallbackOrder: ["a1", "a2"],
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.moveFinalAction({
          actionId: "a2",
          direction: "up",
          fallbackOrder: ["a1", "a2"],
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.moveFinalAction({
          actionId: "a2",
          direction: "up",
          fallbackOrder: ["a1", "a2"],
        })
      );
      appStore.dispatch(finalPlanEditsSlice.actions.toggleFinalActionDone("a1"));
      appStore.dispatch(finalPlanEditsSlice.actions.toggleFinalActionDone("a1"));
      appStore.dispatch(
        finalPlanEditsSlice.actions.setFinalActionDailyStatus({
          id: "a1",
          status: "planned",
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.setFinalActionDailyStatus({
          id: "a1",
          status: "completed",
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.setFinalActionDailyStatus({
          id: "a1",
          status: null,
        })
      );
      appStore.dispatch(finalPlanEditsSlice.actions.removeFinalPlanAction("a2"));
      appStore.dispatch(finalPlanEditsSlice.actions.removeFinalPlanAction("a2"));
      appStore.dispatch(
        finalPlanEditsSlice.actions.updateFinalActionEdit({
          id: "a1",
          title: "Custom Title",
          actionText: "Custom Action Text",
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.updateFinalPlanActionNote({
          id: "a1",
          note: "Keep near window",
        })
      );
      appStore.dispatch(finalPlanEditsSlice.actions.setRegenerationNotes("Prefer indoor tips"));
      appStore.dispatch(finalPlanEditsSlice.actions.syncOrderFromReport(["a1", "a2"]));
    });
    expect(appStore.getState().finalPlanEdits.orderedActionIds).toEqual(["a1", "a2"]);
  });
});
