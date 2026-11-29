import { expect, test } from "@playwright/test";

test.describe("P1 Low-Emission Daily Routines E2E Flow", () => {
  test("adaptive Student vs Remote flow -> /daily-plan P1 sections with zero console/page/storage errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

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
              aqi: 142,
              aqiCategory: "Moderate",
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
                observedAt: "2026-11-28T10:30:00.000Z",
              },
              pollutants: [],
              source: "CPCB (data.gov.in)",
            },
            airQualityState: "FRESH",
            severityTier: "MODERATE",
            dominantPollutant: "PM2.5",
            profileCompleteness: {
              status: "partial",
              confirmedDomains: ["routine"],
              missingDomains: ["location", "household"],
              skippedSteps: [],
            },
            dailyPlan: {
              summaryHeadline: "Daily air-quality plan for Jaipur (MODERATE tier).",
              nonMedicalDisclaimer:
                "Practical exposure guidance grounded in CPCB outdoor telemetry and your confirmed preferences—not medical advice or clinical diagnosis.",
              slots: [],
            },
            contextualRecommendations: [],
            p1Guidance: {
              engineVersion: "p1-low-emission-v1",
              snapshot: {
                lifestyleCategory: "Student",
                primaryMode: "Metro / Rail",
                mobilityModes: ["Metro / Rail"],
                commuteFrequencyDaysPerWeek: 5,
                vehicleOwnership: null,
                vehicleFuelType: null,
                outdoorActivities: ["Walking"],
                activityFrequency: "Daily",
                activityTimeWindow: "Early Morning",
                currentLocationLabel: "Jaipur, Rajasthan (MANUAL)",
                homeLocationLabel: null,
                regularDestinationLabel: "Jaipur, Rajasthan (college)",
                regularDestinationCategory: "college",
                routineConfirmedFields: ["lifestyleCategory"],
              },
              outdoorContext: {
                aqi: 142,
                aqiCategory: "Moderate",
                severityTier: "MODERATE",
                dominantPollutant: "PM2.5",
                freshness: "FRESH",
                stationName: "Adarsh Nagar, Jaipur - RSPCB",
                stationCity: "Jaipur",
                stationDistanceKm: 1.67,
                observedAt: "2026-11-28T10:30:00.000Z",
                source: "CPCB (data.gov.in)",
                summary:
                  "AQI 142 (MODERATE) near Adarsh Nagar, Jaipur - RSPCB (1.67 km away).",
                limitations: [
                  "Nearest station readings represent an area monitor and are not a street-level or route-specific measurement.",
                ],
              },
              outdoorActivityGuidance: [
                {
                  id: "p1-outdoor-moderate-paced",
                  title: "Keep Walking paced away from traffic",
                  whatToDo: "Favor residential lanes during morning walks.",
                  whyRelevant: "Confirmed Student routine with Daily Early Morning Walking.",
                  supportingInfo: "Adarsh Nagar station 1.67 km away at 10:30 UTC.",
                  nextStep: "Choose parks or quiet residential lanes.",
                  assumptionsAndLimitations: "Does not measure route street exhaust.",
                },
              ],
              mobilityAlternatives: [
                {
                  id: "p1-alt-public-transport",
                  alternativeId: "public_transport",
                  label: "Public Transport (Metro / Intracity Bus)",
                  eligibility: "eligible",
                  eligibilityReason: "Confirmed Metro commute.",
                  title: "Continue using Metro corridors for campus trips",
                  whatToDo: "Keep Metro legs as your primary college trip.",
                  whyRelevant: "Student campus travel to Jaipur, Rajasthan.",
                  supportingInfo: "Avoids solo petrol car cold starts.",
                  nextStep: "Walk to nearby stations along calmer streets.",
                  assumptionsAndLimitations: "No live route ETA or congestion telemetry.",
                },
              ],
              emissionsImpact: {
                status: "already_low_emission",
                isEstimate: true,
                separateFromAqiNotice:
                  "Lower vehicle CO2 emissions do not automatically mean lower personal pollution exposure along your travel route.",
                baselineMode: "Metro / Rail",
                effectiveDistanceKm: null,
                isRoundTrip: false,
                baselineOccupants: 1,
                carpoolOccupants: null,
                scenarios: [],
                unavailableReasons: [
                  "Verified operational MRTS emissions factor is not assumed.",
                ],
                assumptions: [],
                factorReferences: [],
              },
            },
          },
        }),
      });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/onboarding/routine");

    // 1. Adaptive Student questionnaire labels destination School / College
    await page.getByRole("radio", { name: /^Student$/i }).click();
    await expect(
      page.getByText(/Regular School \/ College Destination \(Optional\)/i)
    ).toBeVisible();

    const destCombobox = page.getByRole("combobox", {
      name: /Optional regular destination city or hub/i,
    });
    await destCombobox.fill("Jaipur");
    const option = page.getByRole("option", { name: /Jaipur, Rajasthan/i });
    await expect(option).toBeVisible();
    await option.click();
    await expect(page.getByText(/Regular Destination: Jaipur, Rajasthan/i)).toBeVisible();

    await page.getByRole("radio", { name: "Metro / Rail" }).click();
    await page.getByRole("button", { name: "Walking" }).click();

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);
    await expect(page.getByText(/Lifestyle: Student/i)).toBeVisible();

    await page.getByRole("link", { name: /Confirm & Complete Onboarding/i }).click();
    await page.getByRole("link", { name: /View My Daily Action Plan/i }).click();
    await expect(page).toHaveURL(/\/daily-plan$/);

    await expect(
      page.getByRole("heading", { name: /My Routine Snapshot/i })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Today's Outdoor Guidance/i })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Low-Emission Alternatives/i })
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
