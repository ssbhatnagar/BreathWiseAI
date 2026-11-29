"use client";

import Link from "next/link";
import { Badge } from "@/frontend/components/ui/Badge";
import { Card } from "@/frontend/components/ui/Card";
import {
  setDailyActionStatus,
  useOnboardingSession,
} from "@/frontend/services/onboarding-context.client";
import type { UiTone } from "@/shared/types/common";
import type {
  DailyActionStatusValue,
  DailyRoutineAiEnhancement,
  UnifiedActionPlanResponse,
  UnifiedEvidenceSourceTag,
  UnifiedPillarTag,
  UnifiedPriorityLevel,
} from "@/shared/types/routine";
import styles from "./DailyPlanView.module.css";

export interface UnifiedActionPlanSectionProps {
  unifiedPlan: UnifiedActionPlanResponse;
  aiEnhancement?: DailyRoutineAiEnhancement | null;
}

const PILLAR_LABELS: Record<UnifiedPillarTag, string> = {
  routine: "Daily Routine",
  indoor: "Indoor Air",
  sustainability: "Sustainability",
};

const PRIORITY_LABELS: Record<UnifiedPriorityLevel, string> = {
  urgent: "Urgent Focus",
  recommended: "Recommended",
  optional: "Optional",
};

const PRIORITY_TONE: Record<UnifiedPriorityLevel, UiTone> = {
  urgent: "error",
  recommended: "primary",
  optional: "secondary",
};

const EVIDENCE_LABELS: Record<UnifiedEvidenceSourceTag, string> = {
  verified_environment: "Verified Outdoor Data",
  user_profile: "Confirmed Profile & Notes",
  both: "Outdoor Data + Your Profile",
};

const STATUS_ACTIONS: ReadonlyArray<{
  value: DailyActionStatusValue;
  label: string;
  activeLabel: string;
}> = [
  { value: "planned", label: "Plan", activeLabel: "Planned ✓" },
  { value: "completed", label: "Done", activeLabel: "Done ✓" },
  { value: "skipped", label: "Skip", activeLabel: "Skipped" },
];

/**
 * Displays the unified cross-pillar personalized environmental action plan combining
 * outdoor telemetry, daily routine, indoor protection, sustainability habits, and user custom notes.
 */
