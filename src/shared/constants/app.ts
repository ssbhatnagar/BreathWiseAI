export const APP_NAME = "BreatheWise AI";

export const APP_DESCRIPTION =
  "Personalized urban air-quality intelligence and guidance for families and communities.";

export const CHALLENGE_TAG = "Hack2Skill PromptWars 06";

export const FOUNDATION_VERSION = "0.1.0";

export const ROUTES = {
  HOME: "/",
  HEALTH_API: "/api/health",
  LOCATION_REVERSE_GEOCODE_API: "/api/location/reverse-geocode",
  LOCATION_AUTOSUGGEST_API: "/api/location/autosuggest",
  LOCATION_MANUAL_GEOCODE_API: "/api/location/manual-geocode",
  AIR_QUALITY_OUTDOOR_API: "/api/air-quality/outdoor",
  DAILY_ROUTINE_API: "/api/recommendations/daily-routine",
  GENERATE_PILLAR_BUNDLE_API: "/api/recommendations/generate",
  FINAL_PLAN_API: "/api/recommendations/final-plan",
  ONBOARDING_LOCATION: "/onboarding/location",
  ONBOARDING_HOUSEHOLD: "/onboarding/household",
  ONBOARDING_HOME: "/onboarding/home",
  ONBOARDING_ROUTINE: "/onboarding/routine",
  ONBOARDING_COMPLETION: "/onboarding/completion",
  RECOMMENDATIONS: "/recommendations",
  RECOMMENDATIONS_P1: "/recommendations/p1",
  RECOMMENDATIONS_P2: "/recommendations/p2",
  RECOMMENDATIONS_P3: "/recommendations/p3",
  DAILY_PLAN: "/daily-plan",
} as const;

export const HTTP_STATUS = {
  OK: 200,
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  INTERNAL_SERVER_ERROR: 500,
} as const;
