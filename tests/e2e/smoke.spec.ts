import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 568 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;

test.describe("Foundation E2E, Accessibility & Responsive Validation", () => {
  test("renders minimal Foundation Verification View on / without console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    const response = await page.goto("/");
    expect(response?.status()).toBe(200);

    await expect(
      page.getByRole("heading", { level: 1, name: /BreatheWise AI/i })
    ).toBeVisible();
    await expect(page.getByText(/Foundation Ready/i)).toBeVisible();
    await expect(page.getByText(/Sign in/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("returns standardized envelope from GET /api/health", async ({
    request,
  }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");

    const payload = await response.json();
    expect(payload).toMatchObject({
      ok: true,
      data: {
        status: "ok",
        service: "BreatheWise AI",
      },
    });
    expect(typeof payload.data.timestamp).toBe("string");
  });

  test("renders branded 404 page and navigates back to home", async ({
    page,
  }) => {
    const response = await page.goto("/non-existent-foundation-route");
    expect(response?.status()).toBe(404);

    await expect(
      page.getByRole("heading", { level: 1, name: /Page not found/i })
    ).toBeVisible();
    await page.getByRole("link", { name: /Return Home/i }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("verifies semantic landmarks, zoom viewport meta, and visible keyboard focus", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.locator("header")).toHaveCount(1);
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator("footer")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveCount(1);

    const viewportContent = await page
      .locator('meta[name="viewport"]')
      .getAttribute("content");
    expect(viewportContent).toBeTruthy();
    expect(viewportContent).not.toContain("user-scalable=no");
    expect(viewportContent).not.toContain("maximum-scale=1");

    await page.keyboard.press("Tab");
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const styles = window.getComputedStyle(el);
      return {
        tag: el.tagName,
        name: el.textContent?.trim() || el.getAttribute("aria-label") || "",
        outlineStyle: styles.outlineStyle,
        outlineWidth: styles.outlineWidth,
      };
    });

    expect(focusInfo).not.toBeNull();
    expect(focusInfo?.name.length).toBeGreaterThan(0);
    expect(focusInfo?.outlineStyle).not.toBe("none");
    expect(focusInfo?.outlineWidth).not.toBe("0px");
  });

  for (const vp of VIEWPORTS) {
    test(`responsive layout, typography, and zero overflow at ${vp.name} (${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");

      const metrics = await page.evaluate(() => {
        const doc = document.documentElement;
        const header = document.querySelector("header");
        const main = document.querySelector("main");
        const h1 = document.querySelector("h1");
        const container = document.querySelector("[data-page-container]");
        const primaryAction = document.querySelector(
          'a[href="/api/health"]'
        ) as HTMLElement | null;

        const h1Rect = h1?.getBoundingClientRect();
        const headerRect = header?.getBoundingClientRect();
        const mainRect = main?.getBoundingClientRect();
        const containerRect = container?.getBoundingClientRect();
        const actionRect = primaryAction?.getBoundingClientRect();

        return {
          scrollWidth: doc.scrollWidth,
          innerWidth: window.innerWidth,
          h1FontSize: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
          bodyFontSize: parseFloat(getComputedStyle(document.body).fontSize),
          headerRight: headerRect?.right ?? 0,
          mainRight: mainRect?.right ?? 0,
          h1Right: h1Rect?.right ?? 0,
          h1Left: h1Rect?.left ?? 0,
          containerWidth: containerRect?.width ?? 0,
          actionHeight: actionRect?.height ?? 0,
        };
      });

      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
      expect(metrics.headerRight).toBeLessThanOrEqual(metrics.innerWidth + 1);
      expect(metrics.mainRight).toBeLessThanOrEqual(metrics.innerWidth + 1);
      expect(metrics.h1Left).toBeGreaterThanOrEqual(0);
      expect(metrics.h1Right).toBeLessThanOrEqual(metrics.innerWidth + 1);
      expect(metrics.h1FontSize).toBeGreaterThanOrEqual(22);
      expect(metrics.bodyFontSize).toBeGreaterThanOrEqual(13);
      expect(metrics.actionHeight).toBeGreaterThanOrEqual(40);

      if (vp.width >= 1024) {
        expect(metrics.containerWidth).toBeLessThanOrEqual(1180);
      }
    });
  }
});
