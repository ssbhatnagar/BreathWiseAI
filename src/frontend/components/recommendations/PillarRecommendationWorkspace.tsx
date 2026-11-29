"use client";

import { useState } from "react";
import Link from "next/link";
import {
  buildConfirmedRoutineProfileInput,
  computeProfileFingerprint,
  dropPillarRecommendation,
  storePillarBundle,
  toggleRecommendationSelection,
  useOnboardingSession,
} from "@/frontend/services/onboarding-context.client";
import { fetchCoordinatedPillarBundle } from "@/frontend/services/pillar-journey.client";
import { ROUTES } from "@/shared/constants/app";
import type { PillarKey, PillarRecommendationItem } from "@/shared/types/routine";
import styles from "./RecommendationThemes.module.css";

export interface PillarRecommendationWorkspaceProps {
  pillar: PillarKey;
}

interface PillarThemeConfig {
  themeId: "p1" | "p2" | "p3";
  stepLabel: string;
  heroImage: string;
  heroAlt: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  integrityNotice: string;
  backHref: string;
  backLabel: string;
  nextHref: string;
  nextLabel: string;
}

const PILLAR_CONFIG: Record<PillarKey, PillarThemeConfig> = {
  p1: {
    themeId: "p1",
    stepLabel: "Daily Routine & Mobility",
    heroImage: "/assets/themes/p1-urban-green.jpg",
    heroAlt: "Sunlit tree-lined Indian city avenue with clean pedestrian and cycling lanes",
    eyebrow: "Urban Green · Daily Routine & Mobility",
    title: "Smarter Timing & Low-Exposure Travel",
    subtitle:
      "Select the daily commute and outdoor schedule recommendations you want to carry into your final plan.",
    integrityNotice:
      "Grounded in verified CPCB outdoor readings and your routine inputs. Route-level AQI, live traffic, and travel durations are never fabricated.",
    backHref: "/onboarding/review",
    backLabel: "← Edit Profile",
    nextHref: ROUTES.RECOMMENDATIONS_P2,
    nextLabel: "Continue to Home Protection →",
  },
  p2: {
    themeId: "p2",
    stepLabel: "Home & Indoor Protection",
    heroImage: "/assets/themes/p2-home-comfort.jpg",
    heroAlt: "Bright sunlit living room with fresh balcony plants and natural daylight curtains",
    eyebrow: "Home & Comfort · Indoor Air Care",
    title: "Practical Protection Inside Your Home",
    subtitle:
      "Tailored around your rooms, ventilation openings, cooking exhaust, cleaning habits, indoor sources, and household members.",
    integrityNotice:
      "Indoor guidance uses outdoor telemetry plus your home profile — BreatheWise never claims measured indoor AQI without indoor sensors or offers medical diagnoses.",
    backHref: ROUTES.RECOMMENDATIONS_P1,
    backLabel: "← Daily Routine",
    nextHref: ROUTES.RECOMMENDATIONS_P3,
    nextLabel: "Continue to Sustainability →",
  },
  p3: {
    themeId: "p3",
    stepLabel: "Nature & Sustainability",
    heroImage: "/assets/themes/p3-nature-sustainability.jpg",
    heroAlt: "Lush urban green community park and sustainable walkable neighborhood",
    eyebrow: "Nature & Sustainability · Lower-Emission Habits",
    title: "Practical, Achievable Sustainability Steps",
    subtitle:
      "Honest recommendations shaped by your lifestyle, travel options, practical constraints, and sustainability goals.",
    integrityNotice:
      "Operational emissions reductions remain transparently separate from personal outdoor pollutant exposure guidance.",
    backHref: ROUTES.RECOMMENDATIONS_P2,
    backLabel: "← Home Protection",
    nextHref: ROUTES.DAILY_PLAN,
    nextLabel: "Review Selections & Final Plan →",
  },
};

function formatCategoryLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getPriorityClass(priority: PillarRecommendationItem["priority"]): string {
  if (priority === "high") return styles.priorityHigh;
  if (priority === "optional") return styles.priorityOptional;
  return styles.priorityRecommended;
}

