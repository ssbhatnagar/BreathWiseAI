import { expect, test } from "@playwright/test";

test.describe("P3 Hybrid Sustainability E2E Journeys", () => {
  test("full onboarding -> /daily-plan renders P3 categories, missing-distance notice, live estimate calculation, and P1/P2 regression safety", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/home");

    await page.getByRole("radio", { name: /Apartment \/ High-Rise/i }).click();
    await page.getByRole("radio", { name: "Yes, active" }).click();
    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);

    await page.getByRole("radio", { name: "Private Car / Cab" }).click();
    await page.getByRole("button", { name: "Office" }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    await expect(page).toHaveURL(/\/onboarding\/completion$/);

    const [initialRoutineResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/recommendations/daily-routine") &&
          res.request().method() === "POST"
      ),
      page.getByRole("link", { name: /View My Daily Action Plan/i }).click(),
    ]);

    expect(initialRoutineResponse.status()).toBe(200);
    await expect(page).toHaveURL(/\/daily-plan$/);

    // P1 & P2 remain intact
    await expect(page.getByText("Consolidated Daily Action Plan")).toBeVisible();
    await expect(page.getByText("Indoor Environment Guidance")).toBeVisible();

    // P3 Sustainability section + categories visible
    const p3Section = page.getByRole("region", {
      name: /Sustainable alternatives and estimated impact/i,
    });
    await expect(p3Section).toBeVisible();
    await expect(
      p3Section.getByText(/Switch regular vehicle trips to Metro or public bus/i)
    ).toBeVisible();
    await expect(
      p3Section.getByText(/Share rides through workplace or neighborhood carpooling/i)
    ).toBeVisible();
    await expect(
      p3Section.getByText(/Consolidate household errands/i)
    ).toBeVisible();

    // Missing-distance behavior: no fabricated kg CO2 before distance entered
    await expect(
      p3Section.getByText(/Enter an optional one-way commute distance/i)
    ).toBeVisible();
    await expect(p3Section.getByText(/~[\d.]+ kg CO2/i)).toHaveCount(0);

    // Enter distance + Round trip and calculate real server-side estimate
    await p3Section.getByLabel(/One-way trip distance \(km\)/i).fill("12");
    await p3Section.getByLabel(/Round trip/i).check();

    const [estimatedResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/recommendations/daily-routine") &&
          res.request().method() === "POST"
      ),
      p3Section.getByRole("button", { name: /Calculate estimate/i }).click(),
    ]);

    expect(estimatedResponse.status()).toBe(200);
    await expect(
      p3Section.getByText(/Estimated Potential Savings — Not Measured CO2 Reduction/i)
    ).toBeVisible();
    await expect(p3Section.getByText("~3 kg CO2")).toBeVisible();
    await expect(p3Section.getByText(/Assumptions & Sources/i)).toBeVisible();
    await expect(p3Section.getByText(/India GHG Program/i).first()).toBeVisible();

    // Session checklist works strictly in memory without browser storage
    const planButton = p3Section
      .getByRole("button", { name: /Plan for today/i })
      .first();
    await planButton.click();
    await expect(
      p3Section.getByRole("button", { name: /Planned this session/i }).first()
    ).toHaveAttribute("aria-pressed", "true");

    const storageCounts = await page.evaluate(() => ({
      local: window.localStorage.length,
      session: window.sessionStorage.length,
    }));
    expect(storageCounts).toEqual({ local: 0, session: 0 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("handles missing commute mode on direct /daily-plan without fabricating impact numbers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/daily-plan");

    const p3Section = page.getByRole("region", {
      name: /Sustainable alternatives and estimated impact/i,
    });
    await expect(p3Section).toBeVisible();
    await expect(
      p3Section.getByText(/Confirm a primary commute mode in Routine setup/i)
    ).toBeVisible();
    await expect(p3Section.getByText(/~[\d.]+ kg CO2/i)).toHaveCount(0);
  });

  test("renders deterministic P3 guidance cleanly when Gemini is in deterministic fallback", async ({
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
            generatedAtIso: "2026-11-28T16:40:00.000Z",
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
              aqi: 180,
              aqiCategory: "Moderate",
              aqiStatus: "OFFICIAL",
              aqiMethod: "official_cpcb",
              dominantPollutant: "PM10",
              station: null,
              pollutants: [],
              source: "CPCB (data.gov.in)",
            },
            airQualityState: "FRESH",
            severityTier: "MODERATE",
            dominantPollutant: "PM10",
            profileCompleteness: {
              status: "partial",
              confirmedDomains: ["location", "routine"],
              missingDomains: ["household"],
              skippedSteps: [],
            },
            dailyPlan: {
              summaryHeadline: "Daily air-quality plan for Jaipur.",
              nonMedicalDisclaimer: "Practical guidance only.",
              slots: [
                {
                  slotId: "morning",
                  label: "Morning & Preparation",
                  primaryAction: null,
                  supportingActions: [],
                  emptyStateNote: "No morning action.",
                },
              ],
            },
            contextualRecommendations: [],
            sustainabilityGuidance: {
              engineVersion: "p3-deterministic-v1",
              summaryHeadline:
                "Practical low-emission transit and daily sustainability options for Jaipur.",
              estimateDisclaimer:
                "Estimated potential CO2 savings apply operational fuel-combustion factors only (not full vehicle lifecycle, WTT fuel production, routes, or measured emissions).",
              contextStatus: "confirmed",
              confirmedInputs: ["commuteMode:Private Car / Cab"],
              recommendations: [
                {
                  id: "p3-public-transit-shift",
                  ruleId: "p3-transit-from-motorized",
                  category: "public_transport",
                  severity: "high",
                  priorityScore: 90,
                  title: "Switch regular vehicle trips to Metro or public bus where practical",
                  guidance: "Prefer Metro or city bus when available.",
                  rationale: "Confirmed commute mode: Private Car / Cab",
                  dedupeKey: "p3:public-transport",
                },
              ],
              impactEstimate: {
                status: "calculated",
                isEstimate: true,
                measurementLabel:
                  "Estimated Potential Savings — Not Measured CO2 Reduction",
                reason: null,
                baselineMode: "Private Car / Cab",
                effectiveDistanceKm: 10,
                isRoundTrip: false,
                carpoolOccupants: 2,
                primaryScenarioId: "public_transit",
                estimatedSavingsKgCo2: 1.25,
                unit: "kg CO2",
                assumptions: ["Distance entered: 10 km one-way (single leg)."],
                factorReferences: [],
                scenarios: [
                  {
                    id: "public_transit",
                    label: "Shift trip to Intracity Public Bus",
                    baselineScenario: "Solo Petrol Car (<1400 CC assumed, 10 km)",
                    alternativeScenario: "Intracity Public Bus (STUs average, 10 km)",
                    baselineFactorKgPerKm: 0.14,
                    alternativeFactorKgPerKm: 0.015161,
                    baselineUnit: "kg CO2 / vehicle-km",
                    alternativeUnit: "kg CO2 / pax-km",
                    estimatedSavingsKgCo2: 1.25,
                    unit: "kg CO2",
                    explanation: "10 km × (0.14 − 0.015161) kg CO2 = 1.25 kg CO2",
                  },
                ],
              },
            },
            aiEnhancement: {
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

    await page.goto("/daily-plan");

    await expect(page.getByText("Standard Rule-Based Plan Active")).toBeVisible();
    const p3Section = page.getByRole("region", {
      name: /Sustainable alternatives and estimated impact/i,
    });
    await expect(p3Section.getByText("Rule-Based Guidance")).toBeVisible();
    await expect(p3Section.getByText("~1.25 kg CO2")).toBeVisible();
  });

  for (const width of [320, 390, 768, 1440]) {
    test(`responsive P3 layout has zero horizontal overflow and zero console errors at ${width}px`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.setViewportSize({ width, height: 900 });
      await page.goto("/onboarding/routine");
      await page.getByRole("radio", { name: "Private Car / Cab" }).click();
      await page.getByRole("link", { name: /Review Setup/i }).click();
      await page
        .getByRole("link", { name: /Confirm & Complete Onboarding/i })
        .click();
      await page.getByRole("link", { name: /View My Daily Action Plan/i }).click();
      await expect(page).toHaveURL(/\/daily-plan$/);
      await expect(
        page.getByRole("region", {
          name: /Sustainable alternatives and estimated impact/i,
        })
      ).toBeVisible();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
      expect(consoleErrors).toEqual([]);
    });
  }
});
