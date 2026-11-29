"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  buildConfirmedRoutineProfileInputFromRedux,
  computeProfileFingerprintFromRedux,
} from "@/frontend/services/onboarding-context.client";
import { fetchCoordinatedPillarBundle } from "@/frontend/services/pillar-journey.client";
import {
  appStore,
  SET_COORDINATED_BUNDLE,
  useAppDispatch,
  useAppSelector,
} from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";
import type { CoordinatedPillarBundleResponse } from "@/shared/types/routine";
import styles from "./RecommendationThemes.module.css";

interface PillarProgressDescriptor {
  key: "p1" | "p2" | "p3";
  title: string;
  description: string;
}

const PROGRESS_PILLARS: readonly PillarProgressDescriptor[] = [
  {
    key: "p1",
    title: "P1 — Low-Emission Daily Routines",
    description:
      "Aligning outdoor activity timing, commute travel options, and exposure protection.",
  },
  {
    key: "p2",
    title: "P2 — Indoor Air Quality Hacks",
    description:
      "Tailoring home ventilation, cooking pollution control, and dust reduction for household members.",
  },
  {
    key: "p3",
    title: "P3 — Sustainable Alternatives",
    description:
      "Selecting realistic low-emission daily alternatives suited to your lifestyle and constraints.",
  },
];

function isCompleteBundle(
  bundle: CoordinatedPillarBundleResponse | null | undefined
): bundle is CoordinatedPillarBundleResponse {
  if (!bundle) return false;
  return (
    bundle.engineVersion === "pillar-bundle-v1" &&
    Array.isArray(bundle.p1Recommendations) &&
    Array.isArray(bundle.p2Recommendations) &&
    Array.isArray(bundle.p3Recommendations)
  );
}

/**
 * Dedicated, read-only Stage 1 loading/progress screen shown immediately before Screen 5.
 * Deduplicates Stage 1 safely across React 19 StrictMode remounts, stores the verified bundle
 * in Redux, and navigates to /recommendations once complete.
 */
