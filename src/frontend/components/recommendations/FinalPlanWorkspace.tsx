"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  buildConfirmedRoutineProfileInputFromRedux,
  getSelectedRecommendationsForPillar,
  useOnboardingSession,
} from "@/frontend/services/onboarding-context.client";
import { fetchOptimizedFinalPlan } from "@/frontend/services/pillar-journey.client";
import {
  appStore,
  finalPlanSlice,
  useAppDispatch,
  useAppSelector,
} from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";
import type { PillarKey } from "@/shared/types/routine";
import styles from "./RecommendationThemes.module.css";

const PILLAR_LABELS: Record<PillarKey, string> = {
  p1: "P1 · Low-Emission Daily Routine",
  p2: "P2 · Indoor Air Protection",
  p3: "P3 · Sustainable Alternative",
};

const FINAL_PRIORITY_CLASSES: Record<"high" | "recommended" | "optional", string> = {
  high: styles.priorityHigh,
  recommended: styles.priorityRecommended,
  optional: styles.priorityOptional,
};

function formatFinalPriorityLabel(priority: string): string {
  if (priority === "high") return "high";
  return priority === "optional" ? "optional" : "recommended";
}

/**
 * Screen 6 — Read-Only Bright Final Personalized Report.
 * Displays a verified report-generated confirmation ONLY after successful Stage 2 Gemini generation
 * or approved rule-based fallback, renders concise read-only prioritized actions built strictly from
 * user-selected recommendations, and directs selection changes cleanly back to Screen 5.
 */
