"use client";

import { useRef, useState, type FormEvent } from "react";
import { Badge } from "@/frontend/components/ui/Badge";
import { Button } from "@/frontend/components/ui/Button";
import { Card } from "@/frontend/components/ui/Card";
import { Input } from "@/frontend/components/ui/Input";
import {
  setDailyActionStatus,
  useOnboardingSession,
} from "@/frontend/services/onboarding-context.client";
import type { UiTone } from "@/shared/types/common";
import type {
  DailyRoutineAiEnhancement,
  DailySustainabilityGuidanceResponse,
  RecommendationSeverity,
  SustainabilityCategory,
  SustainabilityInput,
} from "@/shared/types/routine";
import styles from "./DailyPlanView.module.css";

export interface SustainabilitySectionProps {
  sustainabilityGuidance: DailySustainabilityGuidanceResponse;
  aiEnhancement?: DailyRoutineAiEnhancement | null;
  sustainabilityInput?: SustainabilityInput;
  isRefreshing?: boolean;
  onEstimateImpact?: (nextInput: SustainabilityInput | undefined) => void;
}

const SEVERITY_TO_TONE: Record<RecommendationSeverity, UiTone> = {
  critical: "error",
  high: "tertiary",
  moderate: "secondary",
  info: "primary",
};

const CATEGORY_LABELS: Record<SustainabilityCategory, string> = {
  public_transport: "Public Transit",
  carpool: "Carpooling",
  trip_consolidation: "Trip Consolidation",
  sustainable_home: "Eco Home",
  lifestyle: "Daily Lifestyle",
};

/**
 * Displays deterministic P3 sustainability guidance (public transport, carpooling,
 * trip consolidation, eco-home, daily lifestyle) and transparent CO2e impact estimates.
 */
