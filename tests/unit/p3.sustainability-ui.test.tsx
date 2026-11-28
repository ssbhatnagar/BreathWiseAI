import { fireEvent, render, screen } from "@testing-library/react";
import { DailyPlanView, SustainabilitySection } from "@/frontend/components/routine";
import type {
  DailyRoutinePlanResponse,
  DailySustainabilityGuidanceResponse,
} from "@/shared/types/routine";

function makeSustainability(
  overrides: Partial<DailySustainabilityGuidanceResponse> = {}
): DailySustainabilityGuidanceResponse {
  return {
    engineVersion: "p3-deterministic-v1",
    summaryHeadline:
      "Safety-first sustainable transit, trip consolidation, and eco habits for New Delhi.",
    estimateDisclaimer:
      "Estimated potential savings are assumption-based approximations using published passenger-km factors—never measured emissions or verified offsets.",
    contextStatus: "confirmed",
    confirmedInputs: ["commuteMode:Private Car / Cab", "workModality:Office"],
    recommendations: [
      {
        id: "p3-public-transit-shift",
        ruleId: "p3-transit-from-motorized",
        category: "public_transport",
        severity: "high",
        priorityScore: 90,
        title: "Switch regular vehicle trips to Metro or public bus where practical",
        guidance:
          "Enclosed Metro rail reduces per-passenger emissions and roadside exposure.",
        rationale: "Confirmed commute mode: Private Car / Cab",
        dedupeKey: "p3:public-transport",
      },
      {
        id: "p3-carpool-car",
        ruleId: "p3-carpool-private-car",
        category: "carpool",
        severity: "moderate",
        priorityScore: 84,
        title: "Share rides through workplace or neighborhood carpooling",
        guidance: "Sharing rides halves per-person vehicle emissions.",
        rationale: "Confirmed commute mode: Private Car / Cab",
        cautionTag: "stale_reading",
        dedupeKey: "p3:carpool",
      },
      {
        id: "p3-trip-consolidation",
        ruleId: "p3-trip-batching",
        category: "trip_consolidation",
        severity: "moderate",
        priorityScore: 80,
        title: "Consolidate household errands into fewer planned trips",
        guidance: "Combine groceries and pickups into one planned loop.",
        rationale: "Confirmed work setting: Office",
        dedupeKey: "p3:trip-consolidation",
      },
      {
        id: "p3-home-eco-general",
        ruleId: "p3-home-eco-habits",
        category: "sustainable_home",
        severity: "info",
        priorityScore: 62,
        title: "Pair clean-air habits with low-waste home energy use",
        guidance: "Prioritize air-quality safety while switching off idle standby loads.",
        rationale: "New Delhi · Outdoor AQI 255",
        dedupeKey: "p3:sustainable-home",
      },
      {
        id: "p3-lifestyle-low-waste-errands",
        ruleId: "p3-lifestyle-reusable-low-trip",
        category: "lifestyle",
        severity: "info",
        priorityScore: 60,
        title: "Adopt low-waste habits and bundle essential deliveries",
        guidance: "Carry reusable bags and group deliveries.",
        rationale: "New Delhi · Outdoor AQI 255",
        dedupeKey: "p3:lifestyle",
      },
    ],
    impactEstimate: {
      status: "missing_distance",
      isEstimate: true,
      measurementLabel: "Estimated Potential Savings — Not Measured CO2 Reduction",
      reason:
        "Enter an optional one-way commute distance (km) to view an assumption-based operational CO2 estimate. No default distance is assumed.",
      baselineMode: "Private Car / Cab",
      effectiveDistanceKm: null,
      isRoundTrip: false,
      carpoolOccupants: 2,
      primaryScenarioId: null,
      estimatedSavingsKgCo2: null,
      unit: null,
      assumptions: [],
      factorReferences: [],
      scenarios: [],
    },
    ...overrides,
  };
}

