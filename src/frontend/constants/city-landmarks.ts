export type LandmarkId =
  | "india-gate"
  | "hawa-mahal"
  | "vidhana-soudha"
  | "indian-skyline";

export type OnboardingAtmosphericStage =
  | "welcome"
  | "location"
  | "household"
  | "home"
  | "routine"
  | "review"
  | "completion";

export interface CityLandmarkMetadata {
  id: LandmarkId;
  cityLabel: string;
  landmarkName: string;
  assetPath: string;
  fallbackAssetPath: string;
  altText: string;
  attribution: string;
  license: string;
}

export type CityLandmarkLocationInput =
  | {
      city?: string | null;
      state?: string | null;
      country?: string | null;
    }
  | string
  | null
  | undefined;

export interface AtmosphericStageConfig {
  stage: OnboardingAtmosphericStage;
  stageNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  badgeLabel: string;
  clarityLabel: string;
  metaphorNotice: string;
  hazeOpacity: number;
  backdropBlurPx: number;
  scrimGradientOpacity: number;
}

interface CityLandmarkRule {
  id: Exclude<LandmarkId, "indian-skyline">;
  cityAliases: ReadonlySet<string>;
  stateAliases: ReadonlySet<string>;
}

const FALLBACK_ASSET_PATH = "/assets/landmarks/indian-skyline.webp";

const INDIAN_COUNTRY_ALIASES = new Set([
  "in",
  "ind",
  "india",
  "republic of india",
]);

const CITY_LANDMARK_RULES: readonly CityLandmarkRule[] = [
  {
    id: "india-gate",
    cityAliases: new Set(["delhi", "new delhi", "nct of delhi", "delhi ncr"]),
    stateAliases: new Set([
      "delhi",
      "nct of delhi",
      "national capital territory of delhi",
      "dl",
    ]),
  },
  {
    id: "hawa-mahal",
    cityAliases: new Set(["jaipur"]),
    stateAliases: new Set(["rajasthan", "rj"]),
  },
  {
    id: "vidhana-soudha",
    cityAliases: new Set(["bengaluru", "bangalore"]),
    stateAliases: new Set(["karnataka", "ka"]),
  },
];

const ORDERED_STAGES: readonly OnboardingAtmosphericStage[] = [
  "welcome",
  "location",
  "household",
  "home",
  "routine",
  "review",
  "completion",
];

/**
 * Registry of locally hosted Atmospheric Obsidian landmark images mapped for supported Indian cities
 * and the generic Indian skyline fallback.
 */
export const CITY_LANDMARK_REGISTRY: Record<LandmarkId, CityLandmarkMetadata> = {
  "india-gate": {
    id: "india-gate",
    cityLabel: "New Delhi",
    landmarkName: "India Gate",
    assetPath: "/assets/landmarks/india-gate.webp",
    fallbackAssetPath: FALLBACK_ASSET_PATH,
    altText: "Atmospheric twilight silhouette of India Gate in New Delhi",
    attribution:
      "BreatheWise AI Original Atmospheric Artwork (local asset pipeline)",
    license: "CC0-1.0 (Project Original Asset)",
  },
  "hawa-mahal": {
    id: "hawa-mahal",
    cityLabel: "Jaipur",
    landmarkName: "Hawa Mahal",
    assetPath: "/assets/landmarks/hawa-mahal.webp",
    fallbackAssetPath: FALLBACK_ASSET_PATH,
    altText: "Atmospheric twilight silhouette of Hawa Mahal in Jaipur",
    attribution:
      "BreatheWise AI Original Atmospheric Artwork (local asset pipeline)",
    license: "CC0-1.0 (Project Original Asset)",
  },
  "vidhana-soudha": {
    id: "vidhana-soudha",
    cityLabel: "Bengaluru",
    landmarkName: "Vidhana Soudha",
    assetPath: "/assets/landmarks/vidhana-soudha.webp",
    fallbackAssetPath: FALLBACK_ASSET_PATH,
    altText: "Atmospheric twilight silhouette of Vidhana Soudha in Bengaluru",
    attribution:
      "BreatheWise AI Original Atmospheric Artwork (local asset pipeline)",
    license: "CC0-1.0 (Project Original Asset)",
  },
  "indian-skyline": {
    id: "indian-skyline",
    cityLabel: "India",
    landmarkName: "Urban Indian Skyline",
    assetPath: FALLBACK_ASSET_PATH,
    fallbackAssetPath: FALLBACK_ASSET_PATH,
    altText: "Atmospheric twilight silhouette of an Indian urban skyline",
    attribution:
      "BreatheWise AI Original Atmospheric Artwork (local asset pipeline)",
    license: "CC0-1.0 (Project Original Asset)",
  },
};

/**
 * Deterministic seven-stage haze-to-clarity progression used strictly as a visual onboarding metaphor.
 */
export const ATMOSPHERIC_STAGES: Record<
  OnboardingAtmosphericStage,
  AtmosphericStageConfig
