import type { UserLocation } from "@/shared/types/location";
import {
  ACTIVITY_FREQUENCY_OPTIONS,
  ACTIVITY_TIME_WINDOW_OPTIONS,
  CLEANING_HABIT_OPTIONS,
  COMMUTE_MODE_OPTIONS,
  COMMUNITY_RESOURCE_OPTIONS,
  CROSS_VENTILATION_OPTIONS,
  CURRENT_SUSTAINABLE_HABIT_OPTIONS,
  DEPARTURE_WINDOW_OPTIONS,
  ENERGY_HABIT_OPTIONS,
  FIELD_PROVENANCE_VALUES,
  HOME_TYPE_OPTIONS,
  HOUSEHOLD_MEMBER_AGE_GROUPS,
  HOUSEHOLD_SCHEDULE_FOCUS_OPTIONS,
  INDOOR_EMISSION_OPTIONS,
  KITCHEN_EXHAUST_OPTIONS,
  LIFESTYLE_CATEGORY_OPTIONS,
  MAX_CUSTOM_NOTE_LENGTH,
  MAX_HOUSEHOLD_MEMBERS,
  ONBOARDING_STEP_KEYS,
  OUTDOOR_ACTIVITY_OPTIONS,
  OUTDOOR_HABIT_OPTIONS,
  P1_MOBILITY_MODE_OPTIONS,
  PILLAR_KEYS,
  PRACTICAL_CONSTRAINT_OPTIONS,
  PURIFIER_STATUS_OPTIONS,
  PURIFIER_USAGE_OPTIONS,
  REGULAR_DESTINATION_CATEGORIES,
  RETURN_WINDOW_OPTIONS,
  REVISED_LIFESTYLE_CATEGORY_OPTIONS,
  SENSITIVITY_OPTIONS,
  SHOPPING_PREFERENCE_OPTIONS,
  SUSTAINABILITY_GOAL_OPTIONS,
  SUSTAINABILITY_WILLINGNESS_OPTIONS,
  TRANSPORT_ACCESS_OPTIONS,
  VEHICLE_FUEL_OPTIONS,
  VEHICLE_OWNERSHIP_OPTIONS,
  VENTILATION_PREFERENCE_OPTIONS,
  VENTILATION_TIMING_OPTIONS,
  WASTE_RECYCLING_OPTIONS,
  WORK_MODALITY_OPTIONS,
  type FieldProvenance,
  type HouseholdMemberInput,
  type OnboardingStepKey,
  type PillarKey,
  type RegularDestinationInput,
  type RoutineHomeInput,
  type RoutineHouseholdInput,
  type RoutineLifestyleInput,
  type RoutineProfileInput,
  type RoutineSustainabilityInput,
  type SavedHomePlaceInput,
  type SelectedPillarRecommendationInput,
  type SustainabilityInput,
} from "@/shared/types/routine";
import { ValidationError } from "@/shared/utils/errors";
import { validateUserLocation } from "@/shared/validators/location.validator";

const MAX_MEMBER_COUNT = MAX_HOUSEHOLD_MEMBERS;
const MAX_COMMUTE_DISTANCE_KM = 200;
const MIN_CARPOOL_OCCUPANTS = 2;
const MAX_CARPOOL_OCCUPANTS = 6;

export interface ValidatedDailyRoutineRequest {
  location: UserLocation | null;
  profile: Required<
    Pick<RoutineProfileInput, "skippedSteps" | "fieldProvenance">
  > &
    Omit<RoutineProfileInput, "skippedSteps" | "fieldProvenance">;
  sustainabilityInput?: SustainabilityInput;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertEnumMember<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ValidationError(`Invalid ${field} value.`, { field });
  }
  return value as T;
}

function validateMemberCount(value: unknown, field: string): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_MEMBER_COUNT
  ) {
    throw new ValidationError(
      `Invalid ${field}. Expected an integer between 0 and ${MAX_MEMBER_COUNT}.`,
      { field }
    );
  }
  return value;
}

function validateSkippedSteps(value: unknown): OnboardingStepKey[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new ValidationError("Invalid skippedSteps. Expected an array.", {
      field: "skippedSteps",
    });
  }
  const seen = new Set<OnboardingStepKey>();
  for (const entry of value) {
    seen.add(assertEnumMember(entry, ONBOARDING_STEP_KEYS, "skippedSteps"));
  }
  return Array.from(seen);
}

function validateFieldProvenance(
  value: unknown
): Partial<Record<string, FieldProvenance>> {
  if (value === undefined) {
    return {};
  }
  if (!isPlainRecord(value)) {
    throw new ValidationError("Invalid fieldProvenance. Expected an object.", {
      field: "fieldProvenance",
    });
  }
  const normalized: Partial<Record<string, FieldProvenance>> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) {
      normalized[key] = assertEnumMember(
        entry,
        FIELD_PROVENANCE_VALUES,
        `fieldProvenance.${key}`
      );
    }
  }
  return normalized;
}

function isFieldConfirmed(
  field: string,
  step: OnboardingStepKey,
  skippedSet: ReadonlySet<OnboardingStepKey>,
  provenanceMap: Partial<Record<string, FieldProvenance>>
): boolean {
  const status = provenanceMap[field];
  if (status === undefined) {
    throw new ValidationError(
      `Missing fieldProvenance for supplied profile field '${field}'.`,
      { field: `fieldProvenance.${field}` }
    );
  }
  if (skippedSet.has(step)) {
    return false;
  }
  if (status === "default_untouched" || status === "skipped") {
    return false;
  }
  return status === "user_modified" || status === "user_confirmed";
}

