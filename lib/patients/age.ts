/**
 * Patient age helpers. Dates are plain `YYYY-MM-DD` strings; "today" is the
 * clinic business date in Asia/Manila, never the server or browser zone.
 */

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function getManilaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Returns true for a real calendar date written as `YYYY-MM-DD`. */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;

  const match = DATE_PATTERN.exec(value);
  if (!match) return false;

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Formats a plain `YYYY-MM-DD` date (no timezone shift), e.g. "January 3, 2030". */
export function formatPlainDate(value: string): string {
  if (!isValidIsoDate(value)) return "";

  const [year, month, day] = value.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-PH", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export type PatientAge = { years: number; months: number };

/**
 * Whole years and remaining whole months between `birthday` and `today`.
 * Returns null when either date is invalid or the birthday is in the future.
 */
export function calculateAge(
  birthday: string,
  today: string = getManilaToday(),
): PatientAge | null {
  if (!isValidIsoDate(birthday) || !isValidIsoDate(today)) return null;
  if (birthday > today) return null;

  const [by, bm, bd] = birthday.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);

  let totalMonths = (ty - by) * 12 + (tm - bm);
  if (td < bd) totalMonths -= 1;

  return {
    years: Math.floor(totalMonths / 12),
    months: totalMonths % 12,
  };
}

/** Human readable age, e.g. "34 years old" or "7 months old". */
export function formatAge(
  birthday: string,
  today: string = getManilaToday(),
): string {
  const age = calculateAge(birthday, today);
  if (!age) return "";

  if (age.years < 1) {
    return age.months === 1 ? "1 month old" : `${age.months} months old`;
  }

  return age.years === 1 ? "1 year old" : `${age.years} years old`;
}
