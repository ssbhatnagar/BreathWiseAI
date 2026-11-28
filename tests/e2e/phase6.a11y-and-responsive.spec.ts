import fs from "node:fs";
import { expect, test } from "@playwright/test";

const AXE_SOURCE = fs.readFileSync(
  require.resolve("axe-core/axe.min.js"),
  "utf8"
);

const ALL_ROUTES = [
  "/",
  "/onboarding/welcome",
  "/onboarding/location",
  "/onboarding/household",
  "/onboarding/home",
  "/onboarding/routine",
  "/onboarding/review",
  "/onboarding/completion",
  "/daily-plan",
] as const;

const RESPONSIVE_WIDTHS = [320, 375, 425, 768, 1024, 1280, 1440] as const;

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
      observedAt: "2026-11-29T01:00:00.000Z",
    },
    pollutants: [],
    source: "CPCB (data.gov.in)",
  },
};

test.describe("Phase 6 Step 4 & Step 6: WCAG 2.2 AA Accessibility, Keyboard Combobox & Touch Targets", () => {
  test("passes axe-core WCAG 2.2 AA, landmarks, skip link, and >= 44px targets across all 9 routes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of ALL_ROUTES) {
      await page.goto(route, { waitUntil: "load" });
      await page.waitForTimeout(250);
      await page.evaluate((src) => {
        (0, eval)(src);
      }, AXE_SOURCE);

      const axeResult = await page.evaluate(async () => {
        const win = window as unknown as {
          axe: {
            run: (
              doc: Document,
              opts: unknown
            ) => Promise<{ violations: Array<{ id: string; help: string }> }>;
          };
        };
        const out = await win.axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          },
        });
        return out.violations.map((v) => ({ id: v.id, help: v.help }));
      });
      expect(axeResult, `axe violations on ${route}`).toEqual([]);

      const structure = await page.evaluate(() => {
        const skipLink = document.querySelector(
          'a[href="#main-content"]'
        ) as HTMLElement | null;
        const main = document.querySelector("main#main-content");
        const navs = document.querySelectorAll("nav").length;
        const h1s = document.querySelectorAll("h1").length;
        const smallControls = Array.from(
          document.querySelectorAll(
            'button, a[href]:not([href="#main-content"]), input:not([type="checkbox"]), select'
          )
        )
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && (rect.height < 43.5 || rect.width < 43.5);
          })
          .map((el) => ({
            tag: el.tagName,
            text: (el.textContent || el.getAttribute("aria-label") || "").trim(),
            w: Math.round(el.getBoundingClientRect().width),
            h: Math.round(el.getBoundingClientRect().height),
          }));

        return {
          hasSkipLink: Boolean(skipLink),
          hasMainWithId: Boolean(main),
          navs,
          h1s,
          smallControls,
        };
      });

      expect(structure.hasSkipLink, `skip link on ${route}`).toBe(true);
      expect(structure.hasMainWithId, `main#main-content on ${route}`).toBe(true);
      expect(structure.navs, `<nav> landmark on ${route}`).toBeGreaterThanOrEqual(1);
      expect(structure.h1s, `single h1 on ${route}`).toBe(1);
      expect(structure.smallControls, `<44px targets on ${route}`).toEqual([]);
    }
  });

  test("skip-to-main-content works via keyboard Tab + Enter and combobox operates cleanly via keyboard", async ({
    page,
  }) => {
    await page.route("**/api/location/autosuggest**", async (route) => {
      await route.fulfill({ status: 200, json: JAIPUR_AUTOSUGGEST });
    });
    await page.route("**/api/location/manual-geocode", async (route) => {
      await route.fulfill({ status: 200, json: JAIPUR_GEOCODE });
    });
    await page.route("**/api/air-quality/outdoor", async (route) => {
      await route.fulfill({ status: 200, json: JAIPUR_OUTDOOR_AQI });
    });

    await page.goto("/onboarding/location");
    await page.keyboard.press("Tab");
    const activeAfterFirstTab = await page.evaluate(
      () => document.activeElement?.getAttribute("href") ?? ""
    );
    expect(activeAfterFirstTab).toBe("#main-content");
    await page.keyboard.press("Enter");
    const focusedMainId = await page.evaluate(
      () => document.activeElement?.id ?? ""
    );
    expect(focusedMainId).toBe("main-content");

    const combobox = page.getByRole("combobox", { name: /Search Indian city/i });
    await combobox.focus();
    await combobox.fill("Jaipur");

    await expect(page.getByRole("option", { name: /Jaipur/i })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(combobox).toHaveAttribute(
      "aria-activedescendant",
      "city-option-JP1001"
    );
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("outdoor-aqi-card")).toContainText("118");
    await expect(page.getByRole("button", { name: /^Continue$/i })).toBeEnabled();
  });

  test("root / preserves Foundation Readiness view and navigates cleanly to /onboarding/welcome", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "load" });
    await expect(
      page.getByRole("heading", { level: 1, name: /BreatheWise AI/i })
    ).toBeVisible();
    await expect(page.getByText(/Foundation Ready/i)).toBeVisible();

    await page.getByRole("link", { name: /Start Guided Setup/i }).click();
    await expect(page).toHaveURL(/\/onboarding\/welcome$/);
    await expect(
      page.getByRole("heading", { level: 1 })
    ).toBeVisible();
  });

  test("responsive 320px-1440px widths maintain zero horizontal overflow and zero console errors on primary journeys", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    for (const width of RESPONSIVE_WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      for (const route of ["/onboarding/location", "/daily-plan"]) {
        await page.goto(route, { waitUntil: "load" });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, `overflow at ${width}px on ${route}`).toBeLessThanOrEqual(0);
      }
    }

    expect(errors).toEqual([]);
  });
});
