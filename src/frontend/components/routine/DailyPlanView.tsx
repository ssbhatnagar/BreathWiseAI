"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { AppShell, AtmosphericBackdropHero } from "@/frontend/components/layout";
import { Badge } from "@/frontend/components/ui/Badge";
import { Button } from "@/frontend/components/ui/Button";
import { Card } from "@/frontend/components/ui/Card";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";
import {
  useDailyRoutinePlan,
  type UseDailyRoutinePlanOptions,
} from "@/frontend/hooks/useDailyRoutinePlan";
import { useOnboardingSession } from "@/frontend/services/onboarding-context.client";
import type { DailyRoutinePlanResponse } from "@/shared/types/routine";
import { ContextualRecommendations } from "./ContextualRecommendations";
import { DailyPlanTimeline } from "./DailyPlanTimeline";
import { IndoorGuidanceSection } from "./IndoorGuidanceSection";
import { P1RoutineGuidanceSection } from "./P1RoutineGuidanceSection";
import { SustainabilitySection } from "./SustainabilitySection";
import { UnifiedActionPlanSection } from "./UnifiedActionPlanSection";
import styles from "./DailyPlanView.module.css";

export interface DailyPlanViewProps {
  routineOptions?: UseDailyRoutinePlanOptions;
}

function getShellBadgeText(
  status: string,
  data: DailyRoutinePlanResponse | null
): string {
  if (status === "loading") return "Loading Plan";
  if (!data) return "Daily Plan";
  if (data.airQualityState === "MISSING_LOCATION") return "Setup Needed";
  if (data.airQualityState === "STALE") return "Stale AQI";
  if (data.airQualityState === "UNAVAILABLE") return "AQI Unavailable";
  return data.aiEnhancement?.mode === "ai_enhanced"
    ? "AI Plan · Live CPCB"
    : "Live CPCB";
}

/**
 * Primary hybrid P1-C Daily Routine Plan workspace displaying consolidated actions,
 * contextual alerts, transparent CPCB telemetry context, and incomplete-profile links.
 */