export function PillarRecommendationWorkspace({
  pillar,
}: PillarRecommendationWorkspaceProps) {
  const session = useOnboardingSession();
  const config = PILLAR_CONFIG[pillar];
  const [showAdditional, setShowAdditional] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const bundle = session.pillarBundle;
  const itemsByPillar: Record<PillarKey, PillarRecommendationItem[]> = bundle
    ? {
        p1: bundle.p1Recommendations,
        p2: bundle.p2Recommendations,
        p3: bundle.p3Recommendations,
      }
    : { p1: [], p2: [], p3: [] };
  const items = itemsByPillar[pillar];

  const selectedIds = new Set(session.selectedPillarIds[pillar]);
  const primaryItems = items.filter((item) => item.tier === "primary");
  const additionalItems = items.filter((item) => item.tier === "additional");

  async function handleRegenerate() {
    setRegenerating(true);
    setRegenError(null);
    const profile = buildConfirmedRoutineProfileInput(session);
    const signature = computeProfileFingerprint(session);

    const outcome = await fetchCoordinatedPillarBundle({
      location: session.selectedLocation,
      profile,
      droppedKeys: session.droppedRecommendationKeys,
      regenerateTarget: pillar,
    });

    setRegenerating(false);
    if (!outcome.ok) {
      setRegenError(outcome.reason);
      return;
    }

    storePillarBundle(outcome.data, signature, pillar);
  }

  const priorityLabels: Record<PillarRecommendationItem["priority"], string> = {
    high: "Priority",
    recommended: "Recommended",
    optional: "Optional",
  };

  function resolvePillarAqiText(): string {
    if (bundle?.airQualityState === "FRESH" && bundle.airQuality?.aqi !== null) {
      return `Observed AQI ${bundle.airQuality?.aqi} (${bundle.severityTier.replace("_", " ")})`;
    }
    if (bundle?.airQualityState === "STALE" && bundle.airQuality?.aqi !== null) {
      return `Recent AQI ${bundle.airQuality?.aqi} (Stale reading)`;
    }
    return "Outdoor AQI telemetry limited or not set";
  }

  function renderHybridCard(item: PillarRecommendationItem) {
    const isSelected = selectedIds.has(item.id);
    const sourceBadge =
      item.sourceMode === "gemini" ? "AI-Tailored" : "Rule-Based";

    return (
      <article
        key={item.id}
        className={`${styles.hybridCard} ${
          isSelected ? styles.hybridCardSelected : ""
        }`}
      >
        <div className={styles.cardBody}>
          <div className={styles.tagRow}>
            <span
              className={`${styles.priorityTag} ${getPriorityClass(
                item.priority
              )}`}
            >
              {priorityLabels[item.priority]}
            </span>
            <span className={styles.categoryTag}>
              {formatCategoryLabel(item.category)}
            </span>
            <span className={styles.categoryTag}>{sourceBadge}</span>
          </div>

          <h3 className={styles.cardTitle}>{item.title}</h3>
          <p className={styles.cardDescription}>{item.recommendation}</p>

          <div className={styles.matchBox}>
            <strong>Why this matches your inputs:</strong> {item.whyItMatches}
          </div>

          <p className={styles.nextStepLine}>Next step: {item.nextStep}</p>

          {item.cautionOrLimit ? (
            <p className={styles.limitNote}>{item.cautionOrLimit}</p>
          ) : null}
        </div>

        <div className={styles.cardFooter}>
          <button
            type="button"
            aria-pressed={isSelected}
            className={`${styles.selectToggle} ${
              isSelected ? styles.selectToggleActive : ""
            }`}
            onClick={() => toggleRecommendationSelection(pillar, item.id)}
          >
            {isSelected ? "Selected ✓" : "Select Action"}
          </button>

          <button
            type="button"
            className={styles.dropBtn}
            onClick={() => dropPillarRecommendation(pillar, item)}
          >
            Drop
          </button>
        </div>
      </article>
    );
  }

  const cityLabel =
    bundle?.locationContext.city ??
    session.draft.visualLocation?.city ??
    "Active City";

  const aqiText = resolvePillarAqiText();

  return (
    <div className={styles.themeRoot} data-pillar-theme={config.themeId}>
      <div className={styles.container}>
        <header className={styles.topNavBar}>
          <div className={styles.brandGroup}>
            <span className={styles.brandBadge} aria-hidden="true">
              BW
            </span>
            <Link href="/" className={styles.brandName}>
              BreatheWise AI
            </Link>
          </div>

          <nav aria-label="Recommendation pillar progress" className={styles.stepperTrack}>
            <Link
              href={ROUTES.RECOMMENDATIONS_P1}
              className={`${styles.stepPill} ${
                pillar === "p1" ? styles.stepPillActive : ""
              }`}
            >
              1. Daily Routine
            </Link>
            <Link
              href={ROUTES.RECOMMENDATIONS_P2}
              className={`${styles.stepPill} ${
                pillar === "p2" ? styles.stepPillActive : ""
              }`}
            >
              2. Home Protection
            </Link>
            <Link
              href={ROUTES.RECOMMENDATIONS_P3}
              className={`${styles.stepPill} ${
                pillar === "p3" ? styles.stepPillActive : ""
              }`}
            >
              3. Sustainability
            </Link>
            <Link href={ROUTES.DAILY_PLAN} className={styles.stepPill}>
              4. Final Plan
            </Link>
          </nav>
        </header>

        <section
          aria-label={config.stepLabel}
          className={styles.heroBanner}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={config.heroImage}
            alt={config.heroAlt}
            className={styles.heroImage}
          />
          <div className={styles.heroOverlay} aria-hidden="true" />
          <div className={styles.heroContent}>
            <div className={styles.heroMetaRow}>
              <span className={styles.heroChip}>{config.eyebrow}</span>
              <span className={`${styles.heroChip} ${styles.heroChipSecondary}`}>
                {cityLabel} · {aqiText}
              </span>
            </div>
            <h1 className={styles.heroTitle}>{config.title}</h1>
            <p className={styles.heroSubtitle}>{config.subtitle}</p>
          </div>
        </section>

        {!bundle ? (
          <div className={styles.panelCard}>
            <h2 className={styles.sectionHeading}>
              Recommendations have not been prepared yet
            </h2>
            <p className={styles.contextText}>
              Complete or confirm your profile first so BreatheWise can generate a coordinated recommendation set grounded in your answers and local telemetry.
            </p>
            <div className={styles.toolbarActions}>
              <Link href={ROUTES.ONBOARDING_COMPLETION} className={styles.primaryBtn}>
                Prepare Recommendations Now →
              </Link>
              <Link href="/onboarding/review" className={styles.secondaryBtn}>
                ← Review Onboarding Profile
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className={styles.contextBar}>
              <div className={styles.contextSummary}>
                <span className={styles.contextEyebrow}>Personalization Overview</span>
                <p className={styles.contextText}>
                  {bundle.pillarOverviewNotes[pillar]}
                </p>
              </div>
              <div className={styles.toolbarActions}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={regenerating}
                  onClick={() => void handleRegenerate()}
                >
                  {regenerating ? "Regenerating…" : "Regenerate Options"}
                </button>
              </div>
            </div>

            {regenError ? (
              <div className={styles.errorBanner} role="alert">
                {regenError}
              </div>
            ) : null}

            <div className={styles.sectionHeadingRow}>
              <h2 className={styles.sectionHeading}>
                Recommended Actions ({primaryItems.length})
              </h2>
              <span className={styles.selectionCounter}>
                {selectedIds.size} selected for Final Plan
              </span>
            </div>

            {primaryItems.length > 0 ? (
              <div className={styles.cardGrid}>
                {primaryItems.map((item) => renderHybridCard(item))}
              </div>
            ) : (
              <div className={styles.panelCard}>
                <p className={styles.contextText}>
                  All primary suggestions here have been dropped. Expand additional suggestions below or regenerate fresh options anytime.
                </p>
              </div>
            )}

            {additionalItems.length > 0 ? (
              <div className={styles.expandPanel}>
                <button
                  type="button"
                  aria-expanded={showAdditional}
                  className={styles.expandTrigger}
                  onClick={() => setShowAdditional((prev) => !prev)}
                >
                  <span>
                    Additional Relevant Recommendations ({additionalItems.length})
                  </span>
                  <span>{showAdditional ? "Hide ▲" : "Show ▼"}</span>
                </button>
                {showAdditional ? (
                  <div className={styles.cardGrid}>
                    {additionalItems.map((item) => renderHybridCard(item))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className={styles.noticeCard} role="note">
              {config.integrityNotice}
            </div>

            <footer className={styles.bottomNavFooter}>
              <Link href={config.backHref} className={styles.secondaryBtn}>
                {config.backLabel}
              </Link>
              <Link href={config.nextHref} className={styles.primaryBtn}>
                {config.nextLabel}
              </Link>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
