import type { UserLocation } from "@/shared/types/location";
import {
  COMMUTE_MODE_OPTIONS,
  DEPARTURE_WINDOW_OPTIONS,
  FIELD_PROVENANCE_VALUES,
  HOME_TYPE_OPTIONS,
  INDOOR_EMISSION_OPTIONS,
  ONBOARDING_STEP_KEYS,
  OUTDOOR_HABIT_OPTIONS,
  PURIFIER_STATUS_OPTIONS,
  SENSITIVITY_OPTIONS,
  VENTILATION_PREFERENCE_OPTIONS,
  WORK_MODALITY_OPTIONS,
  type FieldProvenance,
  type OnboardingStepKey,
  type RoutineHomeInput,
  type RoutineHouseholdInput,
  type RoutineLifestyleInput,
  type RoutineProfileInput,
  type SustainabilityInput,
} from "@/shared/types/routine";
import { ValidationError } from "@/shared/utils/errors";
import { validateUserLocation } from "@/shared/validators/location.validator";

const MAX_MEMBER_COUNT = 12;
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
    const validatedSensitivities = Array.from(
      new Set(
        raw.sensitivities.map((entry) =>
          assertEnumMember(entry, SENSITIVITY_OPTIONS, "sensitivities")
        )
      )
    );
    if (isFieldConfirmed("sensitivities", "household", skippedSet, provenanceMap)) {
      normalized.sensitivities = validatedSensitivities;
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
    const validatedEmissions = Array.from(
      new Set(
        raw.indoorEmissions.map((entry) =>
          assertEnumMember(entry, INDOOR_EMISSION_OPTIONS, "indoorEmissions")
        )
      )
    );
    if (
      isFieldConfirmed("indoorEmissions", "home", skippedSet, provenanceMap)
    ) {
      normalized.indoorEmissions = validatedEmissions;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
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

  return {
    location,
    profile: {
      ...(household ? { household } : {}),
      ...(home ? { home } : {}),
      ...(routine ? { routine } : {}),
      skippedSteps,
      fieldProvenance,
    },
    ...(sustainabilityInput ? { sustainabilityInput } : {}),
  };
}
