"use client";

import Link from "next/link";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";
import { ONBOARDING_SCREENS } from "@/frontend/constants/onboarding-flow";
import {
  skipOnboardingStep,
  useOnboardingVisualDraft,
  writeOnboardingDraftPatch,
  type OnboardingUiDraft,
  type PurifierStatusOption,
} from "@/frontend/services/onboarding-context.client";
import { OnboardingScreenLayout } from "./OnboardingScreenLayout";
import styles from "./OnboardingViews.module.css";

const SENSITIVITY_OPTIONS = [
  "Asthma / Sensitive Airways",
  "Cardiac Sensitivity",
  "Seasonal Allergies",
  "Pregnancy Care",
  "Prefer not to say",
] as const;

const HOME_TYPES = [
  {
    value: "Apartment / High-Rise",
    hint: "Subject to vertical plume drafts & stack effects",
  },
  {
    value: "Independent House",
    hint: "Direct perimeter ground-level airflow",
  },
  {
    value: "Other / Multi-level Studio",
    hint: "Mixed natural cross-ventilation properties",
  },
  {
    value: "Balcony / Open Terrace",
    hint: "Direct thermal air exchange & terrace draft",
  },
] as const;

const VENTILATION_OPTIONS = [
  "Windows usually open",
  "Sealed during smog",
] as const;

const PURIFIER_OPTIONS: readonly PurifierStatusOption[] = [
  "Yes, active",
  "Planning to buy",
  "No purifier",
] as const;

const INDOOR_EMISSION_OPTIONS = [
  "Gas / Open Flame Cooking",
  "Incense / Dhoop",
  "Nearby Traffic / Smoke",
  "None of these",
] as const;

const COMMUTE_MODES = [
  "Walking",
  "Cycling",
  "Metro / Rail",
  "Public Bus / Transit",
  "Two-Wheeler / Scooter",
  "Private Car / Cab",
] as const;

const DEPARTURE_WINDOWS = [
  "Before 8:00 AM",
  "8:00 – 10:00 AM",
  "Flexible / Post 10:00 AM",
] as const;

const WORK_MODALITIES = ["Office", "Hybrid", "Remote / Home"] as const;

const OUTDOOR_HABITS = [
  "Morning / Evening Exercise",
  "Errands on Foot",
  "Mostly Indoors",
] as const;

function toggleStringItem(list: string[], item: string): string[] {
  return list.includes(item)
    ? list.filter((entry) => entry !== item)
    : [...list, item];
}

function updateCounter(
  draft: OnboardingUiDraft,
  field: "childrenCount" | "seniorsCount" | "adultsCount",
  delta: number
) {
  const next = Math.max(0, Math.min(12, draft[field] + delta));
  writeOnboardingDraftPatch({ [field]: next });
}

/**
 * Screen 3 — Stitch Household Health Profile UI controls (presentation-only draft state).
 */
