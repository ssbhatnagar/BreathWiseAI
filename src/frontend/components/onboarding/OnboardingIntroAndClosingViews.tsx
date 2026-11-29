"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";
import { ONBOARDING_SCREENS } from "@/frontend/constants/onboarding-flow";
import {
  buildConfirmedRoutineProfileInput,
  computeProfileFingerprint,
  confirmReviewedFields,
  storePillarBundle,
  useOnboardingSession,
  useOnboardingVisualDraft,
  type OnboardingProfileFieldKey,
} from "@/frontend/services/onboarding-context.client";
import { fetchCoordinatedPillarBundle } from "@/frontend/services/pillar-journey.client";
import { ROUTES } from "@/shared/constants/app";
import { OnboardingScreenLayout } from "./OnboardingScreenLayout";
import styles from "./OnboardingViews.module.css";

const WELCOME_PILLARS = [
  {
    code: "Pillar 1",
    title: "Low-Emission Daily Routines",
    description: "Personalized timing & outdoor path optimization.",
  },
  {
    code: "Pillar 2",
    title: "Indoor Air Quality Guidance",
    description: "Window seal alerts & natural filtration guidance.",
  },
  {
    code: "Pillar 3",
    title: "Environmental Sustainability Impact",
    description: "Lower commute emissions & shared clean-air habits.",
  },
] as const;

/**
 * Screen 1 — Stitch Welcome & Introduction UI view with stage-1 haze visual metaphor.
 */
export function OnboardingWelcomeView() {
  const draft = useOnboardingVisualDraft();
  const screen = ONBOARDING_SCREENS["screen-1-welcome"];

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="PromptWars 06 · Guided Onboarding"
      title="Breathe with clarity, even when the air says otherwise."
      subtitle="Actionable, personalized guidance for you and your family to safely navigate winter smog and urban air pollution."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="featured"
          eyebrow="Visual Baseline"
          title="Clarity begins with local awareness"
          subtitle="Live CPCB telemetry loads in the next step."
          showMetaphorNotice
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.sectionHeader}>
          <span className={styles.sectionEyebrow}>Our Core Protections</span>
          <span className={styles.pillAccent}>Dynamic Shield</span>
        </div>

        {WELCOME_PILLARS.map((pillar) => (
          <article key={pillar.code} className={styles.itemCard}>
            <div className={styles.itemCopy}>
              <span className={styles.sectionEyebrow}>{pillar.code}</span>
              <h2 className={styles.itemTitle}>
                {pillar.code} · {pillar.title}
              </h2>
              <p className={styles.itemMeta}>{pillar.description}</p>
            </div>
          </article>
        ))}

        <div className={styles.trustRow}>
          <span className={styles.subBadge}>CPCB Connected</span>
          <span className={styles.subBadge}>GeoNames Index</span>
          <span className={styles.subBadge}>In-Memory Draft</span>
        </div>

        <nav aria-label="Welcome navigation" className={styles.ctaRow}>
          <Link href="/onboarding/location" className={styles.primaryLinkCta}>
            Let&apos;s Get Started →
          </Link>
          <Link href="/" className={styles.secondaryLinkCta}>
            Foundation Status
          </Link>
        </nav>
      </div>
    </OnboardingScreenLayout>
  );
}

function resolveLocationSummaryLabel(
  draft: ReturnType<typeof useOnboardingSession>["draft"],
  selectedLocation: ReturnType<typeof useOnboardingSession>["selectedLocation"]
): string {
  if (draft.visualLocation?.city) {
    return [draft.visualLocation.city, draft.visualLocation.state]
      .filter(Boolean)
      .join(", ");
  }
  if (selectedLocation) {
    return "Precise GPS coordinates (active)";
  }
  return "Indian City Fallback (configure on Step 1)";
}

function formatDomainSummaryValue(params: {
  skipped: boolean;
  confirmedCount: number;
  activePrefix: string;
  editedOrConfirmed: readonly string[];
  adaptiveNotes: readonly string[];
  fallbackSummary: string;
}): string {
  if (params.skipped) {
    return "Skipped — not used for personalized guidance";
  }
  if (params.confirmedCount > 0) {
    return `${params.activePrefix}: ${[...params.editedOrConfirmed, ...params.adaptiveNotes].join(" · ")}`;
  }
  if (params.adaptiveNotes.length > 0) {
    return params.adaptiveNotes.join(" · ");
  }
  return params.fallbackSummary;
}

