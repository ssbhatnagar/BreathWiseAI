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

        <div className={styles.ctaRow}>
          <Link href="/onboarding/location" className={styles.primaryLinkCta}>
            Let&apos;s Get Started →
          </Link>
          <Link href="/" className={styles.secondaryLinkCta}>
            Foundation Status
          </Link>
        </div>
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

  const editedHouseholdLabels: string[] = [];
  if (isEditedOrConfirmed("childrenCount")) {
    editedHouseholdLabels.push(`${draft.childrenCount} children`);
  }
  if (isEditedOrConfirmed("seniorsCount")) {
    editedHouseholdLabels.push(`${draft.seniorsCount} seniors`);
  }
  if (isEditedOrConfirmed("adultsCount")) {
    editedHouseholdLabels.push(`${draft.adultsCount} adults`);
  }
  if (isEditedOrConfirmed("sensitivities")) {
    editedHouseholdLabels.push(
      `Sensitivities: ${
        draft.sensitivities.length > 0
          ? draft.sensitivities.join(", ")
          : "None selected"
      }`
    );
  }

  const householdDisplayedKeys: OnboardingProfileFieldKey[] = [
    "childrenCount",
    "seniorsCount",
    "adultsCount",
    "sensitivities",
  ];
  const householdConfirmedCount = householdDisplayedKeys.filter(isEditedOrConfirmed).length;

  const editedRoutineLabels: string[] = [];
  if (isEditedOrConfirmed("commuteMode")) {
    editedRoutineLabels.push(draft.commuteMode);
  }
  if (isEditedOrConfirmed("departureWindow")) {
    editedRoutineLabels.push(draft.departureWindow);
  }
  if (isEditedOrConfirmed("workModality")) {
    editedRoutineLabels.push(draft.workModality);
  }
  if (isEditedOrConfirmed("outdoorHabit")) {
    editedRoutineLabels.push(draft.outdoorHabit);
  }

  const routineDisplayedKeys: OnboardingProfileFieldKey[] = [
    "commuteMode",
    "departureWindow",
    "workModality",
    "outdoorHabit",
  ];
  const routineConfirmedCount = routineDisplayedKeys.filter(isEditedOrConfirmed).length;

  const confirmedActiveKeys = displayedReviewFields.filter(isEditedOrConfirmed);

  const homeDisplayedKeys: OnboardingProfileFieldKey[] = [
    "homeType",
    "ventilationPreference",
    "purifierStatus",
    "indoorEmissions",
  ];
  const editedHomeLabels: string[] = [];
  if (isEditedOrConfirmed("homeType")) {
    editedHomeLabels.push(draft.homeType);
  }
  if (isEditedOrConfirmed("ventilationPreference")) {
    editedHomeLabels.push(draft.ventilationPreference);
  }
  if (isEditedOrConfirmed("purifierStatus")) {
    editedHomeLabels.push(`Purifier: ${draft.purifierStatus}`);
  }
  if (isEditedOrConfirmed("indoorEmissions")) {
    editedHomeLabels.push(
      `Emissions: ${
        draft.indoorEmissions.length > 0
          ? draft.indoorEmissions.join(", ")
          : "None selected"
      }`
    );
  }
  const homeConfirmedCount = homeDisplayedKeys.filter(isEditedOrConfirmed).length;

  const summaryRows = [
    {
      label: "Location & Station",
      statusText: session.selectedLocation
        ? "Confirmed location · Active in daily plan"
        : "Default preview · Configure on Step 1",
      value: locationLabel,
      href: "/onboarding/location",
      action: "Edit",
      ariaLabel: "Edit location settings",
    },
    {
      label: "Household & Health",
      statusText: skippedSteps.includes("household")
        ? "Skipped · Excluded from daily plan"
        : householdConfirmedCount === 0
          ? "Default example · Excluded unless edited"
          : householdConfirmedCount < householdDisplayedKeys.length
            ? "Partially edited · Only edited items active"
            : "Edited by you · Active in daily plan",
      value: skippedSteps.includes("household")
        ? "Skipped during setup (remains unknown for recommendations)"
        : householdConfirmedCount > 0 &&
            householdConfirmedCount < householdDisplayedKeys.length
          ? `Edited: ${editedHouseholdLabels.join(", ")} · Untouched defaults excluded from daily plan`
          : householdConfirmedCount === householdDisplayedKeys.length
            ? `Edited: ${editedHouseholdLabels.join(", ")}`
            : `${totalMembers} members (${draft.childrenCount} children, ${draft.seniorsCount} seniors, ${draft.adultsCount} adults)`,
      href: "/onboarding/household",
      action: "Edit",
      ariaLabel: "Edit household settings",
    },
    {
      label: "Home Environment",
      statusText: skippedSteps.includes("home")
        ? "Skipped · Reserved for upcoming indoor guidance"
        : homeConfirmedCount === 0
          ? "Default example · Saved for upcoming indoor guidance (not used in today's plan)"
          : homeConfirmedCount < homeDisplayedKeys.length
            ? "Partially edited · Saved for upcoming indoor guidance (not used in today's plan)"
            : "Edited by you · Saved for upcoming indoor guidance (not used in today's plan)",
      value: skippedSteps.includes("home")
        ? "Skipped during setup (remains unknown for recommendations)"
        : homeConfirmedCount > 0 && homeConfirmedCount < homeDisplayedKeys.length
          ? `Edited: ${editedHomeLabels.join(", ")} · Not used in today's daily plan`
          : homeConfirmedCount === homeDisplayedKeys.length
            ? `Edited: ${editedHomeLabels.join(", ")}`
            : `${draft.homeType} · ${draft.ventilationPreference} · ${draft.purifierStatus}`,
      href: "/onboarding/home",
      action: "Edit",
      ariaLabel: "Edit home settings",
    },
    {
      label: "Daily Routine",
      statusText: skippedSteps.includes("routine")
        ? "Skipped · Excluded from daily plan"
        : routineConfirmedCount === 0
          ? "Default example · Excluded unless edited"
          : routineConfirmedCount < routineDisplayedKeys.length
            ? "Partially edited · Only edited items active"
            : "Edited by you · Active in daily plan",
      value: skippedSteps.includes("routine")
        ? "Skipped during setup (remains unknown for recommendations)"
        : routineConfirmedCount > 0 &&
            routineConfirmedCount < routineDisplayedKeys.length
          ? `Edited: ${editedRoutineLabels.join(", ")} · Untouched defaults excluded from daily plan`
          : routineConfirmedCount === routineDisplayedKeys.length
            ? `Edited: ${editedRoutineLabels.join(", ")}`
            : `${draft.commuteMode} · ${draft.departureWindow} · ${draft.workModality}`,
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
