import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DailyPlanPage from "@/app/daily-plan/page";
import { DailyPlanView } from "@/frontend/components/routine";
import {
  resetOnboardingDraft,
  skipOnboardingStep,
  writeOnboardingDraftPatch,
  writeOnboardingLocationContext,
} from "@/frontend/services/onboarding-context.client";
import type { DailyRoutinePlanResponse } from "@/shared/types/routine";
import type { DailyRoutineFetchOutcome } from "@/frontend/services/daily-routine.client";

function makePlanResponse(
  overrides: Partial<DailyRoutinePlanResponse> = {}
): DailyRoutinePlanResponse {
  return {
    engineVersion: "p1c-deterministic-v1",
    generatedAtIso: "2026-11-27T19:00:00.000Z",
    locationContext: {
      hasLocation: true,
      source: "MANUAL",
      granularity: "CITY",
      city: "Jaipur",
      state: "Rajasthan",
    },
    airQuality: {
      status: "fresh",
      freshness: "FRESH",
      aqi: 235,
      aqiCategory: "Poor",
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      dominantPollutant: "PM2.5",
      station: {
        name: "Adarsh Nagar, Jaipur - RSPCB",
        city: "Jaipur",
        state: "Rajasthan",
        distanceKm: 1.67,
        latitude: 26.9,
        longitude: 75.81,
        observedAt: "2026-11-27T18:00:00.000Z",
      },
      pollutants: [],
      source: "CPCB (data.gov.in)",
    },
    airQualityState: "FRESH",
    severityTier: "POOR",
    dominantPollutant: "PM2.5",
    profileCompleteness: {
      status: "partial",
      confirmedDomains: ["location", "routine"],
      missingDomains: ["household"],
      skippedSteps: [],
    },
    dailyPlan: {
      summaryHeadline: "Daily air-quality plan for Jaipur (POOR tier).",
      nonMedicalDisclaimer:
        "Practical exposure guidance grounded in CPCB outdoor telemetry and your confirmed preferences—not medical advice or clinical diagnosis.",
      slots: [
        {
          slotId: "morning",
          label: "Morning & Preparation",
          primaryAction: {
            id: "aqi-poor-morning",
            ruleId: "aqi-severity-poor",
            category: "aqi_safety",
            targetSlot: "morning",
            severity: "high",
            priorityScore: 90,
            title: "Limit sustained outdoor exertion",
            guidance: "Shorten prolonged outdoor tasks today.",
            rationale: "Adarsh Nagar, Jaipur - RSPCB · AQI 235 (POOR) · Dominant: PM2.5",
            dedupeKey: "aqi:baseline-exposure",
          },
          supportingActions: [],
          emptyStateNote: null,
        },
        {
          slotId: "commute",
          label: "Commute & Transit",
          primaryAction: {
            id: "commute-open-air-high",
            ruleId: "commute-open-air-high-aqi",
            category: "commute",
            targetSlot: "commute",
            severity: "high",
            priorityScore: 100,
            title: "Protect against open-air exposure during Cycling",
            guidance: "Switch to enclosed transit when feasible.",
            rationale: "Confirmed commute mode: Cycling",
            dedupeKey: "commute:mode-exposure",
          },
          supportingActions: [],
          emptyStateNote: null,
        },
        {
          slotId: "daytime",
          label: "Daytime & Errands",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No additional daytime adjustment triggered.",
        },
        {
          slotId: "evening",
          label: "Evening & Outdoor Habits",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No evening activity adjustment triggered.",
        },
      ],
    },
    contextualRecommendations: [
      {
        id: "pollutant-pm2.5",
        ruleId: "pollutant-particulate-context",
        category: "pollutant_context",
        severity: "moderate",
        priorityScore: 85,
        title: "Fine particulate (PM2.5) is the primary station driver",
        guidance: "Minimize prolonged stays near high-traffic exhaust zones.",
        rationale: "Adarsh Nagar, Jaipur - RSPCB · Dominant: PM2.5",
        dedupeKey: "pollutant:dominant",
      },
      {
        id: "profile-incomplete-nudge",
        ruleId: "profile-missing-domains",
        category: "profile_setup",
        severity: "info",
        priorityScore: 42,
        title: "Personalize your daily plan with missing details",
        guidance: "Add household preferences to tailor family guidance.",
        rationale: "Missing domains: household",
        dedupeKey: "profile:completeness",
      },
    ],
    ...overrides,
  };
}