export function DailyPlanView({ routineOptions }: DailyPlanViewProps) {
  const session = useOnboardingSession();
  const {
    status,
    data,
    errorReason,
    refresh,
    sustainabilityInput,
    updateSustainabilityInput,
  } = useDailyRoutinePlan(routineOptions);

  const shellBadge = getShellBadgeText(status, data);

  const sidebar = (
    <div className={styles.asideStack}>
      <Card as="section" variant="glass" padding="md">
        <div className={styles.asideHeader}>
          <h2 className={styles.asideTitle}>Outdoor Telemetry</h2>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<RefreshCw size={14} />}
            isLoading={status === "refreshing"}
            onClick={() => void refresh()}
          >
            Refresh plan
          </Button>
        </div>

        {data?.airQualityState === "MISSING_LOCATION" ? (
          <div className={styles.asideBody}>
            <p className={styles.asideMeta}>
              No active location in session memory. Set GPS or an Indian city to
              anchor guidance in CPCB station readings.
            </p>
            <Link href="/onboarding/location" className={styles.inlineLinkCta}>
              Set City or GPS Location →
            </Link>
          </div>
        ) : data?.airQuality ? (
          <div className={styles.asideBody}>
            <div className={styles.aqiReadout}>
              {(() => {
                if (data.airQuality.aqiStatus === "SEVERE_THRESHOLD_EXCEEDED") {
                  return <Badge tone="error">Severe Threshold Exceeded</Badge>;
                }
                if (data.airQuality.aqi !== null) {
                  return (
                    <>
                      <span className={styles.aqiNumber}>{data.airQuality.aqi}</span>
                      <Badge tone="tertiary">{data.severityTier.replace("_", " ")}</Badge>
                    </>
                  );
                }
                return <Badge tone="neutral">AQI Unavailable</Badge>;
              })()}
            </div>
            {data.airQuality.station ? (
              <p className={styles.asideMeta}>
                Station: {data.airQuality.station.name} ({data.airQuality.station.city})
              </p>
            ) : null}
            <p className={styles.asideMeta}>
              Source: {data.airQuality.source} · Freshness: {data.airQualityState}
            </p>
          </div>
        ) : (
          <p className={styles.asideMeta}>
            Waiting for telemetry and recommendation evaluation…
          </p>
        )}
      </Card>

      <Card as="section" variant="tonal" padding="md">
        <h2 className={styles.asideTitle}>Profile Completeness</h2>
        {data ? (
          <div className={styles.asideBody}>
            <p className={styles.asideMeta}>
              Status: <strong>{data.profileCompleteness.status}</strong> · Confirmed:{" "}
              {data.profileCompleteness.confirmedDomains.length > 0
                ? data.profileCompleteness.confirmedDomains.join(", ")
                : "none yet"}
            </p>
            {data.profileCompleteness.skippedSteps.length > 0 ? (
              <p className={styles.asideMeta}>
                Skipped steps: {data.profileCompleteness.skippedSteps.join(", ")} (kept unknown)
              </p>
            ) : null}
            <div className={styles.linkList}>
              {data.profileCompleteness.missingDomains.includes("household") ? (
                <Link href="/onboarding/household" className={styles.inlineLinkCta}>
                  Complete Household Profile →
                </Link>
              ) : null}
              {data.profileCompleteness.missingDomains.includes("home") ||
              data.indoorGuidance?.homeContextStatus === "not_provided" ? (
                <Link href="/onboarding/home" className={styles.inlineLinkCta}>
                  Complete Home Profile →
                </Link>
              ) : null}
              {data.profileCompleteness.missingDomains.includes("routine") ? (
                <Link href="/onboarding/routine" className={styles.inlineLinkCta}>
                  Complete Routine Profile →
                </Link>
              ) : null}
              <Link href="/onboarding/welcome" className={styles.secondaryTextLink}>
                Revisit Guided Setup
              </Link>
            </div>
          </div>
        ) : (
          <p className={styles.asideMeta}>Checking confirmed preferences…</p>
        )}
      </Card>
    </div>
  );

  return (
    <AppShell
      badgeText={shellBadge}
      footerText="BreatheWise AI · Daily Action Plan · CPCB Air-Quality Context"
      aside={sidebar}
    >
      <div
        className={styles.mainStack}
        aria-busy={status === "loading" || status === "refreshing"}
      >
        <p className={styles.srOnly} aria-live="polite">
          {status === "refreshing"
            ? "Refreshing your daily plan and live outdoor CPCB telemetry."
            : ""}
        </p>
        <AtmosphericBackdropHero
          stage="completion"
          location={session.draft.visualLocation}
          variant="backdrop"
          size="compact"
          eyebrow="Daily Routine Engine"
          title={
            data?.dailyPlan.summaryHeadline ??
            "CPCB-Grounded Daily Exposure Guidance"
          }
          subtitle={
            data?.locationContext.city
              ? `${data.locationContext.city}${data.locationContext.state ? `, ${data.locationContext.state}` : ""} · Verified local air-quality routine plan`
              : "Evaluating CPCB station status and confirmed preferences."
          }
        />

        <div className={styles.pageIntroRow}>
          <h1 className={styles.title}>Daily Routine Plan</h1>
          <p className={styles.lead}>
            {data?.dailyPlan.nonMedicalDisclaimer ??
              "Practical exposure guidance grounded in CPCB outdoor telemetry and confirmed user preferences."}
          </p>
        </div>

        {status === "loading" && !data ? (
          <StatusNotice
            variant="loading"
            title="Assembling your daily air-quality plan…"
            description="Evaluating CPCB station freshness and confirmed profile context."
          />
        ) : null}

        {status === "error" ? (
          <StatusNotice
            variant="error"
            title="Unable to build daily routine plan"
            description={errorReason ?? "Recommendation service error."}
            actionLabel="Retry plan"
            onAction={() => void refresh()}
          />
        ) : null}

        {data?.airQualityState === "STALE" ? (
          <StatusNotice
            variant="info"
            title="STALE READING — Telemetry is 2 to 3 hours old"
            description={
              data.airQuality?.reason ??
              "Refresh outdoor CPCB telemetry before time-sensitive outdoor decisions."
            }
            actionLabel="Refresh plan"
            onAction={() => void refresh()}
          />
        ) : null}

        {data?.airQualityState === "UNAVAILABLE" ? (
          <StatusNotice
            variant="info"
            title="Outdoor AQI Telemetry Unavailable"
            description={
              data.airQuality?.reason ??
              "Required CPCB inputs are unavailable; cautious fallback guidance is shown."
            }
          />
        ) : null}

        {data?.aiEnhancement?.mode === "ai_enhanced" ? (
          <Card
            as="section"
            aria-label="Personalized daily brief"
            variant="glass"
            padding="md"
            className={styles.aiSummaryCard}
          >
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Personalized Daily Brief</h2>
              <Badge tone="primary">AI-Personalized Guidance</Badge>
            </div>
            {data.aiEnhancement.personalizedSummary ? (
              <p className={styles.actionGuidance}>
                {data.aiEnhancement.personalizedSummary}
              </p>
            ) : null}
            {data.aiEnhancement.pollutantExplanation ? (
              <p className={styles.actionRationale}>
                <strong>Pollutant Context:</strong>{" "}
                {data.aiEnhancement.pollutantExplanation}
              </p>
            ) : null}
            {data.aiEnhancement.precautionNote ? (
              <p className={styles.actionRationale}>
                <strong>Safety Note:</strong> {data.aiEnhancement.precautionNote}
              </p>
            ) : null}
          </Card>
        ) : null}

        {data?.aiEnhancement?.mode === "deterministic_fallback" ? (
          <StatusNotice
            variant="info"
            title="Standard Rule-Based Plan Active"
            description="Personalized AI guidance is temporarily unavailable, so this plan uses verified rule-based guidance grounded in outdoor telemetry."
          />
        ) : null}

        {data ? (
          <>
            {data.unifiedPlan ? (
              <UnifiedActionPlanSection
                unifiedPlan={data.unifiedPlan}
                aiEnhancement={data.aiEnhancement}
              />
            ) : null}
            {data.p1Guidance ? (
              <P1RoutineGuidanceSection
                guidance={data.p1Guidance}
                aiEnhancement={data.aiEnhancement}
              />
            ) : null}
            <DailyPlanTimeline
              slots={data.dailyPlan.slots}
              aiEnhancement={data.aiEnhancement}
            />
            {data.indoorGuidance ? (
              <IndoorGuidanceSection
                indoorGuidance={data.indoorGuidance}
                aiEnhancement={data.aiEnhancement}
              />
            ) : null}
            {data.sustainabilityGuidance ? (
              <SustainabilitySection
                sustainabilityGuidance={data.sustainabilityGuidance}
                aiEnhancement={data.aiEnhancement}
                sustainabilityInput={sustainabilityInput}
                isRefreshing={status === "refreshing"}
                onEstimateImpact={updateSustainabilityInput}
              />
            ) : null}
            <ContextualRecommendations items={data.contextualRecommendations} />
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
