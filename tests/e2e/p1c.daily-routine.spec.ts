import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

async function mockLocationAndAqiRoutes(
  page: Page,
  overrides: { freshness?: "FRESH" | "STALE" | "UNAVAILABLE"; aqi?: number | null } = {}
) {
  const freshness = overrides.freshness ?? "FRESH";
  const aqi = overrides.aqi !== undefined ? overrides.aqi : 242;

  await page.route("**/api/location/autosuggest**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        data: {
          query: "Jaipur",
          status: "ok",
          candidates: [
            {
              eLoc: "JP1001",
              cityName: "Jaipur",
              district: "Jaipur",
              state: "Rajasthan",
              displayAddress: "Jaipur, Rajasthan",
              source: "manual",
            },
          ],
        },
      }),
    });
  });

  await page.route("**/api/location/manual-geocode", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        data: {
          source: "manual",
          granularity: "city_reference_point",
          accuracy: null,
          city: "Jaipur",
          state: "Rajasthan",
          country: "India",
          coordinates: { latitude: 26.9124, longitude: 75.7873 },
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
          attribution: "GeoNames",
        },
      }),
    });
  });

  await page.route("**/api/air-quality/outdoor", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        data: {
          status:
            freshness === "FRESH"
              ? "fresh"
              : freshness === "STALE"
                ? "stale"
                : "unavailable",
          freshness,
          aqi: freshness === "UNAVAILABLE" ? null : aqi,
          aqiCategory: freshness === "UNAVAILABLE" ? null : "Poor",
          aqiStatus: freshness === "UNAVAILABLE" ? "UNAVAILABLE" : "OFFICIAL",
          aqiMethod: freshness === "UNAVAILABLE" ? null : "official_cpcb",
          dominantPollutant: freshness === "UNAVAILABLE" ? null : "PM2.5",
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
          ...(freshness === "STALE"
            ? { reason: "Observation is between 2 and 3 hours old." }
            : freshness === "UNAVAILABLE"
              ? { reason: "Observation timestamp is older than 3 hours." }
              : {}),
        },
      }),
    });
  });
}

