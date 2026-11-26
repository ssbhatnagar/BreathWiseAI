import { evaluateObservationFreshness } from "@/backend/services/freshness.service";
import { FIXED_NOW } from "../fixtures/cpcb.fixtures";

describe("P1-A Section C: Observation Freshness Validation", () => {
  it("C01: marks a reading exactly 2 hours old as FRESH", () => {
    const twoHoursAgo = "2026-11-26T08:00:00.000Z";
    const result = evaluateObservationFreshness(twoHoursAgo, FIXED_NOW);

    expect(result.status).toBe("FRESH");
    expect(result.ageHours).toBe(2);
  });

  it("C02: marks a reading older than 2 hours (and <= 3h) as STALE", () => {
    const twoHoursOneMinAgo = "2026-11-26T07:59:00.000Z";
    const result = evaluateObservationFreshness(twoHoursOneMinAgo, FIXED_NOW);

    expect(result.status).toBe("STALE");
    expect(result.ageHours).toBeGreaterThan(2);
  });

  it("C03: marks a reading exactly 3 hours old as STALE", () => {
    const threeHoursAgo = "2026-11-26T07:00:00.000Z";
    const result = evaluateObservationFreshness(threeHoursAgo, FIXED_NOW);

    expect(result.status).toBe("STALE");
    expect(result.ageHours).toBe(3);
  });

  it("C04: marks a reading older than 3 hours as UNAVAILABLE", () => {
    const overThreeHoursAgo = "2026-11-26T06:59:59.000Z";
    const result = evaluateObservationFreshness(overThreeHoursAgo, FIXED_NOW);

    expect(result.status).toBe("UNAVAILABLE");
    expect(result.ageHours).toBeGreaterThan(3);
  });

  it("C05: rejects a future observation timestamp", () => {
    const futureTimestamp = "2026-11-26T10:15:00.000Z";
    const result = evaluateObservationFreshness(futureTimestamp, FIXED_NOW);

    expect(result.status).toBe("UNAVAILABLE");
    expect(result.reason).toMatch(/future/i);
  });

  it("C06: marks missing observation timestamp as UNAVAILABLE", () => {
    expect(evaluateObservationFreshness(null, FIXED_NOW).status).toBe(
      "UNAVAILABLE"
    );
    expect(evaluateObservationFreshness(undefined, FIXED_NOW).status).toBe(
      "UNAVAILABLE"
    );
    expect(evaluateObservationFreshness("   ", FIXED_NOW).status).toBe(
      "UNAVAILABLE"
    );
  });

  it("C07: marks invalid observation timestamp as UNAVAILABLE", () => {
    const result = evaluateObservationFreshness("not-a-valid-date", FIXED_NOW);
    expect(result.status).toBe("UNAVAILABLE");
    expect(result.observedAtIso).toBeNull();
  });
});

describe("Freshness timezone integrity & boundary precision", () => {
  it("rejects timezone-less timestamps as UNAVAILABLE without guessing UTC or IST", () => {
    const isoWithoutTz = evaluateObservationFreshness(
      "2026-11-26T09:00:00",
      FIXED_NOW
    );
    const dmyWithoutTz = evaluateObservationFreshness(
      "26-11-2026 09:00:00",
      FIXED_NOW
    );

    expect(isoWithoutTz.status).toBe("UNAVAILABLE");
    expect(isoWithoutTz.observedAtIso).toBeNull();
    expect(dmyWithoutTz.status).toBe("UNAVAILABLE");
    expect(dmyWithoutTz.observedAtIso).toBeNull();
  });

  it("evaluates explicit non-UTC offset timestamps and millisecond boundaries accurately", () => {
    // 13:30:00+05:30 == 08:00:00Z (exactly 2h before FIXED_NOW)
    const istTwoHoursAgo = evaluateObservationFreshness(
      "2026-11-26T13:30:00+05:30",
      FIXED_NOW
    );
    expect(istTwoHoursAgo.status).toBe("FRESH");
    expect(istTwoHoursAgo.ageHours).toBe(2);

    // 2h + 1ms old -> STALE
    const twoHoursOneMsAgo = new Date(
      FIXED_NOW.getTime() - (2 * 3_600_000 + 1)
    ).toISOString();
    expect(evaluateObservationFreshness(twoHoursOneMsAgo, FIXED_NOW).status).toBe(
      "STALE"
    );
  });

  it("returns UNAVAILABLE safely when reference clock Date is invalid", () => {
    const result = evaluateObservationFreshness(
      "2026-11-26T09:00:00.000Z",
      new Date("invalid-date")
    );
    expect(result.status).toBe("UNAVAILABLE");
    expect(result.observedAtIso).toBeNull();
  });
});
