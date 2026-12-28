import { describe, expect, it } from "vitest";

import {
  validateHistoryEntryInput,
  validatePatientInput,
} from "@/lib/patients/validation";
import { validHistoryInput, validPatientInput } from "../../helpers/patients";

const TODAY = "2026-12-28";

describe("patient input validation", () => {
  it("S10.1.1:T4 [OK] trims values, lowercases the email, and stores blank optional fields as null", () => {
    const result = validatePatientInput(validPatientInput, TODAY);

    expect(result).toEqual({
      ok: true,
      value: {
        first_name: "Maria",
        middle_name: "Santos",
        last_name: "Cruz",
        birthday: "1990-05-20",
        sex: "Female",
        mobile: "0917 123 4567",
        email: "maria@example.test",
        address: "1 Test Street",
      },
    });

    const minimal = validatePatientInput(
      {
        firstName: "Juan",
        middleName: "",
        lastName: "Dela Cruz",
        birthday: "2001-01-01",
        sex: "Male",
        mobile: "",
        email: "",
        address: "",
      },
      TODAY,
    );
    expect(minimal).toMatchObject({
      ok: true,
      value: { middle_name: null, mobile: null, email: null, address: null },
    });
  });

  it.each([
    { field: "firstName", patch: { firstName: "   " }, message: "Please enter the first name." },
    { field: "lastName", patch: { lastName: "" }, message: "Please enter the last name." },
    { field: "firstName", patch: { firstName: "x".repeat(61) }, message: "The first name cannot exceed 60 characters." },
    { field: "birthday", patch: { birthday: "" }, message: "Please enter the birthday." },
    { field: "birthday", patch: { birthday: "2026-02-31" }, message: "Please enter a valid birthday." },
    { field: "birthday", patch: { birthday: "2027-01-01" }, message: "The birthday cannot be in the future." },
    { field: "birthday", patch: { birthday: "1899-12-31" }, message: "Please enter a valid birthday." },
    { field: "sex", patch: { sex: "" }, message: "Please select the sex." },
    { field: "sex", patch: { sex: "Other" }, message: "Please select the sex." },
    { field: "mobile", patch: { mobile: "abc" }, message: "Please enter a valid mobile number." },
    { field: "email", patch: { email: "not-an-email" }, message: "Please enter a valid email address." },
    { field: "address", patch: { address: "x".repeat(256) }, message: "The address cannot exceed 255 characters." },
  ] as const)(
    "S10.1.1:T5 [NG] rejects an invalid $field: $message",
    ({ field, patch, message }) => {
      const result = validatePatientInput({ ...validPatientInput, ...patch }, TODAY);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors[field]).toBe(message);
      }
    },
  );

  it.each([null, undefined, "text", 42])(
    "S10.1.1:T6 [NG] rejects a non-object payload %#",
    (payload) => {
      expect(validatePatientInput(payload, TODAY).ok).toBe(false);
    },
  );
});

describe("patient history entry validation", () => {
  it("S10.1.5:T1 [OK] trims the title and details and stores blank details as null", () => {
    expect(validateHistoryEntryInput(validHistoryInput, TODAY)).toEqual({
      ok: true,
      value: {
        entry_date: "2026-12-10",
        title: "Cleaning",
        details: "Routine cleaning.",
      },
    });
    expect(
      validateHistoryEntryInput({ ...validHistoryInput, details: "  " }, TODAY),
    ).toMatchObject({ ok: true, value: { details: null } });
  });

  it.each([
    { field: "entryDate", patch: { entryDate: "" }, message: "Please enter the date." },
    { field: "entryDate", patch: { entryDate: "2026-13-01" }, message: "Please enter a valid date." },
    { field: "entryDate", patch: { entryDate: "2026-12-29" }, message: "The date cannot be in the future." },
    { field: "title", patch: { title: "  " }, message: "Please enter a title." },
    { field: "title", patch: { title: "x".repeat(121) }, message: "The title cannot exceed 120 characters." },
    { field: "details", patch: { details: "x".repeat(4001) }, message: "The details cannot exceed 4000 characters." },
  ] as const)(
    "S10.1.5:T2 [NG] rejects an invalid $field: $message",
    ({ field, patch, message }) => {
      const result = validateHistoryEntryInput(
        { ...validHistoryInput, ...patch },
        TODAY,
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors[field]).toBe(message);
      }
    },
  );
});
