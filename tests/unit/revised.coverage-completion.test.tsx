import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import OnboardingIndexPage from "@/app/onboarding/page";
import UnifiedRecommendationsPage from "@/app/recommendations/page";
import P1RedirectPage from "@/app/recommendations/p1/page";
import P2RedirectPage from "@/app/recommendations/p2/page";
import P3RedirectPage from "@/app/recommendations/p3/page";
import {
  OnboardingCompletionView,
  OnboardingHouseholdView,
  OnboardingHomeView,
  OnboardingRoutineView,
} from "@/frontend/components/onboarding";
import {
  FinalPlanWorkspace,
  PillarRecommendationWorkspace,
  UnifiedPillarWorkspace,
} from "@/frontend/components/recommendations";
import { UnifiedActionPlanSection } from "@/frontend/components/routine";
import {
  computeProfileFingerprintFromRedux,
  resetOnboardingDraft,
  storePillarBundle,
} from "@/frontend/services/onboarding-context.client";
import {
  appStore,
  finalPlanEditsSlice,
  householdSlice,
  recommendationSelectionSlice,
  ReduxProvider,
} from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";
import type {
  CoordinatedPillarBundleResponse,
  OptimizedFinalPlanResponse,
  UnifiedActionPlanResponse,
} from "@/shared/types/routine";

const mockRedirect = jest.fn();
const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function renderWithRedux(ui: ReactNode) {
  return render(<ReduxProvider>{ui}</ReduxProvider>);
}