async function mockCityAndAqiRoutes(
  page: Page,
  overrides: { freshness?: "FRESH" | "STALE" | "UNAVAILABLE"; aqi?: number | null } = {}
) {
  await mockLocationAndAqiRoutes(page, overrides);
  const freshness = overrides.freshness ?? "FRESH";
  const aqi = overrides.aqi !== undefined ? overrides.aqi : 242;

  await page.route("**/api/recommendations/daily-routine", async (route) => {
    const body = route.request().postDataJSON() as {
      location?: { city?: string } | null;
      profile?: {
        routine?: { commuteMode?: string };
        skippedSteps?: string[];
      };
    };

    const hasLoc = Boolean(body?.location);
    const hasHouseholdSkipped =
      body?.profile?.skippedSteps?.includes("household") ?? false;
    const commuteMode = body?.profile?.routine?.commuteMode;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        data: {
          engineVersion: "p1c-deterministic-v1",
          generatedAtIso: "2026-11-27T19:00:00.000Z",
          locationContext: {
            hasLocation: hasLoc,
            source: hasLoc ? "MANUAL" : null,
            granularity: hasLoc ? "CITY" : null,
            city: hasLoc ? "Jaipur" : null,
            state: hasLoc ? "Rajasthan" : null,
          },
          airQuality: hasLoc
            ? {
                status:
                  freshness === "FRESH"
                    ? "fresh"
                    : freshness === "STALE"
                      ? "stale"
                      : "unavailable",
                freshness,
                aqi: freshness === "UNAVAILABLE" ? null : aqi,
                aqiCategory: freshness === "UNAVAILABLE" ? null : "Poor",
                aqiStatus:
                  freshness === "UNAVAILABLE" ? "UNAVAILABLE" : "OFFICIAL",
                aqiMethod:
                  freshness === "UNAVAILABLE" ? null : "official_cpcb",
                dominantPollutant: freshness === "UNAVAILABLE" ? null : "PM2.5",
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
                ...(freshness === "STALE"
                  ? { reason: "Observation is between 2 and 3 hours old." }
                  : {}),
              }
            : null,
          airQualityState: !hasLoc ? "MISSING_LOCATION" : freshness,
          severityTier:
            !hasLoc || freshness === "UNAVAILABLE" ? "UNAVAILABLE" : "POOR",
          dominantPollutant:
            !hasLoc || freshness === "UNAVAILABLE" ? null : "PM2.5",
          profileCompleteness: {
            status: hasLoc ? "partial" : "minimal",
            confirmedDomains: hasLoc ? ["location"] : [],
            missingDomains: hasLoc
              ? hasHouseholdSkipped
                ? ["routine"]
                : ["household", "routine"]
              : ["location", "household", "routine"],
            skippedSteps: hasHouseholdSkipped ? ["household"] : [],
          },
          dailyPlan: {
            summaryHeadline: hasLoc
              ? `Daily air-quality plan for Jaipur (${freshness}).`
              : "Select an Indian city or GPS location to ground your daily air-quality action plan.",
            nonMedicalDisclaimer:
              "Practical exposure guidance grounded in CPCB outdoor telemetry and your confirmed preferences—not medical advice or clinical diagnosis.",
            slots: [
              {
                slotId: "morning",
                label: "Morning & Preparation",
                primaryAction: {
                  id: "slot-morning",
                  ruleId: "baseline",
                  category: "aqi_safety",
                  targetSlot: "morning",
                  severity: hasLoc ? "high" : "moderate",
                  priorityScore: 90,
                  title: hasLoc
                    ? "Limit sustained outdoor exertion"
                    : "Set location to load live CPCB guidance",
                  guidance: hasLoc
                    ? "Shorten prolonged outdoor tasks."
                    : "Choose GPS or an Indian city.",
                  rationale: "CPCB telemetry",
                  dedupeKey: "aqi:baseline-exposure",
                },
                supportingActions: [],
                emptyStateNote: null,
              },
              {
                slotId: "commute",
                label: "Commute & Transit",
                primaryAction: commuteMode
                  ? {
                      id: "slot-commute",
                      ruleId: "commute",
                      category: "commute",
                      targetSlot: "commute",
                      severity: "high",
                      priorityScore: 95,
                      title: `Protect against open-air exposure during ${commuteMode}`,
                      guidance: "Prefer enclosed transit when feasible.",
                      rationale: `Confirmed commute mode: ${commuteMode}`,
                      dedupeKey: "commute:mode-exposure",
                    }
                  : null,
                supportingActions: [],
                emptyStateNote: commuteMode
                  ? null
                  : "No commute-specific action needed.",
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
          contextualRecommendations: hasHouseholdSkipped
            ? []
            : [
                {
                  id: "profile-nudge",
                  ruleId: "profile-missing-domains",
                  category: "profile_setup",
                  severity: "info",
                  priorityScore: 40,
                  title: "Personalize your daily plan with missing details",
                  guidance: "Add household or commute context when ready.",
                  rationale: "Untouched defaults are never treated as confirmed facts.",
                  dedupeKey: "profile:completeness",
                },
              ],
        },
      }),
    });
  });
}