export function SustainabilitySection({
  sustainabilityGuidance,
  aiEnhancement,
  sustainabilityInput,
  isRefreshing = false,
  onEstimateImpact,
}: SustainabilitySectionProps) {
  const session = useOnboardingSession();
  const isAiEnhanced = aiEnhancement?.mode === "ai_enhanced";
  const { impactEstimate } = sustainabilityGuidance;

  const [distanceDraft, setDistanceDraft] = useState<string>(
    sustainabilityInput?.commuteDistanceKm !== undefined
      ? String(sustainabilityInput.commuteDistanceKm)
      : ""
  );
  const [roundTripDraft, setRoundTripDraft] = useState<boolean>(
    Boolean(sustainabilityInput?.isRoundTrip)
  );
  const [occupantsDraft, setOccupantsDraft] = useState<string>(
    String(sustainabilityInput?.carpoolOccupants ?? 2)
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const distanceInputRef = useRef<HTMLInputElement>(null);

  const canEnterDistance =
    Boolean(onEstimateImpact) &&
    impactEstimate.baselineMode === "Private Car / Cab" &&
    (impactEstimate.status === "missing_distance" ||
      impactEstimate.status === "zero_or_invalid_distance" ||
      impactEstimate.status === "calculated");

  function handleTogglePlanned(id: string) {
    const isCurrentlyPlanned =
      session.dailyActionStatuses[id] === "planned" ||
      session.dailyActionStatuses[id] === "completed";
    setDailyActionStatus(id, isCurrentlyPlanned ? null : "planned");
  }

  function handleEstimateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onEstimateImpact) {
      return;
    }

    const parsedDistance = Number(distanceDraft.trim());
    if (
      !distanceDraft.trim() ||
      !Number.isFinite(parsedDistance) ||
      parsedDistance <= 0 ||
      parsedDistance > 200
    ) {
      setValidationError(
        "Enter a valid trip distance greater than 0 and up to 200 km."
      );
      distanceInputRef.current?.focus();
      return;
    }

    const parsedOccupants = Number(occupantsDraft);
    const validOccupants =
      Number.isInteger(parsedOccupants) &&
      parsedOccupants >= 2 &&
      parsedOccupants <= 6
        ? parsedOccupants
        : 2;

    setValidationError(null);
    onEstimateImpact({
      commuteDistanceKm: Math.round(parsedDistance * 100) / 100,
      isRoundTrip: roundTripDraft,
      ...(impactEstimate.baselineMode === "Private Car / Cab"
        ? { carpoolOccupants: validOccupants }
        : {}),
    });
  }

  function handleClearEstimate() {
    setDistanceDraft("");
    setRoundTripDraft(false);
    setValidationError(null);
    onEstimateImpact?.(undefined);
  }

  return (
    <section
      aria-label="Sustainable alternatives and estimated impact"
      className={styles.contextualSection}
    >
      <div className={styles.sectionHeader}>
        <h2 className={styles.sectionTitle}>Sustainable Alternatives &amp; Impact</h2>
        <Badge tone="primary">
          {isAiEnhanced ? "AI-Personalized" : "Rule-Based Guidance"}
        </Badge>
      </div>

      <p className={styles.lead}>{sustainabilityGuidance.summaryHeadline}</p>

      <div className={styles.indoorNotice} role="note">
        <strong>Estimate Notice:</strong> {sustainabilityGuidance.estimateDisclaimer}
      </div>

      {isAiEnhanced && aiEnhancement?.sustainabilitySummary ? (
        <div className={styles.aiSlotInsight}>
          <span className={styles.aiSlotLabel}>
            Personalized Sustainability Overview
          </span>
          <p className={styles.aiSlotText}>{aiEnhancement.sustainabilitySummary}</p>
        </div>
      ) : null}

      {sustainabilityGuidance.recommendations.length > 0 ? (
        <div className={styles.contextualGrid}>
          {sustainabilityGuidance.recommendations.map((item) => {
            const aiNote = isAiEnhanced
              ? aiEnhancement?.sustainabilityCategoryNotes?.[item.category]
              : undefined;
            const isPlanned =
              session.dailyActionStatuses[item.id] === "planned" ||
              session.dailyActionStatuses[item.id] === "completed";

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

                <div className={styles.checklistRow}>
                  <button
                    type="button"
                    aria-pressed={isPlanned}
                    className={`${styles.checklistBtn} ${
                      isPlanned ? styles.checklistBtnActive : ""
                    }`}
                    onClick={() => handleTogglePlanned(item.id)}
                  >
                    {isPlanned ? "Planned this session ✓" : "Plan for today"}
                  </button>
                  <span className={styles.actionRationale}>
                    Saved for this session across pages
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card as="div" variant="tonal" padding="md">
          <p className={styles.actionGuidance}>
            No extra sustainability actions required right now for the active
            profile context.
          </p>
        </Card>
      )}

      <Card
        as="div"
        variant="glass"
        padding="md"
        className={styles.impactCard}
      >
        <div className={styles.sectionHeader}>
          <h3 className={styles.actionTitle}>
            Environmental Impact Awareness
          </h3>
          <Badge tone="tertiary">{impactEstimate.measurementLabel}</Badge>
        </div>

        {canEnterDistance ? (
          <form
            className={styles.impactForm}
            onSubmit={handleEstimateSubmit}
            noValidate
          >
            <div className={styles.impactFormRow}>
              <Input
                inputRef={distanceInputRef}
                label="One-way trip distance (km)"
                type="number"
                inputMode="decimal"
                min="0.5"
                max="200"
                step="0.5"
                placeholder="e.g. 12"
                value={distanceDraft}
                onChange={(e) => setDistanceDraft(e.target.value)}
                hint="Optional; used only to compute an assumption-based operational CO2 estimate."
                error={validationError ?? undefined}
              />

              {impactEstimate.baselineMode === "Private Car / Cab" ? (
                <div className={styles.selectField}>
                  <label
                    className={styles.selectLabel}
                    htmlFor="p3-carpool-occupants"
                  >
                    Carpool riders
                  </label>
                  <select
                    id="p3-carpool-occupants"
                    aria-label="Carpool riders"
                    className={styles.selectControl}
                    value={occupantsDraft}
                    onChange={(e) => setOccupantsDraft(e.target.value)}
                  >
                    <option value="2">2 riders (1+1)</option>
                    <option value="3">3 riders</option>
                    <option value="4">4 riders</option>
                  </select>
                </div>
              ) : null}
            </div>

            <div className={styles.impactActionsRow}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={roundTripDraft}
                  onChange={(e) => setRoundTripDraft(e.target.checked)}
                />
                <span>Round trip (×2 distance)</span>
              </label>

              <div className={styles.impactButtons}>
                <Button type="submit" size="sm" isLoading={isRefreshing}>
                  Calculate estimate
                </Button>
                {sustainabilityInput ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleClearEstimate}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>
          </form>
        ) : null}

        {impactEstimate.status === "calculated" ? (
          <div className={styles.impactDetails}>
            <div className={styles.scenarioList}>
              {impactEstimate.scenarios.map((scenario) => (
                <div key={scenario.id} className={styles.scenarioRow}>
                  <div className={styles.scenarioCopy}>
                    <span className={styles.actionTitle}>{scenario.label}</span>
                    <span className={styles.actionRationale}>
                      Baseline: {scenario.baselineScenario} vs Alternative:{" "}
                      {scenario.alternativeScenario}
                    </span>
                    <span className={styles.actionRationale}>
                      Basis: {scenario.explanation}
                    </span>
                  </div>
                  <Badge tone="primary">
                    ~{scenario.estimatedSavingsKgCo2} {scenario.unit}
                  </Badge>
                </div>
              ))}
            </div>

            <div className={styles.assumptionsBox}>
              <span className={styles.aiSlotLabel}>Assumptions &amp; Sources</span>
              <ul className={styles.supportingList}>
                {impactEstimate.assumptions.map((line) => (
                  <li key={line} className={styles.supportingItem}>
                    {line}
                  </li>
                ))}
                {impactEstimate.factorReferences.map((ref) => (
                  <li key={ref.modeLabel} className={styles.supportingItem}>
                    {ref.modeLabel}: {ref.factorKgCo2PerKm} {ref.unit} —{" "}
                    {ref.source} ({ref.pageOrTable}, {ref.referenceYear}) ·{" "}
                    <a
                      href={ref.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.secondaryTextLink}
                    >
                      Source PDF
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <p className={styles.actionRationale}>
            {impactEstimate.reason ??
              "Enter an optional commute distance alongside a confirmed commute mode to preview estimated CO2 differences."}
          </p>
        )}
      </Card>
    </section>
  );
}
