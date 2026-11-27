"use client";

import Link from "next/link";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";
import { ONBOARDING_SCREENS } from "@/frontend/constants/onboarding-flow";
import { useOnboardingVisualDraft } from "@/frontend/services/onboarding-context.client";
import { OnboardingScreenLayout } from "./OnboardingScreenLayout";
import styles from "./OnboardingViews.module.css";

const WELCOME_PILLARS = [
  {
    code: "P1",
    title: "Low-Emission Daily Routines",
    description: "Personalized timing & outdoor path optimization.",
  },
  {
    code: "P2",
    title: "Indoor Air Quality Guidance",
    description: "Window seal alerts & natural filtration guidance.",
  },
  {
    code: "P3",
    title: "Environmental Sustainability Impact",
    description: "Lower commute emissions & shared clean-air habits.",
  },
] as const;

const COMPLETION_PILLARS = [
  {
    code: "P1",
    title: "Low-Emission Routines",
    description: "Safest morning commute & walk windows grounded in outdoor telemetry.",
  },
  {
    code: "P2",
    title: "Indoor Protection",
    description: "Ventilation timing & indoor mitigation guidance aligned with your home.",
  },
  {
    code: "P3",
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
  const draft = useOnboardingVisualDraft();
  const screen = ONBOARDING_SCREENS["screen-6-review"];
  const locationLabel = draft.visualLocation?.city
    ? [draft.visualLocation.city, draft.visualLocation.state]
        .filter(Boolean)
        .join(", ")
    : "Indian City Fallback (configure on Step 1)";

  const totalMembers =
    draft.childrenCount + draft.seniorsCount + draft.adultsCount;

  const summaryRows = [
    {
      label: "Location & Station",
      value: locationLabel,
      href: "/onboarding/location",
      action: "Edit",
      ariaLabel: "Edit location settings",
    },
    {
      label: "Household & Health",
      value: `${totalMembers} members (${draft.childrenCount} children, ${draft.seniorsCount} seniors, ${draft.adultsCount} adults)`,
      href: "/onboarding/household",
      action: "Edit",
      ariaLabel: "Edit household settings",
    },
    {
      label: "Home Environment",
      value: `${draft.homeType} · ${draft.ventilationPreference} · ${draft.purifierStatus}`,
      href: "/onboarding/home",
      action: "Edit",
      ariaLabel: "Edit home settings",
    },
    {
      label: "Daily Routine",
      value: `${draft.commuteMode} · ${draft.departureWindow} · ${draft.workModality}`,
      href: "/onboarding/routine",
      action: "Edit",
      ariaLabel: "Edit routine settings",
    },
  ];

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
            <span className={styles.subBadge}>P1 · Routine</span>
            <span className={styles.subBadge}>P2 · Indoor</span>
            <span className={styles.subBadge}>P3 · Impact</span>
          </div>
        </div>

        <div className={styles.ctaRow}>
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
          <Link href="/onboarding/location" className={styles.primaryLinkCta}>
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
