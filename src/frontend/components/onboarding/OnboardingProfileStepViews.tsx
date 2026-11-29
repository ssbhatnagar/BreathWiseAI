"use client";

import { useId } from "react";
import Link from "next/link";
import { AtmosphericBackdropHero } from "@/frontend/components/layout";
import { ONBOARDING_SCREENS } from "@/frontend/constants/onboarding-flow";
import {
  homeSlice,
  householdSlice,
  lifestyleSlice,
  selectDerivedHouseholdSummary,
  useAppDispatch,
  useAppSelector,
} from "@/frontend/store";
import { ROUTES } from "@/shared/constants/app";
import {
  ACTIVITY_TIME_WINDOW_OPTIONS,
  CLEANING_HABIT_OPTIONS,
  CROSS_VENTILATION_OPTIONS,
  INDOOR_EMISSION_OPTIONS,
  MAX_CUSTOM_NOTE_LENGTH,
  MAX_HOUSEHOLD_MEMBERS,
  OUTDOOR_ACTIVITY_OPTIONS,
  P1_MOBILITY_MODE_OPTIONS,
  PRACTICAL_CONSTRAINT_OPTIONS,
  RETURN_WINDOW_OPTIONS,
  REVISED_LIFESTYLE_CATEGORY_OPTIONS,
  SENSITIVITY_OPTIONS,
  TRANSPORT_ACCESS_OPTIONS,
  VEHICLE_FUEL_OPTIONS,
  VEHICLE_OWNERSHIP_OPTIONS,
  type CleaningHabitOption,
  type CrossVentilationOption,
  type HouseholdMemberAgeGroup,
  type OutdoorActivityOption,
  type P1MobilityModeOption,
  type PracticalConstraintOption,
  type RevisedLifestyleCategory,
  type SensitivityOption,
} from "@/shared/types/routine";
import { OnboardingScreenLayout } from "./OnboardingScreenLayout";
import styles from "./OnboardingViews.module.css";

const AGE_FIXED_LABELS: Record<HouseholdMemberAgeGroup, string> = {
  adult: "Adult (18–59 yrs)",
  child: "Child (< 12 yrs)",
  senior: "Senior (60+ yrs)",
};

const HOME_TYPES = [
  {
    value: "Apartment / High-Rise",
    hint: "Vertical stack & balcony airflow",
  },
  {
    value: "Independent House",
    hint: "Direct perimeter & ground airflow",
  },
  {
    value: "Other / Multi-level Studio",
    hint: "Mixed multi-level air exchange",
  },
  {
    value: "Balcony / Open Terrace",
    hint: "Open terrace exposure",
  },
] as const;

const VENTILATION_OPTIONS = [
  "Windows usually open",
  "Sealed during smog",
] as const;

const HOME_ROOM_OPTIONS = [1, 2, 3, 4, 5, 6] as const;

const COMMUTE_MODES = [
  "Walking",
  "Cycling",
  "Metro / Rail",
  "Public Bus / Transit",
  "Two-Wheeler / Scooter",
  "Private Car / Cab",
] as const;

const EXTRA_COMMUTE_MODES: readonly P1MobilityModeOption[] = [
  "Electric Vehicle",
  "Carpool",
  "Multiple Modes",
] as const;

const DEPARTURE_WINDOWS = [
  "Before 8:00 AM",
  "8:00 – 10:00 AM",
  "Flexible / Post 10:00 AM",
] as const;

const LIFESTYLE_DESCRIPTIONS: Record<RevisedLifestyleCategory, string> = {
  "Office Worker": "Regular workplace commute & peak-hour travel",
  "Remote Worker": "Works from home with indoor air priority",
  Student: "School/college schedule & flexible campus transit",
  Homemaker: "Daytime indoor comfort, kitchen & local errands",
  Retired: "Daytime home presence & low-strain timing",
  "Outdoor Activities": "Exercise, walks, errands or outdoor sports",
};

function toggleTypedItem<T extends string>(list: readonly T[], item: T): T[] {
  return list.includes(item)
    ? list.filter((entry) => entry !== item)
    : [...list, item];
}