export function FinalPlanWorkspace() {
  const dispatch = useAppDispatch();
  const sessionSnapshot = useOnboardingSession();
  const clientHydrated = useAppSelector(
    (s) => s.recommendationBundle.clientHydrated
  );
  const bundle = useAppSelector((s) => s.recommendationBundle.pillarBundle);
  const selectedIds = useAppSelector((s) => s.recommendationSelection.selectedIds);
  const finalPlanState = useAppSelector((s) => s.finalPlan);

  const [generating, setGenerating] = useState(false);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const selectedP1 = getSelectedRecommendationsForPillar(sessionSnapshot, "p1");
  const selectedP2 = getSelectedRecommendationsForPillar(sessionSnapshot, "p2");
  const selectedP3 = getSelectedRecommendationsForPillar(sessionSnapshot, "p3");
  const totalSelectedCount =
    selectedP1.length + selectedP2.length + selectedP3.length;
  const selectionSignature = JSON.stringify(selectedIds);

  const runStageTwoOptimization = useCallback(
    async (force: boolean) => {
      const state = appStore.getState();
      const sig = JSON.stringify(state.recommendationSelection.selectedIds);
      if (
        !force &&
        state.finalPlan.report &&
        state.finalPlan.lastSelectionSignature === sig
      ) {
        return;
      }

      if (isMountedRef.current) {
        setGenerating(true);
        setErrorReason(null);
      }

      const profile = buildConfirmedRoutineProfileInputFromRedux(state);
      const outcome = await fetchOptimizedFinalPlan({
        location: state.location.selectedLocation,
        profile,
        selectedP1,
        selectedP2,
        selectedP3,
        droppedKeys: state.recommendationSelection.droppedKeys,
      });

      if (!isMountedRef.current) {
        return;
      }

      setGenerating(false);
      if (!outcome.ok) {
        setErrorReason(outcome.reason);
        return;
      }

      dispatch(
        finalPlanSlice.actions.setFinalPlanReport({
          report: outcome.data,
          selectionSignature: sig,
        })
      );
    },
    [dispatch, selectedP1, selectedP2, selectedP3]
  );

  useEffect(() => {
    if (!clientHydrated || !bundle) {
      return;
    }
    if (
      finalPlanState.report &&
      finalPlanState.lastSelectionSignature === selectionSignature
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void runStageTwoOptimization(false);
    }, 0);
    return () => clearTimeout(timer);
    // Trigger Stage 2 once after hydration without aborting across StrictMode remounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientHydrated, Boolean(bundle), selectionSignature]);

  const report = clientHydrated ? finalPlanState.report : null;
  const activeBundle = clientHydrated ? bundle : null;
  const reportIsReady =
    !generating &&
    !errorReason &&
    Boolean(report) &&
    report?.engineVersion === "final-plan-v1" &&
    (report.mode === "ai_enhanced" || report.mode === "deterministic_fallback");

  const cityLabel = clientHydrated
    ? (report?.locationContext?.city ??
        activeBundle?.locationContext?.city ??
        sessionSnapshot.draft.visualLocation?.city ??
        "Active City")
    : "Active City";
  const aq = clientHydrated
    ? (report?.airQuality ?? activeBundle?.airQuality ?? sessionSnapshot.latestAirQuality)
    : null;
  const aqSourceText =
    aq && aq.aqi !== null
      ? `CPCB AQI ${aq.aqi}${aq.station?.name ? ` · ${aq.station.name}` : ""}${aq.station?.observedAt ? ` · ${aq.station.observedAt}` : ""}`
      : "Outdoor telemetry grounded (CPCB/OpenAQ)";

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
            <Link href={ROUTES.RECOMMENDATIONS} className={styles.secondaryBtn}>
              ← Return to Recommendations
            </Link>
            {bundle ? (
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={generating || totalSelectedCount === 0}
                onClick={() => void runStageTwoOptimization(true)}
              >
                {generating ? "Generating Final Report…" : "Regenerate Final Plan"}
              </button>
            ) : null}
          </div>
        </header>

        <section
          aria-label="Final Personalized Environmental Report"
          className={`${styles.heroBanner} ${styles.heroBannerScreen10}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/themes/screen10-sunny-horizon.jpg"
            alt="Bright sunlit green canopy under clear blue morning sky"
            className={styles.heroImage}
          />
          <div className={styles.heroOverlay} aria-hidden="true" />
          <div className={styles.heroContent}>
            <div className={styles.heroMetaRow}>
              <span className={styles.heroChip}>Final Personalized Report</span>
              <span className={`${styles.heroChip} ${styles.heroChipSecondary}`}>
                {cityLabel} · {aqSourceText}
              </span>
            </div>
            <h1 className={styles.heroTitle}>
              {report?.headline ?? `Your Daily Clean-Air Plan (${cityLabel})`}
            </h1>
            <p className={styles.heroSubtitle}>
              {report?.executiveSummary ??
                "Unified personalized recommendations synthesized strictly from the selections you chose."}
            </p>
          </div>
        </section>

        {(() => {
          if (!clientHydrated) {
            return (
              <div className={styles.panelCard} aria-live="polite">
                <h2 className={styles.sectionHeading}>Loading your report…</h2>
              </div>
            );
          }

          if (!bundle) {
            return (
              <div className={styles.panelCard}>
                <h2 className={styles.sectionHeading}>
                  No recommendations prepared yet
                </h2>
                <p className={styles.contextText}>
                  Complete your onboarding profile and prepare your three-pillar recommendations first.
                </p>
                <div className={styles.toolbarActions}>
                  <Link href={ROUTES.ONBOARDING_LOCATION} className={styles.primaryBtn}>
                    Start Guided Setup →
                  </Link>
                  <Link href={ROUTES.ONBOARDING_COMPLETION} className={styles.secondaryBtn}>
                    Generating Your Personal Report →
                  </Link>
                </div>
              </div>
            );
          }

          if (totalSelectedCount === 0) {
            return (
              <div className={styles.panelCard}>
                <h2 className={styles.sectionHeading}>
                  No recommendations selected
                </h2>
                <p className={styles.contextText}>
                  Your final report only includes recommendations selected in the workspace — no pillar is forced in automatically. Return to the recommendation workspace to select one or more actions.
                </p>
                <div className={styles.toolbarActions}>
                  <Link href={ROUTES.RECOMMENDATIONS} className={styles.primaryBtn}>
                    ← Choose Recommendations
                  </Link>
                </div>
              </div>
            );
          }

          if (generating) {
            return (
              <div className={styles.panelCard} aria-live="polite">
                <h2 className={styles.sectionHeading}>
                  Finalizing your personalized air-quality action plan…
                </h2>
                <p className={styles.contextText}>
                  Organizing {totalSelectedCount} selected recommendations without dropping or altering your selections.
                </p>
              </div>
            );
          }

          return (
            <>
              {errorReason ? (
                <div className={styles.errorBanner} role="alert">
                  <strong>Unable to complete final report:</strong> {errorReason}{" "}
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => void runStageTwoOptimization(true)}
                  >
                    Retry Final Plan
                  </button>
                </div>
              ) : null}

              {reportIsReady && report ? (
                <>
                  <section
                    aria-label="Report Ready Confirmation"
                    role="status"
                    className={styles.successConfirmationBanner}
                  >
                    <div className={styles.successStatusRow}>
                      <span className={styles.successStatusBadge}>
                        {report.mode === "ai_enhanced"
                          ? "Generated · Ready"
                          : "Rule-Based Fallback · Ready"}
                      </span>
                      <span className={styles.categoryTag}>
                        {report.prioritizedActions.length} prioritized actions
                      </span>
                    </div>
                    <h2 className={styles.successHeadline}>
                      Your Personal Air Quality Action Plan Is Ready!
                    </h2>
                    <p className={styles.successSubtext}>
                      Your recommendations have been personalized using your household, home and daily routine information.
                    </p>
                  </section>

                  <div className={styles.noticeCard} role="note">
                    <strong>Exposure &amp; Emissions Clarity:</strong>{" "}
                    {report.environmentVsEmissionsNotice}
                    {report.emptyPillarNotice ? ` ${report.emptyPillarNotice}` : ""}
                  </div>

                  {report.conflictNotes && report.conflictNotes.length > 0 ? (
                    <div className={styles.noticeCard} role="note">
                      <strong>Conflict &amp; Safety Notes:</strong>{" "}
                      {report.conflictNotes.join(" · ")}
                    </div>
                  ) : null}

                  {report.dailySchedule.length > 0 ? (
                    <section aria-label="Suggested Daily Flow" className={styles.panelCard}>
                      <h2 className={styles.sectionHeading}>Suggested Daily Flow</h2>
                      <div className={styles.scheduleGrid}>
                        {report.dailySchedule.map((slot) => (
                          <div key={slot.slotId} className={styles.scheduleCard}>
                            <span className={styles.contextEyebrow}>
                              {slot.timeWindow} · {slot.label}
                            </span>
                            <ul className={styles.scheduleList}>
                              {slot.actions.map((act, idx) => (
                                <li key={idx}>{act}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  <section
                    aria-label="Prioritized Final Action Report"
                    className={styles.panelCard}
                  >
                    <div className={styles.sectionHeadingRow}>
                      <h2 className={styles.sectionHeading}>
                        Prioritized Action Plan ({report.prioritizedActions.length})
                      </h2>
                      <span className={styles.selectionCounter}>Read-Only Summary</span>
                    </div>

                    <div className={styles.cardGrid}>
                      {report.prioritizedActions.map((actionItem, index) => (
                        <article key={actionItem.id} className={styles.hybridCard}>
                          <div className={styles.cardBody}>
                            <div className={styles.tagRow}>
                              <span
                                className={`${styles.priorityTag} ${FINAL_PRIORITY_CLASSES[actionItem.priority]}`}
                              >
                                #{index + 1} · {formatFinalPriorityLabel(actionItem.priority)}
                              </span>
                              <span className={styles.categoryTag}>
                                {PILLAR_LABELS[actionItem.pillar]}
                              </span>
                              {actionItem.timingOrFrequency ? (
                                <span className={styles.categoryTag}>
                                  {actionItem.timingOrFrequency}
                                </span>
                              ) : null}
                              {actionItem.memberNames &&
                              actionItem.memberNames.length > 0 ? (
                                <span className={styles.categoryTag}>
                                  For: {actionItem.memberNames.join(", ")}
                                </span>
                              ) : null}
                            </div>

                            <h3 className={styles.cardTitle}>{actionItem.title}</h3>
                            <p className={styles.cardDescription}>{actionItem.action}</p>

                            <p className={styles.compactWhyLine}>
                              <strong>Why it fits:</strong> {actionItem.whyItFitsYou}
                            </p>
                            <p className={styles.nextStepLine}>
                              Next step: {actionItem.nextStep}
                            </p>
                            {actionItem.limitationOrCondition ? (
                              <p className={styles.limitNote}>
                                Condition: {actionItem.limitationOrCondition}
                              </p>
                            ) : null}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>

                  <footer className={styles.bottomNavFooter}>
                    <Link href={ROUTES.RECOMMENDATIONS} className={styles.secondaryBtn}>
                      ← Change Selections in Recommendations Workspace
                    </Link>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      disabled={generating || totalSelectedCount === 0}
                      onClick={() => void runStageTwoOptimization(true)}
                    >
                      Regenerate Final Plan
                    </button>
                  </footer>
                </>
              ) : null}
            </>
          );
        })()}
      </div>
    </div>
  );
}