const PREP_HEADING_BY_STATE = {
  preparing: "Preparing tailored recommendations…",
  ready: "Your recommendations are ready",
  error: "Unable to complete preparation",
} as const;

const PREP_BADGE_BY_STATE = {
  preparing: "In Progress",
  ready: "Ready",
  error: "Needs Attention",
} as const;

const PREP_STEP3_BY_STATE = {
  preparing: "Generating Daily Routine, Home Protection & Sustainability choices…",
  ready: "Recommendations prepared across all three pillars",
  error: "Generation paused — you can retry immediately",
} as const;

/**
 * Screen 6 — Stitch Personalization Review UI summary with explicit non-measurement clarity metaphor.
 */
export function OnboardingReviewView() {
  const session = useOnboardingSession();
  const draft = session.draft;
  const skippedSteps = session.skippedSteps;
  const [summaryConfirmed, setSummaryConfirmed] = useState(false);
  const screen = ONBOARDING_SCREENS["screen-6-review"];
  const locationLabel = resolveLocationSummaryLabel(draft, session.selectedLocation);

  const totalMembers =
    draft.childrenCount + draft.seniorsCount + draft.adultsCount;

  const isEditedOrConfirmed = (field: OnboardingProfileFieldKey): boolean => {
    const prov = session.fieldProvenance[field];
    return prov === "user_modified" || prov === "user_confirmed";
  };

  const isFieldConfirmed = (field: OnboardingProfileFieldKey): boolean =>
    session.confirmedFields.includes(field) ||
    session.fieldProvenance[field] === "user_confirmed";

  const formatFieldEntries = (
    entries: ReadonlyArray<{ key: OnboardingProfileFieldKey; label: string }>
  ) => {
    const editedOrConfirmed: string[] = [];
    const untouched: string[] = [];
    let anyModified = false;
    let allActiveConfirmed = true;

    for (const entry of entries) {
      if (isEditedOrConfirmed(entry.key)) {
        editedOrConfirmed.push(entry.label);
        if (session.fieldProvenance[entry.key] === "user_modified") {
          anyModified = true;
        }
        if (!isFieldConfirmed(entry.key)) {
          allActiveConfirmed = false;
        }
      } else {
        untouched.push(entry.label);
      }
    }

    return {
      editedOrConfirmed,
      untouched,
      anyModified,
      hasConfirmed: editedOrConfirmed.length > 0 && allActiveConfirmed,
    };
  };

  const optionalConfirmedFields = (
    step: Exclude<"household" | "home" | "routine", never>,
    keys: readonly OnboardingProfileFieldKey[]
  ): OnboardingProfileFieldKey[] =>
    skippedSteps.includes(step) ? [] : keys.filter(isEditedOrConfirmed);

  const displayedReviewFields: OnboardingProfileFieldKey[] = [
    ...(skippedSteps.includes("household")
      ? ([] as OnboardingProfileFieldKey[])
      : ([
          "childrenCount",
          "seniorsCount",
          "adultsCount",
          ...(isEditedOrConfirmed("sensitivities")
            ? (["sensitivities"] as const)
            : ([] as const)),
          ...optionalConfirmedFields("household", [
            "householdScheduleFocus",
            "hasPetsOrAllergens",
            "members",
          ]),
        ] as const)),
    ...(skippedSteps.includes("home")
      ? ([] as OnboardingProfileFieldKey[])
      : ([
          "homeType",
          "ventilationPreference",
          "purifierStatus",
          ...(isEditedOrConfirmed("hasAirPurifier")
            ? (["hasAirPurifier"] as const)
            : ([] as const)),
          ...(isEditedOrConfirmed("indoorEmissions")
            ? (["indoorEmissions"] as const)
            : ([] as const)),
          ...optionalConfirmedFields("home", [
            "roomsCount",
            "hasBalconyOrTerrace",
            "crossVentilationSupport",
            "kitchenExhaustStatus",
            "purifierUsageHabit",
            "indoorPlantsPresent",
            "cleaningHabit",
            "ventilationTimingHabit",
            "homeCustomNotes",
          ]),
        ] as const)),
    ...(skippedSteps.includes("routine")
      ? ([] as OnboardingProfileFieldKey[])
      : ([
          "commuteMode",
          "departureWindow",
          "workModality",
          ...(isEditedOrConfirmed("outdoorHabit")
            ? (["outdoorHabit"] as const)
            : ([] as const)),
          ...optionalConfirmedFields("routine", [
            "routineCustomNotes",
            "willingAlternatives",
            "currentSustainableHabits",
            "wasteAndRecyclingHabit",
            "energyUsageHabit",
            "shoppingPreference",
            "communityResources",
            "practicalConstraints",
            "sustainabilityGoals",
            "sustainabilityCustomNotes",
          ]),
        ] as const)),
  ];

  const sensitivitiesText =
    draft.sensitivities.length > 0
      ? draft.sensitivities.join(", ")
      : "None selected";

  const householdEntries: ReadonlyArray<{
    key: OnboardingProfileFieldKey;
    label: string;
  }> = [
    { key: "childrenCount", label: `${draft.childrenCount} children` },
    { key: "seniorsCount", label: `${draft.seniorsCount} seniors` },
    { key: "adultsCount", label: `${draft.adultsCount} adults` },
    { key: "sensitivities", label: `Sensitivities: ${sensitivitiesText}` },
  ];
  const householdState = formatFieldEntries(householdEntries);
  const householdConfirmedCount = householdState.editedOrConfirmed.length;
  const adaptiveHouseholdNotes: string[] = [];
  if (
    !skippedSteps.includes("household") &&
    isEditedOrConfirmed("members") &&
    draft.householdMembers.length > 0
  ) {
    const memberSummaries = draft.householdMembers.map((member) => {
      const sensText =
        member.sensitivities.length > 0 &&
        !member.sensitivities.includes("Prefer not to say")
          ? `: ${member.sensitivities.join(", ")}`
          : "";
      return `${member.name} (${member.ageGroup}${sensText})`;
    });
    adaptiveHouseholdNotes.push(`Members: ${memberSummaries.join("; ")}`);
  }
  if (
    !skippedSteps.includes("household") &&
    isEditedOrConfirmed("householdScheduleFocus") &&
    draft.householdScheduleFocus.length > 0
  ) {
    adaptiveHouseholdNotes.push(
      `Focus: ${draft.householdScheduleFocus.join(", ")}`
    );
  }
  if (
    !skippedSteps.includes("household") &&
    isEditedOrConfirmed("hasPetsOrAllergens") &&
    draft.hasPetsOrAllergens !== null
  ) {
    adaptiveHouseholdNotes.push(
      draft.hasPetsOrAllergens ? "Pets / indoor allergens present" : "No pets / major allergens"
    );
  }

  const routineEntries: ReadonlyArray<{
    key: OnboardingProfileFieldKey;
    label: string;
  }> = [
    { key: "commuteMode", label: draft.commuteMode },
    { key: "departureWindow", label: draft.departureWindow },
    { key: "workModality", label: draft.workModality },
    { key: "outdoorHabit", label: draft.outdoorHabit },
  ];
  const routineState = formatFieldEntries(routineEntries);
  const adaptiveRoutineNotes: string[] = [];
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("lifestyleCategory") &&
    draft.lifestyleCategory
  ) {
    adaptiveRoutineNotes.push(`Lifestyle: ${draft.lifestyleCategory}`);
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("primaryMobilityMode") &&
    draft.primaryMobilityMode
  ) {
    adaptiveRoutineNotes.push(`Mobility: ${draft.primaryMobilityMode}`);
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("outdoorActivities") &&
    draft.outdoorActivities.length > 0
  ) {
    adaptiveRoutineNotes.push(
      `Outdoor Activities: ${draft.outdoorActivities.join(", ")}`
    );
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("regularDestination") &&
    draft.regularDestination
  ) {
    adaptiveRoutineNotes.push(
      draft.regularDestination.status === "skipped"
        ? "Destination: Skipped"
        : `Destination: ${draft.regularDestination.label ?? draft.regularDestination.city ?? "Confirmed"}`
    );
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("routineCustomNotes") &&
    draft.routineCustomNotes.trim().length > 0
  ) {
    adaptiveRoutineNotes.push(`Routine note: "${draft.routineCustomNotes.trim()}"`);
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("willingAlternatives") &&
    draft.willingAlternatives.length > 0
  ) {
    adaptiveRoutineNotes.push(
      `Open to trying: ${draft.willingAlternatives.join(", ")}`
    );
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("practicalConstraints") &&
    draft.practicalConstraints.length > 0
  ) {
    adaptiveRoutineNotes.push(
      `Constraints: ${draft.practicalConstraints.join(", ")}`
    );
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("sustainabilityGoals") &&
    draft.sustainabilityGoals.length > 0
  ) {
    adaptiveRoutineNotes.push(`Goals: ${draft.sustainabilityGoals.join(", ")}`);
  }
  if (
    !skippedSteps.includes("routine") &&
    isEditedOrConfirmed("sustainabilityCustomNotes") &&
    draft.sustainabilityCustomNotes.trim().length > 0
  ) {
    adaptiveRoutineNotes.push(
      `Sustainability note: "${draft.sustainabilityCustomNotes.trim()}"`
    );
  }
  const routineConfirmedCount = routineState.editedOrConfirmed.length;

  const emissionsText =
    draft.indoorEmissions.length > 0
      ? draft.indoorEmissions.join(", ")
      : "None selected";

  const homeEntries: ReadonlyArray<{
    key: OnboardingProfileFieldKey;
    label: string;
  }> = [
    { key: "homeType", label: draft.homeType },
    { key: "ventilationPreference", label: draft.ventilationPreference },
    { key: "purifierStatus", label: `Purifier: ${draft.purifierStatus}` },
    { key: "indoorEmissions", label: `Emissions: ${emissionsText}` },
  ];
  const homeState = formatFieldEntries(homeEntries);
  const homeConfirmedCount = homeState.editedOrConfirmed.length;
  const adaptiveHomeNotes: string[] = [];
  if (
    !skippedSteps.includes("home") &&
    isEditedOrConfirmed("roomsCount") &&
    draft.roomsCount !== null
  ) {
    adaptiveHomeNotes.push(`${draft.roomsCount} rooms`);
  }
  if (
    !skippedSteps.includes("home") &&
    isEditedOrConfirmed("kitchenExhaustStatus") &&
    draft.kitchenExhaustStatus
  ) {
    adaptiveHomeNotes.push(`Kitchen exhaust: ${draft.kitchenExhaustStatus}`);
  }
  if (
    !skippedSteps.includes("home") &&
    isEditedOrConfirmed("cleaningHabit") &&
    draft.cleaningHabit
  ) {
    adaptiveHomeNotes.push(`Cleaning: ${draft.cleaningHabit}`);
  }
  if (
    !skippedSteps.includes("home") &&
    isEditedOrConfirmed("homeCustomNotes") &&
    draft.homeCustomNotes.trim().length > 0
  ) {
    adaptiveHomeNotes.push(`Home note: "${draft.homeCustomNotes.trim()}"`);
  }

  const buildDomainStatusText = (
    skipped: boolean,
    state: ReturnType<typeof formatFieldEntries>,
    totalFields: number,
    hasExtraNotes: boolean = false
  ): string => {
    if (skipped) {
      return "Skipped for now";
    }
    const count = state.editedOrConfirmed.length;
    if (count === 0 && !hasExtraNotes) {
      return "Optional details not customized yet";
    }
    if (count < totalFields && !hasExtraNotes) {
      return "Partially customized · Included in recommendations";
    }
    return "Confirmed · Included in recommendations";
  };

  const formatActivePrefix = (state: ReturnType<typeof formatFieldEntries>) =>
    state.anyModified ? "Updated" : "Confirmed";

  const summaryRows = [
    {
      label: "Location & Outdoor Air",
      statusText: session.selectedLocation
        ? "Confirmed location · CPCB telemetry connected"
        : "Not set yet — select your city or GPS on Step 1",
      value: locationLabel,
      defaultDetails: session.latestAirQuality?.aqi !== null && session.latestAirQuality?.aqi !== undefined
        ? `Observed AQI: ${session.latestAirQuality.aqi} (${session.latestAirQuality.aqiCategory ?? session.latestAirQuality.freshness})`
        : null,
      href: "/onboarding/location",
      action: "Edit",
      ariaLabel: "Edit location settings",
    },
    {
      label: "Individual Household",
      statusText: buildDomainStatusText(
        skippedSteps.includes("household"),
        householdState,
        householdEntries.length,
        adaptiveHouseholdNotes.length > 0
      ),
      value: formatDomainSummaryValue({
        skipped: skippedSteps.includes("household"),
        confirmedCount: householdConfirmedCount,
        activePrefix: formatActivePrefix(householdState),
        editedOrConfirmed: householdState.editedOrConfirmed,
        adaptiveNotes: adaptiveHouseholdNotes,
        fallbackSummary: `${totalMembers} members (${draft.childrenCount} children, ${draft.seniorsCount} seniors, ${draft.adultsCount} adults) · Sensitivities: ${sensitivitiesText}`,
      }),
      defaultDetails: null as string | null,
      href: "/onboarding/household",
      action: "Edit",
      ariaLabel: "Edit household settings",
    },
    {
      label: "Home & Indoor Environment",
      statusText: buildDomainStatusText(
        skippedSteps.includes("home"),
        homeState,
        homeEntries.length,
        adaptiveHomeNotes.length > 0
      ),
      value: formatDomainSummaryValue({
        skipped: skippedSteps.includes("home"),
        confirmedCount: homeConfirmedCount,
        activePrefix: formatActivePrefix(homeState),
        editedOrConfirmed: homeState.editedOrConfirmed,
        adaptiveNotes: adaptiveHomeNotes,
        fallbackSummary: `${draft.homeType} · ${draft.ventilationPreference} · ${draft.purifierStatus} · Sources: ${emissionsText}`,
      }),
      defaultDetails: null as string | null,
      href: "/onboarding/home",
      action: "Edit",
      ariaLabel: "Edit home settings",
    },
    {
      label: "Daily Routine & Sustainability",
      statusText: buildDomainStatusText(
        skippedSteps.includes("routine"),
        routineState,
        routineEntries.length,
        adaptiveRoutineNotes.length > 0
      ),
      value: formatDomainSummaryValue({
        skipped: skippedSteps.includes("routine"),
        confirmedCount: routineConfirmedCount,
        activePrefix: formatActivePrefix(routineState),
        editedOrConfirmed: routineState.editedOrConfirmed,
        adaptiveNotes: adaptiveRoutineNotes,
        fallbackSummary: `${draft.commuteMode} · ${draft.departureWindow} · ${draft.workModality} · ${draft.outdoorHabit}`,
      }),
      defaultDetails: null as string | null,
      href: "/onboarding/routine",
      action: "Edit",
      ariaLabel: "Edit routine settings",
    },
  ];

  const confirmationButtonLabel = !summaryConfirmed
    ? "Mark Profile as Reviewed"
    : "Profile Reviewed ✓";

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Screen 5 · Profile Review"
      title="Review Your Supplied Information"
      subtitle="Verify your location, household members, home details, daily routine, and custom notes before we prepare recommendations."
      footerNote="BreatheWise AI · Review your answers before recommendation preparation."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="compact"
          eyebrow="Profile Summary"
          title={draft.visualLocation?.city ?? "Active Profile"}
          subtitle="Everything below grounds your personalized recommendations."
        />
      }
    >
      <div className={styles.stack}>
        {summaryRows.map((row) => (
          <div key={row.label} className={styles.itemCard}>
            <div className={styles.itemCopy}>
              <span className={styles.sectionEyebrow}>{row.label}</span>
              <span className={styles.itemTitle}>{row.value}</span>
              {row.defaultDetails ? (
                <span className={styles.itemMeta}>{row.defaultDetails}</span>
              ) : null}
              <span className={styles.itemMeta}>{row.statusText}</span>
            </div>
            <Link
              href={row.href}
              aria-label={row.ariaLabel}
              className={styles.editLink}
            >
              {row.action}
            </Link>
          </div>
        ))}

        <div className={styles.ctaRow}>
          <button
            type="button"
            className={styles.secondaryLinkCta}
            onClick={() => {
              confirmReviewedFields(displayedReviewFields);
              setSummaryConfirmed(true);
            }}
          >
            {confirmationButtonLabel}
          </button>
          <Link
            href="/onboarding/completion"
            className={styles.primaryLinkCta}
            onClick={() => confirmReviewedFields(displayedReviewFields)}
          >
            Prepare My Recommendations →
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}