export function OnboardingHouseholdView() {
  const draft = useOnboardingVisualDraft();
  const screen = ONBOARDING_SCREENS["screen-3-household"];
  const totalMembers =
    draft.childrenCount + draft.seniorsCount + draft.adultsCount;

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Step 2 of 5 · Vulnerability & Household"
      title="Who are you protecting?"
      subtitle="Tailoring onboarding context to household age groups and respiratory sensitivities."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="compact"
          eyebrow="Visual Metaphor"
          title="Family Protection Context"
          subtitle="Same landmark persists cleanly across every step."
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Household Residents</h2>
            <span
              className={styles.pillAccent}
              data-testid="household-total-badge"
            >
              {totalMembers} MEMBERS SELECTED
            </span>
          </div>

          <div className={styles.itemCard}>
            <div className={styles.itemCopy}>
              <span className={styles.itemTitle}>
                Children &amp; Infants (&lt; 12 yrs)
              </span>
              <span className={styles.subBadge}>High Respiratory Volume</span>
            </div>
            <div className={styles.stepper}>
              <button
                type="button"
                aria-label="Decrease children count"
                className={styles.stepperBtn}
                onClick={() => updateCounter(draft, "childrenCount", -1)}
              >
                −
              </button>
              <span className={styles.stepperValue}>{draft.childrenCount}</span>
              <button
                type="button"
                aria-label="Increase children count"
                className={`${styles.stepperBtn} ${styles.stepperBtnPrimary}`}
                onClick={() => updateCounter(draft, "childrenCount", 1)}
              >
                +
              </button>
            </div>
          </div>

          <div className={styles.itemCard}>
            <div className={styles.itemCopy}>
              <span className={styles.itemTitle}>
                Seniors &amp; Elders (60+ yrs)
              </span>
              <span className={styles.subBadge}>Cardio-Vascular Sensitive</span>
            </div>
            <div className={styles.stepper}>
              <button
                type="button"
                aria-label="Decrease seniors count"
                className={styles.stepperBtn}
                onClick={() => updateCounter(draft, "seniorsCount", -1)}
              >
                −
              </button>
              <span className={styles.stepperValue}>{draft.seniorsCount}</span>
              <button
                type="button"
                aria-label="Increase seniors count"
                className={`${styles.stepperBtn} ${styles.stepperBtnPrimary}`}
                onClick={() => updateCounter(draft, "seniorsCount", 1)}
              >
                +
              </button>
            </div>
          </div>

          <div className={styles.itemCard}>
            <div className={styles.itemCopy}>
              <span className={styles.itemTitle}>
                Adults &amp; Commuters (18–59 yrs)
              </span>
              <span className={styles.subBadge}>Daily Transit Exposure</span>
            </div>
            <div className={styles.stepper}>
              <button
                type="button"
                aria-label="Decrease adults count"
                className={styles.stepperBtn}
                onClick={() => updateCounter(draft, "adultsCount", -1)}
              >
                −
              </button>
              <span className={styles.stepperValue}>{draft.adultsCount}</span>
              <button
                type="button"
                aria-label="Increase adults count"
                className={`${styles.stepperBtn} ${styles.stepperBtnPrimary}`}
                onClick={() => updateCounter(draft, "adultsCount", 1)}
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Clinical Vulnerabilities</h2>
            <span className={styles.sectionEyebrow}>Optional Chips</span>
          </div>
          <div className={styles.chipGroup}>
            {SENSITIVITY_OPTIONS.map((item) => {
              const active = draft.sensitivities.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${active ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({
                      sensitivities: toggleStringItem(draft.sensitivities, item),
                    })
                  }
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.ctaRow}>
          <Link href="/onboarding/home" className={styles.primaryLinkCta}>
            Continue to Home Environment →
          </Link>
          <Link
            href="/onboarding/home"
            className={styles.secondaryLinkCta}
            onClick={() => skipOnboardingStep("household")}
          >
            Skip for now
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}

/**
 * Screen 4 — Stitch Home & Indoor Protection UI controls (no P2 calculations or persistence).
 */
export function OnboardingHomeView() {
  const draft = useOnboardingVisualDraft();
  const screen = ONBOARDING_SCREENS["screen-4-home"];

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Step 3 of 5 · Home Context"
      title="Your Home & Indoor Environment"
      subtitle="Select building architecture, window habits, and indoor equipment preferences."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="compact"
          eyebrow="UI Preference Capture"
          title="Home Context Preview"
          subtitle="No indoor calculations or sensor feeds run in this slice."
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>A. Home Architecture</h2>
            <span className={styles.sectionEyebrow}>Single Select</span>
          </div>
          <div
            role="radiogroup"
            aria-label="Home Architecture"
            className={styles.optionGrid}
          >
            {HOME_TYPES.map((option) => {
              const checked = draft.homeType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`${styles.optionButton} ${checked ? styles.optionButtonActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({ homeType: option.value })
                  }
                >
                  <span className={styles.itemTitle}>{option.value}</span>
                  <span className={styles.itemMeta}>{option.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>B. Natural Ventilation</h2>
            <span className={styles.sectionEyebrow}>Openings</span>
          </div>
          <div className={styles.chipGroup}>
            {VENTILATION_OPTIONS.map((option) => {
              const active = draft.ventilationPreference === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${active ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({ ventilationPreference: option })
                  }
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>C. Air Purifier Status</h2>
            <span className={styles.pillAccent}>Single Select</span>
          </div>
          <div
            role="radiogroup"
            aria-label="Air Purifier Status"
            className={styles.chipGroup}
          >
            {PURIFIER_OPTIONS.map((option) => {
              const checked = draft.purifierStatus === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`${styles.toggleChip} ${checked ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({
                      purifierStatus: option,
                      hasAirPurifier: option === "Yes, active",
                    })
                  }
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>D. Indoor Emission Sources</h2>
            <span className={styles.sectionEyebrow}>Select All That Apply</span>
          </div>
          <div className={styles.chipGroup}>
            {INDOOR_EMISSION_OPTIONS.map((source) => {
              const active = draft.indoorEmissions.includes(source);
              return (
                <button
                  key={source}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${active ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({
                      indoorEmissions: toggleStringItem(
                        draft.indoorEmissions,
                        source
                      ),
                    })
                  }
                >
                  {source}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.ctaRow}>
          <Link href="/onboarding/routine" className={styles.primaryLinkCta}>
            Continue to Routine →
          </Link>
          <Link
            href="/onboarding/routine"
            className={styles.secondaryLinkCta}
            onClick={() => skipOnboardingStep("home")}
          >
            Skip for now
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}

/**
 * Screen 5 — Stitch Lifestyle & Daily Routine UI controls (no P3 computation or fabricated metrics).
 */
export function OnboardingRoutineView() {
  const draft = useOnboardingVisualDraft();
  const screen = ONBOARDING_SCREENS["screen-5-routine"];

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Step 4 of 5 · Lifestyle & Routines"
      title="How does your day unfold?"
      subtitle="Capture daily commute and outdoor habits so future modules align with your routine."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={draft.visualLocation}
          size="compact"
          eyebrow="Routine Horizon"
          title={draft.visualLocation?.city ?? "Daily Commute Context"}
          subtitle="Preferences stay in memory until upcoming guidance slices."
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>1. Primary Commute Mode</h2>
            <span className={styles.sectionEyebrow}>Select one</span>
          </div>
          <div
            role="radiogroup"
            aria-label="Primary Commute Mode"
            className={styles.optionGrid}
          >
            {COMMUTE_MODES.map((mode) => {
              const checked = draft.commuteMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`${styles.optionButton} ${checked ? styles.optionButtonActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({ commuteMode: mode })
                  }
                >
                  <span className={styles.itemTitle}>{mode}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>2. Departure Window</h2>
            <span className={styles.sectionEyebrow}>Schedule Preference</span>
          </div>
          <div className={styles.chipGroup}>
            {DEPARTURE_WINDOWS.map((windowLabel) => {
              const active = draft.departureWindow === windowLabel;
              return (
                <button
                  key={windowLabel}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${active ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({ departureWindow: windowLabel })
                  }
                >
                  {windowLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>3. Work Modality</h2>
            <span className={styles.sectionEyebrow}>Daily Setting</span>
          </div>
          <div className={styles.chipGroup}>
            {WORK_MODALITIES.map((modality) => {
              const active = draft.workModality === modality;
              return (
                <button
                  key={modality}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${active ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({ workModality: modality })
                  }
                >
                  {modality}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>4. Outdoor Habits</h2>
            <span className={styles.sectionEyebrow}>Routine Focus</span>
          </div>
          <div className={styles.chipGroup}>
            {OUTDOOR_HABITS.map((habit) => {
              const active = draft.outdoorHabit === habit;
              return (
                <button
                  key={habit}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${active ? styles.toggleChipActive : ""
                    }`}
                  onClick={() =>
                    writeOnboardingDraftPatch({ outdoorHabit: habit })
                  }
                >
                  {habit}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.ctaRow}>
          <Link href="/onboarding/review" className={styles.primaryLinkCta}>
            Review Setup →
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}
