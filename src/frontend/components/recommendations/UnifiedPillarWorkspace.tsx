"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import {
  buildConfirmedRoutineProfileInputFromRedux,
  computeProfileFingerprintFromRedux,
} from "@/frontend/services/onboarding-context.client";
import { fetchCoordinatedPillarBundle } from "@/frontend/services/pillar-journey.client";
import {
  appStore,
  DROP_RECOMMENDATION_ITEM,
  recommendationSelectionSlice,
  SET_COORDINATED_BUNDLE,
  useAppDispatch,
  useAppSelector,
} from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";
import type { PillarKey, PillarRecommendationItem } from "@/shared/types/routine";
import styles from "./RecommendationThemes.module.css";

interface ColumnMeta {
  pillar: PillarKey;
  heading: string;
  sublabel: string;
  image: string;
  alt: string;
  emptyText: string;
}

const PILLAR_COLUMNS: readonly ColumnMeta[] = [
  {
    pillar: "p1",
    heading: "P1 · Low-Emission Daily Routines",
    sublabel: "Urban green commute, schedule timing & outdoor activity",
    image: "/assets/themes/p1-urban-green.jpg",
    alt: "Tree-lined urban street with clean walking and cycling paths",
    emptyText: "No specific routine adjustments needed right now for your active profile.",
  },
  {
    pillar: "p2",
    heading: "P2 · Indoor Air Quality Hacks",
    sublabel: "Home ventilation, kitchen sources, cleaning & daylight comfort",
    image: "/assets/themes/p2-home-comfort.jpg",
    alt: "Bright airy sunlit apartment interior with indoor plants",
    emptyText: "No extra indoor actions flagged right now for your confirmed home details.",
  },
  {
    pillar: "p3",
    heading: "P3 · Sustainable Alternatives",
    sublabel: "Practical lower-emission choices fitted to your constraints",
    image: "/assets/themes/p3-nature-sustainability.jpg",
    alt: "Lush green community park and sustainable walkable neighborhood",
    emptyText: "No additional sustainability switches apply given your current constraints.",
  },
];

function getBundleItemsByPillar(
  bundle: {
    p1Recommendations: PillarRecommendationItem[];
    p2Recommendations: PillarRecommendationItem[];
    p3Recommendations: PillarRecommendationItem[];
  } | null,
  pillar: PillarKey
): PillarRecommendationItem[] {
  if (!bundle) return [];
  const map: Record<PillarKey, PillarRecommendationItem[]> = {
    p1: bundle.p1Recommendations,
    p2: bundle.p2Recommendations,
    p3: bundle.p3Recommendations,
  };
  return map[pillar];
}

function formatBundleAqSummary(
  bundle: ReturnType<typeof useAppSelector> extends never
    ? never
    : {
      airQualityState?: string;
      severityTier: string;
      airQuality?: { aqi: number | null } | null;
    } | null
): string {
  if (!bundle || bundle.airQuality?.aqi === null || bundle.airQuality?.aqi === undefined) {
    return "Outdoor telemetry grounded";
  }
  if (bundle.airQualityState === "FRESH") {
    return `CPCB AQI ${bundle.airQuality.aqi} (${bundle.severityTier.replace("_", " ")})`;
  }
  if (bundle.airQualityState === "STALE") {
    return `Recent CPCB AQI ${bundle.airQuality.aqi} (Stale)`;
  }
  return "Outdoor telemetry grounded";
}

function getCompactPriorityClass(priority: PillarRecommendationItem["priority"]): string {
  if (priority === "high") return styles.priorityHigh;
  if (priority === "optional") return styles.priorityOptional;
  return styles.priorityRecommended;
}

function getCompactPriorityLabel(priority: PillarRecommendationItem["priority"]): string {
  if (priority === "high") return "Priority";
  if (priority === "optional") return "Optional";
  return "Recommended";
}

/**
 * Screen 5 — Unified Side-by-Side Three-Column P1 / P2 / P3 Recommendation Workspace.
 * Triggers Stage 1 single coordinated Gemini request when needed; never re-triggers when
 * browsing columns or navigating back and forth cleanly.
 */
