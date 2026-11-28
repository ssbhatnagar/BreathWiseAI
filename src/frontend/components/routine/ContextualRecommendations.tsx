"use client";

import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import { StatusNotice } from "@/frontend/components/ui/StatusNotice";
import type { UiTone } from "@/shared/types/common";
import type {
  RecommendationItem,
  RecommendationSeverity,
} from "@/shared/types/routine";
import styles from "./DailyPlanView.module.css";

export interface ContextualRecommendationsProps {
  items: RecommendationItem[];
}

const SEVERITY_TO_TONE: Record<RecommendationSeverity, UiTone> = {
  critical: "error",
  high: "tertiary",
  moderate: "secondary",
  info: "neutral",
};

/**
 * Renders secondary contextual recommendation cards deduplicated against the daily plan.
 */
export function ContextualRecommendations({
  items,
}: ContextualRecommendationsProps) {
  return (
    <section
      aria-label="Contextual recommendations"
      className={styles.contextualSection}
    >
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Contextual Recommendations</h2>
        <span className={styles.countMeta}>{items.length} active</span>
      </div>

      {items.length === 0 ? (
        <StatusNotice
          variant="empty"
          title="No additional contextual alerts right now."
          description="All currently triggered guidance is represented in your consolidated daily plan above."
        />
      ) : (
        <div className={styles.contextualGrid}>
          {items.map((item) => (
            <Card
              key={item.id}
              as="article"
              variant="tonal"
              padding="md"
              className={styles.contextualCard}
            >
              <div className={styles.slotHeader}>
                <Badge tone={SEVERITY_TO_TONE[item.severity]}>
                  {item.category.replace("_", " ")}
                </Badge>
                {item.cautionTag ? (
                  <span className={styles.cautionPill}>
                    {item.cautionTag.replace("_", " ")}
                  </span>
                ) : null}
              </div>
              <h3 className={styles.actionTitle}>{item.title}</h3>
              <p className={styles.actionGuidance}>{item.guidance}</p>
              <p className={styles.actionRationale}>Basis: {item.rationale}</p>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
