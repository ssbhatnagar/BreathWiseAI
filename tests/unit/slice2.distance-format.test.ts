import { formatDistanceKm } from "@/shared/utils/distance";

describe("Slice 2 Checkpoint B — formatDistanceKm", () => {
  it("formats finite non-negative distances strictly to two decimal places", () => {
    expect(formatDistanceKm(1.67)).toBe("1.67 km");
    expect(formatDistanceKm(2.5)).toBe("2.50 km");
    expect(formatDistanceKm(4)).toBe("4.00 km");
    expect(formatDistanceKm(0)).toBe("0.00 km");
    expect(formatDistanceKm(-0)).toBe("0.00 km");
    expect(formatDistanceKm(12.345)).toBe("12.35 km");
  });

  it("handles negative, non-finite, nullish, and malformed values safely", () => {
    expect(formatDistanceKm(-0.25)).toBe("Distance unavailable");
    expect(formatDistanceKm(Number.NaN)).toBe("Distance unavailable");
    expect(formatDistanceKm(Number.POSITIVE_INFINITY)).toBe(
      "Distance unavailable"
    );
    expect(formatDistanceKm(Number.NEGATIVE_INFINITY)).toBe(
      "Distance unavailable"
    );
    expect(formatDistanceKm(null)).toBe("Distance unavailable");
    expect(formatDistanceKm(undefined)).toBe("Distance unavailable");
  });
});
