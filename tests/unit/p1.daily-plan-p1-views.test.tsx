import { render, screen, waitFor } from "@testing-library/react";
import { DailyPlanView } from "@/frontend/components/routine";
import {
  resetOnboardingDraft,
  writeOnboardingDraftPatch,
  writeOnboardingLocationContext,
} from "@/frontend/services/onboarding-context.client";
import type { DailyRoutinePlanResponse } from "@/shared/types/routine";

function makeP1PlanResponse(
  mode: "ai_enhanced" | "deterministic_fallback"
): DailyRoutinePlanResponse {
  return {
    engineVersion: "p1c-deterministic-v1",
    generatedAtIso: "2026-11-28T11:30:00.000Z",
    locationContext: {
      hasLocation: true,
      source: "GPS",
      granularity: "PRECISE",
      city: "New Delhi",
      state: "Delhi",
    },
    airQuality: {
      status: "fresh",
      freshness: "FRESH",
      aqi: 142,
      aqiCategory: "Moderate",
      aqiStatus: "OFFICIAL",
      aqiMethod: "official_cpcb",
      dominantPollutant: "PM2.5",
      station: {
        name: "Mandir Marg, Delhi - DPCC",
        city: "Delhi",
        state: "Delhi",
        distanceKm: 2.1,
        latitude: 28.6364,
        longitude: 77.201,
        observedAt: "2026-11-28T10:30:00.000Z",
      },
      pollutants: [],
      source: "CPCB (data.gov.in)",
    },
    airQualityState: "FRESH",
    severityTier: "MODERATE",
    dominantPollutant: "PM2.5",
    profileCompleteness: {
      status: "complete",
      confirmedDomains: ["location", "household", "routine"],
      missingDomains: [],
      skippedSteps: [],
    },
    dailyPlan: {
      summaryHeadline: "Daily air-quality plan for New Delhi (MODERATE tier).",
      nonMedicalDisclaimer:
        "Practical exposure guidance grounded in CPCB outdoor telemetry and your confirmed preferences—not medical advice or clinical diagnosis.",
      slots: [],
    },
    contextualRecommendations: [],
    p1Guidance: {
      engineVersion: "p1-low-emission-v1",
      snapshot: {
        lifestyleCategory: "Hybrid worker",
        primaryMode: "Private Car / Cab",
        mobilityModes: ["Private Car / Cab", "Metro / Rail"],
        commuteFrequencyDaysPerWeek: 3,
        vehicleOwnership: "Own personal car",
        vehicleFuelType: "Petrol",
        outdoorActivities: ["Walking", "Regular Errands"],
        activityFrequency: "3–4 times / week",
        activityTimeWindow: "Early Morning",
        currentLocationLabel: "New Delhi, Delhi (GPS)",
        homeLocationLabel: "South Delhi, Delhi (Home)",
        regularDestinationLabel: "Gurugram, Haryana (Office)",
        regularDestinationCategory: "office",
        routineConfirmedFields: ["lifestyleCategory", "primaryMobilityMode"],
      },
      outdoorContext: {
        aqi: 142,
        aqiCategory: "Moderate",
        severityTier: "MODERATE",
        dominantPollutant: "PM2.5",
        freshness: "FRESH",
        stationName: "Mandir Marg, Delhi - DPCC",
        stationCity: "Delhi",
        stationDistanceKm: 2.1,
        observedAt: "2026-11-28T10:30:00.000Z",
        source: "CPCB (data.gov.in)",
        summary:
          "Moderate AQI 142 near Mandir Marg, Delhi - DPCC (2.1 km away).",
        limitations: [
          "Nearest station readings are not a street-level or route-specific measurement.",
        ],
      },
      outdoorActivityGuidance: [
        {
          id: "p1-outdoor-walking-moderate",
          title: "Pace morning walks and choose quieter neighborhood lanes",
          whatToDo:
            "Keep Walking at an easy pace away from heavy arterial intersections.",
          whyRelevant:
            "Confirmed outdoor routine includes Walking (3–4 times / week, Early Morning).",
          supportingInfo:
            "Nearest CPCB station Mandir Marg, Delhi - DPCC (2.1 km away) measured AQI 142 (PM2.5) at 2026-11-28T10:30:00.000Z.",
          nextStep:
            "Re-check live conditions right before stepping outside and pause early if irritation begins.",
          assumptionsAndLimitations:
            "Station reading reflects fixed monitor conditions, not your exact walking street.",
        },
      ],
      mobilityAlternatives: [
        {
          id: "p1-alt-public-transport",
          alternativeId: "public_transport",
          label: "Public Bus / Metro Corridor",
          eligibility: "eligible",
          eligibilityReason:
            "Confirmed public transit access alongside Hybrid worker travel.",
          title:
            "Shift recurring solo car trips onto Metro or intracity bus",
          whatToDo:
            "Shift 2 of 3 weekly office days from solo petrol car to Intracity Bus or Metro.",
          whyRelevant:
            "Matches your confirmed Hybrid worker corridor to Gurugram, Haryana.",
          supportingInfo:
            "Estimated 2.5 kg CO2 operational savings on a 20 km round trip vs solo Petrol Hatchback.",
          nextStep:
            "Map one recurring mid-week office trip onto your nearby bus or Metro link.",
          assumptionsAndLimitations:
            "Operational tailpipe estimate only; does not imply cleaner roadside air on your route.",
        },
      ],
      emissionsImpact: {
        status: "calculated",
        isEstimate: true,
        separateFromAqiNotice:
          "Lower vehicle CO2 emissions do not automatically mean lower personal pollution exposure along your travel route.",
        baselineMode: "Private Car / Cab",
        effectiveDistanceKm: 20,
        isRoundTrip: true,
        baselineOccupants: 1,
        carpoolOccupants: null,
        scenarios: [
          {
            id: "public_transit",
            label: "Shift trip to Intracity Public Bus",
            baselineScenario: "Solo Petrol Car (<1400 CC assumed, 20 km)",
            alternativeScenario: "Intracity Public Bus (STUs average, 20 km)",
            baselineFactorKgPerKm: 0.14,
            alternativeFactorKgPerKm: 0.015161,
            baselineUnit: "kg CO2 / vehicle-km",
            alternativeUnit: "kg CO2 / pax-km",
            estimatedSavingsKgCo2: 2.5,
            unit: "kg CO2",
            explanation:
              "20 km × (0.14 − 0.015161) = 2.5 kg CO2 operational estimate",
          },
        ],
        unavailableReasons: [
          "Carpool estimate unavailable: provide carpool rider count (2–6) rather than assuming occupancy.",
        ],
        assumptions: [
          "Operational tailpipe CO2 comparison only (WRI 2015 factors).",
        ],
        factorReferences: [],
      },
    },
    aiEnhancement:
      mode === "ai_enhanced"
        ? {
            mode: "ai_enhanced",
            provider: "gemini",
            model: "gemini-flash-lite-latest",
            fallbackReason: null,
            personalizedSummary:
              "AI-Personalized routine summary for Hybrid worker.",
            pollutantExplanation: "PM2.5 is currently elevated near intersections.",
            precautionNote: "Keep brisk walks shorter near arterial roads.",
            slotInsights: {},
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

describe("P1 Daily Plan Views — Routine Snapshot, Outdoor Guidance & Low-Emission Alternatives", () => {
  beforeEach(() => {
    resetOnboardingDraft();
    writeOnboardingLocationContext({
      location: {
        source: "GPS",
        granularity: "PRECISE",
        latitude: 28.6139,
        longitude: 77.209,
        accuracyMeters: 20,
        city: "New Delhi",
        state: "Delhi",
      },
      origin: "gps",
    });
    writeOnboardingDraftPatch({ commuteMode: "Private Car / Cab" });
  });

  it("renders My Routine Snapshot, Today's Outdoor Guidance (distance + timestamp), and Low-Emission Alternatives with separate impact dimensions", async () => {
    const fetchPlanFn = jest
      .fn()
      .mockResolvedValue({ ok: true, data: makeP1PlanResponse("ai_enhanced") });

    render(<DailyPlanView routineOptions={{ fetchPlanFn }} />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /My Routine Snapshot/i })
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText(/Hybrid worker/i).length).toBeGreaterThanOrEqual(
      1
    );
    expect(screen.getByText(/South Delhi, Delhi/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/Gurugram, Haryana/i).length
    ).toBeGreaterThanOrEqual(1);

    expect(
      screen.getByRole("heading", { name: /Today's Outdoor Guidance/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/2\.1 km/).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/not a street-level or route-specific measurement/i)
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: /Low-Emission Alternatives/i })
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/What to do:/i).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(/Why it fits your routine:/i).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(/Supporting context:/i).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(/Next practical step:/i).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(/Assumptions & limits:/i).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText(
        /Lower vehicle CO2 emissions do not automatically mean lower personal pollution exposure/i
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/AI-Personalized Guidance/i)).toBeInTheDocument();
    expect(screen.queryByText(/\b(P1|P2|P3|P1-C)\b/i)).not.toBeInTheDocument();
  });

  it("clearly distinguishes fallback guidance when AI is unavailable", async () => {
    const fetchPlanFn = jest.fn().mockResolvedValue({
      ok: true,
      data: makeP1PlanResponse("deterministic_fallback"),
    });

    render(<DailyPlanView routineOptions={{ fetchPlanFn }} />);

    await waitFor(() => {
      expect(
        screen.getByText(/Standard Rule-Based Plan Active/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/AI-Personalized Guidance/i)
    ).not.toBeInTheDocument();
  });

  it("renders STALE, UNAVAILABLE, and MISSING_LOCATION outdoor guidance and unavailable emissions branches cleanly", async () => {
    const stalePlan = makeP1PlanResponse("deterministic_fallback");
    stalePlan.p1Guidance = {
      ...stalePlan.p1Guidance!,
      snapshot: {
        ...makeP1PlanResponse("deterministic_fallback").p1Guidance!.snapshot,
        lifestyleCategory: null,
        primaryMode: null,
        mobilityModes: [],
        commuteFrequencyDaysPerWeek: null,
        vehicleOwnership: null,
        vehicleFuelType: null,
        outdoorActivities: ["Walking"],
        activityFrequency: null,
        activityTimeWindow: "Flexible",
        homeLocationLabel: null,
        regularDestinationLabel: null,
      },
      outdoorContext: {
        ...makeP1PlanResponse("deterministic_fallback").p1Guidance!.outdoorContext,
        freshness: "STALE",
        stationName: "Test Station",
        stationDistanceKm: null,
        observedAt: null,
        source: null,
      },
      emissionsImpact: {
        ...stalePlan.p1Guidance!.emissionsImpact,
        status: "missing_distance",
        scenarios: [],
        unavailableReasons: [
          "Enter a one-way trip distance (km) to calculate CO2 savings.",
        ],
      },
      mobilityAlternatives: [
        {
          ...stalePlan.p1Guidance!.mobilityAlternatives[0]!,
          eligibility: "ineligible_or_unverified",
        },
      ],
    };

    const staleFetch = jest.fn().mockResolvedValue({ ok: true, data: stalePlan });
    const { unmount } = render(
      <DailyPlanView routineOptions={{ fetchPlanFn: staleFetch }} />
    );

    await waitFor(() => {
      expect(screen.getByText(/Reading 2–3 hours old/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Verify or Skip/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Enter a one-way trip distance/i)
    ).toBeInTheDocument();
    unmount();

    const unavailPlan = makeP1PlanResponse("deterministic_fallback");
    unavailPlan.p1Guidance!.outdoorContext.freshness = "UNAVAILABLE";
    unavailPlan.p1Guidance!.outdoorContext.observedAt = "invalid-date-string";
    const unavailFetch = jest
      .fn()
      .mockResolvedValue({ ok: true, data: unavailPlan });
    const { unmount: unmountUnavail } = render(
      <DailyPlanView routineOptions={{ fetchPlanFn: unavailFetch }} />
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Station reading unavailable/i)
      ).toBeInTheDocument();
    });
    unmountUnavail();

    const missingLocPlan = makeP1PlanResponse("ai_enhanced");
    missingLocPlan.p1Guidance!.outdoorContext.freshness = "MISSING_LOCATION";
    missingLocPlan.p1Guidance!.emissionsImpact.scenarios = [];
    missingLocPlan.p1Guidance!.emissionsImpact.unavailableReasons = [];
    missingLocPlan.aiEnhancement!.p1LowEmissionSummary =
      "Use transit on feasible office days.";
    // Also test scenarios + unavailableReasons together on snapshot
    const partialScenarioPlan = makeP1PlanResponse("deterministic_fallback");
    partialScenarioPlan.p1Guidance!.snapshot.activityFrequency = null;
    partialScenarioPlan.p1Guidance!.snapshot.activityTimeWindow = null;
    partialScenarioPlan.p1Guidance!.outdoorContext.observedAt = null;
    partialScenarioPlan.p1Guidance!.outdoorContext.source = null;
    const { unmount: unmountPartial } = render(
      <DailyPlanView
        routineOptions={{
          fetchPlanFn: jest.fn().mockResolvedValue({
            ok: true,
            data: partialScenarioPlan,
          }),
        }}
      />
    );
    await waitFor(() => {
      expect(screen.getByText(/Timestamp unavailable/i)).toBeInTheDocument();
    });
    unmountPartial();
    const missingLocFetch = jest
      .fn()
      .mockResolvedValue({ ok: true, data: missingLocPlan });
    const { unmount: unmountMissing } = render(
      <DailyPlanView routineOptions={{ fetchPlanFn: missingLocFetch }} />
    );
    await waitFor(() => {
      expect(screen.getByText(/Location not set yet/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Use transit on feasible office days/i)
    ).toBeInTheDocument();
    unmountMissing();
  });
});