test.describe("P1-C Phase 3: Daily Routine Plan E2E & Responsive Matrix", () => {
  test("full onboarding -> Screen 7 -> /daily-plan preserves only confirmed/skipped provenance and resets on reload", async ({
    page,
  }) => {
    await mockCityAndAqiRoutes(page, { freshness: "FRESH", aqi: 242 });
    await page.setViewportSize({ width: 1280, height: 900 });

    await page.goto("/onboarding/welcome");
    await page.getByRole("link", { name: /Get Started/i }).click();

    await page.getByRole("combobox", { name: /Search Indian city/i }).fill("Jaipur");
    await page.getByRole("option", { name: /Jaipur/i }).click();
    await page.getByRole("button", { name: /Continue/i }).click();
    await page.getByRole("link", { name: /Next: Household Profile/i }).click();

    // Explicitly skip household so preselected Asthma/Children defaults remain unknown
    await page.getByRole("link", { name: /Skip for now/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/home$/);

    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);
    await page.getByRole("radio", { name: /Cycling/i }).click();

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await page.getByRole("link", { name: /Confirm & Complete Onboarding/i }).click();

    await page.getByRole("link", { name: /View My Daily Action Plan/i }).click();
    await expect(page).toHaveURL(/\/daily-plan$/);

    await expect(page.getByText(/Daily air-quality plan for Jaipur/i)).toBeVisible();
    await expect(
      page.getByText(/Protect against open-air exposure during Cycling/i)
    ).toBeVisible();
    await expect(page.getByText(/Skipped steps: household/i)).toBeVisible();

    // Reload resets in-memory session safely without browser storage
    await page.reload();
    await expect(
      page.getByRole("link", { name: /Set City or GPS Location/i })
    ).toBeVisible();
  });

  test("handles direct /daily-plan access and zero horizontal overflow across 320px–1440px", async ({
    page,
  }) => {
    await mockCityAndAqiRoutes(page, { freshness: "STALE", aqi: 215 });

    await page.setViewportSize({ width: 390, height: 844 });
    const res = await page.goto("/daily-plan");
    expect(res?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: /Daily Routine Plan/i })
    ).toBeVisible();

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `/daily-plan overflowed horizontally at ${vp.name}`
      ).toBeLessThanOrEqual(overflow.clientWidth);
    }
  });
});

