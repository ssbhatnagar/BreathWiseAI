/**
 * Formats an outdoor monitoring station distance in kilometres to two decimal places
 * while degrading safely for missing, negative, or non-finite values.
 */
export function formatDistanceKm(distanceKm: number | null | undefined): string {
  if (
    typeof distanceKm !== "number" ||
    !Number.isFinite(distanceKm) ||
    distanceKm < 0
  ) {
    return "Distance unavailable";
  }

  const normalized = distanceKm === 0 ? 0 : distanceKm;
  return `${normalized.toFixed(2)} km`;
}
