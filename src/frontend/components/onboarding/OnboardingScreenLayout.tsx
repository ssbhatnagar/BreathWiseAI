"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { OnboardingScreenMeta } from "@/frontend/constants/onboarding-flow";
import styles from "./OnboardingScreenLayout.module.css";

export interface OnboardingScreenLayoutProps {
  screen: OnboardingScreenMeta;
  eyebrow: string;
  title: string;
  subtitle: string;
  heroSlot: ReactNode;
  children: ReactNode;
  footerNote?: string;
  showGuidedBadge?: boolean;
}

/**
 * Shared Stitch Atmospheric Obsidian responsive layout shell used across onboarding steps.
 */
export function OnboardingScreenLayout({
  screen,
  eyebrow,
  title,
  subtitle,
  heroSlot,
  children,
  footerNote,
  showGuidedBadge = screen.totalSegments === 5,
}: OnboardingScreenLayoutProps) {
  const segments = Array.from(
    { length: screen.totalSegments },
    (_, index) => index < screen.activeSegments
  );

  return (
    <div className={styles.pageRoot} data-screen-id={screen.id}>
      <a className={styles.skipLink} href="#main-content">
        Skip to main content
      </a>
      <div className={styles.atmosphereAura} aria-hidden="true" />

      <div className={styles.container}>
        <header className={styles.topBar}>
          <div className={styles.brandCluster}>
            {screen.backRoute ? (
              <nav aria-label="Onboarding navigation">
                <Link
                  href={screen.backRoute}
                  aria-label="Go back"
                  className={styles.backButton}
                >
                  <span aria-hidden="true">←</span>
                </Link>
              </nav>
            ) : null}
            <div className={styles.brandMarkWrap}>
              <span className={styles.brandIcon} aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M4 14c3.5-4.5 7-6 11-6 2.5 0 4.5 1.5 5 3.5-3.5.5-6.5 2.5-8.5 5.5C9 17.5 6 16.5 4 14Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className={styles.brandTitle}>{screen.headerTitle}</span>
            </div>
          </div>

          <div
            className={styles.stepCluster}
            aria-label={`Onboarding progress: ${screen.stepBadge}`}
          >
            {showGuidedBadge ? (
              <span className={styles.guidedTag}>GUIDED</span>
            ) : null}
            <span className={styles.stepPillText}>{screen.stepBadge}</span>
            <span className={styles.stepTrack} aria-hidden="true">
              {segments.map((isActive, idx) => (
                <span
                  key={idx}
                  className={isActive ? styles.stepDotActive : styles.stepDot}
                />
              ))}
            </span>
          </div>
        </header>

        <main className={styles.mainGrid} id="main-content" tabIndex={-1}>
          <section className={styles.visualColumn}>
            {heroSlot}

            <div className={styles.headlineBlock}>
              <span className={styles.eyebrow}>{eyebrow}</span>
              <h1 className={styles.heading}>{title}</h1>
              <p className={styles.subtitle}>{subtitle}</p>
            </div>
          </section>

          <section className={styles.contentColumn}>{children}</section>
        </main>

        <footer className={styles.footer}>
          {footerNote ??
            "BreatheWise AI · Atmospheric Obsidian UI · Visual progression is a calm metaphor only."}
        </footer>
      </div>
    </div>
  );
}