export function UnifiedPillarWorkspace() {
  const dispatch = useAppDispatch();
  const clientHydrated = useAppSelector(
    (s) => s.recommendationBundle.clientHydrated
  );
  const bundle = useAppSelector((s) => s.recommendationBundle.pillarBundle);
  const storedFingerprint = useAppSelector(
    (s) => s.recommendationBundle.bundleFingerprint
  );
  const selectedIdsByPillar = useAppSelector(
    (s) => s.recommendationSelection.selectedIds
  );
  const droppedKeysByPillar = useAppSelector(
    (s) => s.recommendationSelection.droppedKeys
  );
  const location = useAppSelector((s) => s.location.selectedLocation);
  const visualLocation = useAppSelector((s) => s.location.visualLocation);

  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [showAdditionalByPillar, setShowAdditionalByPillar] = useState<
    Record<PillarKey, boolean>
  >({
    p1: false,
    p2: false,
    p3: false,
  });
  const [loading, setLoading] = useState(false);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const callIdRef = useRef(0);

  const runStageOneGeneration = useCallback(
    async (forceRegenerate: boolean, signal?: AbortSignal) => {
      const state = appStore.getState();
      const fingerprint = computeProfileFingerprintFromRedux(state);
      if (
        !forceRegenerate &&
        state.recommendationBundle.pillarBundle &&
        state.recommendationBundle.bundleFingerprint === fingerprint
      ) {
        return;
      }

      const id = ++callIdRef.current;
      setLoading(true);
      setErrorReason(null);

      const profile = buildConfirmedRoutineProfileInputFromRedux(state);
      const outcome = await fetchCoordinatedPillarBundle(
        {
          location: state.location.selectedLocation,
          profile,
          droppedKeys: state.recommendationSelection.droppedKeys,
          regenerateTarget: "all",
        },
        signal
      );

      if (signal?.aborted || id !== callIdRef.current) {
        return;
      }

      setLoading(false);
      if (!outcome.ok) {
        setErrorReason(outcome.reason);
        return;
      }

      dispatch(
        SET_COORDINATED_BUNDLE({
          bundle: outcome.data,
          fingerprint,
          regenerateTarget: "all",
        })
      );
    },
    [dispatch]
  );

  // Only show missing-bundle recovery cleanly if user arrived cold without passing Generation Screen.
  const currentFingerprint = clientHydrated
    ? computeProfileFingerprintFromRedux(appStore.getState())
    : null;
  const needsPreparation =
    Boolean(clientHydrated) &&
    (!bundle ||
      (currentFingerprint !== null && storedFingerprint !== currentFingerprint));

  const activeBundle = clientHydrated ? bundle : null;

  const totalSelectedCount = clientHydrated
    ? selectedIdsByPillar.p1.length +
    selectedIdsByPillar.p2.length +
    selectedIdsByPillar.p3.length
    : 0;

  const cityLabel = clientHydrated
    ? (activeBundle?.locationContext.city ??
      visualLocation?.city ??
      location?.city ??
      "Active City")
    : "Active City";
  const aqText = formatBundleAqSummary(activeBundle);

  function renderCompactCard(pillar: PillarKey, item: PillarRecommendationItem) {
    const isSelected = selectedIdsByPillar[pillar].includes(item.id);
    const isExpanded = Boolean(expandedDetails[item.id]);

    return (
      <article
        key={item.id}
        className={`${styles.compactRecCard} ${isSelected ? styles.compactRecCardSelected : ""
          }`}
      >
        <div className={styles.tagRow}>
          <span
            className={`${styles.priorityTag} ${getCompactPriorityClass(item.priority)}`}
          >
            {getCompactPriorityLabel(item.priority)}
          </span>
          {item.memberNames && item.memberNames.length > 0 ? (
            <span className={styles.categoryTag}>
              For: {item.memberNames.join(", ")}
            </span>
          ) : null}
        </div>

        <h3 className={styles.cardTitle}>{item.title}</h3>
        <p className={styles.cardDescription}>{item.recommendation}</p>
        <p className={styles.compactWhyLine}>{item.whyItMatches}</p>

        <button
          type="button"
          aria-expanded={isExpanded}
          className={styles.detailsToggleBtn}
          onClick={() =>
            setExpandedDetails((prev) => ({
              ...prev,
              [item.id]: !prev[item.id],
            }))
          }
        >
          {isExpanded ? "Hide step & limits ▲" : "Next step & limits ▼"}
        </button>

        {isExpanded ? (
          <div className={styles.matchBox}>
            <p>
              <strong>Next step:</strong> {item.nextStep}
            </p>
            {item.cautionOrLimit ? (
              <p className={styles.limitNote}>{item.cautionOrLimit}</p>
            ) : null}
          </div>
        ) : null}

        <div className={styles.compactFooter}>
          <button
            type="button"
            aria-pressed={isSelected}
            className={`${styles.selectToggle} ${isSelected ? styles.selectToggleActive : ""
              }`}
            onClick={() =>
              dispatch(
                recommendationSelectionSlice.actions.toggleSelectRecommendation(
                  { pillar, id: item.id }
                )
              )
            }
          >
            {isSelected ? "Selected ✓" : "Select"}
          </button>

          <button
            type="button"
            className={styles.dropBtn}
            onClick={() =>
              dispatch(DROP_RECOMMENDATION_ITEM({ pillar, item }))
            }
          >
            Drop
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className={styles.themeRoot} data-pillar-theme="screen10">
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

          <div className={styles.toolbarActions}>
            <Link href={ROUTES.ONBOARDING_ROUTINE} className={styles.secondaryBtn}>
              ← Edit Profile
            </Link>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={loading}
              onClick={() => void runStageOneGeneration(true)}
            >
              {loading ? "Refreshing…" : "Regenerate Recommendations"}
            </button>
            <Link href={ROUTES.DAILY_PLAN} className={styles.primaryBtn}>
              Generate My Final Plan ({totalSelectedCount}) →
            </Link>
          </div>
        </header>

        <div className={styles.contextBar}>
          <div className={styles.contextSummary}>
            <span className={styles.contextEyebrow}>
              Screen 5 · Unified Recommendations · {cityLabel} · {aqText}
            </span>
            <p className={styles.contextText}>
              Pick the actions you want across Daily Routine (P1), Indoor Air (P2), and Sustainability (P3), then click <strong>Generate My Final Plan</strong>.
            </p>
          </div>
          <span className={styles.selectionCounter}>
            {totalSelectedCount} selected
          </span>
        </div>

        {errorReason ? (
          <div className={styles.errorBanner} role="alert">
            {errorReason}{" "}
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => void runStageOneGeneration(true)}
            >
              Retry
            </button>
          </div>
        ) : null}

        {(() => {
          if (!clientHydrated || (loading && !bundle)) {
            return (
              <div className={styles.panelCard} aria-live="polite">
                <h1 className={styles.sectionHeading}>
                  Loading your prepared recommendations…
                </h1>
              </div>
            );
          }
          if (needsPreparation && !bundle) {
            return (
              <div className={styles.panelCard}>
                <h1 className={styles.sectionHeading}>
                  Generate Your Personal Report First
                </h1>
                <p className={styles.contextText}>
                  Run the preparation step so BreatheWise can generate your personalized P1, P2, and P3 choices in one coordinated request.
                </p>
                <div className={styles.toolbarActions}>
                  <Link
                    href={ROUTES.ONBOARDING_COMPLETION}
                    className={styles.primaryBtn}
                  >
                    Generating Your Personal Report →
                  </Link>
                  <Link href={ROUTES.ONBOARDING_ROUTINE} className={styles.secondaryBtn}>
                    ← Edit Profile
                  </Link>
                </div>
              </div>
            );
          }
          return (
            <div className={styles.threeColumnGrid}>
              {PILLAR_COLUMNS.map((col) => {
                const items = getBundleItemsByPillar(activeBundle, col.pillar);
                const primaryItems = items.filter((i) => i.tier === "primary");
                const additionalItems = items
                  .filter((i) => i.tier === "additional")
                  .slice(0, 3);
                const selectedCount = clientHydrated
                  ? selectedIdsByPillar[col.pillar].length
                  : 0;
                const droppedCount = clientHydrated
                  ? droppedKeysByPillar[col.pillar].length
                  : 0;
                const showMore = showAdditionalByPillar[col.pillar];

                return (
                  <section
                    key={col.pillar}
                    aria-label={col.heading}
                    data-column-pillar={col.pillar}
                    className={styles.pillarColumn}
                  >
                    <div className={styles.columnHeaderMedia}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={col.image}
                        alt={col.alt}
                        className={styles.columnHeaderImg}
                      />
                      <div className={styles.columnHeaderOverlay} aria-hidden="true" />
                      <div className={styles.columnHeaderContent}>
                        <h2 className={styles.columnTitle}>{col.heading}</h2>
                        <p className={styles.limitNote} style={{ color: "rgba(255,255,255,0.9)" }}>
                          {col.sublabel}
                        </p>
                      </div>
                    </div>

                    <div className={styles.columnCountBar}>
                      <span>{selectedCount} selected</span>
                      {droppedCount > 0 ? (
                        <span>{droppedCount} dropped</span>
                      ) : (
                        <span>Independent scroll</span>
                      )}
                    </div>

                    <div className={styles.columnScrollArea}>
                      {primaryItems.length === 0 && additionalItems.length === 0 ? (
                        <div className={styles.compactRecCard}>
                          <p className={styles.contextText}>{col.emptyText}</p>
                        </div>
                      ) : (
                        <>
                          {(primaryItems.length > 0 ? primaryItems : additionalItems).map(
                            (item) => renderCompactCard(col.pillar, item)
                          )}

                          {primaryItems.length > 0 && additionalItems.length > 0 ? (
                            <div className={styles.expandPanel}>
                              <button
                                type="button"
                                aria-expanded={showMore}
                                className={styles.expandTrigger}
                                onClick={() =>
                                  setShowAdditionalByPillar((prev) => ({
                                    ...prev,
                                    [col.pillar]: !prev[col.pillar],
                                  }))
                                }
                              >
                                <span>
                                  More suggestions ({additionalItems.length})
                                </span>
                                <span>{showMore ? "Hide ▲" : "Show ▼"}</span>
                              </button>
                              {showMore
                                ? additionalItems.map((item) =>
                                  renderCompactCard(col.pillar, item)
                                )
                                : null}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          );
        })()}

        <footer className={styles.bottomNavFooter}>
          <Link href={ROUTES.ONBOARDING_ROUTINE} className={styles.secondaryBtn}>
            ← Back to Lifestyle &amp; Routine
          </Link>
          <Link href={ROUTES.DAILY_PLAN} className={styles.primaryBtn}>
            Generate My Final Plan ({totalSelectedCount}) →
          </Link>
        </footer>
      </div>
    </div>
  );
}
