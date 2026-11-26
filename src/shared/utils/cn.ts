/**
 * Joins CSS class names, ignoring falsy or whitespace-only entries.
 */
export function cn(
  ...values: Array<string | false | null | undefined>
): string {
  return values
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .join(" ");
}
