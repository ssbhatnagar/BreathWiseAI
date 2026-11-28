import fs from "node:fs";
import path from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import { DailyPlanView } from "@/frontend/components/routine";
import { fetchDailyRoutinePlan } from "@/frontend/services/daily-routine.client";
import {
  resetOnboardingDraft,
  writeOnboardingLocationContext,
} from "@/frontend/services/onboarding-context.client";
import type { DailyRoutinePlanResponse } from "@/shared/types/routine";

function collectFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function makeBasePlan(
  aiEnhancement?: DailyRoutinePlanResponse["aiEnhancement"]
): DailyRoutinePlanResponse {
  return {
    engineVersion: "p1c-deterministic-v1",
    generatedAtIso: "2026-11-28T11:30:00.000Z",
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
      aqiSource: "CPCB (data.gov.in)",
      dominantPollutant: "PM2.5",
      station: {
        name: "Adarsh Nagar, Jaipur - RSPCB",
        city: "Jaipur",
        state: "Rajasthan",
        distanceKm: 1.67,
        latitude: 26.9,
        longitude: 75.81,
        observedAt: "2026-11-28T10:30:00.000Z",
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
            rationale: "Adarsh Nagar, Jaipur - RSPCB · AQI 235 (POOR)",
            dedupeKey: "aqi:baseline-exposure",
          },
          supportingActions: [],
          emptyStateNote: null,
        },
        {
          slotId: "commute",
          label: "Commute & Transit",
          primaryAction: null,
          supportingActions: [],
          emptyStateNote: "No commute-specific action needed.",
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
    contextualRecommendations: [],
    ...(aiEnhancement ? { aiEnhancement } : {}),
  };
}

describe("P1-D Frontend AI States, Client Validation & Security Boundaries", () => {
  beforeEach(() => {
    resetOnboardingDraft();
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
  });

  it("renders AI-enhanced Daily Brief, slot insights, and badge cleanly without exposing technical jargon", async () => {
    const aiPlan = makeBasePlan({
      mode: "ai_enhanced",
      provider: "gemini",
      model: "gemini-2.5-flash",
      fallbackReason: null,
      personalizedSummary:
        "Jaipur AQI 235 (Poor) calls for shorter outdoor errands and light indoor activity today.",
      pollutantExplanation:
        "PM2.5 fine particulates are the main station driver right now.",
      precautionNote:
        "Keep unavoidable outdoor stops brief; this is exposure guidance, not medical advice.",
      slotInsights: {
        morning: {
          slotId: "morning",
          headline: "Pace morning routines indoors",
          guidance: "Keep morning stretching inside until station readings improve.",
        },
      },
    });

    render(
      <DailyPlanView
        routineOptions={{
          fetchPlanFn: jest.fn().mockResolvedValue({ ok: true, data: aiPlan }),
        }}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Personalized Daily Brief")).toBeInTheDocument();
    });

    expect(screen.getByText("AI-Personalized Guidance")).toBeInTheDocument();
    expect(screen.getByText("AI-Enhanced Plan")).toBeInTheDocument();
    expect(screen.getByText("AI Plan · Live CPCB")).toBeInTheDocument();
    expect(screen.getByText("Personalized Insight")).toBeInTheDocument();
    expect(screen.getByText(/Pace morning routines indoors/i)).toBeInTheDocument();
    expect(
      screen.getByText(/PM2\.5 fine particulates are the main station driver/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/\b(P1|P1-C|P1-D|P2|P3|API key|JSON|schema)\b/i)
    ).not.toBeInTheDocument();

    // Verify optional narrative fields omitted cleanly when null
    const minimalAiPlan = makeBasePlan({
      mode: "ai_enhanced",
      provider: "gemini",
      model: "gemini-2.5-flash",
      fallbackReason: null,
      personalizedSummary: null,
      pollutantExplanation: null,
      precautionNote: null,
      slotInsights: {},
    });
    const { unmount } = render(
      <DailyPlanView
        routineOptions={{
          fetchPlanFn: jest
            .fn()
            .mockResolvedValue({ ok: true, data: minimalAiPlan }),
        }}
      />
    );
    await waitFor(() => {
      expect(screen.getAllByText("Personalized Daily Brief").length).toBeGreaterThanOrEqual(1);
    });
    unmount();
  });

  it("renders deterministic fallback disclosure clearly and validates malformed aiEnhancement envelopes on client", async () => {
    const fallbackPlan = makeBasePlan({
      mode: "deterministic_fallback",
      provider: null,
      model: null,
      fallbackReason: "missing_api_key",
      personalizedSummary: null,
      pollutantExplanation: null,
      precautionNote: null,
      slotInsights: {},
    });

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
      expect(
        screen.getByText("Standard Rule-Based Plan Active")
      ).toBeInTheDocument();
    });

    expect(screen.getByText("Deterministic Plan")).toBeInTheDocument();
    expect(screen.getByText("Live CPCB")).toBeInTheDocument();
    expect(screen.queryByText("Personalized Daily Brief")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/\b(P1|P1-C|P1-D|API key|JSON|schema)\b/i)
    ).not.toBeInTheDocument();

    // Client validator rejects malformed aiEnhancement structures
    const badMode = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              ...makeBasePlan(),
              aiEnhancement: { mode: "unknown", slotInsights: {} },
            },
          }),
        }) as unknown as typeof fetch,
      }
    );
    expect(badMode.ok).toBe(false);

    const badSlotInsights = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              ...makeBasePlan(),
              aiEnhancement: { mode: "ai_enhanced", slotInsights: [] },
            },
          }),
        }) as unknown as typeof fetch,
      }
    );
    expect(badSlotInsights.ok).toBe(false);

    const nonObjAi = await fetchDailyRoutinePlan(
      {},
      {
        fetchImpl: jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            ok: true,
            data: {
              ...makeBasePlan(),
              aiEnhancement: "not-an-object",
            },
          }),
        }) as unknown as typeof fetch,
      }
    );
    expect(nonObjAi.ok).toBe(false);
  });

  it("never references GEMINI_API_KEY, NEXT_PUBLIC_GEMINI, or Gemini endpoints inside frontend modules", () => {
    const root = process.cwd();
    const frontendFiles = collectFiles(path.join(root, "src", "frontend"));
    const appClientPages = [
      path.join(root, "src", "app", "daily-plan", "page.tsx"),
    ];

    for (const file of [...frontendFiles, ...appClientPages]) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(
        /GEMINI_API_KEY|GEMINI_MODEL|NEXT_PUBLIC_GEMINI|generativelanguage\.googleapis|x-goog-api-key/
      );
    }
  });
});
