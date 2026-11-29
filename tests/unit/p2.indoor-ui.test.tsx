import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import OnboardingHomePage from "@/app/onboarding/home/page";
import { DailyPlanView, IndoorGuidanceSection } from "@/frontend/components/routine";
import { fetchDailyRoutinePlan } from "@/frontend/services/daily-routine.client";
import { ReduxProvider } from "@/frontend/store";
import {
  readOnboardingSession,
  resetOnboardingDraft,
} from "@/frontend/services/onboarding-context.client";
import type {
  DailyIndoorGuidanceResponse,
  DailyRoutinePlanResponse,
} from "@/shared/types/routine";

function makeIndoor(
  overrides: Partial<DailyIndoorGuidanceResponse> = {}
): DailyIndoorGuidanceResponse {
  return {
    engineVersion: "p2-deterministic-v1",
    summaryHeadline: "Indoor protection priorities for New Delhi.",
    measurementNotice:
      "Outdoor telemetry only—no indoor air quality sensors or indoor measurements are active.",
    homeContextStatus: "partial",
    confirmedHomeFields: ["purifierStatus"],
    recommendations: [
      {
        id: "indoor-general-high-burden",
        ruleId: "indoor-general-poor",
        category: "general_precaution",
        severity: "high",
        priorityScore: 84,
        title: "Limit outdoor air intrusion indoors today",
        guidance: "Keep exterior windows closed and damp-mop dust.",
        rationale: "Talkatora Garden · Outdoor AQI 250 (POOR)",
        dedupeKey: "indoor:general-precaution",
      },
      {
        id: "indoor-purifier-active",
        ruleId: "indoor-purifier-confirmed-active",
        category: "purifier",
        severity: "high",
        priorityScore: 86,
        title: "Use your active purifier inside closed rooms",
        guidance: "Keep room doors closed so the active purifier recirculates indoor air.",
        rationale: "Confirmed air purifier: Yes, active",
        cautionTag: "stale_reading",
        dedupeKey: "indoor:purifier",
      },
    ],
    ...overrides,
  };
}

function makePlanWithIndoor(
  mode: "ai_enhanced" | "deterministic_fallback",
  indoorOverrides: Partial<DailyIndoorGuidanceResponse> = {}
): DailyRoutinePlanResponse {
  return {
    engineVersion: "p1c-deterministic-v1",
    generatedAtIso: "2026-11-28T15:00:00.000Z",
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "New Delhi",
      state: "Delhi",
    },
    airQuality: {
      status: "fresh",
      freshness: "FRESH",
      aqi: 250,
      aqiCategory: "Poor",
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      dominantPollutant: "PM2.5",
      station: null,
      pollutants: [],
      source: "CPCB (data.gov.in)",
    },
    airQualityState: "FRESH",
    severityTier: "POOR",
    dominantPollutant: "PM2.5",
    profileCompleteness: {
      status: "partial",
      confirmedDomains: ["location"],
      missingDomains: ["household", "routine"],
      skippedSteps: [],
    },
    dailyPlan: {
      summaryHeadline: "Daily air-quality plan for New Delhi (POOR tier).",
      nonMedicalDisclaimer: "Practical guidance only.",
      slots: [
        {
          slotId: "morning",
          label: "Morning & Preparation",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No morning action.",
        },
        {
          slotId: "commute",
          label: "Commute & Transit",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No commute action.",
        },
        {
          slotId: "daytime",
          label: "Daytime & Errands",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No daytime action.",
        },
        {
          slotId: "evening",
          label: "Evening & Outdoor Habits",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No evening action.",
        },
      ],
    },
    contextualRecommendations: [],
    indoorGuidance: makeIndoor(indoorOverrides),
    aiEnhancement:
      mode === "ai_enhanced"
        ? {
            mode: "ai_enhanced",
            provider: "gemini",
            model: "gemini-flash-lite-latest",
            fallbackReason: null,
            personalizedSummary: "Outdoor PM2.5 is elevated across New Delhi today.",
            pollutantExplanation: null,
            precautionNote: "Not medical advice.",
            slotInsights: {
              morning: {
                slotId: "morning",
                headline: "Morning step",
                guidance: "Limit outdoor exertion.",
              },
            },
            indoorSummary:
              "Closed rooms paired with your active purifier help cut outdoor particle entry.",
            indoorCategoryNotes: {
              purifier: "Close room doors before switching on your purifier.",
            },
          }
        : {
            mode: "deterministic_fallback",
            provider: null,
            model: null,
            fallbackReason: "missing_api_key",
            personalizedSummary: null,
            pollutantExplanation: null,
            precautionNote: null,
            slotInsights: {},
          },
  };
}

describe("P2 Indoor Guidance Frontend Integration & Validation", () => {
  beforeEach(() => {
    resetOnboardingDraft();
  });

  it("renders IndoorGuidanceSection inside DailyPlanView for both AI-enhanced and deterministic fallback states", async () => {
    const aiPlan = makePlanWithIndoor("ai_enhanced", {
      homeContextStatus: "not_provided",
    });
    const { unmount } = render(
      <DailyPlanView
        routineOptions={{
          fetchPlanFn: jest.fn().mockResolvedValue({ ok: true, data: aiPlan }),
        }}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Indoor Environment Guidance")).toBeInTheDocument();
    });
    expect(screen.getByText("AI-Personalized")).toBeInTheDocument();
    expect(screen.getByText("Personalized Indoor Overview")).toBeInTheDocument();
    expect(
      screen.getByText(/Close room doors before switching on your purifier/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Complete Home Profile/i })
    ).toHaveAttribute("href", "/onboarding/home");
    expect(
      screen.queryByText(/\b(P1|P2|P3|P1-C|P1-D)\b/i)
    ).not.toBeInTheDocument();
    unmount();

    const fallbackPlan = makePlanWithIndoor("deterministic_fallback");
    render(
      <DailyPlanView
        routineOptions={{
          fetchPlanFn: jest
            .fn()
            .mockResolvedValue({ ok: true, data: fallbackPlan }),
        }}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Rule-Based Guidance")).toBeInTheDocument();
    });
    expect(screen.getByText("Standard Rule-Based Plan Active")).toBeInTheDocument();
    expect(
      screen.queryByText("Personalized Indoor Overview")
    ).not.toBeInTheDocument();
  });

  it("omits empty IndoorGuidanceSection cleanly and validates malformed indoorGuidance envelopes on client", async () => {
    const { container } = render(
      <IndoorGuidanceSection
        indoorGuidance={makeIndoor({ recommendations: [] })}
      />
    );
    expect(container.firstChild).toBeNull();

    const invalidIndoor = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              ...makePlanWithIndoor("deterministic_fallback"),
              indoorGuidance: { engineVersion: "wrong", recommendations: [] },
            },
          }),
        }) as unknown as typeof fetch,
      }
    );
    expect(invalidIndoor.ok).toBe(false);

    const nonObjIndoor = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              ...makePlanWithIndoor("deterministic_fallback"),
              indoorGuidance: "invalid",
            },
          }),
        }) as unknown as typeof fetch,
      }
    );
    expect(nonObjIndoor.ok).toBe(false);

    // Screen 4 Home "Skip for now" records home as skipped cleanly
    const { unmount } = render(
      <ReduxProvider>
        <OnboardingHomePage />
      </ReduxProvider>
    );
    fireEvent.click(screen.getByRole("link", { name: /Skip for now/i }));
    expect(readOnboardingSession().skippedSteps).toContain("home");
    unmount();
  });
});
