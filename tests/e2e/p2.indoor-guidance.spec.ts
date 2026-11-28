import { expect, test } from "@playwright/test";

test.describe("P2 Indoor Air Quality Guidance E2E Journeys", () => {
  test("confirmed home preferences with purifier -> /daily-plan renders purifier and home-tailored indoor guidance (AI & fallback)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/home");

    await page.getByRole("radio", { name: /Balcony \/ Open Terrace/i }).click();
    await page.getByRole("button", { name: "Sealed during smog" }).click();
    await page.getByRole("radio", { name: "Yes, active" }).click();
    await page.getByRole("button", { name: "Incense / Dhoop" }).click();

    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);
    await expect(
      page.getByText(/Edited by you · Active in daily plan/i)
    ).toBeVisible();

    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    await expect(page).toHaveURL(/\/onboarding\/completion$/);

    const [routineResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/recommendations/daily-routine") &&
          res.request().method() === "POST"
      ),
      page.getByRole("link", { name: /View My Daily Action Plan/i }).click(),
    ]);

    expect(routineResponse.status()).toBe(200);
    await expect(page).toHaveURL(/\/daily-plan$/);

    // P1 daily routine slots remain visible
    await expect(page.getByText("Consolidated Daily Action Plan")).toBeVisible();
    await expect(page.getByText("Morning & Preparation")).toBeVisible();

    // P2 indoor guidance + active purifier guidance visible with honest non-measurement disclosure
    await expect(page.getByText("Indoor Environment Guidance")).toBeVisible();
    await expect(page.getByText(/Measurement Notice:/i)).toBeVisible();
    await expect(
      page.getByText(/Use your active purifier inside closed rooms/i)
    ).toBeVisible();
    await expect(
      page.getByText(/Pause or limit indoor incense and dhoop burning/i)
    ).toBeVisible();
  });

  test("skipped home preferences -> /daily-plan shows general precautions without fabricated home or purifier claims", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/home");

    await page.getByRole("link", { name: /Skip for now/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);
    await expect(
      page.getByText(/Skipped · Excluded from daily plan/i)
    ).toBeVisible();

    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    await page.getByRole("link", { name: /View My Daily Action Plan/i }).click();
    await expect(page).toHaveURL(/\/daily-plan$/);

    await expect(page.getByText("Indoor Environment Guidance")).toBeVisible();
    await expect(
      page.getByText(/Keep indoor spaces protected/i)
    ).toBeVisible();
    await expect(page.getByText(/Use your active purifier/i)).toHaveCount(0);
  });

  test("confirmed No purifier shows practical non-purifier guidance when outdoor AQI is unavailable/elevated without purifier-active claims", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/onboarding/home");

    await page.getByRole("radio", { name: "No purifier" }).click();
    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    await page.getByRole("link", { name: /View My Daily Action Plan/i }).click();
    await expect(page).toHaveURL(/\/daily-plan$/);

    await expect(page.getByText("Indoor Environment Guidance")).toBeVisible();
    await expect(
      page.getByText(/Practical indoor dust steps without an air purifier/i)
    ).toBeVisible();
    await expect(page.getByText(/Use your active purifier/i)).toHaveCount(0);

    // Responsive check at 390px mobile
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
  });

  test("Gemini unavailable renders deterministic indoor guidance alongside AI-enhanced contract separation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.route("**/api/recommendations/daily-routine", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            engineVersion: "p1c-deterministic-v1",
            generatedAtIso: "2026-11-28T15:00:00.000Z",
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
              status: "partial",
              confirmedDomains: ["location"],
              missingDomains: ["household", "routine"],
              skippedSteps: [],
            },
            dailyPlan: {
              summaryHeadline: "Cautious daily plan for Jaipur.",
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
            indoorGuidance: {
              engineVersion: "p2-deterministic-v1",
              summaryHeadline: "General indoor precautions for Jaipur.",
              measurementNotice:
                "Outdoor telemetry only—no indoor air quality sensors or indoor measurements are active.",
              homeContextStatus: "not_provided",
              confirmedHomeFields: [],
              recommendations: [
                {
                  id: "indoor-general-unavailable",
                  ruleId: "indoor-general-aqi-unavailable",
                  category: "general_precaution",
                  severity: "moderate",
                  priorityScore: 72,
                  title: "Keep indoor spaces protected until live outdoor air status updates",
                  guidance: "Avoid leaving rooms wide open without verified outdoor AQI.",
                  rationale: "Live CPCB outdoor AQI unavailable",
                  cautionTag: "aqi_unavailable",
                  dedupeKey: "indoor:general-precaution",
                },
              ],
            },
            aiEnhancement: {
              mode: "deterministic_fallback",
              provider: null,
              model: null,
              fallbackReason: "upstream_error",
              personalizedSummary: null,
              pollutantExplanation: null,
              precautionNote: null,
              slotInsights: {},
            },
          },
        }),
      });
    });

    await page.goto("/daily-plan");
    await expect(page.getByText("Standard Rule-Based Plan Active")).toBeVisible();
    await expect(page.getByText("Rule-Based Guidance", { exact: true })).toBeVisible();
    await expect(
      page.getByText(/Keep indoor spaces protected until live outdoor air status updates/i)
    ).toBeVisible();
  });
});
