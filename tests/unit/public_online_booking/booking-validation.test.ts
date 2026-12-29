import { afterEach, describe, expect, it, vi } from "vitest";

import {
  PATIENT_ERROR_MESSAGES,
  isBookableManilaDate,
  isIsoDateString,
  isUuid,
  validateEmail,
  validateFullName,
  validateNotes,
  validatePatientDetails,
  validatePhone,
} from "@/lib/booking/validation";
import { getManilaDateString, getWeekdayOfDateString } from "@/lib/date";

type Validator = (value: unknown) => string | null;

const validators: Record<string, Validator> = {
  fullName: validateFullName,
  email: validateEmail,
  phone: validatePhone,
  notes: validateNotes,
};

describe("public booking shared validation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { field: "fullName", value: "Al" },
    { field: "fullName", value: `  ${"N".repeat(150)}  ` },
    { field: "fullName", value: "María José Dela Cruz-Santos" },
    { field: "fullName", value: "O'Brien Jr." },
    { field: "email", value: "  Alex.Patient+clinic@Mail.Example.COM " },
    { field: "email", value: "a@b.co" },
    { field: "phone", value: "0917 123 4567" },
    { field: "phone", value: "+63 (917) 123-4567" },
    { field: "phone", value: "09171234567" },
    { field: "phone", value: "+639171234567" },
    { field: "phone", value: "0917.123.4567" },
    { field: "phone", value: "(02) 8123 4567" },
    { field: "phone", value: "+63 2 8123 4567" },
    { field: "phone", value: "(032) 412-3456" },
    { field: "notes", value: "" },
    { field: "notes", value: "x".repeat(1000) },
    { field: "notes", value: undefined },
  ])("S1.1.3:T9 [OK] accepts valid $field boundary value", ({ field, value }) => {
    expect(validators[field](value)).toBeNull();
  });

  it.each([
    { field: "fullName", value: "", message: PATIENT_ERROR_MESSAGES.fullNameRequired },
    { field: "fullName", value: "   ", message: PATIENT_ERROR_MESSAGES.fullNameRequired },
    { field: "fullName", value: "A", message: PATIENT_ERROR_MESSAGES.fullNameInvalid },
    { field: "fullName", value: "N".repeat(151), message: PATIENT_ERROR_MESSAGES.fullNameInvalid },
    { field: "fullName", value: "12345", message: PATIENT_ERROR_MESSAGES.fullNameInvalid },
    { field: "fullName", value: "Alex\u0000Patient", message: PATIENT_ERROR_MESSAGES.fullNameInvalid },
    { field: "email", value: "", message: PATIENT_ERROR_MESSAGES.emailRequired },
    { field: "email", value: "alex.example.com", message: PATIENT_ERROR_MESSAGES.emailInvalid },
    { field: "email", value: "alex@example", message: PATIENT_ERROR_MESSAGES.emailInvalid },
    { field: "email", value: "alex..p@example.com", message: PATIENT_ERROR_MESSAGES.emailInvalid },
    { field: "email", value: `${"a".repeat(64)}@${"b".repeat(186)}.com`, message: PATIENT_ERROR_MESSAGES.emailInvalid },
    { field: "email", value: `${"a".repeat(65)}@example.com`, message: PATIENT_ERROR_MESSAGES.emailInvalid },
    { field: "phone", value: "", message: PATIENT_ERROR_MESSAGES.phoneRequired },
    { field: "phone", value: "abc", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "0917abc4567", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "0917 123 456", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "0917 123 45678", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "+1 415 555 0100", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "+44 20 7946 0958", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "0019171234567", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "0917+1234567", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "phone", value: "+63 - 917 - 123 - 4567", message: PATIENT_ERROR_MESSAGES.phoneInvalid },
    { field: "notes", value: "x".repeat(1001), message: PATIENT_ERROR_MESSAGES.notesTooLong },
  ])(
    "S1.1.3:T10 [NG] rejects invalid $field value with its field message",
    ({ field, value, message }) => {
      expect(validators[field](value)).toBe(message);
    },
  );

  it("S1.1.3:T11 [OK] returns trimmed, lowercased patient details when all fields are valid", () => {
    expect(
      validatePatientDetails({
        fullName: "  Alex Patient  ",
        email: "  Alex.Patient@Example.COM ",
        phone: "  +63 917 123 4567  ",
        notes: "  Follow-up  ",
      }),
    ).toEqual({
      ok: true,
      value: {
        fullName: "Alex Patient",
        email: "alex.patient@example.com",
        phone: "+63 917 123 4567",
        notes: "Follow-up",
      },
    });
  });

  it.each([
    {
      input: {
        fullName: "   ",
        email: "bad-email",
        phone: "abc",
        notes: "x".repeat(1001),
      } as unknown,
      fields: ["fullName", "email", "phone", "notes"],
    },
    { input: null as unknown, fields: ["fullName", "email", "phone"] },
  ])(
    "S1.1.3:T12 [NG] reports every invalid patient field without a value ($fields)",
    ({ input, fields }) => {
      const result = validatePatientDetails(input);
      expect(result.ok).toBe(false);
      expect(result).not.toHaveProperty("value");
      if (result.ok) return;
      expect(Object.keys(result.errors).sort()).toEqual([...fields].sort());
    },
  );

  it("S1.1.3:T13 [OK] accepts UUIDs, real dates, and Manila today or later", () => {
    vi.useFakeTimers();
    // 2026-07-14 17:30 UTC == 2026-07-15 01:30 Asia/Manila
    vi.setSystemTime(new Date("2026-07-14T17:30:00.000Z"));

    expect(isUuid("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(isIsoDateString("2028-02-29")).toBe(true);
    expect(getManilaDateString()).toBe("2026-07-15");
    expect(isBookableManilaDate("2026-07-15")).toBe(true);
    expect(isBookableManilaDate("2026-08-01")).toBe(true);
    expect(getWeekdayOfDateString("2026-02-03")).toBe(2);
  });

  it.each([
    { label: "short uuid", check: () => isUuid("123e4567-e89b-12d3-a456") },
    { label: "uuid with junk", check: () => isUuid("123e4567-e89b-12d3-a456-42661417400z") },
    { label: "non-string uuid", check: () => isUuid(42) },
    { label: "impossible date", check: () => isIsoDateString("2026-02-30") },
    { label: "unpadded date", check: () => isIsoDateString("2026-2-3") },
    { label: "non-string date", check: () => isIsoDateString(20260203) },
    { label: "UTC-today but Manila-past date", check: () => isBookableManilaDate("2026-07-14") },
    { label: "weekday of invalid date", check: () => getWeekdayOfDateString("2026-13-01") },
  ])("S1.1.3:T14 [NG] rejects $label", ({ check }) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-14T17:30:00.000Z"));
    expect(check()).toBeFalsy();
  });
});
