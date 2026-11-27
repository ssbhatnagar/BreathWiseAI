import type { OnboardingAtmosphericStage } from "@/frontend/constants/city-landmarks";

export type StitchOnboardingScreenId =
  | "screen-1-welcome"
  | "screen-2-location"
  | "screen-3-household"
  | "screen-4-home"
  | "screen-5-routine"
  | "screen-6-review"
  | "screen-7-completion";

export interface OnboardingScreenMeta {
  id: StitchOnboardingScreenId;
  route: string;
  stage: OnboardingAtmosphericStage;
  headerTitle: string;
  stepBadge: string;
  totalSegments: 4 | 5 | 7;
  activeSegments: number;
  backRoute?: string;
  nextRoute?: string;
}

/**
 * Canonical ordered metadata matching the seven Stitch onboarding screens while keeping
 * routes decoupled from P2/P3 computation or backend persistence.
 */
export const ONBOARDING_SCREENS: Record<
  StitchOnboardingScreenId,
  OnboardingScreenMeta
> = {
  "screen-1-welcome": {
    id: "screen-1-welcome",
    route: "/onboarding/welcome",
    stage: "welcome",
    headerTitle: "BreatheWise AI",
    stepBadge: "Step 01 / 04",
    totalSegments: 4,
    activeSegments: 1,
    nextRoute: "/onboarding/location",
  },
  "screen-2-location": {
    id: "screen-2-location",
    route: "/onboarding/location",
    stage: "location",
    headerTitle: "Location & Outdoor Air Quality",
    stepBadge: "Step 1 of 5",
    totalSegments: 5,
    activeSegments: 1,
    backRoute: "/onboarding/welcome",
    nextRoute: "/onboarding/household",
  },
  "screen-3-household": {
    id: "screen-3-household",
    route: "/onboarding/household",
    stage: "household",
    headerTitle: "Household Profile",
    stepBadge: "Step 2 of 5",
    totalSegments: 5,
    activeSegments: 2,
    backRoute: "/onboarding/location",
    nextRoute: "/onboarding/home",
  },
  "screen-4-home": {
    id: "screen-4-home",
    route: "/onboarding/home",
    stage: "home",
    headerTitle: "Home & Indoor Protection",
    stepBadge: "Step 3 of 5",
    totalSegments: 5,
    activeSegments: 3,
    backRoute: "/onboarding/household",
    nextRoute: "/onboarding/routine",
  },
  "screen-5-routine": {
    id: "screen-5-routine",
    route: "/onboarding/routine",
    stage: "routine",
    headerTitle: "Lifestyle & Routine",
    stepBadge: "Step 4 of 5",
    totalSegments: 5,
    activeSegments: 4,
    backRoute: "/onboarding/home",
    nextRoute: "/onboarding/review",
  },
  "screen-6-review": {
    id: "screen-6-review",
    route: "/onboarding/review",
    stage: "review",
    headerTitle: "Review & Confirm",
    stepBadge: "Step 5 of 5",
    totalSegments: 5,
    activeSegments: 5,
    backRoute: "/onboarding/routine",
    nextRoute: "/onboarding/completion",
  },
  "screen-7-completion": {
    id: "screen-7-completion",
    route: "/onboarding/completion",
    stage: "completion",
    headerTitle: "Onboarding Complete",
    stepBadge: "7 of 7 · Complete",
    totalSegments: 7,
    activeSegments: 7,
    backRoute: "/onboarding/review",
    nextRoute: "/onboarding/location",
  },
};
