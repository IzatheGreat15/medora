export function getCurrentDate() {
  return new Date();
}

export const CLINIC_TIME_ZONE = "Asia/Manila";

/** Calendar date (`YYYY-MM-DD`) in the clinic business time zone. */
export function getManilaDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Weekday (0 = Sunday … 6 = Saturday) of a `YYYY-MM-DD` calendar date.
 * Computed in UTC so the result does not depend on the runtime's local zone.
 */
export function getWeekdayOfDateString(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;

  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed.getUTCDay();
}
