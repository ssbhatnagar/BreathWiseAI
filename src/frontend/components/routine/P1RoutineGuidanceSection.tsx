"use client";

import Link from "next/link";
import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import { formatDistanceKm } from "@/shared/utils/distance";
import type {
  DailyRoutineAiEnhancement,
  P1LowEmissionGuidanceResponse,
} from "@/shared/types/routine";
import styles from "./DailyPlanView.module.css";

export interface P1RoutineGuidanceSectionProps {
  guidance: P1LowEmissionGuidanceResponse;
  aiEnhancement?: DailyRoutineAiEnhancement | null;
}

function formatObservedIst(observedAt: string | null): string {
  if (!observedAt) {
    return "Timestamp unavailable";
  }
  const parsed = Date.parse(observedAt);
  if (Number.isNaN(parsed)) {
    return observedAt;
  }
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(parsed))} IST`;
}

function formatFreshnessLabel(
  freshness: P1LowEmissionGuidanceResponse["outdoorContext"]["freshness"]
): string {
  if (freshness === "FRESH") return "Current reading";
  if (freshness === "STALE") return "Reading 2–3 hours old";
  if (freshness === "UNAVAILABLE") return "Station reading unavailable";
  return "Location not set yet";
}

/**
 * Displays My Routine Snapshot, Today's Outdoor Guidance (station distance & timestamp),
 * and evidence-filtered Low-Emission Alternatives with separate emissions and AQI dimensions.
 */
export function P1RoutineGuidanceSection({
  guidance,
  aiEnhancement,
}: P1RoutineGuidanceSectionProps) {
  const {
    snapshot,
    outdoorContext,
    outdoorActivityGuidance,
    mobilityAlternatives,
    emissionsImpact,
  } = guidance;
  const isAiEnhanced = aiEnhancement?.mode === "ai_enhanced";

  return (
    <div className={styles.mainStack}>
      <section aria-label="My Routine Snapshot" className={styles.contextualSection}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>My Routine Snapshot</h2>
          <Link href="/onboarding/routine" className={styles.inlineLinkCta}>
            Update routine →
          </Link>
        </div>

        <Card as="div" variant="tonal" padding="md" className={styles.slotCard}>
          <div className={styles.contextualGrid}>
            <div>
              <span className={styles.actionRationale}>Lifestyle &amp; Mobility</span>
              <p className={styles.actionTitle}>
                {snapshot.lifestyleCategory ?? "Lifestyle not specified yet"}
              </p>
              <p className={styles.actionGuidance}>
                Primary mode: {snapshot.primaryMode ?? "Not confirmed yet"}
                {snapshot.mobilityModes.length > 1
                  ? ` · Modes: ${snapshot.mobilityModes.join(", ")}`
                  : ""}
                {snapshot.commuteFrequencyDaysPerWeek !== null
                  ? ` · ${snapshot.commuteFrequencyDaysPerWeek} days/week`
                  : ""}
              </p>
              {snapshot.vehicleOwnership || snapshot.vehicleFuelType ? (
                <p className={styles.actionRationale}>
                  Vehicle:{" "}
                  {[snapshot.vehicleOwnership, snapshot.vehicleFuelType]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
              <p className={styles.actionRationale}>
                Outdoor routines:{" "}
                {snapshot.outdoorActivities.length > 0
                  ? `${snapshot.outdoorActivities.join(", ")}${
                      snapshot.activityFrequency || snapshot.activityTimeWindow
                        ? ` (${[snapshot.activityFrequency, snapshot.activityTimeWindow]
                            .filter(Boolean)
                            .join(" · ")})`
                        : ""
                    }`
                  : "Not specified"}
              </p>
            </div>

            <div>
              <span className={styles.actionRationale}>Distinct Locations</span>
              <ul className={styles.supportingList}>
                <li className={styles.supportingItem}>
                  <strong>Current location:</strong>{" "}
                  {snapshot.currentLocationLabel ?? "Not set yet"}
                </li>
                <li className={styles.supportingItem}>
                  <strong>Home reference:</strong>{" "}
                  {snapshot.homeLocationLabel ?? "Same as Foundation / Not saved separately"}
                </li>
                <li className={styles.supportingItem}>
                  <strong>Regular destination:</strong>{" "}
                  {snapshot.regularDestinationLabel ?? "Optional / Not added"}
                </li>
              </ul>
            </div>
          </div>
        </Card>
      </section>

      <section
        aria-label="Today's Outdoor Guidance"
        className={styles.contextualSection}
      >
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Today&apos;s Outdoor Guidance</h2>
          <Badge tone="tertiary">{formatFreshnessLabel(outdoorContext.freshness)}</Badge>
        </div>

        <Card as="div" variant="glass" padding="md" className={styles.slotCard}>
          <p className={styles.actionTitle}>{outdoorContext.summary}</p>
          <p className={styles.actionRationale}>
            {outdoorContext.stationName
              ? `Station: ${outdoorContext.stationName}${
                  outdoorContext.stationDistanceKm !== null
                    ? ` · ${formatDistanceKm(outdoorContext.stationDistanceKm)} away`
                    : ""
                } · Updated ${formatObservedIst(outdoorContext.observedAt)}${
                  outdoorContext.source ? ` · Source: ${outdoorContext.source}` : ""
                }`
              : outdoorContext.limitations.join(" ")}
          </p>
          <ul className={styles.supportingList}>
            {outdoorContext.limitations.map((limitation) => (
              <li key={limitation} className={styles.supportingItem}>
                {limitation}
              </li>
            ))}
          </ul>
        </Card>

        <div className={styles.contextualGrid}>
          {outdoorActivityGuidance.map((item) => (
            <Card
              key={item.id}
              as="article"
              variant="tonal"
              padding="md"
              className={styles.contextualCard}
            >
              <h3 className={styles.actionTitle}>{item.title}</h3>
              <p className={styles.actionGuidance}>
                <strong>What to do:</strong> {item.whatToDo}
              </p>
              <p className={styles.actionRationale}>
                <strong>Why it fits your routine:</strong> {item.whyRelevant}
              </p>
              <p className={styles.actionRationale}>
                <strong>Supporting context:</strong> {item.supportingInfo}
              </p>
              <p className={styles.actionGuidance}>
                <strong>Next practical step:</strong> {item.nextStep}
              </p>
              <p className={styles.actionRationale}>
                <strong>Assumptions &amp; limits:</strong>{" "}
                {item.assumptionsAndLimitations}
              </p>
            </Card>
          ))}
        </div>
      </section>

      <section
        aria-label="Low-Emission Alternatives"
        className={styles.contextualSection}
      >
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Low-Emission Alternatives</h2>
          <Badge tone="primary">
            {isAiEnhanced ? "AI-Personalized" : "Rule-Based Guidance"}
          </Badge>
        </div>

        {isAiEnhanced && aiEnhancement?.p1LowEmissionSummary ? (
          <div className={styles.aiSlotInsight}>
            <span className={styles.aiSlotLabel}>
              Personalized Routine Overview
            </span>
            <p className={styles.aiSlotText}>
              {aiEnhancement.p1LowEmissionSummary}
            </p>
          </div>
        ) : null}

        <Card as="div" variant="glass" padding="md" className={styles.impactCard}>
          <div className={styles.contextualGrid}>
            <div>
              <h3 className={styles.actionTitle}>
                1. Estimated Emissions Impact
              </h3>
              {emissionsImpact.scenarios.length > 0 ? (
                <ul className={styles.supportingList}>
                  {emissionsImpact.scenarios.map((scenario) => (
                    <li key={scenario.id} className={styles.supportingItem}>
                      <strong>{scenario.label}:</strong> ~
                      {scenario.estimatedSavingsKgCo2} {scenario.unit} (
                      {scenario.explanation})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.actionRationale}>
                  {emissionsImpact.unavailableReasons[0] ??
                    "Emissions comparison unavailable without sufficient travel inputs."}
                </p>
              )}
              {emissionsImpact.scenarios.length > 0 &&
              emissionsImpact.unavailableReasons.length > 0 ? (
                <p className={styles.actionRationale}>
                  {emissionsImpact.unavailableReasons.join(" ")}
                </p>
              ) : null}
            </div>

            <div>
              <h3 className={styles.actionTitle}>
                2. Outdoor Air-Quality Context
              </h3>
              <p className={styles.actionGuidance}>{outdoorContext.summary}</p>
              <p className={styles.actionRationale}>
                {emissionsImpact.separateFromAqiNotice}
              </p>
            </div>
          </div>
        </Card>

        <div className={styles.contextualGrid}>
          {mobilityAlternatives.map((alt) => (
            <Card
              key={alt.id}
              as="article"
              variant={alt.eligibility === "eligible" ? "elevated" : "subtle"}
              padding="md"
              className={styles.contextualCard}
            >
              <div className={styles.slotHeader}>
                <span className={styles.slotLabel}>{alt.label}</span>
                <Badge
                  tone={alt.eligibility === "eligible" ? "primary" : "neutral"}
                >
                  {alt.eligibility === "eligible"
                    ? "Suitable Option"
                    : "Verify or Skip"}
                </Badge>
              </div>
              <h3 className={styles.actionTitle}>{alt.title}</h3>
              <p className={styles.actionGuidance}>
                <strong>What to do:</strong> {alt.whatToDo}
              </p>
              <p className={styles.actionRationale}>
                <strong>Why it fits your routine:</strong> {alt.whyRelevant}
              </p>
              <p className={styles.actionRationale}>
                <strong>Supporting context:</strong> {alt.supportingInfo}
              </p>
              <p className={styles.actionGuidance}>
                <strong>Next practical step:</strong> {alt.nextStep}
              </p>
              <p className={styles.actionRationale}>
                <strong>Assumptions &amp; limits:</strong>{" "}
                {alt.assumptionsAndLimitations}
              </p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
