import { act, fireEvent, render, screen } from "@testing-library/react";
import { AppShell } from "@/frontend/components/layout/AppShell";
import { SustainabilitySection } from "@/frontend/components/routine/SustainabilitySection";
import { AQI_AUTO_REFRESH_INTERVAL_MS } from "@/frontend/hooks/useOutdoorAirQuality";
import { useDailyRoutinePlan } from "@/frontend/hooks/useDailyRoutinePlan";
import {
  resetOnboardingDraft,
  writeOnboardingLocationContext,
} from "@/frontend/services/onboarding-context.client";
import type {
  DailyRoutinePlanResponse,
  DailySustainabilityGuidanceResponse,
} from "@/shared/types/routine";

describe("Phase 6 Frontend Accessibility & 15-Minute Dashboard Refresh", () => {
  beforeEach(() => {
    resetOnboardingDraft();
    jest.restoreAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("REQ-03: useDailyRoutinePlan refreshes every 15 minutes only when location exists and tab is visible", async () => {
    jest.useFakeTimers();

    writeOnboardingLocationContext({
      location: {
        source: "MANUAL",
        granularity: "CITY",
        latitude: 26.9124,
        longitude: 75.7873,
        accuracyMeters: null,
        city: "Jaipur",
        state: "Rajasthan",
        country: "India",
      },
      origin: "manual_city_reference",
      airQuality: null,
    });

    const samplePlan: DailyRoutinePlanResponse = {
      engineVersion: "p1c-deterministic-v1",
      generatedAtIso: "2026-11-29T00:00:00.000Z",
      locationContext: {
        hasLocation: true,
        source: "MANUAL",
        granularity: "CITY",
        city: "Jaipur",
        state: "Rajasthan",
      },
      airQuality: null,
      airQualityState: "UNAVAILABLE",
      severityTier: "UNAVAILABLE",
      dominantPollutant: null,
      profileCompleteness: {
        status: "minimal",
        confirmedDomains: ["location"],
        missingDomains: [],
        skippedSteps: [],
      },
      dailyPlan: {
        summaryHeadline: "Daily Plan",
        nonMedicalDisclaimer: "Non-medical guidance",
        slots: [],
      },
      contextualRecommendations: [],
    };

    const fetchPlanFn = jest.fn(async () => ({
      ok: true as const,
      data: samplePlan,
    }));

    function Harness() {
      const state = useDailyRoutinePlan({ fetchPlanFn });
      return <span>{state.status}</span>;
    }

    const { unmount } = render(<Harness />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchPlanFn).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(fetchPlanFn).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    fireEvent(document, new Event("visibilitychange"));
    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(fetchPlanFn).toHaveBeenCalledTimes(2);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    fireEvent(document, new Event("visibilitychange"));
    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(fetchPlanFn).toHaveBeenCalledTimes(3);

    unmount();
    await act(async () => {
      jest.advanceTimersByTime(AQI_AUTO_REFRESH_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(fetchPlanFn).toHaveBeenCalledTimes(3);
  });

  it("A11Y: AppShell renders skip link, primary nav landmark, #main-content target, and parameterized footer", () => {
    render(
      <AppShell secondaryFooterText="Production Shell">
        <h1>Heading</h1>
      </AppShell>
    );

    const skip = screen.getByRole("link", { name: /Skip to main content/i });
    expect(skip).toHaveAttribute("href", "#main-content");
    expect(
      screen.getByRole("navigation", { name: /Primary navigation/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("main")).toHaveAttribute("tabIndex", "-1");
    expect(screen.getByText("Production Shell")).toBeInTheDocument();
  });

  it("A11Y: SustainabilitySection moves keyboard focus to distance input on validation error", () => {
    const guidance: DailySustainabilityGuidanceResponse = {
      engineVersion: "p3-deterministic-v1",
      summaryHeadline: "Switch short solo car trips when outdoor AQI allows",
      estimateDisclaimer: "Operational CO2 difference estimate only.",
      contextStatus: "partial",
      confirmedInputs: ["routine: Private Car / Cab"],
      recommendations: [],
      impactEstimate: {
        status: "missing_distance",
        isEstimate: true,
        baselineMode: "Private Car / Cab",
        measurementLabel: "Estimated Potential Savings — Not Measured CO2 Reduction",
        reason: null,
        effectiveDistanceKm: null,
        isRoundTrip: false,
        carpoolOccupants: 2,
        primaryScenarioId: null,
        estimatedSavingsKgCo2: null,
        unit: null,
        scenarios: [],
        assumptions: [],
        factorReferences: [],
      },
    };

    render(
      <SustainabilitySection
        sustainabilityGuidance={guidance}
        onEstimateImpact={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Calculate estimate/i }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/valid trip distance/i);

    const input = screen.getByLabelText(/One-way trip distance/i);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(document.activeElement).toBe(input);
  });
});
