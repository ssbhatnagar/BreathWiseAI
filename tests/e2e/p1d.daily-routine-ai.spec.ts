import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

async function mockRoutineRoute(
  page: Page,
  mode: "ai_enhanced" | "deterministic_fallback"
) {
  await page.route("**/api/recommendations/daily-routine", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        data: {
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
            confirmedDomains: ["location"],
            missingDomains: ["household", "routine"],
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
          aiEnhancement:
            mode === "ai_enhanced"
              ? {
                  mode: "ai_enhanced",
                  provider: "gemini",
                  model: "gemini-2.5-flash",
                  fallbackReason: null,
                  personalizedSummary:
                    "Jaipur AQI 235 (Poor) is driven by PM2.5. Favor lighter indoor routines today.",
                  pollutantExplanation:
                    "PM2.5 fine particulates remain elevated at the nearest station.",
                  precautionNote:
                    "This personalized overview complements rule-based outdoor guidance and is not medical advice.",
                  slotInsights: {
                    morning: {
                      slotId: "morning",
                      headline: "Keep early exercise indoor-only",
                      guidance:
                        "Focus on gentle indoor stretches while AQI 235 remains in the Poor tier.",
                    },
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
        },
      }),
    });
  });
}

test.describe("P1-D Daily Routine AI & Deterministic Fallback E2E", () => {
  test("renders AI-enhanced guidance cleanly without horizontal overflow across mobile and desktop", async ({
    page,
  }) => {
    await mockRoutineRoute(page, "ai_enhanced");
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/daily-plan");
    await expect(page.getByText("Personalized Daily Brief")).toBeVisible();
    await expect(page.getByText("AI-Personalized Guidance")).toBeVisible();
    await expect(page.getByText("AI-Enhanced Plan")).toBeVisible();
    await expect(page.getByText("Personalized Insight")).toBeVisible();
    await expect(
      page.getByText(/Keep early exercise indoor-only/i)
    ).toBeVisible();

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `/daily-plan AI view overflowed horizontally at ${vp.name}`
      ).toBeLessThanOrEqual(overflow.clientWidth);
    }
  });

  test("renders clear deterministic fallback state when AI guidance is unavailable", async ({
    page,
  }) => {
    await mockRoutineRoute(page, "deterministic_fallback");
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/daily-plan");
    await expect(
      page.getByText("Standard Rule-Based Plan Active")
    ).toBeVisible();
    await expect(page.getByText("Deterministic Plan")).toBeVisible();
    await expect(page.getByText("Limit sustained outdoor exertion")).toBeVisible();
    await expect(page.getByText("Personalized Daily Brief")).toHaveCount(0);
  });
});
