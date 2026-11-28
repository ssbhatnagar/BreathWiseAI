"use client";

import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import type { UiTone } from "@/shared/types/common";
import type {
  DailyPlanSlot,
  RecommendationSeverity,
} from "@/shared/types/routine";
import styles from "./DailyPlanView.module.css";

export interface DailyPlanTimelineProps {
  slots: DailyPlanSlot[];
}

const SEVERITY_TO_TONE: Record<RecommendationSeverity, UiTone> = {
  critical: "error",
  high: "tertiary",
  moderate: "secondary",
  info: "primary",
};

/**
 * Displays the consolidated four-slot P1-C daily action plan with supporting rationale
 * and neutral empty states when a time slot has no applicable rule.
 */
export function DailyPlanTimeline({ slots }: DailyPlanTimelineProps) {
  return (
    <section aria-label="Consolidated daily action plan" className={styles.timelineSection}>
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Consolidated Daily Action Plan</h2>
        <Badge tone="primary">Deterministic Plan</Badge>
      </div>

      <div className={styles.slotGrid}>
        {slots.map((slot) => (
          <Card
            key={slot.slotId}
            as="article"
            variant={slot.primaryAction ? "elevated" : "subtle"}
            padding="md"
            className={styles.slotCard}
          >
            <div className={styles.slotHeader}>
              <span className={styles.slotLabel}>{slot.label}</span>
              {slot.primaryAction ? (
                <Badge
                  tone={SEVERITY_TO_TONE[slot.primaryAction.severity]}
                  className={styles.slotBadge}
                >
                  {slot.primaryAction.severity.toUpperCase()}
                </Badge>
              ) : (
                <Badge tone="neutral" className={styles.slotBadge}>
                  NO ACTION
                </Badge>
              )}
            </div>

            {slot.primaryAction ? (
              <div className={styles.slotBody}>
                <h3 className={styles.actionTitle}>{slot.primaryAction.title}</h3>
                <p className={styles.actionGuidance}>{slot.primaryAction.guidance}</p>
                <p className={styles.actionRationale}>
                  Basis: {slot.primaryAction.rationale}
                </p>

                {slot.supportingActions.length > 0 ? (
                  <ul className={styles.supportingList}>
                    {slot.supportingActions.map((support) => (
                      <li key={support.id} className={styles.supportingItem}>
                        <strong>{support.title}:</strong> {support.guidance}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <p className={styles.emptySlotNote}>
                {slot.emptyStateNote ?? "No action needed for this part of your day."}
              </p>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}