function makeRichBundle(): CoordinatedPillarBundleResponse {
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
      aqi: 155,
      aqiCategory: "Moderate",
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      dominantPollutant: "PM10",
      station: {
        name: "Jaipur Central",
        city: "Jaipur",
        state: "Rajasthan",
        distanceKm: 1.2,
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
        id: "p1-prim",
        dropKey: "p1:timing:walk",
        pillar: "p1",
        tier: "primary",
        category: "exposure_timing",
        priority: "high",
        title: "Shift walk past 9 AM",
        recommendation: "Reschedule morning walk.",
        whyItMatches: "Lower dust after peak rush.",
        nextStep: "Set reminder.",
        cautionOrLimit: "Avoid highway frontage.",
        defaultSelected: true,
        sourceMode: "gemini",
      },
      {
        id: "p1-add",
        dropKey: "p1:extra:mask",
        pillar: "p1",
        tier: "additional",
        category: "protection",
        priority: "optional",
        title: "Keep N95 handy for gusts",
        recommendation: "Carry a fit-tested mask on dusty corridors.",
        whyItMatches: "Helps during PM10 spikes.",
        nextStep: "Pack spare mask.",
        defaultSelected: false,
        sourceMode: "rule_based",
      },
    ],
    p2Recommendations: [
      {
        id: "p2-prim",
        dropKey: "p2:kitchen:fan",
        pillar: "p2",
        tier: "primary",
        category: "kitchen_exhaust",
        priority: "recommended",
        title: "Run kitchen exhaust",
        recommendation: "Vent cooking steam and ultrafine particles.",
        whyItMatches: "Gas stove active.",
        nextStep: "Switch fan on.",
        defaultSelected: true,
        sourceMode: "gemini",
      },
    ],
    p3Recommendations: [
      {
        id: "p3-prim",
        dropKey: "p3:mobility:loop",
        pillar: "p3",
        tier: "primary",
        category: "trip_consolidation",
        priority: "optional",
        title: "Batch evening errands",
        recommendation: "Group pharmacy and market stops.",
        whyItMatches: "Cuts cold-start trips.",
        nextStep: "Write list.",
        defaultSelected: true,
        sourceMode: "rule_based",
      },
    ],
    pillarOverviewNotes: {
      p1: "Exposure timing overview.",
      p2: "Indoor control overview.",
      p3: "Low-emission habits overview.",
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

describe("Coverage Completion — Route Wrappers, Workspaces, UnifiedPlan & Reducers", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetOnboardingDraft();
    mockRedirect.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("renders Next.js redirect wrappers and /recommendations page cleanly", () => {
    OnboardingIndexPage();
    expect(mockRedirect).toHaveBeenCalledWith("/onboarding/welcome");

    P1RedirectPage();
    P2RedirectPage();
    P3RedirectPage();
    expect(mockRedirect).toHaveBeenCalledWith(ROUTES.RECOMMENDATIONS);

    const { unmount } = renderWithRedux(<UnifiedRecommendationsPage />);
    expect(screen.getAllByRole("link", { name: /Generate My Final Plan/i }).length).toBeGreaterThanOrEqual(1);
    unmount();
  });

  it("exercises PillarRecommendationWorkspace (cold state, P1/P2/P3 views, Select, Drop, Regenerate)", async () => {
    const { unmount: unmountCold } = renderWithRedux(
      <PillarRecommendationWorkspace pillar="p1" />
    );
    expect(
      screen.getByText(/Recommendations have not been prepared yet/i)
    ).toBeInTheDocument();
    unmountCold();

    const bundle = makeRichBundle();
    storePillarBundle(bundle, computeProfileFingerprintFromRedux(appStore.getState()));

    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ ok: false, error: { message: "Regen busy" } }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: bundle }),
      } as Response);

    const { unmount: unmountP1 } = renderWithRedux(
      <PillarRecommendationWorkspace pillar="p1" />
    );
    expect(screen.getByText(/Shift walk past 9 AM/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Regenerate Options/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Regen busy");
    });

    fireEvent.click(screen.getByRole("button", { name: /Regenerate Options/i }));
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Selected ✓/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Drop$/i })[0]);
    unmountP1();

    const { unmount: unmountP2 } = renderWithRedux(
      <PillarRecommendationWorkspace pillar="p2" />
    );
    expect(screen.getByText(/Run kitchen exhaust/i)).toBeInTheDocument();
    unmountP2();

    renderWithRedux(<PillarRecommendationWorkspace pillar="p3" />);
    expect(screen.getByText(/Batch evening errands/i)).toBeInTheDocument();
  });

  it("exercises UnifiedActionPlanSection and OnboardingCompletionView + Step interactive handlers", () => {
    const unifiedPlan: UnifiedActionPlanResponse = {
      engineVersion: "unified-mvp-v1",
      situationOverview: "Moderate urban dust morning with calm afternoon window.",
      environmentalContextSummary: "Jaipur CPCB AQI 155 · Gas cooking active.",
      prioritizedActions: [
        {
          id: "u-1",
          pillar: "routine",
          priority: "urgent",
          title: "Reschedule morning walk",
          action: "Walk after 10 AM.",
          whyRelevant: "Reduces kerbside particulate inhale.",
          nextStep: "Set reminder.",
          limitations: "Check live AQI again before leaving.",
          supportingEvidence: {
            sourceTag: "both",
            detail: "AQI 155 + Walking profile.",
          },
        },
      ],
      improvementOpportunities: [
        {
          id: "opp-1",
          pillar: "indoor",
          feasibility: "Low effort",
          headline: "Add exhaust timer",
          rationale: "Keeps fan running 10 min post cooking.",
        },
      ],
      recognizedCustomNotes: [
        { domain: "indoor", label: "Home Note", excerpt: "Kitchen faces road" },
      ],
      conflictResolutionsApplied: ["Kept window sealing during peak morning rush."],
      missingInformationNotices: ["Vehicle type not specified."],
    };

    renderWithRedux(
      <UnifiedActionPlanSection
        unifiedPlan={unifiedPlan}
        aiEnhancement={{
          mode: "ai_enhanced",
          provider: "gemini",
          model: "gemini-flash-lite-latest",
          fallbackReason: null,
          personalizedSummary: "Balanced summary.",
          pollutantExplanation: "PM10 urban dust dominates.",
          precautionNote: "Non-medical guidance.",
          unifiedOverviewNote: "Balanced exposure and clean-cooking guidance.",
          slotInsights: {},
        }}
      />
    );

    expect(
      screen.getByText(/AI-Personalized Cross-Pillar Brief/i)
    ).toBeInTheDocument();
    const planBtn = screen.getByRole("button", { name: /^Plan$/i });
    fireEvent.click(planBtn);
    expect(planBtn).toHaveTextContent("Planned ✓");
    fireEvent.click(planBtn);
    expect(planBtn).toHaveTextContent("Plan");

    // OnboardingCompletionView direct mount + retry flow
    renderWithRedux(<OnboardingCompletionView />);
    expect(
      screen.getByRole("heading", {
        name: /Crafting your personalized action plan/i,
      })
    ).toBeInTheDocument();

    // Exercise household member rename/note/remove + home cleaning/plants + routine constraints/notes
    renderWithRedux(<OnboardingHouseholdView />);
    fireEvent.click(screen.getByRole("button", { name: /\+ Add Adult/i }));
    const nameInput = screen.getByLabelText(/Name or role/i);
    fireEvent.change(nameInput, { target: { value: "Ananya" } });
    const noteInput = screen.getByLabelText(/Daily indoor\/outdoor note/i);
    fireEvent.change(noteInput, { target: { value: "Morning metro ride" } });
    fireEvent.click(screen.getByRole("button", { name: /Remove/i }));

    renderWithRedux(<OnboardingHomeView />);
    fireEvent.click(
      screen.getByRole("button", { name: /Cross-breeze windows/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Wet mop & damp cloth/i })
    );
    fireEvent.click(screen.getByRole("button", { name: /Yes, indoor plants/i }));

    renderWithRedux(<OnboardingRoutineView />);
    fireEvent.click(screen.getByRole("button", { name: /^Office Worker/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Evening Peak \(5:00 – 8:00 PM\)/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Budget-conscious options preferred/i })
    );
    fireEvent.change(
      screen.getByLabelText(/Anything else that helps tailor your daily plan/i),
      { target: { value: "Prefer shaded park loops" } }
    );

    // Extra Redux store reducer calls for completeness
    act(() => {
      appStore.dispatch(householdSlice.actions.setHouseholdPets(false));
      appStore.dispatch(
        recommendationSelectionSlice.actions.clearAllDroppedInPillar("p1")
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.updateFinalActionEdit({
          id: "u-1",
          title: "Walk after 10 AM",
          actionText: "Shift outdoor activity.",
        })
      );
      appStore.dispatch(
        finalPlanEditsSlice.actions.setRegenerationNotes("Keep under 15 mins")
      );
    });
  });

  it("exercises UnifiedPillarWorkspace Regenerate & Additional toggle and FinalPlanWorkspace Retry/Fallback", async () => {
    const bundle = makeRichBundle();
    storePillarBundle(
      bundle,
      computeProfileFingerprintFromRedux(appStore.getState())
    );

    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ ok: false, error: { message: "Bundle error" } }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: bundle }),
      } as Response);

    const { unmount } = renderWithRedux(<UnifiedPillarWorkspace />);

    const showMoreBtns = screen.queryAllByRole("button", {
      name: /Show .* more/i,
    });
    if (showMoreBtns.length > 0) {
      fireEvent.click(showMoreBtns[0]);
      expect(screen.getByText(/Keep N95 handy for gusts/i)).toBeInTheDocument();
    }

    fireEvent.click(
      screen.getByRole("button", { name: /Regenerate Recommendations/i })
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Bundle error");
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Regenerate Recommendations/i })
    );
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    unmount();

    const fallbackReport: OptimizedFinalPlanResponse = {
      engineVersion: "final-plan-v1",
      generatedAtIso: "2026-11-29T10:15:00.000Z",
      mode: "deterministic_fallback",
      model: null,
      fallbackReason: "upstream_error",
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
      headline: "Safe Fallback Plan",
      executiveSummary: "Generated via verified rule engine.",
      environmentVsEmissionsNotice: "Separated context cleanly.",
      includedPillars: ["p1", "p2", "p3"],
      prioritizedActions: [
        {
          id: "fb-1",
          pillar: "p1",
          priority: "recommended",
          title: "Walk mid-afternoon",
          action: "Take outdoor walks mid-afternoon.",
          whyItFitsYou: "Selected in workspace.",
          nextStep: "Check AQI before departure.",
          evidenceNote: "Rule-based timing.",
          limitationOrCondition: "Re-check on hazy days.",
        },
      ],
      dailySchedule: [],
    };

    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({ ok: false, error: { message: "Stage 2 paused" } }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, data: fallbackReport }),
      } as Response);

    renderWithRedux(<FinalPlanWorkspace />);
    await waitFor(
      () => {
        expect(screen.getByRole("alert")).toHaveTextContent("Stage 2 paused");
      },
      { timeout: 3000 }
    );

    fireEvent.click(screen.getByRole("button", { name: /Retry Final Plan/i }));
    await waitFor(
      () => {
        expect(
          screen.getByText(/Rule-Based Fallback · Ready/i)
        ).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
    expect(screen.getByText(/Condition: Re-check on hazy days\./i)).toBeInTheDocument();
  });
});