test.describe("FUNC-04: Dedicated Onboarding -> Review -> Daily Plan E2E Scenarios", () => {
  test("sensitivities-only edit -> Review -> Confirm -> /daily-plan sends only sensitivities to real route", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/household");

    await page.getByRole("button", { name: "Seasonal Allergies" }).click();
    await page.getByRole("link", { name: /Continue to Home Environment/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/home$/);

    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(
      page.getByText(/Partially edited · Only edited items active/i)
    ).toBeVisible();
    await expect(
      page.getByText(
        /Edited: Sensitivities: Asthma \/ Sensitive Airways, Seasonal Allergies · Untouched defaults excluded from daily plan/i
      )
    ).toBeVisible();
    await expect(page.getByText(/\b(P1|P2|P3|P1-C)\b/i)).toHaveCount(0);

    await page
      .getByRole("button", { name: /Confirm displayed summary details/i })
      .click();
    await expect(
      page.getByRole("button", {
        name: /Confirmed: sensitivities · Untouched defaults remain excluded/i,
      })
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

    await expect(page).toHaveURL(/\/daily-plan$/);
    expect(routineResponse.status()).toBe(200);

    const requestBody = routineResponse.request().postDataJSON() as {
      location?: unknown;
      profile?: Record<string, unknown>;
    };
    expect(requestBody.location).toBeNull();
    expect(requestBody.profile).toEqual({
      household: {
        sensitivities: ["Asthma / Sensitive Airways", "Seasonal Allergies"],
      },
      fieldProvenance: {
        adultsCount: "default_untouched",
        childrenCount: "default_untouched",
        commuteMode: "default_untouched",
        departureWindow: "default_untouched",
        homeType: "default_untouched",
        purifierStatus: "default_untouched",
        seniorsCount: "default_untouched",
        sensitivities: "user_modified",
        ventilationPreference: "default_untouched",
        workModality: "default_untouched",
      },
      skippedSteps: [],
    });

    await expect(
      page.getByText(/Status:\s*partial\s*·\s*Confirmed:\s*household/i)
    ).toBeVisible();
  });

  test("outdoorHabit-only edit -> Review -> Confirm -> /daily-plan sends only outdoorHabit to real route", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/routine");

    await page.getByRole("button", { name: "Mostly Indoors" }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(
      page.getByText(/Partially edited · Only edited items active/i)
    ).toBeVisible();
    await expect(
      page.getByText(
        /Edited: Mostly Indoors · Untouched defaults excluded from daily plan/i
      )
    ).toBeVisible();
    await expect(page.getByText(/\b(P1|P2|P3|P1-C)\b/i)).toHaveCount(0);

    await page
      .getByRole("button", { name: /Confirm displayed summary details/i })
      .click();
    await expect(
      page.getByRole("button", {
        name: /Confirmed: outdoorHabit · Untouched defaults remain excluded/i,
      })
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

    await expect(page).toHaveURL(/\/daily-plan$/);
    expect(routineResponse.status()).toBe(200);

    const requestBody = routineResponse.request().postDataJSON() as {
      location?: unknown;
      profile?: Record<string, unknown>;
    };
    expect(requestBody.location).toBeNull();
    expect(requestBody.profile).toEqual({
      routine: {
        outdoorHabit: "Mostly Indoors",
      },
      fieldProvenance: {
        adultsCount: "default_untouched",
        childrenCount: "default_untouched",
        commuteMode: "default_untouched",
        departureWindow: "default_untouched",
        homeType: "default_untouched",
        outdoorHabit: "user_modified",
        purifierStatus: "default_untouched",
        seniorsCount: "default_untouched",
        ventilationPreference: "default_untouched",
        workModality: "default_untouched",
      },
      skippedSteps: [],
    });

    await expect(
      page.getByText(/Status:\s*partial\s*·\s*Confirmed:\s*routine/i)
    ).toBeVisible();
  });

  test("Home Environment partial & full edits reflect cleanly in Review and forward only edited Home preferences", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/home");

    await page.getByRole("radio", { name: "Yes, active" }).click();
    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(
      page.getByText(/Partially edited · Only edited items active/i)
    ).toBeVisible();
    await expect(
      page.getByText(/Edited: Purifier: Yes, active · Untouched defaults excluded from daily plan/i)
    ).toBeVisible();

    await page
      .getByRole("button", { name: /Confirm displayed summary details/i })
      .click();
    await expect(
      page.getByRole("button", {
        name: /Confirmed: purifierStatus, hasAirPurifier · Untouched defaults remain excluded/i,
      })
    ).toBeVisible();

    await page.getByRole("link", { name: /Edit home settings/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/home$/);

    await page.getByRole("radio", { name: /Independent House/i }).click();
    await page.getByRole("button", { name: "Sealed during smog" }).click();
    await page.getByRole("button", { name: "Incense / Dhoop" }).click();

    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(
      page.getByText(/Edited by you · Active in daily plan/i)
    ).toBeVisible();
    await expect(
      page.getByText(
        /Edited: Independent House, Sealed during smog, Purifier: Yes, active, Emissions: Gas \/ Open Flame Cooking, Incense \/ Dhoop/i
      )
    ).toBeVisible();

    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    const [routineResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/recommendations/daily-routine") &&
          res.request().method() === "POST"
      ),
      page.getByRole("link", { name: /View My Daily Action Plan/i }).click(),
    ]);

    expect(routineResponse.status()).toBe(200);
    const requestBody = routineResponse.request().postDataJSON() as {
      profile?: Record<string, unknown>;
    };
    expect(requestBody.profile).toEqual({
      home: {
        homeType: "Independent House",
        ventilationPreference: "Sealed during smog",
        purifierStatus: "Yes, active",
        hasAirPurifier: true,
        indoorEmissions: ["Gas / Open Flame Cooking", "Incense / Dhoop"],
      },
      fieldProvenance: {
        adultsCount: "default_untouched",
        childrenCount: "default_untouched",
        commuteMode: "default_untouched",
        departureWindow: "default_untouched",
        hasAirPurifier: "user_modified",
        homeType: "user_modified",
        indoorEmissions: "user_modified",
        purifierStatus: "user_modified",
        seniorsCount: "default_untouched",
        ventilationPreference: "user_modified",
        workModality: "default_untouched",
      },
      skippedSteps: [],
    });
  });

  test("Location selection -> Continue -> Back -> Forward preserves valid location and AQI state", async ({
    page,
  }) => {
    await mockLocationAndAqiRoutes(page, { freshness: "FRESH", aqi: 242 });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/location");

    await page.getByRole("combobox", { name: /Search Indian city/i }).fill("Jaipur");
    await page.getByRole("option", { name: /Jaipur/i }).click();

    const aqiCard = page.getByTestId("outdoor-aqi-card");
    await expect(aqiCard).toContainText("242");
    await expect(aqiCard).toContainText("Poor");
    await expect(aqiCard).toContainText("Adarsh Nagar, Jaipur - RSPCB");

    await page.getByRole("button", { name: /^Continue$/i }).click();
    await expect(page.getByText(/Location confirmed: Jaipur, Rajasthan\./i)).toBeVisible();

    await page
      .getByRole("link", { name: /Next: Household Profile \(Step 2 of 5\)/i })
      .click();
    await expect(page).toHaveURL(/\/onboarding\/household$/);

    // Navigate back to Step 1 and verify session retains selected location, confirmation, and AQI state
    await page.goBack();
    await expect(page).toHaveURL(/\/onboarding\/location$/);
    await expect(aqiCard).toContainText("242");
    await expect(aqiCard).toContainText("Poor");
    await expect(aqiCard).toContainText("Adarsh Nagar, Jaipur - RSPCB");
    await expect(page.getByRole("button", { name: /^Continue$/i })).toBeEnabled();
    await expect(page.getByText(/Location confirmed: Jaipur, Rajasthan\./i)).toBeVisible();

    // Navigate forward again and confirm location context reaches Review
    await page
      .getByRole("link", { name: /Next: Household Profile \(Step 2 of 5\)/i })
      .click();
    await expect(page).toHaveURL(/\/onboarding\/household$/);
    await page.getByRole("link", { name: /Continue to Home Environment/i }).click();
    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(
      page.getByText(/Confirmed location · Active in daily plan/i)
    ).toBeVisible();
    await expect(page.getByText("Jaipur, Rajasthan")).toBeVisible();
  });

  test("UX-01: Review displays edited and untouched default values with separate status and retains selections across Back/Forward", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/onboarding/household");

    // Leave sensitivities (Asthma) untouched, increment adults count to 3
    await page.getByRole("button", { name: /Increase adults count/i }).click();
    await page.getByRole("link", { name: /Continue to Home Environment/i }).click();
    await page.getByRole("link", { name: /Continue to Routine/i }).click();

    // Edit only commuteMode -> Cycling, leave outdoorHabit (Morning / Evening Exercise) untouched
    await page.getByRole("radio", { name: /Cycling/i }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(
      page.getByText(/Untouched defaults \(not active\): 1 children · 0 seniors · Sensitivities: Asthma \/ Sensitive Airways/i)
    ).toBeVisible();
    await expect(
      page.getByText(/Untouched defaults \(not active\): 8:00 – 10:00 AM · Hybrid · Morning \/ Evening Exercise/i)
    ).toBeVisible();
    await expect(
      page.getByText(/Emissions: Gas \/ Open Flame Cooking/i)
    ).toBeVisible();
    await expect(page.getByText(/\b(P1|P2|P3|P1-C|provenance)\b/i)).toHaveCount(0);

    // Navigate Back to Routine, change outdoorHabit -> Errands on Foot, then navigate Forward via Review Setup
    await page.goBack();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);
    await page.getByRole("button", { name: "Errands on Foot" }).click();
    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);

    await expect(page.getByText(/Edited: Cycling, Errands on Foot/i)).toBeVisible();
    await expect(
      page.getByText(/Untouched defaults \(not active\): 8:00 – 10:00 AM · Hybrid$/i)
    ).toBeVisible();
    await expect(page.getByText(/Morning \/ Evening Exercise/i)).toHaveCount(0);

    await page
      .getByRole("button", { name: /Confirm displayed summary details/i })
      .click();
    await expect(
      page.getByText(/Partially edited · Only edited items active · Review confirmed/i)
    ).toHaveCount(2);

    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    const [routineResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith("/api/recommendations/daily-routine") &&
          res.request().method() === "POST"
      ),
      page.getByRole("link", { name: /View My Daily Action Plan/i }).click(),
    ]);

    expect(routineResponse.status()).toBe(200);
    const requestBody = routineResponse.request().postDataJSON() as {
      profile?: {
        household?: Record<string, unknown>;
        routine?: Record<string, unknown>;
      };
    };
    expect(requestBody.profile?.household).toEqual({ adultsCount: 3 });
    expect(requestBody.profile?.routine).toEqual({
      commuteMode: "Cycling",
      outdoorHabit: "Errands on Foot",
    });
  });
});