> = {
  welcome: {
    stage: "welcome",
    stageNumber: 1,
    badgeLabel: "Step 1 · Atmospheric Baseline",
    clarityLabel: "Dense Haze Metaphor",
    metaphorNotice:
      "Visual haze progression is a calm onboarding metaphor and does not measure live AQI or environmental changes.",
    hazeOpacity: 0.78,
    backdropBlurPx: 8,
    scrimGradientOpacity: 0.88,
  },
  location: {
    stage: "location",
    stageNumber: 2,
    badgeLabel: "Atmospheric Layer",
    clarityLabel: "Misty Horizon Metaphor",
    metaphorNotice:
      "Visual haze progression is a calm onboarding metaphor and does not measure live AQI or environmental changes.",
    hazeOpacity: 0.68,
    backdropBlurPx: 6,
    scrimGradientOpacity: 0.82,
  },
  household: {
    stage: "household",
    stageNumber: 3,
    badgeLabel: "Stage 3 · Clarity Gain",
    clarityLabel: "Softening Haze Metaphor",
    metaphorNotice:
      "Visual haze progression is a calm onboarding metaphor and does not measure live AQI or environmental changes.",
    hazeOpacity: 0.56,
    backdropBlurPx: 4,
    scrimGradientOpacity: 0.74,
  },
  home: {
    stage: "home",
    stageNumber: 4,
    badgeLabel: "Clarity Phase IV",
    clarityLabel: "Emerging Light Metaphor",
    metaphorNotice:
      "Visual haze progression is a calm onboarding metaphor and does not measure live AQI or environmental changes.",
    hazeOpacity: 0.45,
    backdropBlurPx: 3,
    scrimGradientOpacity: 0.68,
  },
  routine: {
    stage: "routine",
    stageNumber: 5,
    badgeLabel: "Stage 5 Clarity",
    clarityLabel: "Lifted Horizon Metaphor",
    metaphorNotice:
      "Visual haze progression is a calm onboarding metaphor and does not measure live AQI or environmental changes.",
    hazeOpacity: 0.34,
    backdropBlurPx: 2,
    scrimGradientOpacity: 0.6,
  },
  review: {
    stage: "review",
    stageNumber: 6,
    badgeLabel: "Visual Clarity Metaphor",
    clarityLabel: "Near-Clear Horizon Metaphor",
    metaphorNotice:
      "Visual haze progression is a calm onboarding metaphor and does not measure live AQI or environmental changes.",
    hazeOpacity: 0.24,
    backdropBlurPx: 1,
    scrimGradientOpacity: 0.54,
  },
  completion: {
    stage: "completion",
    stageNumber: 7,
    badgeLabel: "Vision Realized",
    clarityLabel: "Clear Dawn Metaphor",
    metaphorNotice:
      "This visual transformation is a metaphor for awareness and proactive decisions — live AQI remains anchored to local station telemetry.",
    hazeOpacity: 0.14,
    backdropBlurPx: 0,
    scrimGradientOpacity: 0.48,
  },
};

function normalizeLocationToken(value: string | null | undefined): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[.,\s]+|[.,\s]+$/g, "")
    .toLowerCase();
}

/**
 * Resolves city/state/country metadata to a local atmospheric landmark asset, falling back safely to
 * a generic Indian skyline when the city is missing, unrecognized, or disambiguated outside India.
 */
export function resolveCityLandmark(
  input?: CityLandmarkLocationInput
): CityLandmarkMetadata {
  const locationObj =
    typeof input === "string" ? { city: input } : (input ?? {});

  const normalizedCity = normalizeLocationToken(locationObj.city);
  if (!normalizedCity) {
    return CITY_LANDMARK_REGISTRY["indian-skyline"];
  }

  const normalizedCountry = normalizeLocationToken(locationObj.country);
  if (normalizedCountry && !INDIAN_COUNTRY_ALIASES.has(normalizedCountry)) {
    return CITY_LANDMARK_REGISTRY["indian-skyline"];
  }

  const matchedRule = CITY_LANDMARK_RULES.find((rule) =>
    rule.cityAliases.has(normalizedCity)
  );
  if (!matchedRule) {
    return CITY_LANDMARK_REGISTRY["indian-skyline"];
  }

  const normalizedState = normalizeLocationToken(locationObj.state);
  if (normalizedState && !matchedRule.stateAliases.has(normalizedState)) {
    return CITY_LANDMARK_REGISTRY["indian-skyline"];
  }

  return CITY_LANDMARK_REGISTRY[matchedRule.id];
}

/**
 * Returns deterministic visual stage settings for the 7-screen onboarding haze-to-clarity progression.
 */
export function getAtmosphericStageConfig(
  stage: OnboardingAtmosphericStage | number
): AtmosphericStageConfig {
  if (typeof stage === "number") {
    const safeNumber = Number.isFinite(stage) ? Math.round(stage) : 1;
    const clampedIndex = Math.min(
      Math.max(safeNumber, 1),
      ORDERED_STAGES.length
    );
    return ATMOSPHERIC_STAGES[ORDERED_STAGES[clampedIndex - 1]];
  }
  return ATMOSPHERIC_STAGES[stage];
}