function sanitizeCustomNote(value: unknown, field: string): string | undefined {
  if (typeof value !== "string") {
    throw new ValidationError(`Invalid ${field}. Expected a string.`, {
      field,
    });
  }
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (cleaned.length === 0) {
    return undefined;
  }
  if (cleaned.length > MAX_CUSTOM_NOTE_LENGTH) {
    throw new ValidationError(
      `Invalid ${field}. Expected at most ${MAX_CUSTOM_NOTE_LENGTH} characters.`,
      { field }
    );
  }
  return cleaned;
}

function normalizeExclusiveList<T extends string>(
  items: readonly T[],
  exclusiveOption: T
): T[] {
  const unique = Array.from(new Set(items));
  if (unique.length > 1 && unique.includes(exclusiveOption)) {
    return unique.filter((entry) => entry !== exclusiveOption);
  }
  return unique;
}

function validateHousehold(
  raw: unknown,
  skippedSet: ReadonlySet<OnboardingStepKey>,
  provenanceMap: Partial<Record<string, FieldProvenance>>
): RoutineHouseholdInput | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new ValidationError("Invalid household payload. Expected an object.", {
      field: "household",
    });
  }

  const normalized: RoutineHouseholdInput = {};
  for (const countField of ["childrenCount", "seniorsCount", "adultsCount"] as const) {
    if (raw[countField] !== undefined) {
      const count = validateMemberCount(raw[countField], countField);
      if (isFieldConfirmed(countField, "household", skippedSet, provenanceMap)) {
        normalized[countField] = count;
      }
    }
  }

  if (raw.sensitivities !== undefined) {
    if (!Array.isArray(raw.sensitivities)) {
      throw new ValidationError("Invalid sensitivities. Expected an array.", {
        field: "sensitivities",
      });
    }
    const validatedSensitivities = normalizeExclusiveList(
      raw.sensitivities.map((entry) =>
        assertEnumMember(entry, SENSITIVITY_OPTIONS, "sensitivities")
      ),
      "Prefer not to say"
    );
    if (isFieldConfirmed("sensitivities", "household", skippedSet, provenanceMap)) {
      normalized.sensitivities = validatedSensitivities;
    }
  }

  if (raw.householdScheduleFocus !== undefined) {
    if (!Array.isArray(raw.householdScheduleFocus)) {
      throw new ValidationError(
        "Invalid householdScheduleFocus. Expected an array.",
        { field: "householdScheduleFocus" }
      );
    }
    const val = Array.from(
      new Set(
        raw.householdScheduleFocus.map((entry) =>
          assertEnumMember(
            entry,
            HOUSEHOLD_SCHEDULE_FOCUS_OPTIONS,
            "householdScheduleFocus"
          )
        )
      )
    );
    if (
      isFieldConfirmed(
        "householdScheduleFocus",
        "household",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.householdScheduleFocus = val;
    }
  }

  if (raw.hasPetsOrAllergens !== undefined) {
    if (typeof raw.hasPetsOrAllergens !== "boolean") {
      throw new ValidationError(
        "Invalid hasPetsOrAllergens. Expected a boolean.",
        { field: "hasPetsOrAllergens" }
      );
    }
    if (
      isFieldConfirmed(
        "hasPetsOrAllergens",
        "household",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.hasPetsOrAllergens = raw.hasPetsOrAllergens;
    }
  }

  if (raw.members !== undefined) {
    if (!Array.isArray(raw.members) || raw.members.length > MAX_MEMBER_COUNT) {
      throw new ValidationError(
        `Invalid household members. Expected an array of at most ${MAX_MEMBER_COUNT} individuals.`,
        { field: "members" }
      );
    }
    const members: HouseholdMemberInput[] = raw.members.map((entry, idx) => {
      if (!isPlainRecord(entry)) {
        throw new ValidationError(`Invalid household member at index ${idx}.`, {
          field: "members",
        });
      }
      const id =
        typeof entry.id === "string" && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 64)
          : `member-${idx + 1}`;
      const name =
        sanitizeCustomNote(entry.name, `members[${idx}].name`)?.slice(0, 60) ??
        `Member ${idx + 1}`;
      const ageGroup = assertEnumMember(
        entry.ageGroup,
        HOUSEHOLD_MEMBER_AGE_GROUPS,
        `members[${idx}].ageGroup`
      );
      const rawMemberSens = Array.isArray(entry.sensitivities)
        ? entry.sensitivities
        : [];
      const sensitivities = normalizeExclusiveList(
        rawMemberSens.map((s) =>
          assertEnumMember(s, SENSITIVITY_OPTIONS, `members[${idx}].sensitivities`)
        ),
        "Prefer not to say"
      );
      const scheduleFocus =
        entry.scheduleFocus !== undefined && entry.scheduleFocus !== null
          ? assertEnumMember(
              entry.scheduleFocus,
              HOUSEHOLD_SCHEDULE_FOCUS_OPTIONS,
              `members[${idx}].scheduleFocus`
            )
          : undefined;
      const notes =
        entry.notes !== undefined
          ? sanitizeCustomNote(entry.notes, `members[${idx}].notes`)
          : undefined;

      return {
        id,
        name,
        ageGroup,
        sensitivities,
        ...(scheduleFocus ? { scheduleFocus } : {}),
        ...(notes ? { notes } : {}),
      };
    });

    if (isFieldConfirmed("members", "household", skippedSet, provenanceMap)) {
      normalized.members = members;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function validateHomeFields(
  raw: unknown,
  skippedSet: ReadonlySet<OnboardingStepKey>,
  provenanceMap: Partial<Record<string, FieldProvenance>>
): RoutineHomeInput | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new ValidationError("Invalid home payload. Expected an object.", {
      field: "home",
    });
  }

  const normalized: RoutineHomeInput = {};

  if (raw.homeType !== undefined) {
    const val = assertEnumMember(raw.homeType, HOME_TYPE_OPTIONS, "homeType");
    if (isFieldConfirmed("homeType", "home", skippedSet, provenanceMap)) {
      normalized.homeType = val;
    }
  }

  if (raw.ventilationPreference !== undefined) {
    const val = assertEnumMember(
      raw.ventilationPreference,
      VENTILATION_PREFERENCE_OPTIONS,
      "ventilationPreference"
    );
    if (
      isFieldConfirmed("ventilationPreference", "home", skippedSet, provenanceMap)
    ) {
      normalized.ventilationPreference = val;
    }
  }

  if (raw.purifierStatus !== undefined) {
    const val = assertEnumMember(
      raw.purifierStatus,
      PURIFIER_STATUS_OPTIONS,
      "purifierStatus"
    );
    if (isFieldConfirmed("purifierStatus", "home", skippedSet, provenanceMap)) {
      normalized.purifierStatus = val;
    }
  }

  if (raw.hasAirPurifier !== undefined) {
    if (typeof raw.hasAirPurifier !== "boolean") {
      throw new ValidationError("Invalid hasAirPurifier. Expected a boolean.", {
        field: "hasAirPurifier",
      });
    }
    if (isFieldConfirmed("hasAirPurifier", "home", skippedSet, provenanceMap)) {
      normalized.hasAirPurifier = raw.hasAirPurifier;
    }
  }

  if (raw.indoorEmissions !== undefined) {
    if (!Array.isArray(raw.indoorEmissions)) {
      throw new ValidationError("Invalid indoorEmissions. Expected an array.", {
        field: "indoorEmissions",
      });
    }
    const validatedEmissions = normalizeExclusiveList(
      raw.indoorEmissions.map((entry) =>
        assertEnumMember(entry, INDOOR_EMISSION_OPTIONS, "indoorEmissions")
      ),
      "None of these"
    );
    if (
      isFieldConfirmed("indoorEmissions", "home", skippedSet, provenanceMap)
    ) {
      normalized.indoorEmissions = validatedEmissions;
    }
  }

  if (raw.roomsCount !== undefined) {
    if (
      typeof raw.roomsCount !== "number" ||
      !Number.isInteger(raw.roomsCount) ||
      raw.roomsCount < 1 ||
      raw.roomsCount > 20
    ) {
      throw new ValidationError(
        "Invalid roomsCount. Expected an integer between 1 and 20.",
        { field: "roomsCount" }
      );
    }
    if (isFieldConfirmed("roomsCount", "home", skippedSet, provenanceMap)) {
      normalized.roomsCount = raw.roomsCount;
    }
  }

  for (const boolKey of [
    "hasBalconyOrTerrace",
    "indoorPlantsPresent",
  ] as const) {
    if (raw[boolKey] !== undefined) {
      if (typeof raw[boolKey] !== "boolean") {
        throw new ValidationError(`Invalid ${boolKey}. Expected a boolean.`, {
          field: boolKey,
        });
      }
      if (isFieldConfirmed(boolKey, "home", skippedSet, provenanceMap)) {
        normalized[boolKey] = raw[boolKey];
      }
    }
  }

  if (raw.crossVentilationSupport !== undefined) {
    const val = assertEnumMember(
      raw.crossVentilationSupport,
      CROSS_VENTILATION_OPTIONS,
      "crossVentilationSupport"
    );
    if (
      isFieldConfirmed(
        "crossVentilationSupport",
        "home",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.crossVentilationSupport = val;
    }
  }

  if (raw.kitchenExhaustStatus !== undefined) {
    const val = assertEnumMember(
      raw.kitchenExhaustStatus,
      KITCHEN_EXHAUST_OPTIONS,
      "kitchenExhaustStatus"
    );
    if (
      isFieldConfirmed(
        "kitchenExhaustStatus",
        "home",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.kitchenExhaustStatus = val;
    }
  }

  if (raw.purifierUsageHabit !== undefined) {
    const val = assertEnumMember(
      raw.purifierUsageHabit,
      PURIFIER_USAGE_OPTIONS,
      "purifierUsageHabit"
    );
    if (
      isFieldConfirmed("purifierUsageHabit", "home", skippedSet, provenanceMap)
    ) {
      normalized.purifierUsageHabit = val;
    }
  }

  if (raw.cleaningHabit !== undefined) {
    const val = assertEnumMember(
      raw.cleaningHabit,
      CLEANING_HABIT_OPTIONS,
      "cleaningHabit"
    );
    if (isFieldConfirmed("cleaningHabit", "home", skippedSet, provenanceMap)) {
      normalized.cleaningHabit = val;
    }
  }

  if (raw.ventilationTimingHabit !== undefined) {
    const val = assertEnumMember(
      raw.ventilationTimingHabit,
      VENTILATION_TIMING_OPTIONS,
      "ventilationTimingHabit"
    );
    if (
      isFieldConfirmed(
        "ventilationTimingHabit",
        "home",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.ventilationTimingHabit = val;
    }
  }

  if (raw.homeCustomNotes !== undefined) {
    const cleaned = sanitizeCustomNote(raw.homeCustomNotes, "homeCustomNotes");
    if (
      isFieldConfirmed("homeCustomNotes", "home", skippedSet, provenanceMap) &&
      cleaned !== undefined
    ) {
      normalized.homeCustomNotes = cleaned;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function validateOptionalShortText(
  value: unknown,
  field: string,
  maxLen = 80
): string {
  if (typeof value !== "string") {
    throw new ValidationError(`Invalid ${field}. Expected a string.`, {
      field,
    });
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) {
    throw new ValidationError(
      `Invalid ${field}. Expected 1 to ${maxLen} characters.`,
      { field }
    );
  }
  return trimmed;
}

function validateSavedHomePlace(raw: unknown): SavedHomePlaceInput {
  if (!isPlainRecord(raw)) {
    throw new ValidationError(
      "Invalid savedHomeLocation. Expected an object.",
      { field: "savedHomeLocation" }
    );
  }
  const out: SavedHomePlaceInput = {};
  if (raw.city !== undefined) {
    out.city = validateOptionalShortText(raw.city, "savedHomeLocation.city");
  }
  if (raw.state !== undefined) {
    out.state = validateOptionalShortText(
      raw.state,
      "savedHomeLocation.state"
    );
  }
  if (raw.sourceLabel !== undefined) {
    out.sourceLabel = validateOptionalShortText(
      raw.sourceLabel,
      "savedHomeLocation.sourceLabel"
    );
  }
  return out;
}

function validateRegularDestination(raw: unknown): RegularDestinationInput {
  if (!isPlainRecord(raw)) {
    throw new ValidationError(
      "Invalid regularDestination. Expected an object.",
      { field: "regularDestination" }
    );
  }
  if (raw.status !== "confirmed" && raw.status !== "skipped") {
    throw new ValidationError("Invalid regularDestination.status value.", {
      field: "regularDestination.status",
    });
  }
  const normalized: RegularDestinationInput = { status: raw.status };
  if (raw.category !== undefined) {
    normalized.category = assertEnumMember(
      raw.category,
      REGULAR_DESTINATION_CATEGORIES,
      "regularDestination.category"
    );
  }
  if (raw.label !== undefined) {
    normalized.label = validateOptionalShortText(
      raw.label,
      "regularDestination.label",
      100
    );
  }
  if (raw.city !== undefined) {
    normalized.city = validateOptionalShortText(
      raw.city,
      "regularDestination.city"
    );
  }
  if (raw.state !== undefined) {
    normalized.state = validateOptionalShortText(
      raw.state,
      "regularDestination.state"
    );
  }
  return normalized;
}

function validateRoutineFields(
  raw: unknown,
  skippedSet: ReadonlySet<OnboardingStepKey>,
  provenanceMap: Partial<Record<string, FieldProvenance>>
): RoutineLifestyleInput | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new ValidationError("Invalid routine payload. Expected an object.", {
      field: "routine",
    });
  }

  const normalized: RoutineLifestyleInput = {};

  if (raw.commuteMode !== undefined) {
    const val = assertEnumMember(
      raw.commuteMode,
      COMMUTE_MODE_OPTIONS,
      "commuteMode"
    );
    if (isFieldConfirmed("commuteMode", "routine", skippedSet, provenanceMap)) {
      normalized.commuteMode = val;
    }
  }

  if (raw.departureWindow !== undefined) {
    const val = assertEnumMember(
      raw.departureWindow,
      DEPARTURE_WINDOW_OPTIONS,
      "departureWindow"
    );
    if (
      isFieldConfirmed("departureWindow", "routine", skippedSet, provenanceMap)
    ) {
      normalized.departureWindow = val;
    }
  }

  if (raw.workModality !== undefined) {
    const val = assertEnumMember(
      raw.workModality,
      WORK_MODALITY_OPTIONS,
      "workModality"
    );
    if (isFieldConfirmed("workModality", "routine", skippedSet, provenanceMap)) {
      normalized.workModality = val;
    }
  }

  if (raw.outdoorHabit !== undefined) {
    const val = assertEnumMember(
      raw.outdoorHabit,
      OUTDOOR_HABIT_OPTIONS,
      "outdoorHabit"
    );
    if (isFieldConfirmed("outdoorHabit", "routine", skippedSet, provenanceMap)) {
      normalized.outdoorHabit = val;
    }
  }

  if (raw.lifestyleCategory !== undefined) {
    const val = assertEnumMember(
      raw.lifestyleCategory,
      LIFESTYLE_CATEGORY_OPTIONS,
      "lifestyleCategory"
    );
    if (
      isFieldConfirmed("lifestyleCategory", "routine", skippedSet, provenanceMap)
    ) {
      normalized.lifestyleCategory = val;
    }
  }

  if (raw.lifestyleAssignments !== undefined) {
    if (!Array.isArray(raw.lifestyleAssignments)) {
      throw new ValidationError(
        "Invalid lifestyleAssignments. Expected an array.",
        { field: "lifestyleAssignments" }
      );
    }
    const assignments = raw.lifestyleAssignments.slice(0, 8).map((entry, idx) => {
      if (!isPlainRecord(entry)) {
        throw new ValidationError(
          `Invalid lifestyleAssignments[${idx}]. Expected an object.`,
          { field: "lifestyleAssignments" }
        );
      }
      const category = assertEnumMember(
        entry.category,
        REVISED_LIFESTYLE_CATEGORY_OPTIONS,
        `lifestyleAssignments[${idx}].category`
      );
      const memberIds = Array.isArray(entry.memberIds)
        ? Array.from(
            new Set(
              entry.memberIds
                .filter((id): id is string => typeof id === "string")
                .map((id) => id.trim().slice(0, 64))
                .filter((id) => id.length > 0)
            )
          ).slice(0, MAX_MEMBER_COUNT)
        : [];
      return { category, memberIds };
    });
    if (
      isFieldConfirmed("lifestyleAssignments", "routine", skippedSet, provenanceMap)
    ) {
      normalized.lifestyleAssignments = assignments;
    }
  }

  if (raw.primaryMobilityMode !== undefined) {
    const val = assertEnumMember(
      raw.primaryMobilityMode,
      P1_MOBILITY_MODE_OPTIONS,
      "primaryMobilityMode"
    );
    if (
      isFieldConfirmed(
        "primaryMobilityMode",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.primaryMobilityMode = val;
    }
  }

  if (raw.secondaryModes !== undefined) {
    if (!Array.isArray(raw.secondaryModes)) {
      throw new ValidationError("Invalid secondaryModes. Expected an array.", {
        field: "secondaryModes",
      });
    }
    const val = Array.from(
      new Set(
        raw.secondaryModes.map((entry) =>
          assertEnumMember(entry, P1_MOBILITY_MODE_OPTIONS, "secondaryModes")
        )
      )
    );
    if (
      isFieldConfirmed("secondaryModes", "routine", skippedSet, provenanceMap)
    ) {
      normalized.secondaryModes = val;
    }
  }

  if (raw.alternativeMode !== undefined) {
    const val = assertEnumMember(
      raw.alternativeMode,
      P1_MOBILITY_MODE_OPTIONS,
      "alternativeMode"
    );
    if (
      isFieldConfirmed("alternativeMode", "routine", skippedSet, provenanceMap)
    ) {
      normalized.alternativeMode = val;
    }
  }

  if (raw.vehicleOwnership !== undefined) {
    const val = assertEnumMember(
      raw.vehicleOwnership,
      VEHICLE_OWNERSHIP_OPTIONS,
      "vehicleOwnership"
    );
    if (
      isFieldConfirmed("vehicleOwnership", "routine", skippedSet, provenanceMap)
    ) {
      normalized.vehicleOwnership = val;
    }
  }

  if (raw.vehicleFuelType !== undefined) {
    const val = assertEnumMember(
      raw.vehicleFuelType,
      VEHICLE_FUEL_OPTIONS,
      "vehicleFuelType"
    );
    if (
      isFieldConfirmed("vehicleFuelType", "routine", skippedSet, provenanceMap)
    ) {
      normalized.vehicleFuelType = val;
    }
  }

  if (raw.commuteFrequencyDaysPerWeek !== undefined) {
    if (
      typeof raw.commuteFrequencyDaysPerWeek !== "number" ||
      !Number.isInteger(raw.commuteFrequencyDaysPerWeek) ||
      raw.commuteFrequencyDaysPerWeek < 0 ||
      raw.commuteFrequencyDaysPerWeek > 7
    ) {
      throw new ValidationError(
        "Invalid commuteFrequencyDaysPerWeek. Expected an integer between 0 and 7.",
        { field: "commuteFrequencyDaysPerWeek" }
      );
    }
    if (
      isFieldConfirmed(
        "commuteFrequencyDaysPerWeek",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.commuteFrequencyDaysPerWeek = raw.commuteFrequencyDaysPerWeek;
    }
  }

  if (raw.returnWindow !== undefined) {
    const val = assertEnumMember(
      raw.returnWindow,
      RETURN_WINDOW_OPTIONS,
      "returnWindow"
    );
    if (isFieldConfirmed("returnWindow", "routine", skippedSet, provenanceMap)) {
      normalized.returnWindow = val;
    }
  }

  for (const accessKey of [
    "publicTransitAccess",
    "carpoolAccess",
    "evChargingAccess",
  ] as const) {
    if (raw[accessKey] !== undefined) {
      const val = assertEnumMember(
        raw[accessKey],
        TRANSPORT_ACCESS_OPTIONS,
        accessKey
      );
      if (isFieldConfirmed(accessKey, "routine", skippedSet, provenanceMap)) {
        normalized[accessKey] = val;
      }
    }
  }

  if (raw.outdoorActivities !== undefined) {
    if (!Array.isArray(raw.outdoorActivities)) {
      throw new ValidationError(
        "Invalid outdoorActivities. Expected an array.",
        { field: "outdoorActivities" }
      );
    }
    const val = Array.from(
      new Set(
        raw.outdoorActivities.map((entry) =>
          assertEnumMember(
            entry,
            OUTDOOR_ACTIVITY_OPTIONS,
            "outdoorActivities"
          )
        )
      )
    );
    if (
      isFieldConfirmed("outdoorActivities", "routine", skippedSet, provenanceMap)
    ) {
      normalized.outdoorActivities = val;
    }
  }

  if (raw.activityFrequency !== undefined) {
    const val = assertEnumMember(
      raw.activityFrequency,
      ACTIVITY_FREQUENCY_OPTIONS,
      "activityFrequency"
    );
    if (
      isFieldConfirmed("activityFrequency", "routine", skippedSet, provenanceMap)
    ) {
      normalized.activityFrequency = val;
    }
  }

  if (raw.activityTimeWindow !== undefined) {
    const val = assertEnumMember(
      raw.activityTimeWindow,
      ACTIVITY_TIME_WINDOW_OPTIONS,
      "activityTimeWindow"
    );
    if (
      isFieldConfirmed(
        "activityTimeWindow",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.activityTimeWindow = val;
    }
  }

  if (raw.savedHomeLocation !== undefined) {
    const val = validateSavedHomePlace(raw.savedHomeLocation);
    if (
      isFieldConfirmed("savedHomeLocation", "routine", skippedSet, provenanceMap)
    ) {
      normalized.savedHomeLocation = val;
    }
  }

  if (raw.regularDestination !== undefined) {
    const val = validateRegularDestination(raw.regularDestination);
    if (
      isFieldConfirmed(
        "regularDestination",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.regularDestination = val;
    }
  }

  if (raw.oneWayDistanceKm !== undefined) {
    if (
      typeof raw.oneWayDistanceKm !== "number" ||
      !Number.isFinite(raw.oneWayDistanceKm) ||
      raw.oneWayDistanceKm < 0 ||
      raw.oneWayDistanceKm > MAX_COMMUTE_DISTANCE_KM
    ) {
      throw new ValidationError(
        `Invalid oneWayDistanceKm. Expected a finite number between 0 and ${MAX_COMMUTE_DISTANCE_KM}.`,
        { field: "oneWayDistanceKm" }
      );
    }
    if (
      isFieldConfirmed("oneWayDistanceKm", "routine", skippedSet, provenanceMap)
    ) {
      normalized.oneWayDistanceKm = raw.oneWayDistanceKm;
    }
  }

  if (raw.isRoundTrip !== undefined) {
    if (typeof raw.isRoundTrip !== "boolean") {
      throw new ValidationError("Invalid isRoundTrip. Expected a boolean.", {
        field: "isRoundTrip",
      });
    }
    if (isFieldConfirmed("isRoundTrip", "routine", skippedSet, provenanceMap)) {
      normalized.isRoundTrip = raw.isRoundTrip;
    }
  }

  if (raw.plannedCarpoolOccupants !== undefined) {
    if (
      typeof raw.plannedCarpoolOccupants !== "number" ||
      !Number.isInteger(raw.plannedCarpoolOccupants) ||
      raw.plannedCarpoolOccupants < MIN_CARPOOL_OCCUPANTS ||
      raw.plannedCarpoolOccupants > MAX_CARPOOL_OCCUPANTS
    ) {
      throw new ValidationError(
        `Invalid plannedCarpoolOccupants. Expected an integer between ${MIN_CARPOOL_OCCUPANTS} and ${MAX_CARPOOL_OCCUPANTS}.`,
        { field: "plannedCarpoolOccupants" }
      );
    }
    if (
      isFieldConfirmed(
        "plannedCarpoolOccupants",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.plannedCarpoolOccupants = raw.plannedCarpoolOccupants;
    }
  }

  if (raw.routineCustomNotes !== undefined) {
    const cleaned = sanitizeCustomNote(
      raw.routineCustomNotes,
      "routineCustomNotes"
    );
    if (
      isFieldConfirmed(
        "routineCustomNotes",
        "routine",
        skippedSet,
        provenanceMap
      ) &&
      cleaned !== undefined
    ) {
      normalized.routineCustomNotes = cleaned;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function validateEnumArrayField<T extends string>(
  rawVal: unknown,
  allowed: readonly T[],
  field: string
): T[] {
  if (!Array.isArray(rawVal)) {
    throw new ValidationError(`Invalid ${field}. Expected an array.`, {
      field,
    });
  }
  return Array.from(
    new Set(rawVal.map((entry) => assertEnumMember(entry, allowed, field)))
  );
}

function validateSustainabilityProfileFields(
  raw: unknown,
  skippedSet: ReadonlySet<OnboardingStepKey>,
  provenanceMap: Partial<Record<string, FieldProvenance>>
): RoutineSustainabilityInput | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new ValidationError(
      "Invalid sustainability profile payload. Expected an object.",
      { field: "sustainability" }
    );
  }

  const normalized: RoutineSustainabilityInput = {};

  if (raw.willingAlternatives !== undefined) {
    const val = validateEnumArrayField(
      raw.willingAlternatives,
      SUSTAINABILITY_WILLINGNESS_OPTIONS,
      "willingAlternatives"
    );
    if (
      isFieldConfirmed(
        "willingAlternatives",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.willingAlternatives = val;
    }
  }

  if (raw.currentSustainableHabits !== undefined) {
    const val = validateEnumArrayField(
      raw.currentSustainableHabits,
      CURRENT_SUSTAINABLE_HABIT_OPTIONS,
      "currentSustainableHabits"
    );
    if (
      isFieldConfirmed(
        "currentSustainableHabits",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.currentSustainableHabits = val;
    }
  }

  if (raw.wasteAndRecyclingHabit !== undefined) {
    const val = assertEnumMember(
      raw.wasteAndRecyclingHabit,
      WASTE_RECYCLING_OPTIONS,
      "wasteAndRecyclingHabit"
    );
    if (
      isFieldConfirmed(
        "wasteAndRecyclingHabit",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.wasteAndRecyclingHabit = val;
    }
  }

  if (raw.energyUsageHabit !== undefined) {
    const val = assertEnumMember(
      raw.energyUsageHabit,
      ENERGY_HABIT_OPTIONS,
      "energyUsageHabit"
    );
    if (
      isFieldConfirmed("energyUsageHabit", "routine", skippedSet, provenanceMap)
    ) {
      normalized.energyUsageHabit = val;
    }
  }

  if (raw.shoppingPreference !== undefined) {
    const val = assertEnumMember(
      raw.shoppingPreference,
      SHOPPING_PREFERENCE_OPTIONS,
      "shoppingPreference"
    );
    if (
      isFieldConfirmed(
        "shoppingPreference",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.shoppingPreference = val;
    }
  }

  if (raw.communityResources !== undefined) {
    const val = validateEnumArrayField(
      raw.communityResources,
      COMMUNITY_RESOURCE_OPTIONS,
      "communityResources"
    );
    if (
      isFieldConfirmed(
        "communityResources",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.communityResources = val;
    }
  }

  if (raw.practicalConstraints !== undefined) {
    const val = validateEnumArrayField(
      raw.practicalConstraints,
      PRACTICAL_CONSTRAINT_OPTIONS,
      "practicalConstraints"
    );
    if (
      isFieldConfirmed(
        "practicalConstraints",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.practicalConstraints = val;
    }
  }

  if (raw.sustainabilityGoals !== undefined) {
    const val = validateEnumArrayField(
      raw.sustainabilityGoals,
      SUSTAINABILITY_GOAL_OPTIONS,
      "sustainabilityGoals"
    );
    if (
      isFieldConfirmed(
        "sustainabilityGoals",
        "routine",
        skippedSet,
        provenanceMap
      )
    ) {
      normalized.sustainabilityGoals = val;
    }
  }

  if (raw.sustainabilityCustomNotes !== undefined) {
    const cleaned = sanitizeCustomNote(
      raw.sustainabilityCustomNotes,
      "sustainabilityCustomNotes"
    );
    if (
      isFieldConfirmed(
        "sustainabilityCustomNotes",
        "routine",
        skippedSet,
        provenanceMap
      ) &&
      cleaned !== undefined
    ) {
      normalized.sustainabilityCustomNotes = cleaned;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function validateSustainabilityInput(
  raw: unknown
): SustainabilityInput | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    throw new ValidationError(
      "Invalid sustainabilityInput payload. Expected an object.",
      { field: "sustainabilityInput" }
    );
  }

  const normalized: SustainabilityInput = {};

  if (raw.commuteDistanceKm !== undefined) {
    if (
      typeof raw.commuteDistanceKm !== "number" ||
      !Number.isFinite(raw.commuteDistanceKm) ||
      raw.commuteDistanceKm < 0 ||
      raw.commuteDistanceKm > MAX_COMMUTE_DISTANCE_KM
    ) {
      throw new ValidationError(
        `Invalid commuteDistanceKm. Expected a finite number between 0 and ${MAX_COMMUTE_DISTANCE_KM}.`,
        { field: "sustainabilityInput.commuteDistanceKm" }
      );
    }
    normalized.commuteDistanceKm = raw.commuteDistanceKm;
  }

  if (raw.isRoundTrip !== undefined) {
    if (typeof raw.isRoundTrip !== "boolean") {
      throw new ValidationError("Invalid isRoundTrip. Expected a boolean.", {
        field: "sustainabilityInput.isRoundTrip",
      });
    }
    normalized.isRoundTrip = raw.isRoundTrip;
  }

  if (raw.carpoolOccupants !== undefined) {
    if (
      typeof raw.carpoolOccupants !== "number" ||
      !Number.isInteger(raw.carpoolOccupants) ||
      raw.carpoolOccupants < MIN_CARPOOL_OCCUPANTS ||
      raw.carpoolOccupants > MAX_CARPOOL_OCCUPANTS
    ) {
      throw new ValidationError(
        `Invalid carpoolOccupants. Expected an integer between ${MIN_CARPOOL_OCCUPANTS} and ${MAX_CARPOOL_OCCUPANTS}.`,
        { field: "sustainabilityInput.carpoolOccupants" }
      );
    }
    normalized.carpoolOccupants = raw.carpoolOccupants;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

/**
 * Validates and normalizes an untrusted daily-routine recommendation request,
 * rejecting malformed payloads and stripping untouched defaults or skipped onboarding steps.
 */
export function validateDailyRoutineRequest(
  input: unknown
): ValidatedDailyRoutineRequest {
  if (!isPlainRecord(input)) {
    throw new ValidationError(
      "Invalid daily routine request payload. Expected an object."
    );
  }

  const location =
    input.location === undefined || input.location === null
      ? null
      : validateUserLocation(input.location);
  const sustainabilityInput = validateSustainabilityInput(
    input.sustainabilityInput
  );

  if (input.profile === undefined || input.profile === null) {
    return {
      location,
      profile: {
        skippedSteps: [],
        fieldProvenance: {},
      },
      ...(sustainabilityInput ? { sustainabilityInput } : {}),
    };
  }

  if (!isPlainRecord(input.profile)) {
    throw new ValidationError("Invalid profile payload. Expected an object.", {
      field: "profile",
    });
  }

  const skippedSteps = validateSkippedSteps(input.profile.skippedSteps);
  const skippedSet = new Set<OnboardingStepKey>(skippedSteps);
  const fieldProvenance = validateFieldProvenance(input.profile.fieldProvenance);

  const household = validateHousehold(
    input.profile.household,
    skippedSet,
    fieldProvenance
  );
  const home = validateHomeFields(
    input.profile.home,
    skippedSet,
    fieldProvenance
  );
  const routine = validateRoutineFields(
    input.profile.routine,
    skippedSet,
    fieldProvenance
  );
  const sustainability = validateSustainabilityProfileFields(
    input.profile.sustainability,
    skippedSet,
    fieldProvenance
  );

  return {
    location,
    profile: {
      ...(household ? { household } : {}),
      ...(home ? { home } : {}),
      ...(routine ? { routine } : {}),
      ...(sustainability ? { sustainability } : {}),
      skippedSteps,
      fieldProvenance,
    },
    ...(sustainabilityInput ? { sustainabilityInput } : {}),
  };
}

function validateDroppedKeysMap(
  raw: unknown
): Partial<Record<PillarKey, string[]>> {
  if (!isPlainRecord(raw)) {
    return {};
  }
  const result: Partial<Record<PillarKey, string[]>> = {};
  for (const pillar of PILLAR_KEYS) {
    const entries = raw[pillar];
    if (Array.isArray(entries)) {
      result[pillar] = Array.from(
        new Set(
          entries
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim().slice(0, 120))
            .filter((item) => item.length > 0)
        )
      ).slice(0, 30);
    }
  }
  return result;
}

function validateSelectedPillarList(
  raw: unknown,
  pillar: PillarKey
): SelectedPillarRecommendationInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: SelectedPillarRecommendationInput[] = [];
  for (const entry of raw.slice(0, 12)) {
    if (!isPlainRecord(entry)) {
      continue;
    }
    const id =
      typeof entry.id === "string" && entry.id.trim().length > 0
        ? entry.id.trim().slice(0, 80)
        : null;
    const title = sanitizeCustomNote(entry.title, `${pillar}.title`)?.slice(
      0,
      140
    );
    const recommendation = sanitizeCustomNote(
      entry.recommendation,
      `${pillar}.recommendation`
    );
    const whyItMatches =
      sanitizeCustomNote(entry.whyItMatches, `${pillar}.whyItMatches`) ?? "";
    const nextStep =
      sanitizeCustomNote(entry.nextStep, `${pillar}.nextStep`) ?? "";
    if (!id || !title || !recommendation) {
      continue;
    }
    items.push({
      id,
      ...(typeof entry.dropKey === "string" && entry.dropKey.trim()
        ? { dropKey: entry.dropKey.trim().slice(0, 120) }
        : {}),
      pillar,
      category:
        typeof entry.category === "string" && entry.category.trim()
          ? entry.category.trim().slice(0, 60)
          : pillar,
      title,
      recommendation,
      whyItMatches,
      nextStep,
      ...(typeof entry.cautionOrLimit === "string" &&
      entry.cautionOrLimit.trim()
        ? { cautionOrLimit: entry.cautionOrLimit.trim().slice(0, 220) }
        : {}),
    });
  }
  return items;
}

export interface ValidatedCoordinatedPillarBundleRequest
  extends ValidatedDailyRoutineRequest {
  droppedKeys: Partial<Record<PillarKey, string[]>>;
  regenerateTarget: PillarKey | "all";
}

export function validateCoordinatedPillarBundleRequest(
  input: unknown
): ValidatedCoordinatedPillarBundleRequest {
  const base = validateDailyRoutineRequest(input);
  const record = isPlainRecord(input) ? input : {};
  const droppedKeys = validateDroppedKeysMap(record.droppedKeys);
  const rawTarget = record.regenerateTarget;
  const regenerateTarget: PillarKey | "all" =
    rawTarget === "p1" || rawTarget === "p2" || rawTarget === "p3"
      ? rawTarget
      : "all";

  return {
    ...base,
    droppedKeys,
    regenerateTarget,
  };
}

export interface ValidatedOptimizedFinalPlanRequest
  extends ValidatedDailyRoutineRequest {
  selectedP1: SelectedPillarRecommendationInput[];
  selectedP2: SelectedPillarRecommendationInput[];
  selectedP3: SelectedPillarRecommendationInput[];
  droppedKeys: Partial<Record<PillarKey, string[]>>;
  userEditNotes?: string;
}

export function validateOptimizedFinalPlanRequest(
  input: unknown
): ValidatedOptimizedFinalPlanRequest {
  const base = validateDailyRoutineRequest(input);
  const record = isPlainRecord(input) ? input : {};

  return {
    ...base,
    selectedP1: validateSelectedPillarList(record.selectedP1, "p1"),
    selectedP2: validateSelectedPillarList(record.selectedP2, "p2"),
    selectedP3: validateSelectedPillarList(record.selectedP3, "p3"),
    droppedKeys: validateDroppedKeysMap(record.droppedKeys),
    ...(record.userEditNotes !== undefined
      ? {
          userEditNotes: sanitizeCustomNote(
            record.userEditNotes,
            "userEditNotes"
          ),
        }
      : {}),
  };
}
