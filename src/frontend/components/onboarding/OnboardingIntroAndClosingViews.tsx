"use client";

import { useState } from "react";
import Link from "next/link";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";
import { ONBOARDING_SCREENS } from "@/frontend/constants/onboarding-flow";
import {
  confirmReviewedFields,
  useOnboardingSession,
  useOnboardingVisualDraft,
  type OnboardingProfileFieldKey,
} from "@/frontend/services/onboarding-context.client";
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

const COMPLETION_PILLARS = [
  {
    code: "Pillar 1",
    title: "Low-Emission Routines",
    description: "Safest morning commute & walk windows grounded in outdoor telemetry.",
  },
  {
    code: "Pillar 2",
    title: "Indoor Protection",
    description: "Ventilation timing & indoor mitigation guidance aligned with your home.",
  },
  {
    code: "Pillar 3",
    title: "Sustainable Impact",
    description: "Community-conscious daily travel habits that help clear shared air.",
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

/**
 * Screen 6 — Stitch Personalization Review UI summary with explicit non-measurement clarity metaphor.
 */
export function OnboardingReviewView() {
  const session = useOnboardingSession();
  const draft = session.draft;
  const skippedSteps = session.skippedSteps;
  const [summaryConfirmed, setSummaryConfirmed] = useState(false);
  const screen = ONBOARDING_SCREENS["screen-6-review"];
  const locationLabel = draft.visualLocation?.city
    ? [draft.visualLocation.city, draft.visualLocation.state]
        .filter(Boolean)
        .join(", ")
    : session.selectedLocation
      ? "Precise GPS coordinates (active)"
      : "Indian City Fallback (configure on Step 1)";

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
  const routineConfirmedCount = routineState.editedOrConfirmed.length;

  const confirmedActiveKeys = displayedReviewFields.filter(isEditedOrConfirmed);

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

  const buildDomainStatusText = (
    skipped: boolean,
    state: ReturnType<typeof formatFieldEntries>,
    totalFields: number
  ): string => {
    if (skipped) {
      return "Skipped · Excluded from daily plan";
    }
    const count = state.editedOrConfirmed.length;
    if (count === 0) {
      return "Default example · Excluded unless edited";
    }
    const confirmedSuffix = state.hasConfirmed ? " · Review confirmed" : "";
    if (count < totalFields) {
      return `Partially edited · Only edited items active${confirmedSuffix}`;
    }
    return `Edited by you · Active in daily plan${confirmedSuffix}`;
  };

  const formatActivePrefix = (state: ReturnType<typeof formatFieldEntries>) =>
    state.anyModified ? "Edited" : "Confirmed";

  const summaryRows = [
    {
      label: "Location & Station",
      statusText: session.selectedLocation
        ? "Confirmed location · Active in daily plan"
        : "Default preview · Configure on Step 1",
      value: locationLabel,
      defaultDetails: null as string | null,
      href: "/onboarding/location",
      action: "Edit",
      ariaLabel: "Edit location settings",
    },
    {
      label: "Household & Health",
      statusText: buildDomainStatusText(
        skippedSteps.includes("household"),
        householdState,
        householdEntries.length
      ),
      value: skippedSteps.includes("household")
        ? "Skipped during setup (remains unknown for recommendations)"
        : householdConfirmedCount > 0 &&
            householdConfirmedCount < householdEntries.length
          ? `${formatActivePrefix(householdState)}: ${householdState.editedOrConfirmed.join(", ")} · Untouched defaults excluded from daily plan`
          : householdConfirmedCount === householdEntries.length
            ? `${formatActivePrefix(householdState)}: ${householdState.editedOrConfirmed.join(", ")}`
            : `${totalMembers} members (${draft.childrenCount} children, ${draft.seniorsCount} seniors, ${draft.adultsCount} adults) · Sensitivities: ${sensitivitiesText}`,
      defaultDetails:
        !skippedSteps.includes("household") &&
        householdConfirmedCount > 0 &&
        householdState.untouched.length > 0
          ? `Untouched defaults (not active): ${householdState.untouched.join(" · ")}`
          : null,
      href: "/onboarding/household",
      action: "Edit",
      ariaLabel: "Edit household settings",
    },
    {
      label: "Home Environment",
      statusText: buildDomainStatusText(
        skippedSteps.includes("home"),
        homeState,
        homeEntries.length
      ),
      value: skippedSteps.includes("home")
        ? "Skipped during setup (remains unknown for recommendations)"
        : homeConfirmedCount > 0 && homeConfirmedCount < homeEntries.length
          ? `${formatActivePrefix(homeState)}: ${homeState.editedOrConfirmed.join(", ")} · Untouched defaults excluded from daily plan`
          : homeConfirmedCount === homeEntries.length
            ? `${formatActivePrefix(homeState)}: ${homeState.editedOrConfirmed.join(", ")}`
            : `${draft.homeType} · ${draft.ventilationPreference} · ${draft.purifierStatus} · Emissions: ${emissionsText}`,
      defaultDetails:
        !skippedSteps.includes("home") &&
        homeConfirmedCount > 0 &&
        homeState.untouched.length > 0
          ? `Untouched defaults (not active): ${homeState.untouched.join(" · ")}`
          : null,
      href: "/onboarding/home",
      action: "Edit",
      ariaLabel: "Edit home settings",
    },
    {
      label: "Daily Routine",
      statusText: buildDomainStatusText(
        skippedSteps.includes("routine"),
        routineState,
        routineEntries.length
      ),
      value: skippedSteps.includes("routine")
        ? "Skipped during setup (remains unknown for recommendations)"
        : routineConfirmedCount > 0 &&
            routineConfirmedCount < routineEntries.length
          ? `${formatActivePrefix(routineState)}: ${routineState.editedOrConfirmed.join(", ")} · Untouched defaults excluded from daily plan`
          : routineConfirmedCount === routineEntries.length
            ? `${formatActivePrefix(routineState)}: ${routineState.editedOrConfirmed.join(", ")}`
            : `${draft.commuteMode} · ${draft.departureWindow} · ${draft.workModality} · ${draft.outdoorHabit}`,
      defaultDetails:
        !skippedSteps.includes("routine") &&
        routineConfirmedCount > 0 &&
        routineState.untouched.length > 0
          ? `Untouched defaults (not active): ${routineState.untouched.join(" · ")}`
          : null,
      href: "/onboarding/routine",
      action: "Edit",
      ariaLabel: "Edit routine settings",
    },
  ];

  const confirmationButtonLabel = !summaryConfirmed
    ? "Confirm displayed summary details"
    : confirmedActiveKeys.length === 0
      ? "Reviewed · 0 edited preferences active (untouched defaults excluded) ✓"
      : confirmedActiveKeys.length < displayedReviewFields.length
        ? `Confirmed: ${confirmedActiveKeys.join(", ")} · Untouched defaults remain excluded ✓`
        : "All displayed preferences confirmed ✓";

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Profile Verification"
      title="Review Your BreatheWise Setup"
      subtitle="Check your configured onboarding profile. Visual atmospheric clarity reflects your progress through setup—never measured environmental air quality."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="compact"
          eyebrow="Visual Clarity Metaphor"
          title={draft.visualLocation?.city ?? "Indian Urban Backdrop"}
          subtitle="Same landmark carried seamlessly from your selected location."
          showMetaphorNotice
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

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionEyebrow}>Three Pillars Context</span>
            <span className={styles.pillAccent}>UI Preview Ready</span>
          </div>
          <div className={styles.trustRow}>
            <span className={styles.subBadge}>Daily Routine Guidance</span>
            <span className={styles.subBadge}>Indoor Protection</span>
            <span className={styles.subBadge}>Sustainable Impact</span>
          </div>
        </div>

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
          <Link href="/onboarding/completion" className={styles.primaryLinkCta}>
            Confirm &amp; Complete Onboarding →
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}

/**
 * Screen 7 — Stitch Onboarding Completion UI view with crystal-dawn visual metaphor & ethical notice.
 */
export function OnboardingCompletionView() {
  const draft = useOnboardingVisualDraft();
  const screen = ONBOARDING_SCREENS["screen-7-completion"];

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Awareness · Action · Impact"
      title="A clearer tomorrow starts with what we do today."
      subtitle="Your BreatheWise onboarding preferences are organized alongside your selected city backdrop."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="featured"
          eyebrow="Clear Dawn Metaphor"
          title={
            draft.visualLocation?.city
              ? `${draft.visualLocation.city} Horizon`
              : "Indian Urban Horizon"
          }
          subtitle="Clearer backdrop symbolizes readiness, not improved outdoor air."
          showMetaphorNotice
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.card}>
          <h2 className={styles.sectionTitle}>
            This is what we want you to experience in real life too.
          </h2>
          <p className={styles.sectionHint}>
            BreatheWise AI helps you make informed choices for your family, your
            community, and the air we all share.
          </p>
        </div>

        <div className={styles.ethicalNotice} role="note">
          <strong>Notice:</strong> This visual transformation is a metaphor for
          awareness and proactive decisions. Real-world clean air requires
          sustained collective commitment, clean public transit, and community
          action.
        </div>

        <div className={styles.sectionHeader}>
          <span className={styles.sectionEyebrow}>Your Pillars of Action</span>
          <span className={styles.pillAccent}>Ready to Deploy</span>
        </div>

        {COMPLETION_PILLARS.map((pillar) => (
          <article key={pillar.code} className={styles.itemCard}>
            <div className={styles.itemCopy}>
              <span className={styles.sectionEyebrow}>{pillar.code}</span>
              <h2 className={styles.itemTitle}>{pillar.title}</h2>
              <p className={styles.itemMeta}>{pillar.description}</p>
            </div>
          </article>
        ))}

        <div className={styles.ctaRow}>
          <Link href="/daily-plan" className={styles.primaryLinkCta}>
            View My Daily Action Plan →
          </Link>
          <Link href="/onboarding/location" className={styles.secondaryLinkCta}>
            Inspect Live Outdoor AQI →
          </Link>
          <Link href="/onboarding/welcome" className={styles.secondaryLinkCta}>
            Restart Guided Tour
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}