export function RecommendationGenerationView() {
  const router = useRouter();
  const dispatch = useAppDispatch();

  const clientHydrated = useAppSelector(
    (s) => s.recommendationBundle.clientHydrated
  );
  const existingBundle = useAppSelector(
    (s) => s.recommendationBundle.pillarBundle
  );
  const storedFingerprint = useAppSelector(
    (s) => s.recommendationBundle.bundleFingerprint
  );

  const [status, setStatus] = useState<
    "waiting_hydration" | "generating" | "ready" | "error"
  >("waiting_hydration");
  const [activePhase, setActivePhase] = useState<number>(0);
  const [errorReason, setErrorReason] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const generatedThisVisitRef = useRef(false);
  const attemptIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const triggerStageOne = useCallback(async () => {
    const attemptId = ++attemptIdRef.current;

    try {
      const state = appStore.getState();
      const fingerprint = computeProfileFingerprintFromRedux(state);

      if (
        isCompleteBundle(state.recommendationBundle.pillarBundle) &&
        state.recommendationBundle.bundleFingerprint === fingerprint
      ) {
        if (isMountedRef.current) {
          setActivePhase(3);
          setStatus("ready");
        }
        return;
      }

      generatedThisVisitRef.current = true;
      setStatus("generating");
      setActivePhase(0);
      setErrorReason(null);

      const profile = buildConfirmedRoutineProfileInputFromRedux(state);
      const outcome = await fetchCoordinatedPillarBundle({
        location: state.location.selectedLocation,
        profile,
        droppedKeys: state.recommendationSelection.droppedKeys,
        regenerateTarget: "all",
      });

      if (!isMountedRef.current || attemptId !== attemptIdRef.current) {
        return;
      }

      if (!outcome.ok || !isCompleteBundle(outcome.data)) {
        setStatus("error");
        setErrorReason(
          !outcome.ok
            ? outcome.reason
            : "Received incomplete recommendation data. Please try again."
        );
        return;
      }

      dispatch(
        SET_COORDINATED_BUNDLE({
          bundle: outcome.data,
          fingerprint,
          regenerateTarget: "all",
        })
      );
      setActivePhase(3);
      setStatus("ready");
    } catch {
      if (isMountedRef.current && attemptId === attemptIdRef.current) {
        setStatus("error");
        setErrorReason(
          "Unable to start recommendation preparation right now. Please retry."
        );
      }
    }
  }, [dispatch]);

  const alreadyReady =
    clientHydrated &&
    isCompleteBundle(existingBundle) &&
    storedFingerprint === computeProfileFingerprintFromRedux(appStore.getState());

  let effectiveStatus = status;
  if (alreadyReady) {
    effectiveStatus = "ready";
  } else if (clientHydrated && status === "waiting_hydration") {
    effectiveStatus = "generating";
  }
  const effectivePhase = alreadyReady ? 3 : activePhase;

  useEffect(() => {
    if (!clientHydrated || alreadyReady) {
      return;
    }

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void triggerStageOne();
      }
    });
    return () => {
      cancelled = true;
    };
    // StrictMode remounts reuse the deduplicated Stage 1 request safely.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientHydrated, alreadyReady]);

  useEffect(() => {
    if (effectiveStatus !== "generating") {
      return;
    }
    const t1 = setTimeout(() => setActivePhase((p) => Math.max(p, 1)), 750);
    const t2 = setTimeout(() => setActivePhase((p) => Math.max(p, 2)), 1500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [effectiveStatus]);

  useEffect(() => {
    if (effectiveStatus !== "ready" || !generatedThisVisitRef.current) {
      return;
    }
    if (!isCompleteBundle(existingBundle)) {
      return;
    }
    const timer = setTimeout(() => {
      router.push(ROUTES.RECOMMENDATIONS);
    }, 450);
    return () => clearTimeout(timer);
  }, [existingBundle, router, effectiveStatus]);

  return (
    <div className={styles.themeRoot} data-pillar-theme="p1">
      <div className={styles.generationShell}>
        <header className={styles.topNavBar}>
          <div className={styles.brandGroup}>
            <span className={styles.brandBadge} aria-hidden="true">
              BW
            </span>
            <Link href="/" className={styles.brandName}>
              BreatheWise AI
            </Link>
          </div>
          <Link href={ROUTES.ONBOARDING_ROUTINE} className={styles.secondaryBtn}>
            ← Back to Lifestyle &amp; Routine
          </Link>
        </header>

        <section
          aria-label="Generating Your Personal Report"
          className={styles.panelCard}
        >
          <span className={styles.contextEyebrow}>
            Preparing Recommendations
          </span>
          <h1
            className={styles.heroTitle}
            style={{ color: "var(--bw-ink)", textShadow: "none" }}
          >
            Generating Your Personal Report
          </h1>
          <p className={styles.contextText}>
            Your recommendations are being personalized using your household members, home layout, daily lifestyle, and verified outdoor air-quality context.
          </p>

          <div className={styles.pillarProgressGrid} aria-live="polite">
            {PROGRESS_PILLARS.map((pillar, index) => {
              const isDone =
                effectiveStatus === "ready" ||
                (effectiveStatus === "generating" && effectivePhase > index);
              const isActive =
                effectiveStatus === "generating" && effectivePhase === index;
              let statusText = "Queued";
              let cardStateClass = "";
              if (effectiveStatus === "error") {
                statusText = "Paused";
              } else if (isDone) {
                statusText = "Ready ✓";
                cardStateClass = styles.pillarProgressDone;
              } else if (isActive) {
                statusText = "Preparing…";
                cardStateClass = styles.pillarProgressActive;
              }

              return (
                <article
                  key={pillar.key}
                  className={`${styles.pillarProgressCard} ${cardStateClass}`}
                >
                  <div className={styles.contextSummary}>
                    <h2 className={styles.cardTitle}>{pillar.title}</h2>
                    <p className={styles.compactWhyLine}>{pillar.description}</p>
                  </div>
                  <span className={styles.selectionCounter}>{statusText}</span>
                </article>
              );
            })}
          </div>

          {effectiveStatus === "error" && errorReason ? (
            <div className={styles.errorBanner} role="alert">
              {errorReason}
            </div>
          ) : null}

          <div className={styles.toolbarActions}>
            {effectiveStatus === "error" ? (
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => void triggerStageOne()}
              >
                Retry Generation
              </button>
            ) : null}

            {effectiveStatus === "ready" && isCompleteBundle(existingBundle) ? (
              <Link href={ROUTES.RECOMMENDATIONS} className={styles.primaryBtn}>
                Open Recommendations Workspace →
              </Link>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