function makeFullPlan(
  mode: "ai_enhanced" | "deterministic_fallback",
  sustainabilityOverrides: Partial<DailySustainabilityGuidanceResponse> = {}
): DailyRoutinePlanResponse {
  return {
    engineVersion: "p1c-deterministic-v1",
    generatedAtIso: "2026-11-28T16:30:00.000Z",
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
      aqi: 255,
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
      status: "complete",
      confirmedDomains: ["location", "household", "routine"],
      missingDomains: [],
      skippedSteps: [],
    },
    dailyPlan: {
      summaryHeadline: "Daily air-quality plan for New Delhi.",
      nonMedicalDisclaimer: "Practical guidance only.",
      slots: [
        {
          slotId: "morning",
          label: "Morning & Preparation",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No morning adjustment.",
        },
      ],
    },
    contextualRecommendations: [],
    sustainabilityGuidance: makeSustainability(sustainabilityOverrides),
    aiEnhancement:
      mode === "ai_enhanced"
        ? {
            mode: "ai_enhanced",
            provider: "gemini",
            model: "gemini-flash-lite-latest",
            fallbackReason: null,
            personalizedSummary: "Limit sustained outdoor exertion today.",
            pollutantExplanation: null,
            precautionNote: "Practical precautions only.",
            slotInsights: {},
            sustainabilitySummary:
              "Shifting regular car travel onto Metro corridors cuts per-rider emissions while shielding you from road dust.",
            sustainabilityCategoryNotes: {
              public_transport:
                "Metro rail offers enclosed transit along crowded urban corridors.",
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

describe("P3 Frontend: SustainabilitySection & DailyPlanView Integration", () => {
  it("renders all five sustainability categories, AI summary, missing-distance notice, and session-only toggle without P3 jargon or browser storage", () => {
    const plan = makeFullPlan("ai_enhanced");
    render(
      <SustainabilitySection
        sustainabilityGuidance={plan.sustainabilityGuidance!}
        aiEnhancement={plan.aiEnhancement}
      />
    );

    expect(
      screen.getByRole("region", {
        name: /Sustainable alternatives and estimated impact/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/AI-Personalized/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Shifting regular car travel onto Metro corridors/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Metro rail offers enclosed transit/i)).toBeInTheDocument();

    expect(screen.getByText("Public Transit")).toBeInTheDocument();
    expect(screen.getByText("Carpooling")).toBeInTheDocument();
    expect(screen.getByText("Trip Consolidation")).toBeInTheDocument();
    expect(screen.getByText("Eco Home")).toBeInTheDocument();
    expect(screen.getByText("Daily Lifestyle")).toBeInTheDocument();

    expect(screen.getByText(/Enter an optional one-way commute distance/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\b(?:P1-C|P1-D|P2|P3)\b/i);

    const checklistButtons = screen.getAllByRole("button", {
      name: /Plan for today/i,
    });
    expect(checklistButtons[0]).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(checklistButtons[0]);
    expect(checklistButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("renders calculated impact scenarios, units, assumptions, and emission factor references transparently", () => {
    const sustainability = makeSustainability({
      impactEstimate: {
        status: "calculated",
        isEstimate: true,
        measurementLabel: "Estimated Potential Savings — Not Measured CO2 Reduction",
        reason: null,
        baselineMode: "Private Car / Cab",
        effectiveDistanceKm: 24,
        isRoundTrip: true,
        carpoolOccupants: 2,
        primaryScenarioId: "public_transit",
        estimatedSavingsKgCo2: 3,
        unit: "kg CO2",
        assumptions: [
          "Distance entered: 12 km one-way (round trip = 24 km).",
          "Assumes single-occupancy Petrol Hatchback (<1400 CC) baseline.",
        ],
        factorReferences: [
          {
            modeLabel: "Petrol Hatchback (<1400 CC, Single Occupancy Assumed)",
            factorKgCo2PerKm: 0.14,
            unit: "kg CO2 / vehicle-km",
            boundary: "operational_ttw",
            source: "India GHG Program — India Specific Road Transport Emission Factors v1.0",
            sourceUrl:
              "https://shaktifoundation.in/wp-content/uploads/2017/06/WRI-2015-India-Specific-Road-Transport-Emission-Factors.pdf",
            pageOrTable: "Summary p. 9; Table 5.3.1 Row 5, p. 28",
            referenceYear: "2015",
            notes: "Petrol hatchback operational tailpipe CO2 baseline.",
          },
        ],
        scenarios: [
          {
            id: "public_transit",
            label: "Shift trip to Intracity Public Bus",
            baselineScenario: "Solo Petrol Car (<1400 CC assumed, 24 km)",
            alternativeScenario: "Intracity Public Bus (STUs average, 24 km)",
            baselineFactorKgPerKm: 0.14,
            alternativeFactorKgPerKm: 0.015161,
            baselineUnit: "kg CO2 / vehicle-km",
            alternativeUnit: "kg CO2 / pax-km",
            estimatedSavingsKgCo2: 3,
            unit: "kg CO2",
            explanation:
              "24 km × (0.14 kg CO2/vehicle-km at 1 rider − 0.015161 kg CO2/pax-km) = 3 kg CO2",
          },
        ],
      },
    });

    const clearSpy = jest.fn();
    render(
      <SustainabilitySection
        sustainabilityGuidance={sustainability}
        sustainabilityInput={{ commuteDistanceKm: 12, isRoundTrip: true, carpoolOccupants: 2 }}
        onEstimateImpact={clearSpy}
      />
    );

    expect(
      screen.getByText(/Estimated Potential Savings — Not Measured CO2 Reduction/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/~3 kg CO2/i)).toBeInTheDocument();
    expect(screen.getByText(/India GHG Program/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Source PDF/i })).toHaveAttribute(
      "href",
      expect.stringMatching(/WRI-2015-India-Specific-Road-Transport-Emission-Factors\.pdf/)
    );
    expect(
      screen.getByText(/Distance entered: 12 km one-way/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Clear/i }));
    expect(clearSpy).toHaveBeenCalledWith(undefined);
  });

  it("validates distance input and submits valid impact estimation request to parent handler", () => {
    const onEstimate = jest.fn();
    render(
      <SustainabilitySection
        sustainabilityGuidance={makeSustainability()}
        onEstimateImpact={onEstimate}
      />
    );

    const input = screen.getByLabelText(/One-way trip distance \(km\)/i);
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /Calculate estimate/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/greater than 0/i);
    expect(onEstimate).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "14.5" } });
    fireEvent.click(screen.getByLabelText(/Round trip/i));
    fireEvent.change(screen.getByLabelText(/Carpool riders/i), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Calculate estimate/i }));

    expect(onEstimate).toHaveBeenCalledWith({
      commuteDistanceKm: 14.5,
      isRoundTrip: true,
      carpoolOccupants: 3,
    });
  });

  it("renders cleanly inside DailyPlanView under Gemini deterministic fallback and handles empty recommendation state", async () => {
    const fallbackPlan = makeFullPlan("deterministic_fallback", {
      recommendations: [],
      impactEstimate: {
        status: "already_low_emission",
        isEstimate: true,
        measurementLabel: "Estimated Potential Savings — Not Measured CO2 Reduction",
        reason:
          "Your confirmed routine already avoids solo personal-vehicle commuting.",
        baselineMode: "Walking",
        effectiveDistanceKm: null,
        isRoundTrip: false,
        carpoolOccupants: 2,
        primaryScenarioId: null,
        estimatedSavingsKgCo2: null,
        unit: null,
        assumptions: [],
        factorReferences: [],
        scenarios: [],
      },
    });

    render(
      <DailyPlanView
        routineOptions={{
          fetchPlanFn: async () => ({
            ok: true,
            data: fallbackPlan,
          }),
        }}
      />
    );

    expect(
      await screen.findByRole("region", {
        name: /Sustainable alternatives and estimated impact/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No extra sustainability actions required right now/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/already avoids solo personal-vehicle commuting/i)
    ).toBeInTheDocument();
  });
});
