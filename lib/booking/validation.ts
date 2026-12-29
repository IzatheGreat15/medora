/**
 * Shared, dependency-free validation for the public booking wizard.
 * Imported by both client components and Server Actions so the client gate
 * and the server contract can never drift apart.
 */
import { getManilaDateString, getWeekdayOfDateString } from "@/lib/date";
import type { PatientDetails } from "@/lib/booking/types";

export const PATIENT_LIMITS = {
  fullNameMin: 2,
  fullNameMax: 150,
  emailMax: 254,
  emailLocalMax: 64,
  phoneMaxLength: 20,
  notesMax: 1000,
} as const;

export type PatientField = keyof PatientDetails;
export type PatientFieldErrors = Partial<Record<PatientField, string>>;

export type PatientValidationResult =
  | { ok: true; value: PatientDetails }
  | { ok: false; errors: PatientFieldErrors };

export const PATIENT_ERROR_MESSAGES = {
  fullNameRequired: "Please enter your full name.",
  fullNameInvalid: `Please enter a valid full name (${PATIENT_LIMITS.fullNameMin}–${PATIENT_LIMITS.fullNameMax} characters, including letters).`,
  emailRequired: "Please enter your email address.",
  emailInvalid: "Please enter a valid email address (e.g. you@example.com).",
  phoneRequired: "Please enter your phone number.",
  phoneInvalid:
    "Please enter a valid Philippine phone number (e.g. 0917 123 4567, +63 917 123 4567, or (02) 8123 4567).",
  notesTooLong: `Notes cannot exceed ${PATIENT_LIMITS.notesMax.toLocaleString("en-US")} characters.`,
} as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Practical RFC 5322 subset: dot-atom local part and LDH domain labels with a TLD.
const EMAIL_PATTERN =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// Optional leading "+", then digits and common separators only.
const PHONE_CHARACTERS = /^\+?[0-9\s().-]+$/;

// Philippine numbers only (after removing separators):
//   mobile   09XXXXXXXXX   | +639XXXXXXXXX
//   landline 0XXXXXXXXX    | +63XXXXXXXXX   (area code 2–8, 10 digits locally)
const PH_PHONE_DIGITS = /^(?:09\d{9}|\+639\d{9}|0[2-8]\d{8}|\+63[2-8]\d{8})$/;

const HAS_LETTER = /\p{L}/u;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function asTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isIsoDateString(value: unknown): value is string {
  return typeof value === "string" && getWeekdayOfDateString(value) !== null;
}

/** True for a real `YYYY-MM-DD` date that is today or later in Asia/Manila. */
export function isBookableManilaDate(value: unknown, now: Date = new Date()): value is string {
  return isIsoDateString(value) && value >= getManilaDateString(now);
}

export function normalizeEmail(value: unknown): string {
  return asTrimmedString(value).toLowerCase();
}

export function validateFullName(value: unknown): string | null {
  const name = asTrimmedString(value);
  if (!name) return PATIENT_ERROR_MESSAGES.fullNameRequired;
  if (
    name.length < PATIENT_LIMITS.fullNameMin ||
    name.length > PATIENT_LIMITS.fullNameMax ||
    !HAS_LETTER.test(name) ||
    CONTROL_CHARS.test(name)
  ) {
    return PATIENT_ERROR_MESSAGES.fullNameInvalid;
  }
  return null;
}

export function validateEmail(value: unknown): string | null {
  const email = normalizeEmail(value);
  if (!email) return PATIENT_ERROR_MESSAGES.emailRequired;
  const local = email.split("@")[0] ?? "";
  if (
    email.length > PATIENT_LIMITS.emailMax ||
    local.length > PATIENT_LIMITS.emailLocalMax ||
    !EMAIL_PATTERN.test(email)
  ) {
    return PATIENT_ERROR_MESSAGES.emailInvalid;
  }
  return null;
}

export function validatePhone(value: unknown): string | null {
  const phone = asTrimmedString(value);
  if (!phone) return PATIENT_ERROR_MESSAGES.phoneRequired;
  if (phone.length > PATIENT_LIMITS.phoneMaxLength || !PHONE_CHARACTERS.test(phone)) {
    return PATIENT_ERROR_MESSAGES.phoneInvalid;
  }
  const compact = phone.replace(/[\s().-]/g, "");
  return PH_PHONE_DIGITS.test(compact) ? null : PATIENT_ERROR_MESSAGES.phoneInvalid;
}

export function validateNotes(value: unknown): string | null {
  if (value !== undefined && value !== null && typeof value !== "string") {
    return PATIENT_ERROR_MESSAGES.notesTooLong;
  }
  return asTrimmedString(value).length > PATIENT_LIMITS.notesMax
    ? PATIENT_ERROR_MESSAGES.notesTooLong
    : null;
}

/** Validates every patient field and returns the trimmed/normalized details. */
export function validatePatientDetails(input: unknown): PatientValidationResult {
  const source =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};

  const errors: PatientFieldErrors = {};
  const checks: [PatientField, string | null][] = [
    ["fullName", validateFullName(source.fullName)],
    ["email", validateEmail(source.email)],
    ["phone", validatePhone(source.phone)],
    ["notes", validateNotes(source.notes)],
  ];
  for (const [field, message] of checks) {
    if (message) errors[field] = message;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      fullName: asTrimmedString(source.fullName),
      email: normalizeEmail(source.email),
      phone: asTrimmedString(source.phone),
      notes: asTrimmedString(source.notes),
    },
  };
}