/**
 * Screen 6 — Polished Recommendation Preparation executing the single Stage 1 coordinated Gemini request.
 */
export function OnboardingCompletionView() {
  const router = useRouter();
  const session = useOnboardingSession();
  const draft = session.draft;
  const screen = ONBOARDING_SCREENS["screen-7-completion"];

  const currentFingerprint = computeProfileFingerprint(session);
  const alreadyPrepared =
    Boolean(session.pillarBundle) &&
    session.pillarBundleSignature === currentFingerprint;

  const [prepState, setPrepState] = useState<"preparing" | "ready" | "error">(
    alreadyPrepared ? "ready" : "preparing"
  );
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const runPreparation = useCallback(
    async (signal?: AbortSignal) => {
      const callId = ++requestIdRef.current;
      setPrepState("preparing");
      setErrorReason(null);

      const profile = buildConfirmedRoutineProfileInput(session);
      const outcome = await fetchCoordinatedPillarBundle(
        {
          location: session.selectedLocation,
          profile,
          droppedKeys: session.droppedRecommendationKeys,
          regenerateTarget: "all",
        },
        signal
      );

      if (signal?.aborted || callId !== requestIdRef.current) {
        return;
      }

      if (!outcome.ok) {
        setPrepState("error");
        setErrorReason(outcome.reason);
        return;
      }

      storePillarBundle(outcome.data, currentFingerprint, "all");
      setPrepState("ready");
    },
    [currentFingerprint, session]
  );

  useEffect(() => {
    if (alreadyPrepared) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void runPreparation(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // Trigger once per distinct fingerprint mount without looping on intermediate session updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alreadyPrepared, currentFingerprint]);

  const effectivePrepState = alreadyPrepared ? "ready" : prepState;

  useEffect(() => {
    if (effectivePrepState !== "ready" || alreadyPrepared) {
      return;
    }
    const timer = setTimeout(() => {
      router.push(ROUTES.RECOMMENDATIONS_P1);
    }, 500);
    return () => clearTimeout(timer);
  }, [alreadyPrepared, effectivePrepState, router]);

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Preparing Recommendations"
      title="Crafting your personalized action plan"
      subtitle="We are analyzing your household profile, home environment, daily schedule, sustainability preferences, and outdoor air quality."
      footerNote="BreatheWise AI · Preparing personalized recommendations across all three pillars."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="featured"
          eyebrow="Personalized Analysis"
          title={
            draft.visualLocation?.city
              ? `${draft.visualLocation.city} Environmental Profile`
              : "Personal Environmental Profile"
          }
          subtitle="Connecting verified outdoor air quality with your answers."
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              {PREP_HEADING_BY_STATE[effectivePrepState]}
            </h2>
            <span className={styles.pillAccent}>
              {PREP_BADGE_BY_STATE[effectivePrepState]}
            </span>
          </div>

          <div className={styles.prepProgressList} aria-live="polite">
            <div className={`${styles.prepStepRow} ${styles.prepStepDone}`}>
              <span className={`${styles.prepDot} ${styles.prepDotActive}`} />
              <span>Included individual household, home, routine &amp; sustainability answers</span>
            </div>
            <div className={`${styles.prepStepRow} ${styles.prepStepDone}`}>
              <span className={`${styles.prepDot} ${styles.prepDotActive}`} />
              <span>Grounded against verified outdoor CPCB air-quality readings</span>
            </div>
            <div
              className={`${styles.prepStepRow} ${
                effectivePrepState === "ready" ? styles.prepStepDone : ""
              }`}
            >
              <span
                className={`${styles.prepDot} ${
                  effectivePrepState === "ready" ? styles.prepDotActive : ""
                }`}
              />
              <span>{PREP_STEP3_BY_STATE[effectivePrepState]}</span>
            </div>
          </div>

          {errorReason ? (
            <div className={styles.errorNotice} role="alert">
              {errorReason}
            </div>
          ) : null}
        </div>

        <div className={styles.ctaRow}>
          {effectivePrepState === "error" ? (
            <button
              type="button"
              className={styles.primaryLinkCta}
              onClick={() => void runPreparation()}
            >
              Retry Recommendation Preparation
            </button>
          ) : null}

          {prepState === "ready" ? (
            <Link
              href={ROUTES.RECOMMENDATIONS_P1}
              className={styles.primaryLinkCta}
            >
              Start with Daily Routine (P1) →
            </Link>
          ) : null}

          <Link href="/onboarding/review" className={styles.secondaryLinkCta}>
            ← Back to Review
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}