function toggleExclusiveStringItem(
  list: string[],
  item: string,
  exclusiveOption: string
): string[] {
  if (item === exclusiveOption) {
    return list.includes(exclusiveOption) ? [] : [exclusiveOption];
  }
  const withoutExclusive = list.filter((entry) => entry !== exclusiveOption);
  return withoutExclusive.includes(item)
    ? withoutExclusive.filter((entry) => entry !== item)
    : [...withoutExclusive, item];
}

/**
 * Screen 2 — Compact Individual Household Profiles (Add Adult / Child / Senior at top;
 * no Age Group switcher inside card; derived counts replace redundant totals & separate vulnerability sections).
 */
export function OnboardingHouseholdView() {
  const dispatch = useAppDispatch();
  const visualLocation = useAppSelector((s) => s.location.visualLocation);
  const household = useAppSelector((s) => s.household);
  const derived = useAppSelector(selectDerivedHouseholdSummary);
  const screen = ONBOARDING_SCREENS["screen-3-household"];

  const atMemberLimit = household.members.length >= MAX_HOUSEHOLD_MEMBERS;

  function handleAddMember(ageGroup: HouseholdMemberAgeGroup) {
    if (household.members.length >= MAX_HOUSEHOLD_MEMBERS) {
      return;
    }
    const uniqueSuffix =
      typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID().slice(0, 8)
        : String(household.members.length + 1);
    dispatch(
      householdSlice.actions.addHouseholdMemberTop({
        ageGroup,
        id: `member-${Date.now()}-${uniqueSuffix}`,
      })
    );
  }

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Step 2 of 4 · Individual Household Profiles"
      title="Who is in your household?"
      subtitle="Add each person individually so recommendations account for real sensitivities without duplicate questions."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={visualLocation}
          size="compact"
          eyebrow="Household Care"
          title="Individual Member Profiles"
          subtitle="Counts are calculated automatically from the people you add."
        />
      }
    >
      <div className={styles.stack}>
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Household Members</h2>
            <span
              className={styles.pillAccent}
              data-testid="household-total-badge"
            >
              {derived.totalMembers}{" "}
              {derived.totalMembers === 1 ? "MEMBER" : "MEMBERS"}
            </span>
          </div>

          <div className={styles.chipGroup}>
            <button
              type="button"
              className={styles.toggleChip}
              disabled={atMemberLimit}
              onClick={() => handleAddMember("adult")}
            >
              + Add Adult
            </button>
            <button
              type="button"
              className={styles.toggleChip}
              disabled={atMemberLimit}
              onClick={() => handleAddMember("child")}
            >
              + Add Child
            </button>
            <button
              type="button"
              className={styles.toggleChip}
              disabled={atMemberLimit}
              onClick={() => handleAddMember("senior")}
            >
              + Add Senior
            </button>
          </div>
          {atMemberLimit ? (
            <p className={styles.sectionHint} role="status">
              Maximum of {MAX_HOUSEHOLD_MEMBERS} individual household members reached.
            </p>
          ) : null}

          {household.members.length === 0 ? (
            <p className={styles.sectionHint}>
              Use the buttons above to add adults, children, or seniors. The latest person added appears at the top.
            </p>
          ) : (
            <div className={styles.stack}>
              {household.members.map((member) => (
                <div key={member.id} className={styles.memberCard}>
                  <div className={styles.memberHeader}>
                    <span className={styles.ageBadgeFixed}>
                      {AGE_FIXED_LABELS[member.ageGroup]}
                    </span>
                    <button
                      type="button"
                      className={styles.removeMemberBtn}
                      onClick={() =>
                        dispatch(householdSlice.actions.removeHouseholdMember(member.id))
                      }
                    >
                      Remove
                    </button>
                  </div>

                  <div className={styles.denseTwoCol}>
                    <div className={styles.fieldGroup}>
                      <label
                        className={styles.fieldLabel}
                        htmlFor={`member-name-${member.id}`}
                      >
                        Name or role
                      </label>
                      <input
                        id={`member-name-${member.id}`}
                        type="text"
                        maxLength={50}
                        className={styles.fieldInput}
                        value={member.name}
                        placeholder="e.g., Self, Aarav, Grandmother"
                        onChange={(e) =>
                          dispatch(
                            householdSlice.actions.updateHouseholdMember({
                              id: member.id,
                              patch: { name: e.target.value },
                            })
                          )
                        }
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label
                        className={styles.fieldLabel}
                        htmlFor={`member-note-${member.id}`}
                      >
                        Daily indoor/outdoor note (optional)
                      </label>
                      <input
                        id={`member-note-${member.id}`}
                        type="text"
                        maxLength={120}
                        className={styles.fieldInput}
                        value={member.notes ?? ""}
                        placeholder="e.g., Front bedroom near road, school bus"
                        onChange={(e) =>
                          dispatch(
                            householdSlice.actions.updateHouseholdMember({
                              id: member.id,
                              patch: { notes: e.target.value },
                            })
                          )
                        }
                      />
                    </div>
                  </div>

                  <div className={styles.fieldGroup}>
                    <span className={styles.fieldLabel}>
                      Sensitivities for {member.name.trim() || "this member"}
                    </span>
                    <div className={styles.chipGroup}>
                      {(member.ageGroup === "child"
                        ? SENSITIVITY_OPTIONS.filter(
                            (opt) => opt !== "Pregnancy Care"
                          )
                        : SENSITIVITY_OPTIONS
                      ).map((sens) => {
                        const active = member.sensitivities.includes(sens);
                        return (
                          <button
                            key={sens}
                            type="button"
                            aria-pressed={active}
                            className={`${styles.toggleChip} ${
                              active ? styles.toggleChipActive : ""
                            }`}
                            onClick={() =>
                              dispatch(
                                householdSlice.actions.updateHouseholdMember({
                                  id: member.id,
                                  patch: {
                                    sensitivities: toggleExclusiveStringItem(
                                      member.sensitivities,
                                      sens,
                                      "Prefer not to say"
                                    ) as SensitivityOption[],
                                  },
                                })
                              )
                            }
                          >
                            {sens}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>
              Pets or Indoor Allergens (Optional)
            </span>
            <div className={styles.chipGroup}>
              {[
                { label: "Pets / indoor allergens present", value: true },
                { label: "No pets / major allergens", value: false },
              ].map((choice) => {
                const active = household.hasPetsOrAllergens === choice.value;
                return (
                  <button
                    key={choice.label}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        householdSlice.actions.setHouseholdPets(choice.value)
                      )
                    }
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className={styles.ctaRow}>
          <Link href={ROUTES.ONBOARDING_HOME} className={styles.primaryLinkCta}>
            Continue to Home Context →
          </Link>
          <Link
            href={ROUTES.ONBOARDING_HOME}
            className={styles.secondaryLinkCta}
            onClick={() => dispatch(householdSlice.actions.setHouseholdSkipped(true))}
          >
            Skip for now
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}

/**
 * Screen 3 — Simplified Compact Home Context (strictly Cards A, B, C, and F only).
 */
export function OnboardingHomeView() {
  const dispatch = useAppDispatch();
  const visualLocation = useAppSelector((s) => s.location.visualLocation);
  const home = useAppSelector((s) => s.home);
  const screen = ONBOARDING_SCREENS["screen-4-home"];

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Step 3 of 4 · Home Context"
      title="Your Home Context"
      subtitle="Focused indoor details that directly improve ventilation, cooking, dust, and protection guidance."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={visualLocation}
          size="compact"
          eyebrow="Indoor Setting"
          title="Home Layout & Airflow"
          subtitle="Concise inputs only — no indoor AQI is claimed without a sensor."
        />
      }
    >
      <div className={styles.stack}>
        {/* Card A: Home layout / rooms */}
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Home Layout &amp; Rooms</h2>
            <span className={styles.sectionEyebrow}>Card A</span>
          </div>
          <div
            role="radiogroup"
            aria-label="Home Architecture"
            className={styles.optionGrid}
          >
            {HOME_TYPES.map((option) => {
              const checked = home.homeType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`${styles.optionButton} ${
                    checked ? styles.optionButtonActive : ""
                  }`}
                  onClick={() =>
                    dispatch(
                      homeSlice.actions.patchHomeContext({
                        homeType: option.value,
                      })
                    )
                  }
                >
                  <span className={styles.itemTitle}>{option.value}</span>
                  <span className={styles.itemMeta}>{option.hint}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Occupied Rooms</span>
            <div className={styles.chipGroup}>
              {HOME_ROOM_OPTIONS.map((count) => {
                const active = home.roomsCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        homeSlice.actions.patchHomeContext({ roomsCount: count })
                      )
                    }
                  >
                    {count === 6
                      ? "6+ rooms"
                      : `${count} ${count === 1 ? "room" : "rooms"}`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Card B: Windows, balcony and ventilation */}
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Windows, Balcony &amp; Ventilation
            </h2>
            <span className={styles.sectionEyebrow}>Card B</span>
          </div>

          <div className={styles.denseTwoCol}>
            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Window Habit</span>
              <div className={styles.chipGroup}>
                {VENTILATION_OPTIONS.map((option) => {
                  const active = home.ventilationPreference === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.toggleChip} ${
                        active ? styles.toggleChipActive : ""
                      }`}
                      onClick={() =>
                        dispatch(
                          homeSlice.actions.patchHomeContext({
                            ventilationPreference: option,
                          })
                        )
                      }
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Balcony / Terrace</span>
              <div className={styles.chipGroup}>
                {[
                  { label: "Has balcony / terrace", value: true },
                  { label: "No balcony / terrace", value: false },
                ].map((choice) => {
                  const active = home.hasBalconyOrTerrace === choice.value;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.toggleChip} ${
                        active ? styles.toggleChipActive : ""
                      }`}
                      onClick={() =>
                        dispatch(
                          homeSlice.actions.patchHomeContext({
                            hasBalconyOrTerrace: choice.value,
                          })
                        )
                      }
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>Cross-Ventilation Airflow</span>
            <div className={styles.chipGroup}>
              {CROSS_VENTILATION_OPTIONS.map((opt: CrossVentilationOption) => {
                const active = home.crossVentilationSupport === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        homeSlice.actions.patchHomeContext({
                          crossVentilationSupport: opt,
                        })
                      )
                    }
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Card C: Kitchen and indoor pollution sources */}
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Kitchen &amp; Indoor Pollution Sources
            </h2>
            <span className={styles.sectionEyebrow}>Card C</span>
          </div>
          <div className={styles.chipGroup}>
            {INDOOR_EMISSION_OPTIONS.map((source) => {
              const active = home.indoorEmissions.includes(source);
              return (
                <button
                  key={source}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.toggleChip} ${
                    active ? styles.toggleChipActive : ""
                  }`}
                  onClick={() =>
                    dispatch(
                      homeSlice.actions.patchHomeContext({
                        indoorEmissions: toggleExclusiveStringItem(
                          home.indoorEmissions,
                          source,
                          "None of these"
                        ),
                      })
                    )
                  }
                >
                  {source}
                </button>
              );
            })}
          </div>
        </div>

        {/* Card F: Cleaning habits and indoor plants */}
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Cleaning Habits &amp; Indoor Plants
            </h2>
            <span className={styles.sectionEyebrow}>Card F</span>
          </div>

          <div className={styles.denseTwoCol}>
            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Floor Cleaning Method</span>
              <div className={styles.chipGroup}>
                {CLEANING_HABIT_OPTIONS.map((habit: CleaningHabitOption) => {
                  const active = home.cleaningHabit === habit;
                  return (
                    <button
                      key={habit}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.toggleChip} ${
                        active ? styles.toggleChipActive : ""
                      }`}
                      onClick={() =>
                        dispatch(
                          homeSlice.actions.patchHomeContext({
                            cleaningHabit: habit,
                          })
                        )
                      }
                    >
                      {habit}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Indoor Plants Present</span>
              <div className={styles.chipGroup}>
                {[
                  { label: "Yes, indoor plants", value: true },
                  { label: "No indoor plants", value: false },
                ].map((choice) => {
                  const active = home.indoorPlantsPresent === choice.value;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.toggleChip} ${
                        active ? styles.toggleChipActive : ""
                      }`}
                      onClick={() =>
                        dispatch(
                          homeSlice.actions.patchHomeContext({
                            indoorPlantsPresent: choice.value,
                          })
                        )
                      }
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <span className={styles.itemMeta}>
            Plants enhance home comfort but do not replace source control, ventilation timing, or HEPA filtration for PM2.5.
          </span>
        </div>

        <div className={styles.ctaRow}>
          <Link
            href={ROUTES.ONBOARDING_ROUTINE}
            className={styles.primaryLinkCta}
          >
            Continue to Lifestyle &amp; Routine →
          </Link>
          <Link
            href={ROUTES.ONBOARDING_ROUTINE}
            className={styles.secondaryLinkCta}
            onClick={() => dispatch(homeSlice.actions.setHomeSkipped(true))}
          >
            Skip for now
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}

/**
 * Screen 4 — Progressive, Member-Associated Lifestyle & Adaptive Daily Routine Questionnaire.
 * Replaces lengthy sequence with multi-category -> member mapping -> strictly conditional follow-up cards.
 */
export function OnboardingRoutineView() {
  const dispatch = useAppDispatch();
  const visualLocation = useAppSelector((s) => s.location.visualLocation);
  const members = useAppSelector((s) => s.household.members);
  const lifestyle = useAppSelector((s) => s.lifestyle);
  const screen = ONBOARDING_SCREENS["screen-5-routine"];
  const freqInputId = useId();
  const routineNotesId = useId();

  const activeCategories = lifestyle.selectedCategories;
  const hasCommuterCategory =
    activeCategories.includes("Office Worker") ||
    activeCategories.includes("Student");
  const hasOutdoorCategory = activeCategories.includes("Outdoor Activities");
  const hasRemoteOnly =
    activeCategories.length > 0 &&
    !hasCommuterCategory &&
    (activeCategories.includes("Remote Worker") ||
      activeCategories.includes("Homemaker") ||
      activeCategories.includes("Retired"));

  let commuteTitle = "Office Commute Travel";
  if (
    activeCategories.includes("Office Worker") &&
    activeCategories.includes("Student")
  ) {
    commuteTitle = "Office & Student Commute Travel";
  } else if (activeCategories.includes("Student")) {
    commuteTitle = "Student Campus Travel";
  }

  return (
    <OnboardingScreenLayout
      screen={screen}
      eyebrow="Step 4 of 4 · Progressive Lifestyle & Daily Routine"
      title="How do your household days unfold?"
      subtitle="Select applicable lifestyle categories, assign household members, and answer only the relevant follow-up questions."
      heroSlot={
        <AtmosphericBackdropHero
          stage={screen.stage}
          location={visualLocation}
          size="compact"
          eyebrow="Adaptive Routine"
          title={visualLocation?.city ?? "Daily Routine Context"}
          subtitle="Irrelevant commute or vehicle prompts stay hidden automatically."
        />
      }
    >
      <div className={styles.stack}>
        {/* Step 1: Select Lifestyle Categories + Step 2-3 Member Association */}
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              1. Select Lifestyle Categories
            </h2>
            <span className={styles.sectionEyebrow}>Multi-Select</span>
          </div>
          <p className={styles.sectionHint}>
            Choose all categories that describe people in your household today.
          </p>

          <div className={styles.optionGrid}>
            {REVISED_LIFESTYLE_CATEGORY_OPTIONS.map((category) => {
              const active = activeCategories.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.optionButton} ${
                    active ? styles.optionButtonActive : ""
                  }`}
                  onClick={() =>
                    dispatch(
                      lifestyleSlice.actions.toggleLifestyleCategory({
                        category,
                        availableMemberIds: members.map((m) => m.id),
                      })
                    )
                  }
                >
                  <span className={styles.itemTitle}>{category}</span>
                  <span className={styles.itemMeta}>
                    {LIFESTYLE_DESCRIPTIONS[category]}
                  </span>
                </button>
              );
            })}
          </div>

          {activeCategories.length > 0 ? (
            <div className={styles.stack}>
              {activeCategories.map((category) => {
                const assignedIds =
                  lifestyle.categoryMemberIds[category] ?? [];
                return (
                  <div key={category} className={styles.roleAssignmentBox}>
                    <span className={styles.fieldLabel}>
                      Who fits &ldquo;{category}&rdquo;? (Select one or more)
                    </span>
                    {members.length === 0 ? (
                      <p className={styles.itemMeta}>
                        No individual members added yet —{" "}
                        <Link
                          href={ROUTES.ONBOARDING_HOUSEHOLD}
                          className={styles.editLink}
                        >
                          add people in Step 2
                        </Link>{" "}
                        or continue with household-level defaults.
                      </p>
                    ) : (
                      <div className={styles.chipGroup}>
                        {members.map((member) => {
                          const selected = assignedIds.includes(member.id);
                          return (
                            <button
                              key={`${category}-${member.id}`}
                              type="button"
                              aria-pressed={selected}
                              className={`${styles.toggleChip} ${
                                selected ? styles.toggleChipActive : ""
                              }`}
                              onClick={() =>
                                dispatch(
                                  lifestyleSlice.actions.toggleCategoryMember({
                                    category,
                                    memberId: member.id,
                                  })
                                )
                              }
                            >
                              {member.name || "Member"} ({member.ageGroup})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          {hasRemoteOnly ? (
            <p className={styles.contextStrip} role="status">
              No daily office commute needed — workplace commute timing questions stay hidden.
            </p>
          ) : null}
        </div>

        {/* Conditional Card 1: Commute Travel (ONLY when Office Worker or Student is active) */}
        {hasCommuterCategory ? (
          <div className={styles.card}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>{commuteTitle}</h2>
              <span className={styles.sectionEyebrow}>Card 1</span>
            </div>
            <div
              role="radiogroup"
              aria-label="Primary Commute Mode"
              className={styles.chipGroup}
            >
              {COMMUTE_MODES.map((mode) => {
                const active = lifestyle.commuteMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        lifestyleSlice.actions.patchLifestyle({
                          commuteMode: mode,
                        })
                      )
                    }
                  >
                    {mode}
                  </button>
                );
              })}
              {EXTRA_COMMUTE_MODES.map((mode) => {
                const active = lifestyle.primaryMobilityMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        lifestyleSlice.actions.patchLifestyle({
                          primaryMobilityMode: mode,
                        })
                      )
                    }
                  >
                    {mode}
                  </button>
                );
              })}
            </div>

            {lifestyle.primaryMobilityMode === "Multiple Modes" ? (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  Modes combined in multi-modal trips
                </span>
                <div className={styles.chipGroup}>
                  {P1_MOBILITY_MODE_OPTIONS.slice(0, 6).map((mode) => {
                    const active = lifestyle.secondaryModes.includes(mode);
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.toggleChip} ${
                          active ? styles.toggleChipActive : ""
                        }`}
                        onClick={() =>
                          dispatch(
                            lifestyleSlice.actions.patchLifestyle({
                              secondaryModes: toggleTypedItem(
                                lifestyle.secondaryModes,
                                mode
                              ),
                            })
                          )
                        }
                      >
                        {mode}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Conditional Card 2: Departure & Return Window (ONLY for Commuter/Student) */}
        {hasCommuterCategory ? (
          <div className={styles.card}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>
                Travel Timing &amp; Weekly Days
              </h2>
              <span className={styles.sectionEyebrow}>Card 2</span>
            </div>
            <div className={styles.denseTwoCol}>
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Departure Window</span>
                <div className={styles.chipGroup}>
                  {DEPARTURE_WINDOWS.map((win) => {
                    const active = lifestyle.departureWindow === win;
                    return (
                      <button
                        key={win}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.toggleChip} ${
                          active ? styles.toggleChipActive : ""
                        }`}
                        onClick={() =>
                          dispatch(
                            lifestyleSlice.actions.patchLifestyle({
                              departureWindow: win,
                            })
                          )
                        }
                      >
                        {win}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.fieldGroup}>
                <label className={styles.fieldLabel} htmlFor={freqInputId}>
                  Weekly commute days
                </label>
                <input
                  id={freqInputId}
                  type="number"
                  min={0}
                  max={7}
                  step={1}
                  placeholder="e.g., 5"
                  className={styles.fieldInput}
                  value={lifestyle.commuteFrequencyDaysPerWeek ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (!raw) return;
                    const parsed = Number(raw);
                    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 7) {
                      dispatch(
                        lifestyleSlice.actions.patchLifestyle({
                          commuteFrequencyDaysPerWeek: parsed,
                        })
                      );
                    }
                  }}
                />
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Typical Return Window</span>
              <div className={styles.chipGroup}>
                {RETURN_WINDOW_OPTIONS.map((ret) => {
                  const active = lifestyle.returnWindow === ret;
                  return (
                    <button
                      key={ret}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.toggleChip} ${
                        active ? styles.toggleChipActive : ""
                      }`}
                      onClick={() =>
                        dispatch(
                          lifestyleSlice.actions.patchLifestyle({
                            returnWindow: ret,
                          })
                        )
                      }
                    >
                      {ret}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* Conditional Card: Outdoor Activities (ONLY if Outdoor Activities category selected) */}
        {hasOutdoorCategory ? (
          <div className={styles.card}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>
                Outdoor Activities &amp; Timing
              </h2>
              <span className={styles.sectionEyebrow}>Conditional</span>
            </div>
            <div className={styles.chipGroup}>
              {OUTDOOR_ACTIVITY_OPTIONS.map((activity: OutdoorActivityOption) => {
                const active = lifestyle.outdoorActivities.includes(activity);
                return (
                  <button
                    key={activity}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        lifestyleSlice.actions.patchLifestyle({
                          outdoorActivities: toggleTypedItem(
                            lifestyle.outdoorActivities,
                            activity
                          ),
                        })
                      )
                    }
                  >
                    {activity}
                  </button>
                );
              })}
            </div>
            {lifestyle.outdoorActivities.length > 0 ? (
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>Preferred Time Window</span>
                <div className={styles.chipGroup}>
                  {ACTIVITY_TIME_WINDOW_OPTIONS.map((win) => {
                    const active = lifestyle.activityTimeWindow === win;
                    return (
                      <button
                        key={win}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.toggleChip} ${
                          active ? styles.toggleChipActive : ""
                        }`}
                        onClick={() =>
                          dispatch(
                            lifestyleSlice.actions.patchLifestyle({
                              activityTimeWindow: win,
                            })
                          )
                        }
                      >
                        {win}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Conditional Vehicle & Alternative Access (Never asks Fuel/EV if No Personal Vehicle; never assumes transit access) */}
        {activeCategories.length > 0 ? (
          <div className={styles.card}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>
                Vehicle &amp; Alternative Access (Optional)
              </h2>
              <span className={styles.sectionEyebrow}>Conditional</span>
            </div>

            <div className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>Vehicle Ownership</span>
              <div className={styles.chipGroup}>
                {VEHICLE_OWNERSHIP_OPTIONS.map((ownership) => {
                  const active = lifestyle.vehicleOwnership === ownership;
                  return (
                    <button
                      key={ownership}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.toggleChip} ${
                        active ? styles.toggleChipActive : ""
                      }`}
                      onClick={() =>
                        dispatch(
                          lifestyleSlice.actions.patchLifestyle({
                            vehicleOwnership: ownership,
                          })
                        )
                      }
                    >
                      {ownership}
                    </button>
                  );
                })}
              </div>
            </div>

            {lifestyle.vehicleOwnership &&
            lifestyle.vehicleOwnership !== "No personal vehicle" ? (
              <div className={styles.denseTwoCol}>
                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>Fuel / Energy Type</span>
                  <div className={styles.chipGroup}>
                    {VEHICLE_FUEL_OPTIONS.map((fuel) => {
                      const active = lifestyle.vehicleFuelType === fuel;
                      return (
                        <button
                          key={fuel}
                          type="button"
                          aria-pressed={active}
                          className={`${styles.toggleChip} ${
                            active ? styles.toggleChipActive : ""
                          }`}
                          onClick={() =>
                            dispatch(
                              lifestyleSlice.actions.patchLifestyle({
                                vehicleFuelType: fuel,
                              })
                            )
                          }
                        >
                          {fuel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.fieldGroup}>
                  <span className={styles.fieldLabel}>EV Charging Access</span>
                  <div className={styles.chipGroup}>
                    {TRANSPORT_ACCESS_OPTIONS.map((opt) => {
                      const active = lifestyle.evChargingAccess === opt;
                      return (
                        <button
                          key={`ev-${opt}`}
                          type="button"
                          aria-pressed={active}
                          className={`${styles.toggleChip} ${
                            active ? styles.toggleChipActive : ""
                          }`}
                          onClick={() =>
                            dispatch(
                              lifestyleSlice.actions.patchLifestyle({
                                evChargingAccess: opt,
                              })
                            )
                          }
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            <div className={styles.denseTwoCol}>
              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  Public Transit Access Nearby
                </span>
                <div className={styles.chipGroup}>
                  {TRANSPORT_ACCESS_OPTIONS.map((opt) => {
                    const active = lifestyle.publicTransitAccess === opt;
                    return (
                      <button
                        key={`transit-${opt}`}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.toggleChip} ${
                          active ? styles.toggleChipActive : ""
                        }`}
                        onClick={() =>
                          dispatch(
                            lifestyleSlice.actions.patchLifestyle({
                              publicTransitAccess: opt,
                            })
                          )
                        }
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  Carpool / Shared Ride Opportunity
                </span>
                <div className={styles.chipGroup}>
                  {TRANSPORT_ACCESS_OPTIONS.map((opt) => {
                    const active = lifestyle.carpoolAccess === opt;
                    return (
                      <button
                        key={`carpool-${opt}`}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.toggleChip} ${
                          active ? styles.toggleChipActive : ""
                        }`}
                        onClick={() =>
                          dispatch(
                            lifestyleSlice.actions.patchLifestyle({
                              carpoolAccess: opt,
                            })
                          )
                        }
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Concise Constraints & Optional Context */}
        <div className={styles.card}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Practical Constraints &amp; Personal Notes (Optional)
            </h2>
            <span className={styles.sectionEyebrow}>Relevance Guard</span>
          </div>

          <div className={styles.chipGroup}>
            {PRACTICAL_CONSTRAINT_OPTIONS.map(
              (constraint: PracticalConstraintOption) => {
                const active =
                  lifestyle.practicalConstraints.includes(constraint);
                return (
                  <button
                    key={constraint}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.toggleChip} ${
                      active ? styles.toggleChipActive : ""
                    }`}
                    onClick={() =>
                      dispatch(
                        lifestyleSlice.actions.patchLifestyle({
                          practicalConstraints: toggleTypedItem(
                            lifestyle.practicalConstraints,
                            constraint
                          ),
                        })
                      )
                    }
                  >
                    {constraint}
                  </button>
                );
              }
            )}
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor={routineNotesId} className={styles.fieldLabel}>
              Anything else that helps tailor your daily plan?
            </label>
            <textarea
              id={routineNotesId}
              className={styles.fieldTextarea}
              maxLength={MAX_CUSTOM_NOTE_LENGTH}
              value={lifestyle.routineCustomNotes}
              placeholder="e.g., 7:45 AM school drop-off before office, prefer budget-friendly indoor actions."
              onChange={(e) =>
                dispatch(
                  lifestyleSlice.actions.patchLifestyle({
                    routineCustomNotes: e.target.value.slice(
                      0,
                      MAX_CUSTOM_NOTE_LENGTH
                    ),
                  })
                )
              }
            />
          </div>
        </div>

        <div className={styles.ctaRow}>
          <Link
            href={ROUTES.ONBOARDING_COMPLETION}
            className={styles.primaryLinkCta}
          >
            Get My Recommendations →
          </Link>
          <Link
            href={ROUTES.ONBOARDING_COMPLETION}
            className={styles.secondaryLinkCta}
            onClick={() =>
              dispatch(lifestyleSlice.actions.setLifestyleSkipped(true))
            }
          >
            Skip for now
          </Link>
        </div>
      </div>
    </OnboardingScreenLayout>
  );
}
