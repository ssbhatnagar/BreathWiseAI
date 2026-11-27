import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:\\Users\\SSBhatnagar\\.gemini\\antigravity\\brain\\2ecda772-5460-48c2-9e96-1c0d38d624e2\\scratch\\b6_screenshots";

const RESPONSIVE_VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

const SEVEN_ONBOARDING_ROUTES = [
  {
    name: "screen1-welcome",
    route: "/onboarding/welcome",
    stage: "welcome",
    stepText: /Step 01 \/ 04/i,
  },
  {
    name: "screen2-location",
    route: "/onboarding/location",
    stage: "location",
    stepText: /Step 1 of 5/i,
  },
  {
    name: "screen3-household",
    route: "/onboarding/household",
    stage: "household",
    stepText: /Step 2 of 5/i,
  },
  {
    name: "screen4-home",
    route: "/onboarding/home",
    stage: "home",
    stepText: /Step 3 of 5/i,
  },
  {
    name: "screen5-routine",
    route: "/onboarding/routine",
    stage: "routine",
    stepText: /Step 4 of 5/i,
  },
  {
    name: "screen6-review",
    route: "/onboarding/review",
    stage: "review",
    stepText: /Step 5 of 5/i,
  },
  {
    name: "screen7-completion",
    route: "/onboarding/completion",
    stage: "completion",
    stepText: /7 of 7/i,
  },
] as const;

const JAIPUR_AUTOSUGGEST = {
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
};

const JAIPUR_GEOCODE = {
  ok: true,
  data: {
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
    provider: "GeoNames",
    attributionRequired: true,
    attributionName: "GeoNames",
    attributionUrl: "https://www.geonames.org/",
  },
};

const JAIPUR_OUTDOOR_AQI = {
  ok: true,
  data: {
    status: "fresh",
    freshness: "FRESH",
    aqi: 118,
    aqiCategory: "Moderately Polluted",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    dominantPollutant: "PM10",
    station: {
      name: "Adarsh Nagar, Jaipur - RSPCB",
      city: "Jaipur",
      state: "Rajasthan",
      distanceKm: 1.67,
      latitude: 26.9,
      longitude: 75.81,
      observedAt: "2026-11-26T20:00:00.000Z",
    },
    pollutants: [
      {
        pollutantId: "PM10",
        value: 118,
        min: 90,
        max: 140,
        unit: "ug/m3",
        status: "available",
      },
    ],
    source: "CPCB (data.gov.in)",
  },
};

async function setupJaipurRoutes(page: Page) {
  await page.route("**/api/location/autosuggest**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(JAIPUR_AUTOSUGGEST),
    });
  });

  await page.route("**/api/location/manual-geocode", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(JAIPUR_GEOCODE),
    });
  });

  await page.route("**/api/air-quality/outdoor", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(JAIPUR_OUTDOOR_AQI),
    });
  });
}

test.describe("Slice 2 Checkpoint B — Seven-Screen Onboarding & Responsive Matrix", () => {
  for (const screenSpec of SEVEN_ONBOARDING_ROUTES) {
    test(`${screenSpec.name}: zero horizontal overflow across 320px–1440px with clean SSR default fallback`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const response = await page.goto(screenSpec.route);
      expect(response?.status()).toBe(200);

      await expect(page.getByText(screenSpec.stepText).first()).toBeVisible();
      const hero = page.getByTestId("atmospheric-backdrop-hero");
      await expect(hero).toBeVisible();
      await expect(hero).toHaveAttribute("data-stage", screenSpec.stage);
      await expect(hero).toHaveAttribute("data-landmark", "indian-skyline");

      for (const vp of RESPONSIVE_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          overflow.scrollWidth,
          `${screenSpec.name} overflowed horizontally at ${vp.name}`
        ).toBeLessThanOrEqual(overflow.clientWidth);
      }
    });
  }

  test("preserves in-memory Jaipur Hawa Mahal backdrop across client-side navigation of all seven screens and resets on reload", async ({
    page,
  }) => {
    await setupJaipurRoutes(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto("/onboarding/welcome");
    await page.getByRole("link", { name: /Get Started/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/location$/);

    const combobox = page.getByRole("combobox", { name: /Search Indian city/i });
    await combobox.fill("Jaipur");
    await page.getByRole("option", { name: /Jaipur/i }).click();

    await expect(page.getByText("1.67 km")).toBeVisible();
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");

    await page.getByRole("button", { name: /Continue/i }).click();
    await page
      .getByRole("link", { name: /Next: Household Profile/i })
      .click();
    await expect(page).toHaveURL(/\/onboarding\/household$/);
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");

    await page.getByRole("link", { name: /Continue to Home/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/home$/);
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");

    await page.getByRole("link", { name: /Continue to Routine/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/routine$/);
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");

    await page.getByRole("link", { name: /Review Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/review$/);
    await expect(page.getByText("Jaipur, Rajasthan")).toBeVisible();
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");

    await page
      .getByRole("link", { name: /Confirm & Complete Onboarding/i })
      .click();
    await expect(page).toHaveURL(/\/onboarding\/completion$/);
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "hawa-mahal");
    await expect(page.getByRole("note")).toContainText(
      /visual transformation is a metaphor/i
    );

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "slice2-inmemory-completion-1440.png"),
      fullPage: true,
    });

    // Full page reload resets temporary in-memory draft safely without browser storage
    await page.reload();
    await expect(
      page.getByTestId("atmospheric-backdrop-hero")
    ).toHaveAttribute("data-landmark", "indian-skyline");

    // Foundation / remains completely untouched
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: /BreatheWise AI/i })
    ).toBeVisible();
  });
});
