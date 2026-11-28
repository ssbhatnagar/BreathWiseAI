"use client";

import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import type { UiTone } from "@/shared/types/common";
import type {
  DailyIndoorGuidanceResponse,
  DailyRoutineAiEnhancement,
  IndoorGuidanceCategory,
  RecommendationSeverity,
} from "@/shared/types/routine";
import styles from "./DailyPlanView.module.css";

export interface IndoorGuidanceSectionProps {
  indoorGuidance: DailyIndoorGuidanceResponse;
  aiEnhancement?: DailyRoutineAiEnhancement | null;
}

const SEVERITY_TO_TONE: Record<RecommendationSeverity, UiTone> = {
  critical: "error",
  high: "tertiary",
  moderate: "secondary",
  info: "primary",
};

const CATEGORY_LABELS: Record<IndoorGuidanceCategory, string> = {
  general_precaution: "General Precaution",
  ventilation: "Ventilation",
  purifier: "Air Purifier",
  emission_source: "Indoor Sources",
};

/**
 * Displays prioritized indoor environment precautions anchored in outdoor telemetry
 * without claiming indoor measurements, paired with optional validated AI insights.
 */
export function IndoorGuidanceSection({
  indoorGuidance,
  aiEnhancement,
}: IndoorGuidanceSectionProps) {
  const isAiEnhanced = aiEnhancement?.mode === "ai_enhanced";

  if (indoorGuidance.recommendations.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Indoor environment guidance"
      className={styles.contextualSection}
    >
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Indoor Environment Guidance</h2>
        <Badge tone="secondary">
          {isAiEnhanced ? "AI-Personalized" : "Rule-Based Guidance"}
        </Badge>
      </div>

      <p className={styles.lead}>{indoorGuidance.summaryHeadline}</p>

      <div className={styles.indoorNotice} role="note">
        <strong>Measurement Notice:</strong> {indoorGuidance.measurementNotice}
      </div>

      {isAiEnhanced && aiEnhancement?.indoorSummary ? (
        <div className={styles.aiSlotInsight}>
          <span className={styles.aiSlotLabel}>Personalized Indoor Overview</span>
          <p className={styles.aiSlotText}>{aiEnhancement.indoorSummary}</p>
        </div>
      ) : null}

      <div className={styles.contextualGrid}>
        {indoorGuidance.recommendations.map((item) => {
          const aiNote = isAiEnhanced
            ? aiEnhancement?.indoorCategoryNotes?.[item.category]
            : undefined;

          return (
            <Card
              key={item.id}
              as="article"
              variant="tonal"
              padding="md"
              className={styles.contextualCard}
            >
              <div className={styles.slotHeader}>
                <Badge tone={SEVERITY_TO_TONE[item.severity]}>
                  {CATEGORY_LABELS[item.category]}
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

              {aiNote ? (
                <div className={styles.aiSlotInsight}>
                  <span className={styles.aiSlotLabel}>Personalized Note</span>
                  <p className={styles.aiSlotText}>{aiNote}</p>
                </div>
              ) : null}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
