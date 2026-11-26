import type { FreshnessEvaluation } from "@/backend/types/air-quality";

const MS_PER_HOUR = 3_600_000;
const FRESH_MAX_AGE_MS = 2 * MS_PER_HOUR;
const STALE_MAX_AGE_MS = 3 * MS_PER_HOUR;

/**
 * Matches date-time strings that explicitly declare a timezone designator (Z or ±HH:MM / ±HHMM)
 * so timezone-less strings are never silently interpreted in machine-local time or assumed UTC/IST.
 */
const EXPLICIT_TZ_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i;

function parseExplicitTimezoneTimestamp(raw: string): number | null {
  if (!EXPLICIT_TZ_DATETIME_PATTERN.test(raw)) {
    return null;
  }
  const timestampMs = Date.parse(raw);
  return Number.isNaN(timestampMs) ? null : timestampMs;
}

function unavailableResult(
  reason: string,
  observedAtIso: string | null = null,
  ageHours: number | null = null
): FreshnessEvaluation {
  return {
    status: "UNAVAILABLE",
    ageHours,
    observedAtIso,
    reason,
  };
}

/**
 * Evaluates observation freshness against an explicit reference time.
 * - <= 2h: FRESH
 * - > 2h and <= 3h: STALE
 * - > 3h, future, missing, invalid, or timezone-ambiguous: UNAVAILABLE
 */
export function evaluateObservationFreshness(
  observedAt: string | null | undefined,
  now: Date = new Date()
): FreshnessEvaluation {
  const nowMs = now.getTime();
  if (Number.isNaN(nowMs)) {
    return unavailableResult("Invalid reference timestamp.");
  }

  if (typeof observedAt !== "string" || observedAt.trim().length === 0) {
    return unavailableResult("Missing observation timestamp.");
  }

  const observedMs = parseExplicitTimezoneTimestamp(observedAt.trim());
  if (observedMs === null) {
    return unavailableResult("Invalid or timezone-ambiguous observation timestamp.");
  }

  const observedAtIso = new Date(observedMs).toISOString();
  const ageMs = nowMs - observedMs;

  if (ageMs < 0) {
    return unavailableResult("Observation timestamp is in the future.", observedAtIso);
  }

  const ageHours = ageMs / MS_PER_HOUR;

  if (ageMs <= FRESH_MAX_AGE_MS) {
    return { status: "FRESH", ageHours, observedAtIso };
  }

  if (ageMs <= STALE_MAX_AGE_MS) {
    return { status: "STALE", ageHours, observedAtIso };
  }

  return unavailableResult(
    "Observation timestamp is older than 3 hours.",
    observedAtIso,
    ageHours
  );
}
