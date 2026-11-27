import {
  ATMOSPHERIC_STAGES,
  CITY_LANDMARK_REGISTRY,
  getAtmosphericStageConfig,
  resolveCityLandmark,
  type OnboardingAtmosphericStage,
} from "@/frontend/constants/city-landmarks";

describe("Slice 2 Checkpoint A — City landmark resolution and atmospheric stages", () => {
  describe("resolveCityLandmark", () => {
    it("maps Delhi and New Delhi aliases cleanly to India Gate", () => {
      expect(resolveCityLandmark("Delhi").id).toBe("india-gate");
      expect(resolveCityLandmark("New Delhi").id).toBe("india-gate");
      expect(resolveCityLandmark("  new   DELHI  ").id).toBe("india-gate");
      expect(
        resolveCityLandmark({
          city: "Delhi",
          state: "NCT of Delhi",
          country: "India",
        }).id
      ).toBe("india-gate");
      expect(
        resolveCityLandmark({
          city: "New Delhi",
          state: "Delhi",
          country: "IN",
        }).id
      ).toBe("india-gate");
    });

    it("maps Jaipur aliases cleanly to Hawa Mahal", () => {
      expect(resolveCityLandmark("Jaipur").id).toBe("hawa-mahal");
      expect(resolveCityLandmark(" jaipur ").id).toBe("hawa-mahal");
      expect(
        resolveCityLandmark({
          city: "Jaipur",
          state: "Rajasthan",
          country: "India",
        }).id
      ).toBe("hawa-mahal");
    });

    it("maps Bengaluru and Bangalore aliases cleanly to Vidhana Soudha", () => {
      expect(resolveCityLandmark("Bengaluru").id).toBe("vidhana-soudha");
      expect(resolveCityLandmark("Bangalore").id).toBe("vidhana-soudha");
      expect(resolveCityLandmark("  BANGALORE ").id).toBe("vidhana-soudha");
      expect(
        resolveCityLandmark({
          city: "Bengaluru",
          state: "Karnataka",
          country: "India",
        }).id
      ).toBe("vidhana-soudha");
    });

    it("falls back safely to the generic Indian skyline for unknown, empty, or conflicting locations", () => {
      expect(resolveCityLandmark().id).toBe("indian-skyline");
      expect(resolveCityLandmark(null).id).toBe("indian-skyline");
      expect(resolveCityLandmark("").id).toBe("indian-skyline");
      expect(resolveCityLandmark("   ").id).toBe("indian-skyline");
      expect(resolveCityLandmark({ city: "" }).id).toBe("indian-skyline");
      expect(resolveCityLandmark({ city: "Pune", state: "Maharashtra" }).id).toBe(
        "indian-skyline"
      );
      expect(resolveCityLandmark({ city: "Mumbai", state: "Maharashtra" }).id).toBe(
        "indian-skyline"
      );
      // Avoid unsafe substring matching
      expect(resolveCityLandmark("New Delhi Nagar").id).toBe("indian-skyline");
      expect(resolveCityLandmark("Jaipurhat").id).toBe("indian-skyline");
      expect(resolveCityLandmark("Old Bangalore Colony").id).toBe("indian-skyline");
      // Conflicting state or non-Indian country guards
      expect(
        resolveCityLandmark({ city: "Delhi", state: "Ontario", country: "CA" })
          .id
      ).toBe("indian-skyline");
      expect(
        resolveCityLandmark({ city: "Jaipur", state: "Bihar" }).id
      ).toBe("indian-skyline");
      expect(
        resolveCityLandmark({ city: "Bengaluru", country: "United States" }).id
      ).toBe("indian-skyline");
    });

    it("includes verified local asset paths, license attribution, and descriptive alt text on every entry", () => {
      for (const landmark of Object.values(CITY_LANDMARK_REGISTRY)) {
        expect(landmark.assetPath).toMatch(/^\/assets\/landmarks\/.+\.(webp|png|svg)$/);
        expect(landmark.fallbackAssetPath).toBe(
          "/assets/landmarks/indian-skyline.webp"
        );
        expect(landmark.assetPath).not.toMatch(/^https?:\/\//);
        expect(landmark.altText.length).toBeGreaterThan(10);
        expect(landmark.license.length).toBeGreaterThan(3);
        expect(landmark.attribution.length).toBeGreaterThan(5);
      }
    });
  });

  describe("getAtmosphericStageConfig", () => {
    const orderedStages: OnboardingAtmosphericStage[] = [
      "welcome",
      "location",
      "household",
      "home",
      "routine",
      "review",
      "completion",
    ];

    it("returns monotonically decreasing hazeOpacity and blur across stages 1 to 7", () => {
      const configsByName = orderedStages.map((stage) =>
        getAtmosphericStageConfig(stage)
      );
      const configsByNumber = [1, 2, 3, 4, 5, 6, 7].map((n) =>
        getAtmosphericStageConfig(n)
      );

      expect(configsByName).toEqual(configsByNumber);

      for (let i = 1; i < configsByName.length; i += 1) {
        expect(configsByName[i].stageNumber).toBe(i + 1);
        expect(configsByName[i].hazeOpacity).toBeLessThan(
          configsByName[i - 1].hazeOpacity
        );
        expect(configsByName[i].backdropBlurPx).toBeLessThanOrEqual(
          configsByName[i - 1].backdropBlurPx
        );
      }
    });

    it("clamps out-of-range numeric stages safely without crashing", () => {
      expect(getAtmosphericStageConfig(0)).toEqual(ATMOSPHERIC_STAGES.welcome);
      expect(getAtmosphericStageConfig(-4)).toEqual(ATMOSPHERIC_STAGES.welcome);
      expect(getAtmosphericStageConfig(Number.NaN)).toEqual(
        ATMOSPHERIC_STAGES.welcome
      );
      expect(getAtmosphericStageConfig(99)).toEqual(
        ATMOSPHERIC_STAGES.completion
      );
    });

    it("never presents visual clarity progression as live AQI or environmental measurement", () => {
      for (const stage of orderedStages) {
        const config = getAtmosphericStageConfig(stage);
        expect(config.metaphorNotice.toLowerCase()).toContain("metaphor");
        expect(config.badgeLabel).not.toMatch(/\d+%/);
      }
    });
  });
});
