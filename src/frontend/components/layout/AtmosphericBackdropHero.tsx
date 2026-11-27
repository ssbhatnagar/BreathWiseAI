"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import {
  CITY_LANDMARK_REGISTRY,
  getAtmosphericStageConfig,
  resolveCityLandmark,
  type CityLandmarkLocationInput,
  type OnboardingAtmosphericStage,
} from "@/frontend/constants/city-landmarks";
import { cn } from "@/shared/utils/cn";
import styles from "./AtmosphericBackdropHero.module.css";

export interface AtmosphericBackdropHeroProps {
  stage: OnboardingAtmosphericStage | number;
  location?: CityLandmarkLocationInput;
  variant?: "hero" | "backdrop";
  size?: "compact" | "featured";
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  topBadge?: ReactNode;
  showMetaphorNotice?: boolean;
  className?: string;
  children?: ReactNode;
}

/**
 * Reusable city-aware atmospheric visual hero and backdrop powered by local landmark imagery
 * and a deterministic seven-stage haze-to-clarity progression.
 */
export function AtmosphericBackdropHero({
  stage,
  location,
  variant = "hero",
  size = "compact",
  eyebrow,
  title,
  subtitle,
  topBadge,
  showMetaphorNotice = false,
  className,
  children,
}: AtmosphericBackdropHeroProps) {
  const landmark = resolveCityLandmark(location);
  const stageConfig = getAtmosphericStageConfig(stage);
  const [failedPaths, setFailedPaths] = useState<string[]>([]);

  let activeSrc: string | null = landmark.assetPath;
  let activeAlt = landmark.altText;
  let assetState: "primary" | "fallback-image" | "css-fallback" = "primary";

  if (failedPaths.includes(landmark.assetPath)) {
    if (!failedPaths.includes(landmark.fallbackAssetPath)) {
      activeSrc = landmark.fallbackAssetPath;
      activeAlt = CITY_LANDMARK_REGISTRY["indian-skyline"].altText;
      assetState = "fallback-image";
    } else {
      activeSrc = null;
      assetState = "css-fallback";
    }
  }

  const stageStyle = {
    "--stage-haze-opacity": String(stageConfig.hazeOpacity),
    "--stage-blur-px": `${stageConfig.backdropBlurPx}px`,
    "--stage-scrim-opacity": String(stageConfig.scrimGradientOpacity),
  } as CSSProperties;

  return (
    <section
      aria-label={`${landmark.cityLabel} atmospheric visual backdrop`}
      className={cn(
        styles.root,
        variant === "hero" ? styles.heroVariant : styles.backdropVariant,
        size === "featured" ? styles.featuredSize : styles.compactSize,
        className
      )}
      style={stageStyle}
      data-testid="atmospheric-backdrop-hero"
      data-landmark={landmark.id}
      data-stage={stageConfig.stage}
      data-stage-number={String(stageConfig.stageNumber)}
      data-variant={variant}
      data-asset-state={assetState}
    >
      <div className={styles.mediaFrame}>
        {activeSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={activeSrc}
            alt={activeAlt}
            className={styles.landmarkImage}
            loading={variant === "hero" ? "eager" : "lazy"}
            decoding="async"
            onError={() => {
              const failedUrl = activeSrc;
              setFailedPaths((prev) => [...prev, failedUrl]);
            }}
          />
        ) : null}
        <div className={styles.hazeLayer} aria-hidden="true" />
        <div className={styles.scrimLayer} aria-hidden="true" />
      </div>

      <div className={styles.content}>
        <div className={styles.topRow}>
          <div className={styles.badgeSlot}>
            {topBadge ?? (
              <span className={styles.stageBadge}>{stageConfig.badgeLabel}</span>
            )}
          </div>
          <span className={styles.landmarkPill}>
            {landmark.cityLabel} · {landmark.landmarkName}
          </span>
        </div>

        {(eyebrow || title || subtitle) && (
          <div className={styles.copyBlock}>
            {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
            {title ? <h2 className={styles.title}>{title}</h2> : null}
            {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
          </div>
        )}

        {children ? <div className={styles.childrenSlot}>{children}</div> : null}

        {showMetaphorNotice ? (
          <p className={styles.metaphorNotice}>{stageConfig.metaphorNotice}</p>
        ) : null}
      </div>
    </section>
  );
}