export function UnifiedActionPlanSection({
  unifiedPlan,
  aiEnhancement,
}: UnifiedActionPlanSectionProps) {
  const session = useOnboardingSession();
  const isAiEnhanced = aiEnhancement?.mode === "ai_enhanced";
  const overviewNote = aiEnhancement?.unifiedOverviewNote;

  function handleStatusClick(actionId: string, next: DailyActionStatusValue) {
    const current = session.dailyActionStatuses[actionId];
    setDailyActionStatus(actionId, current === next ? null : next);
  }

  return (
    <section
      aria-label="Unified Personalized Environmental Action Plan"
      className={styles.sectionBlock}
    >
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>
          Unified Personalized Environmental Plan
        </h2>
        <Badge tone={isAiEnhanced ? "primary" : "neutral"}>
          {isAiEnhanced
            ? "Rule-Based + AI Synthesis"
            : "Verified Rule-Based Synthesis"}
        </Badge>
      </div>

      <Card as="div" variant="glass" padding="md">
        <div className={styles.impactDetails}>
          <p className={styles.actionGuidance}>{unifiedPlan.situationOverview}</p>
          <p className={styles.actionRationale}>
            <strong>Environmental Context:</strong>{" "}
            {unifiedPlan.environmentalContextSummary}
          </p>

          {overviewNote ? (
            <div className={styles.aiSlotInsight}>
              <span className={styles.aiSlotLabel}>
                AI-Personalized Cross-Pillar Brief
              </span>
              <p className={styles.aiSlotText}>{overviewNote}</p>
            </div>
          ) : null}

          <div className={styles.legendRow} aria-label="Evidence transparency">
            <span className={styles.legendChip}>
              Outdoor telemetry: Live/recent CPCB readings
            </span>
            <span className={styles.legendChip}>
              Profile facts: Confirmed inputs &amp; custom notes
            </span>
            <span className={styles.legendChip}>
              {isAiEnhanced
                ? "AI personalization: Grounded in verified data"
                : "Rule-based logic: Active without AI fallback gaps"}
            </span>
          </div>
        </div>
      </Card>

      {unifiedPlan.recognizedCustomNotes.length > 0 ? (
        <div className={styles.notesGrid}>
          {unifiedPlan.recognizedCustomNotes.map((note) => (
            <div key={note.domain} className={styles.noteCard}>
              <span className={styles.subBadge}>
                {PILLAR_LABELS[note.domain]} · {note.label}
              </span>
              <p className={styles.actionGuidance}>&ldquo;{note.excerpt}&rdquo;</p>
            </div>
          ))}
        </div>
      ) : null}

      {unifiedPlan.conflictResolutionsApplied.length > 0 ? (
        <Card as="div" variant="tonal" padding="md">
          <div className={styles.impactDetails}>
            <span className={styles.subBadge}>Conflict Checks Applied</span>
            <ul className={styles.actionDetailList}>
              {unifiedPlan.conflictResolutionsApplied.map((resolution, idx) => (
                <li key={idx}>{resolution}</li>
              ))}
            </ul>
          </div>
        </Card>
      ) : null}

      {unifiedPlan.improvementOpportunities.length > 0 ? (
        <div className={styles.opportunityGrid}>
          {unifiedPlan.improvementOpportunities.map((opportunity) => (
            <Card key={opportunity.id} as="article" variant="tonal" padding="md">
              <div className={styles.actionHeader}>
                <Badge tone="secondary">
                  {PILLAR_LABELS[opportunity.pillar]}
                </Badge>
                <span className={styles.subBadge}>
                  {opportunity.feasibility}
                </span>
              </div>
              <h3 className={styles.actionTitle}>{opportunity.headline}</h3>
              <p className={styles.actionRationale}>{opportunity.rationale}</p>
            </Card>
          ))}
        </div>
      ) : null}

      {unifiedPlan.prioritizedActions.length > 0 ? (
        <div className={styles.unifiedActionList}>
          {unifiedPlan.prioritizedActions.map((item, index) => {
            const activeStatus = session.dailyActionStatuses[item.id];
            return (
              <Card key={item.id} as="article" variant="glass" padding="md">
                <div className={styles.actionHeader}>
                  <Badge tone={PRIORITY_TONE[item.priority]}>
                    {index + 1}. {PRIORITY_LABELS[item.priority]}
                  </Badge>
                  <Badge tone="secondary">{PILLAR_LABELS[item.pillar]}</Badge>
                  <span className={styles.subBadge}>
                    {EVIDENCE_LABELS[item.supportingEvidence.sourceTag]}
                  </span>
                </div>

                <h3 className={styles.actionTitle}>{item.title}</h3>
                <p className={styles.actionGuidance}>{item.action}</p>

                <div className={styles.actionDetailList}>
                  <p>
                    <strong>Why relevant to you:</strong> {item.whyRelevant}
                  </p>
                  <p>
                    <strong>Supporting evidence:</strong>{" "}
                    {item.supportingEvidence.detail}
                  </p>
                  <p>
                    <strong>Next step:</strong> {item.nextStep}
                  </p>
                  <p>
                    <strong>Limitations:</strong> {item.limitations}
                  </p>
                </div>

                <div className={styles.actionStatusRow}>
                  {STATUS_ACTIONS.map((statusOption) => {
                    const active = activeStatus === statusOption.value;
                    return (
                      <button
                        key={statusOption.value}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.statusChoiceBtn} ${
                          active ? styles.statusChoiceBtnActive : ""
                        }`}
                        onClick={() =>
                          handleStatusClick(item.id, statusOption.value)
                        }
                      >
                        {active ? statusOption.activeLabel : statusOption.label}
                      </button>
                    );
                  })}
                  <span className={styles.actionRationale}>
                    Saved for this session across pages
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {unifiedPlan.missingInformationNotices.length > 0 ? (
        <div className={styles.gapCard}>
          <span className={styles.subBadge}>Unconfirmed Context &amp; Gaps</span>
          <ul className={styles.actionDetailList}>
            {unifiedPlan.missingInformationNotices.map((notice, idx) => (
              <li key={idx}>{notice}</li>
            ))}
          </ul>
          <div className={styles.legendRow}>
            <Link href="/onboarding/location" className={styles.inlineLinkCta}>
              Update Location →
            </Link>
            <Link href="/onboarding/home" className={styles.inlineLinkCta}>
              Update Home Profile →
            </Link>
            <Link href="/onboarding/routine" className={styles.inlineLinkCta}>
              Update Routine &amp; Sustainability →
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}