describe("P1-C Phase 2: Daily Plan & Contextual Recommendation UI", () => {
  beforeEach(() => {
    resetOnboardingDraft();
  });

  it("renders loading state, fresh AQI consolidated 4-slot daily plan, neutral empty slots, and contextual cards", async () => {
    writeOnboardingLocationContext({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 26.9124,
        longitude: 75.7873,
        accuracyMeters: null,
        city: "Jaipur",
        state: "Rajasthan",
      },
      origin: "manual_city_reference",
      airQuality: null,
    });
    writeOnboardingDraftPatch({ commuteMode: "Cycling" });

    let resolveFetch!: (val: DailyRoutineFetchOutcome) => void;
    const fetchPlanFn = jest.fn(
      () =>
        new Promise<DailyRoutineFetchOutcome>((resolve) => {
          resolveFetch = resolve;
        })
    );

    render(<DailyPlanView routineOptions={{ fetchPlanFn }} />);

    expect(screen.getByText(/Assembling your daily air-quality plan/i)).toBeInTheDocument();

    resolveFetch({ ok: true, data: makePlanResponse() });

    await waitFor(() => {
      expect(
        screen.getByText(/Daily air-quality plan for Jaipur/i)
      ).toBeInTheDocument();
    });

    // Heading "Daily Routine Plan" appears exactly once (no duplicate hero/h1 heading)
    expect(
      screen.getAllByRole("heading", { name: /^Daily Routine Plan$/i })
    ).toHaveLength(1);
    expect(screen.getByText("Daily Routine Engine")).toBeInTheDocument();
    expect(screen.getByText("Deterministic Plan")).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();

    expect(screen.getByText("Limit sustained outdoor exertion")).toBeInTheDocument();
    expect(
      screen.getByText("Protect against open-air exposure during Cycling")
    ).toBeInTheDocument();
    expect(
      screen.getByText("No additional daytime adjustment triggered.")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Fine particulate (PM2.5) is the primary station driver")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Complete Household Profile/i })
    ).toHaveAttribute("href", "/onboarding/household");

    // Trigger explicit refresh button and verify supporting action + caution tag branches
    const refreshedPlan = makePlanResponse({
      profileCompleteness: {
        status: "partial",
        confirmedDomains: ["location"],
        missingDomains: ["household", "routine"],
        skippedSteps: [],
      },
      contextualRecommendations: [
        {
          id: "telemetry-stale",
          ruleId: "freshness-stale",
          category: "telemetry_status",
          severity: "high",
          priorityScore: 95,
          title: "Refresh outdoor reading before heading out",
          guidance: "Observation is stale.",
          rationale: "Stale reading",
          cautionTag: "stale_reading",
          dedupeKey: "telemetry:stale",
        },
      ],
    });
    refreshedPlan.dailyPlan.slots[0].supportingActions = [
      {
        id: "support-1",
        ruleId: "support-rule",
        category: "household_precaution",
        targetSlot: "morning",
        severity: "moderate",
        priorityScore: 72,
        title: "Keep indoor play prioritized",
        guidance: "Favor calm indoor games.",
        rationale: "Confirmed children",
        dedupeKey: "household:cohort",
      },
    ];
    fetchPlanFn.mockResolvedValueOnce({ ok: true, data: refreshedPlan });
    fireEvent.click(screen.getByRole("button", { name: /Refresh plan/i }));

    await waitFor(() => {
      expect(screen.getByText(/Keep indoor play prioritized/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/^stale reading$/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Complete Routine Profile/i })
    ).toHaveAttribute("href", "/onboarding/routine");

    // Verify UNAVAILABLE telemetry notice + null AQI + null station branches, and rejected promise catch
    const unavailPlan = makePlanResponse({
      airQualityState: "UNAVAILABLE",
      severityTier: "UNAVAILABLE",
      airQuality: {
        ...makePlanResponse().airQuality!,
        status: "unavailable",
        freshness: "UNAVAILABLE",
        aqi: null,
        aqiStatus: "UNAVAILABLE",
        station: null,
        reason: "No station within 25 km.",
      },
    });
    fetchPlanFn.mockResolvedValueOnce({ ok: true, data: unavailPlan });
    fireEvent.click(screen.getByRole("button", { name: /Refresh plan/i }));

    await waitFor(() => {
      expect(screen.getByText(/Outdoor AQI Telemetry Unavailable/i)).toBeInTheDocument();
    });
    expect(
      screen.getAllByText(/^AQI Unavailable$/).length
    ).toBeGreaterThanOrEqual(1);

    fetchPlanFn.mockRejectedValueOnce(new Error("unexpected throw"));
    fireEvent.click(screen.getByRole("button", { name: /Refresh plan/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Unable to connect to daily routine service."
      );
    });
  });

  it("renders STALE, UNAVAILABLE, SEVERE_THRESHOLD_EXCEEDED (null AQI), and MISSING_LOCATION states transparently", async () => {
    const stalePlan = makePlanResponse({
      airQualityState: "STALE",
      airQuality: {
        ...makePlanResponse().airQuality!,
        status: "stale",
        freshness: "STALE",
        reason: "Observation is between 2 and 3 hours old.",
      },
    });
    const fetchPlanFn = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, data: stalePlan })
      .mockResolvedValueOnce({ ok: true, data: makePlanResponse() });
    const { unmount } = render(<DailyPlanView routineOptions={{ fetchPlanFn }} />);

    await waitFor(() => {
      expect(screen.getByText(/STALE READING/i)).toBeInTheDocument();
    });
    const refreshButtons = screen.getAllByRole("button", { name: /Refresh plan/i });
    fireEvent.click(refreshButtons[refreshButtons.length - 1]);
    await waitFor(() => {
      expect(fetchPlanFn).toHaveBeenCalledTimes(2);
    });
    unmount();

    const severeNullPlan = makePlanResponse({
      severityTier: "SEVERE",
      airQuality: {
        ...makePlanResponse().airQuality!,
        aqi: null,
        aqiCategory: "Severe",
        aqiStatus: "SEVERE_THRESHOLD_EXCEEDED",
        aqiMethod: null,
        severeThresholdPollutants: ["PM2.5"],
      },
    });
    const severeFetch = jest.fn().mockResolvedValueOnce({ ok: true, data: severeNullPlan });
    const { unmount: unmountSevere } = render(
      <DailyPlanView routineOptions={{ fetchPlanFn: severeFetch }} />
    );
    await waitFor(() => {
      expect(screen.getByText(/Severe Threshold Exceeded/i)).toBeInTheDocument();
    });
    unmountSevere();

    const missingLocPlan = makePlanResponse({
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
      contextualRecommendations: [],
    });
    const missingFetch = jest.fn().mockResolvedValueOnce({ ok: true, data: missingLocPlan });
    render(<DailyPlanView routineOptions={{ fetchPlanFn: missingFetch }} />);
    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: /Set City or GPS Location/i })
      ).toHaveAttribute("href", "/onboarding/location");
    });
  });

  it("handles skipped onboarding, empty contextual state, and API error + retry cleanly", async () => {
    skipOnboardingStep("household");
    const fetchErrThenOk = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        kind: "provider_error",
        reason: "Recommendation engine unavailable.",
      })
      .mockResolvedValueOnce({
        ok: true,
        data: makePlanResponse({
          profileCompleteness: {
            status: "partial",
            confirmedDomains: [],
            missingDomains: ["location", "routine"],
            skippedSteps: ["household"],
          },
          contextualRecommendations: [],
        }),
      });

    render(<DailyPlanView routineOptions={{ fetchPlanFn: fetchErrThenOk }} />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Recommendation engine unavailable."
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry plan/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/No additional contextual alerts right now/i)
      ).toBeInTheDocument();
    });
  });

  it("renders /daily-plan App Router page safely on direct visit", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, data: makePlanResponse() }),
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      render(<DailyPlanPage />);
      expect(
        screen.getByRole("heading", { level: 1, name: /Daily Routine Plan/i })
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(
          screen.getByText(/Daily air-quality plan for Jaipur/i)
        ).toBeInTheDocument();
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("handles STALE status banner Refresh action, missing airQuality reason/station/state fallbacks, and null slot emptyStateNote", async () => {
    const stalePlan = makePlanResponse({
      locationContext: {
        hasLocation: true,
        source: "GPS",
        granularity: "PRECISE",
        city: "New Delhi",
        state: null,
      },
      airQuality: {
        ...makePlanResponse().airQuality!,
        status: "stale",
        freshness: "STALE",
        reason: undefined,
        station: null,
      },
      airQualityState: "STALE",
      dailyPlan: {
        ...makePlanResponse().dailyPlan,
        slots: [
          ...makePlanResponse().dailyPlan.slots.slice(0, 3),
          {
            slotId: "evening",
            label: "Evening & Outdoor Habits",
            primaryAction: null,
            supportingActions: [],
            emptyStateNote: null,
          },
        ],
      },
    });
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      data: stalePlan,
    });

    render(<DailyPlanView routineOptions={{ fetchPlanFn: fetchMock }} />);

    await waitFor(() => {
      expect(
        screen.getByText(/STALE READING — Telemetry is 2 to 3 hours old/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/No action needed for this part of your day\./i)
    ).toBeInTheDocument();

    const refreshButtons = screen.getAllByRole("button", { name: /Refresh plan/i });
    expect(refreshButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(refreshButtons[1]!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
