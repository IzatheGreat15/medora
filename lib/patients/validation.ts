import { getManilaToday, isValidIsoDate } from "./age";

export const PATIENT_SEX_VALUES = ["Male", "Female"] as const;
export type PatientSex = (typeof PATIENT_SEX_VALUES)[number];

export type PatientInput = {
  firstName: string;
  middleName: string;
  lastName: string;
  birthday: string;
  sex: string;
  mobile: string;
  email: string;
  address: string;
};

export type ValidPatient = {
  first_name: string;
  middle_name: string | null;
  last_name: string;
  birthday: string;
  sex: PatientSex;
  mobile: string | null;
  email: string | null;
  address: string | null;
};

export type PatientFieldErrors = Partial<Record<keyof PatientInput, string>>;

const NAME_MAX = 60;
const ADDRESS_MAX = 255;
const EMAIL_MAX = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Philippine mobile (09XXXXXXXXX / +639XXXXXXXXX) or a generic 7-15 digit number.
const MOBILE_PATTERN = /^\+?[0-9][0-9\s-]{5,18}[0-9]$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Validates and normalizes patient form input. Pure, so the same rules run in
 * the browser form and in the Server Actions.
 */
export function validatePatientInput(
  input: unknown,
  today: string = getManilaToday(),
): { ok: true; value: ValidPatient } | { ok: false; errors: PatientFieldErrors } {
  const errors: PatientFieldErrors = {};

  if (!input || typeof input !== "object") {
    return { ok: false, errors: { firstName: "Invalid patient details." } };
  }

  const raw = input as Record<string, unknown>;
  const firstName = text(raw.firstName);
  const middleName = text(raw.middleName);
  const lastName = text(raw.lastName);
  const birthday = text(raw.birthday);
  const sex = text(raw.sex);
  const mobile = text(raw.mobile);
  const email = text(raw.email);
  const address = text(raw.address);

  if (!firstName) errors.firstName = "Please enter the first name.";
  else if (firstName.length > NAME_MAX)
    errors.firstName = `The first name cannot exceed ${NAME_MAX} characters.`;

  if (middleName.length > NAME_MAX)
    errors.middleName = `The middle name cannot exceed ${NAME_MAX} characters.`;

  if (!lastName) errors.lastName = "Please enter the last name.";
  else if (lastName.length > NAME_MAX)
    errors.lastName = `The last name cannot exceed ${NAME_MAX} characters.`;

  if (!birthday) errors.birthday = "Please enter the birthday.";
  else if (!isValidIsoDate(birthday))
    errors.birthday = "Please enter a valid birthday.";
  else if (birthday > today)
    errors.birthday = "The birthday cannot be in the future.";
  else if (birthday < "1900-01-01")
    errors.birthday = "Please enter a valid birthday.";

  if (!(PATIENT_SEX_VALUES as readonly string[]).includes(sex))
    errors.sex = "Please select the sex.";

  if (mobile && !MOBILE_PATTERN.test(mobile))
    errors.mobile = "Please enter a valid mobile number.";

  if (email) {
    if (email.length > EMAIL_MAX || !EMAIL_PATTERN.test(email))
      errors.email = "Please enter a valid email address.";
  }

  if (address.length > ADDRESS_MAX)
    errors.address = `The address cannot exceed ${ADDRESS_MAX} characters.`;

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      first_name: firstName,
      middle_name: middleName || null,
      last_name: lastName,
      birthday,
      sex: sex as PatientSex,
      mobile: mobile || null,
      email: email ? email.toLowerCase() : null,
      address: address || null,
    },
  };
}

export type HistoryEntryInput = {
  entryDate: string;
  title: string;
  details: string;
};

export type ValidHistoryEntry = {
  entry_date: string;
  title: string;
  details: string | null;
};

export type HistoryFieldErrors = Partial<Record<keyof HistoryEntryInput, string>>;

const TITLE_MAX = 120;
const DETAILS_MAX = 4000;

export function validateHistoryEntryInput(
  input: unknown,
  today: string = getManilaToday(),
): { ok: true; value: ValidHistoryEntry } | { ok: false; errors: HistoryFieldErrors } {
  const errors: HistoryFieldErrors = {};

  if (!input || typeof input !== "object") {
    return { ok: false, errors: { title: "Invalid history entry." } };
  }

  const raw = input as Record<string, unknown>;
  const entryDate = text(raw.entryDate);
  const title = text(raw.title);
  const details = text(raw.details);

  if (!entryDate) errors.entryDate = "Please enter the date.";
  else if (!isValidIsoDate(entryDate))
    errors.entryDate = "Please enter a valid date.";
  else if (entryDate > today)
    errors.entryDate = "The date cannot be in the future.";

  if (!title) errors.title = "Please enter a title.";
  else if (title.length > TITLE_MAX)
    errors.title = `The title cannot exceed ${TITLE_MAX} characters.`;

  if (details.length > DETAILS_MAX)
    errors.details = `The details cannot exceed ${DETAILS_MAX} characters.`;

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      entry_date: entryDate,
      title,
      details: details || null,
    },
  };
}
