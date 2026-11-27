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

const DELHI_GPS_REVERSE_GEOCODE = {
  ok: true,
  data: {
    resolutionStatus: "resolved",
    source: "gps",
    coordinates: { latitude: 28.6139, longitude: 77.209 },
    metadata: {
      city: "New Delhi",
      state: "Delhi",
      district: "New Delhi",
    },
  },
};

const PUNE_AUTOSUGGEST = {
  ok: true,
  data: {
    query: "Pune",
    status: "ok",
    candidates: [
      {
        eLoc: "PU1234",
        cityName: "Pune",
        district: "Pune",
        state: "Maharashtra",
        displayAddress: "Pune, Maharashtra",
        source: "manual",
      },
    ],
  },
};

const PUNE_GEOCODE = {
  ok: true,
  data: {
    location: {
      source: "MANUAL",
      granularity: "CITY",
      latitude: 18.5204,
      longitude: 73.8567,
      accuracyMeters: null,
      city: "Pune",
      state: "Maharashtra",
      country: "India",
    },
    provider: "GeoNames",
    attributionRequired: true,
    attributionName: "GeoNames",
    attributionUrl: "https://www.geonames.org/",
  },
};

const DELHI_OUTDOOR_AQI = {
  ok: true,
  data: {
    status: "fresh",
    freshness: "FRESH",
    aqi: 162,
    aqiCategory: "Moderately Polluted",
    aqiStatus: "OFFICIAL",
    aqiMethod: "official_cpcb",
    dominantPollutant: "PM2.5",
    station: {
      name: "Mandir Marg, Delhi - DPCC",
      city: "Delhi",
      state: "Delhi",
      distanceKm: 2.5,
      latitude: 28.6364,
      longitude: 77.201,
      observedAt: "2026-11-26T20:00:00.000Z",
    },
    pollutants: [
      {
        pollutantId: "PM2.5",
        value: 156,
        min: 110,
        max: 195,
        unit: "ug/m3",
        status: "available",
        valueSemantic: "unverified_provider_snapshot",
      },
      {
        pollutantId: "PM10",
        value: 210,
        min: 160,
        max: 245,
        unit: "ug/m3",
        status: "available",
      },
      {
        pollutantId: "NO2",
        value: 44,
        min: 30,
        max: 62,
        unit: "ug/m3",
        status: "available",
      },
    ],
    source: "CPCB (data.gov.in)",
  },
};

const PUNE_OUTDOOR_AQI = {
  ok: true,
  data: {
    status: "fresh",
    freshness: "FRESH",
    aqi: 88,
    aqiCategory: "Satisfactory",
    aqiStatus: "CALCULATED",
    aqiMethod: "calculated_cpcb_breakpoints",
    dominantPollutant: "PM10",
    station: {
      name: "Karve Road, Pune - MPCB",
      city: "Pune",
      state: "Maharashtra",
      distanceKm: 4.1,
      latitude: 18.5,
      longitude: 73.81,
      observedAt: "2026-11-26T20:15:00.000Z",
    },
    pollutants: [
      {
        pollutantId: "PM10",
        value: 84,
        min: 70,
        max: 98,
        unit: "ug/m3",
        status: "available",
      },
      {
        pollutantId: "PM2.5",
        value: 46,
        min: 32,
        max: 58,
        unit: "ug/m3",
        status: "available",
      },
      {
        pollutantId: "SO2",
        value: 12,
        min: 8,
        max: 18,
        unit: "ug/m3",
        status: "available",
      },
    ],
    source: "CPCB (data.gov.in)",
  },
};

