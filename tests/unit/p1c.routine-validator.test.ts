import { validateDailyRoutineRequest } from "@/shared/validators/routine.validator";
import { ValidationError } from "@/shared/utils/errors";

describe("P1-C F-04 Remediation: Strict Server-Side Provenance Validation", () => {
  const validGps = {
    source: "GPS" as const,
    granularity: "PRECISE" as const,
    latitude: 28.6139,
    longitude: 77.209,
    accuracyMeters: 25,
    city: "New Delhi",
    state: "Delhi",
  };

  it("8. accepts an empty profile or profile with no preference fields", () => {
    expect(validateDailyRoutineRequest({})).toEqual({
      location: null,
      profile: {
        skippedSteps: [],
        fieldProvenance: {},
      },
    });

    expect(
      validateDailyRoutineRequest({
        profile: { skippedSteps: [], fieldProvenance: {} },
      })
    ).toEqual({
      location: null,
      profile: {
        skippedSteps: [],
        fieldProvenance: {},
      },
    });
  });

  it("1. rejects empty fieldProvenance: {} when profile preference fields are supplied", () => {
    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          household: { childrenCount: 1 },
          fieldProvenance: {},
        },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: { commuteMode: "Cycling" },
          fieldProvenance: {},
        },
      })
    ).toThrow(ValidationError);
  });

  it("2. rejects missing fieldProvenance when profile preference fields are supplied", () => {
    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          household: { adultsCount: 2 },
        },
      })
    ).toThrow(ValidationError);

    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: { workModality: "Office" },
        },
      })
    ).toThrow(ValidationError);
  });

  it("3. safely excludes untouched/default fields marked default_untouched", () => {
    const res = validateDailyRoutineRequest({
      profile: {
        household: {
          childrenCount: 1,
          seniorsCount: 0,
          adultsCount: 2,
          sensitivities: ["Asthma / Sensitive Airways"],
        },
        routine: {
          commuteMode: "Private Car / Cab",
        },
        fieldProvenance: {
          childrenCount: "default_untouched",
          seniorsCount: "default_untouched",
          adultsCount: "default_untouched",
          sensitivities: "default_untouched",
          commuteMode: "default_untouched",
        },
      },
    });

    expect(res.profile.household).toBeUndefined();
    expect(res.profile.routine).toBeUndefined();
  });

  it("4. preserves skipped-field exclusion even if values or provenance are present", () => {
    const res = validateDailyRoutineRequest({
      profile: {
        household: {
          childrenCount: 1,
          sensitivities: ["Asthma / Sensitive Airways"],
        },
        skippedSteps: ["household"],
        fieldProvenance: {
          childrenCount: "skipped",
          sensitivities: "skipped",
        },
      },
    });

    expect(res.profile.household).toBeUndefined();
    expect(res.profile.skippedSteps).toEqual(["household"]);
  });

  it("5 & 6. accepts valid user_modified and user_confirmed fields alongside valid GPS location", () => {
    const res = validateDailyRoutineRequest({
      location: validGps,
      profile: {
        household: {
          adultsCount: 2,
          sensitivities: ["Seasonal Allergies"],
        },
        routine: {
          commuteMode: "Metro / Rail",
          workModality: "Office",
          outdoorHabit: "Mostly Indoors",
          departureWindow: "Flexible / Post 10:00 AM",
        },
        fieldProvenance: {
          adultsCount: "user_confirmed",
          sensitivities: "user_modified",
          commuteMode: "user_confirmed",
          workModality: "user_modified",
          outdoorHabit: "user_confirmed",
          departureWindow: "user_confirmed",
        },
      },
    });

    expect(res.location).toEqual(validGps);
    expect(res.profile.household).toEqual({
      adultsCount: 2,
      sensitivities: ["Seasonal Allergies"],
    });
    expect(res.profile.routine?.commuteMode).toBe("Metro / Rail");
  });

  it("7. handles mixed valid, untouched, invalid, and missing provenance accurately", () => {
    // Valid + default_untouched excludes only default_untouched
    const partial = validateDailyRoutineRequest({
      profile: {
        routine: {
          commuteMode: "Walking",
          workModality: "Hybrid",
        },
        fieldProvenance: {
          commuteMode: "user_modified",
          workModality: "default_untouched",
        },
      },
    });
    expect(partial.profile.routine).toEqual({ commuteMode: "Walking" });

    // Valid + missing field provenance rejects inconsistent payload
    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: {
            commuteMode: "Walking",
            workModality: "Hybrid",
          },
          fieldProvenance: {
            commuteMode: "user_modified",
          },
        },
      })
    ).toThrow(ValidationError);

    // Invalid provenance value rejects
    expect(() =>
      validateDailyRoutineRequest({
        profile: { fieldProvenance: { commuteMode: "bogus" } },
      })
    ).toThrow(ValidationError);
  });

  it("rejects malformed root payloads, invalid location, invalid enum options, and out-of-range counts", () => {
    expect(() => validateDailyRoutineRequest(null)).toThrow(ValidationError);
    expect(() => validateDailyRoutineRequest([])).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        location: { ...validGps, latitude: 120 },
      })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          routine: { commuteMode: "Helicopter" },
          fieldProvenance: { commuteMode: "user_modified" },
        },
      })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          household: { childrenCount: -1 },
          fieldProvenance: { childrenCount: "user_modified" },
        },
      })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        profile: {
          skippedSteps: ["unknown-step"],
        },
      })
    ).toThrow(ValidationError);
    expect(() => validateDailyRoutineRequest({ profile: "bad" })).toThrow(
      ValidationError
    );
    expect(() =>
      validateDailyRoutineRequest({ profile: { skippedSteps: "household" } })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({ profile: { fieldProvenance: "bad" } })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({ profile: { household: "bad" } })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({
        profile: { household: { sensitivities: "Asthma" } },
      })
    ).toThrow(ValidationError);
    expect(() =>
      validateDailyRoutineRequest({ profile: { routine: "bad" } })
    ).toThrow(ValidationError);
  });
});