async function setupLocationAndAqiRoutes(page: Page) {
  await page.route("**/api/location/reverse-geocode", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(DELHI_GPS_REVERSE_GEOCODE),
    });
  });

  await page.route("**/api/location/autosuggest**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PUNE_AUTOSUGGEST),
    });
  });

  await page.route("**/api/location/manual-geocode", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PUNE_GEOCODE),
    });
  });

  await page.route("**/api/air-quality/outdoor", async (route) => {
    const reqBody = route.request().postDataJSON() as { latitude?: number };
    const isPune = typeof reqBody.latitude === "number" && reqBody.latitude < 22;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(isPune ? PUNE_OUTDOOR_AQI : DELHI_OUTDOOR_AQI),
    });
  });
}

test.describe("B6.6: Onboarding Location & Outdoor AQI E2E", () => {
  test("initial load does not auto-trigger GPS or call AQI, and foundation / remains untouched", async ({
    page,
  }) => {
    const locationOrAqiCalls: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("/api/location/") || url.includes("/api/air-quality/")) {
        locationOrAqiCalls.push(url);
      }
    });

    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: () => {
            throw new Error("GPS should never be called automatically on load.");
          },
        },
      });
    });

    const res = await page.goto("/onboarding/location");
    expect(res?.status()).toBe(200);

    await expect(page.getByRole("heading", { level: 1, name: /Set your location/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue/i })).toBeDisabled();
    await expect(page.getByText(/Choose GPS or search a city/i)).toBeVisible();
    expect(locationOrAqiCalls).toEqual([]);

    // Foundation / remains completely unchanged
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /BreatheWise AI/i })).toBeVisible();
    await expect(page.getByText(/Foundation Ready/i)).toBeVisible();
  });

  test("explicit GPS success flow enriches metadata, displays CPCB AQI, switches cleanly to manual city, and preserves source on failure", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({
      latitude: 28.6139,
      longitude: 77.209,
      accuracy: 20,
    });
    await setupLocationAndAqiRoutes(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    let gpsAqiCalls = 0;
    page.on("request", (req) => {
      if (req.url().includes("/api/air-quality/outdoor")) {
        const body = req.postDataJSON() as { latitude?: number } | null;
        if (body && typeof body.latitude === "number" && body.latitude > 22) {
          gpsAqiCalls += 1;
        }
      }
    });

    await page.goto("/onboarding/location");
    await expect(page.getByText(/Step 1 of 5/i)).toBeVisible();

    // 1. Explicit GPS click triggers metadata enrichment and ONLY ONE AQI lookup
    const gpsButton = page.getByRole("button", {
      name: /Use Current GPS Location/i,
    });
    await expect(gpsButton).toBeEnabled();
    await gpsButton.click();
    await expect(page.getByText("Device GPS Location")).toBeVisible();
    await expect(page.getByText("New Delhi, Delhi").first()).toBeVisible();
    await expect(page.getByText("162")).toBeVisible();
    await expect(page.getByText("Mandir Marg, Delhi - DPCC")).toBeVisible();
    await expect(page.getByText(/Distance from device GPS/i)).toBeVisible();
    await expect(page.getByText("2.50 km")).toBeVisible();
    expect(gpsAqiCalls).toBe(1);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "b6-desktop-1440-gps.png"),
      fullPage: true,
    });

    // 2. Manual city search + selection -> switches cleanly from GPS to GeoNames city reference
    const combobox = page.getByRole("combobox", { name: /Search Indian city/i });
    await combobox.fill("Pune");
    await page.getByRole("option", { name: /Pune/i }).click();

    await expect(page.getByText("City Reference Point (GeoNames)")).toBeVisible();
    await expect(page.getByText("88")).toBeVisible();
    await expect(page.getByText("Karve Road, Pune - MPCB")).toBeVisible();
    await expect(
      page.getByText(/Distance from selected city reference point/i)
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /GeoNames/i })).toBeVisible();
    await expect(page.getByText("162")).toHaveCount(0);

    // 3. Subsequent manual error preserves active Pune location and AQI
    await page.route("**/api/location/manual-geocode", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: { code: "GEONAMES_UNAVAILABLE", message: "GeoNames offline" },
        }),
      });
    });

    await combobox.fill("Pun");
    await combobox.fill("Pune");
    await page.getByRole("option", { name: /Pune/i }).click();

    await expect(page.getByText("GeoNames offline")).toBeVisible();
    await expect(page.getByText("City Reference Point (GeoNames)")).toBeVisible();
    await expect(page.getByText("88")).toBeVisible();

    // Continue enabled cleanly
    await expect(page.getByRole("button", { name: /Continue/i })).toBeEnabled();
    await page.getByRole("button", { name: /Continue/i }).click();
    await expect(page.getByText(/Location confirmed:/i)).toBeVisible();
  });

  test("handles GPS denial, stale AQI, unavailable AQI, and no_station/provider error cleanly", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) => {
            err({
              code: 1,
              message: "User denied Geolocation",
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            } as GeolocationPositionError);
          },
        },
      });
    });

    await page.route("**/api/location/autosuggest**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(PUNE_AUTOSUGGEST),
      });
    });
    await page.route("**/api/location/manual-geocode", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(PUNE_GEOCODE),
      });
    });

    let callCount = 0;
    await page.route("**/api/air-quality/outdoor", async (route) => {
      callCount += 1;
      if (callCount === 1) {
        await route.fulfill({
          status: 504,
          contentType: "application/json",
          body: JSON.stringify({
            ok: false,
            error: { code: "CPCB_TIMEOUT", message: "CPCB gateway timeout" },
          }),
        });
        return;
      }
      if (callCount === 2) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            data: {
              ...PUNE_OUTDOOR_AQI.data,
              status: "stale",
              freshness: "STALE",
              reason: "Station reading is 2.5 hours old.",
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          data: {
            status: "unavailable",
            freshness: "FRESH",
            aqi: null,
            aqiCategory: null,
            aqiStatus: "UNAVAILABLE",
            aqiMethod: null,
            dominantPollutant: null,
            station: PUNE_OUTDOOR_AQI.data.station,
            pollutants: PUNE_OUTDOOR_AQI.data.pollutants,
            source: "CPCB (data.gov.in)",
            reason: "Official CPCB AQI missing and pollutant units unverified.",
          },
        }),
      });
    });

    await page.goto("/onboarding/location");
    await page.getByRole("button", { name: /Use Current GPS Location/i }).click();
    await expect(
      page.getByText(/Location permission (was denied|prompt was dismissed)/i)
    ).toBeVisible();

    await page.getByRole("combobox", { name: /Search Indian city/i }).fill("Pune");
    await page.getByRole("option", { name: /Pune/i }).click();

    await expect(page.getByText("CPCB gateway timeout")).toBeVisible();
    await page.getByRole("button", { name: /Retry AQI check/i }).click();

    await expect(page.getByText(/STALE READING/i)).toBeVisible();
    await expect(page.getByText("Station reading is 2.5 hours old.")).toBeVisible();
    await page.getByRole("button", { name: /Refresh AQI/i }).click();

    await expect(page.getByText(/AQI Unavailable/i)).toBeVisible();
    await expect(
      page.getByText("Official CPCB AQI missing and pollutant units unverified.")
    ).toBeVisible();
  });

  test("responsive layout has zero horizontal overflow across viewports and captures Stitch parity screenshots", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({
      latitude: 28.6139,
      longitude: 77.209,
      accuracy: 20,
    });
    await setupLocationAndAqiRoutes(page);

    for (const vp of RESPONSIVE_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/onboarding/location");

      if (vp.name === "mobile-390" || vp.name === "tablet-768") {
        await page.getByRole("button", { name: /Use Current GPS Location/i }).click();
        await expect(page.getByText("162")).toBeVisible();
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `b6-${vp.name}.png`),
          fullPage: true,
        });
      }

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Viewport ${vp.name} overflowed horizontally`
      ).toBeLessThanOrEqual(overflow.clientWidth);
    }
  });
});
