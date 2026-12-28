"use server";

import "server-only";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/lib/auth/require-permission";
import {
  validateHistoryEntryInput,
  validatePatientInput,
  type HistoryEntryInput,
  type HistoryFieldErrors,
  type PatientFieldErrors,
  type PatientInput,
} from "@/lib/patients/validation";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

export type Patient = {
  id: string;
  firstName: string;
  middleName: string;
  lastName: string;
  birthday: string;
  sex: string;
  mobile: string;
  email: string;
  address: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PatientHistoryEntry = {
  id: string;
  patientId: string;
  entryDate: string;
  title: string;
  details: string;
  createdAt: string;
  updatedAt: string;
};

export type PatientListStatus = "active" | "archived";

export type PatientResult =
  | { ok: true; patient: Patient }
  | { ok: false; message: string; errors?: PatientFieldErrors };

export type HistoryResult =
  | { ok: true; entry: PatientHistoryEntry }
  | { ok: false; message: string; errors?: HistoryFieldErrors };

export type SimpleResult = { ok: true } | { ok: false; message: string };

const UNAUTHORIZED = "You are not authorized to manage patients.";
const NOT_FOUND = "Patient not found.";

const PATIENT_COLUMNS =
  "id, first_name, middle_name, last_name, birthday, sex, mobile, email, address, archived_at, created_at, updated_at";
const HISTORY_COLUMNS =
  "id, patient_id, entry_date, title, details, created_at, updated_at";

type PatientRow = {
  id: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  birthday: string;
  sex: string;
  mobile: string | null;
  email: string | null;
  address: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

type HistoryRow = {
  id: string;
  patient_id: string;
  entry_date: string;
  title: string;
  details: string | null;
  created_at: string;
  updated_at: string;
};

function toPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    firstName: row.first_name,
    middleName: row.middle_name ?? "",
    lastName: row.last_name,
    birthday: row.birthday,
    sex: row.sex,
    mobile: row.mobile ?? "",
    email: row.email ?? "",
    address: row.address ?? "",
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toHistoryEntry(row: HistoryRow): PatientHistoryEntry {
  return {
    id: row.id,
    patientId: row.patient_id,
    entryDate: row.entry_date,
    title: row.title,
    details: row.details ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Strips characters that would change a PostgREST `or()` filter. */
function sanitizeSearch(term: string): string {
  return term.replace(/[,()%_\\*]/g, " ").replace(/\s+/g, " ").trim();
}

export async function getPatients(options: {
  search?: string;
  status?: PatientListStatus;
} = {}): Promise<Patient[]> {
  const { staff } = await requirePermission("patient.view", UNAUTHORIZED);
  const supabase = createSupabaseAdmin({ actorId: staff.id });

  let query = supabase
    .from("patients")
    .select(PATIENT_COLUMNS)
    .eq("clinic_id", staff.clinic_id);

  query =
    options.status === "archived"
      ? query.not("archived_at", "is", null)
      : query.is("archived_at", null);

  const search = sanitizeSearch(options.search ?? "");
  if (search) {
    query = query.or(
      `first_name.ilike.%${search}%,last_name.ilike.%${search}%,middle_name.ilike.%${search}%`,
    );
  }

  const { data, error } = await query
    .order("last_name", { ascending: true })
    .order("first_name", { ascending: true })
    .limit(500);

  if (error) {
    console.error("Failed to load patients:", error);
    throw new Error("Unable to load patients.");
  }

  return ((data ?? []) as PatientRow[]).map(toPatient);
}

export async function getPatient(patientId: string): Promise<Patient | null> {
  const { staff } = await requirePermission("patient.view", UNAUTHORIZED);

  if (!isUuid(patientId)) return null;

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patients")
    .select(PATIENT_COLUMNS)
    .eq("id", patientId)
    .eq("clinic_id", staff.clinic_id)
    .maybeSingle();

  if (error) {
    console.error("Failed to load patient:", error);
    throw new Error("Unable to load the patient.");
  }

  return data ? toPatient(data as PatientRow) : null;
}

export async function createPatient(input: PatientInput): Promise<PatientResult> {
  const { staff } = await requirePermission("patient.create", UNAUTHORIZED);

  const validation = validatePatientInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      message: "Please correct the highlighted fields.",
      errors: validation.errors,
    };
  }

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patients")
    .insert({
      clinic_id: staff.clinic_id,
      ...validation.value,
      created_by: staff.id,
      updated_by: staff.id,
    })
    .select(PATIENT_COLUMNS)
    .single();

  if (error || !data) {
    console.error("Failed to create patient:", error);
    return { ok: false, message: "Unable to save the patient. Please try again." };
  }

  revalidatePath("/patients");

  return { ok: true, patient: toPatient(data as PatientRow) };
}

export async function updatePatient(
  patientId: string,
  input: PatientInput,
): Promise<PatientResult> {
  const { staff } = await requirePermission("patient.update", UNAUTHORIZED);

  if (!isUuid(patientId)) return { ok: false, message: NOT_FOUND };

  const validation = validatePatientInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      message: "Please correct the highlighted fields.",
      errors: validation.errors,
    };
  }

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patients")
    .update({ ...validation.value, updated_by: staff.id })
    .eq("id", patientId)
    .eq("clinic_id", staff.clinic_id)
    .is("archived_at", null)
    .select(PATIENT_COLUMNS)
    .maybeSingle();

  if (error) {
    console.error("Failed to update patient:", error);
    return { ok: false, message: "Unable to save the patient. Please try again." };
  }

  if (!data) {
    return { ok: false, message: "Patient not found or already archived." };
  }

  revalidatePath("/patients");
  revalidatePath(`/patients/${patientId}`);

  return { ok: true, patient: toPatient(data as PatientRow) };
}

async function setArchived(
  patientId: string,
  archive: boolean,
): Promise<SimpleResult> {
  const { staff } = await requirePermission("patient.delete", UNAUTHORIZED);

  if (!isUuid(patientId)) return { ok: false, message: NOT_FOUND };

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const base = supabase
    .from("patients")
    .update({
      archived_at: archive ? new Date().toISOString() : null,
      updated_by: staff.id,
    })
    .eq("id", patientId)
    .eq("clinic_id", staff.clinic_id);

  const { data, error } = await (archive
    ? base.is("archived_at", null)
    : base.not("archived_at", "is", null)
  )
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Failed to change patient archive state:", error);
    return {
      ok: false,
      message: `Unable to ${archive ? "archive" : "restore"} the patient.`,
    };
  }

  if (!data) {
    return {
      ok: false,
      message: archive
        ? "Patient not found or already archived."
        : "Patient not found or not archived.",
    };
  }

  revalidatePath("/patients");
  revalidatePath(`/patients/${patientId}`);

  return { ok: true };
}

export async function archivePatient(patientId: string): Promise<SimpleResult> {
  return setArchived(patientId, true);
}

export async function restorePatient(patientId: string): Promise<SimpleResult> {
  return setArchived(patientId, false);
}

// ---------------------------------------------------------------------------
// Patient history
// ---------------------------------------------------------------------------

export async function getPatientHistory(
  patientId: string,
): Promise<PatientHistoryEntry[]> {
  const { staff } = await requirePermission("patient.view", UNAUTHORIZED);

  if (!isUuid(patientId)) return [];

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patient_history_entries")
    .select(HISTORY_COLUMNS)
    .eq("clinic_id", staff.clinic_id)
    .eq("patient_id", patientId)
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Failed to load patient history:", error);
    throw new Error("Unable to load the patient history.");
  }

  return ((data ?? []) as HistoryRow[]).map(toHistoryEntry);
}

export async function addPatientHistoryEntry(
  patientId: string,
  input: HistoryEntryInput,
): Promise<HistoryResult> {
  const { staff } = await requirePermission("patient.update", UNAUTHORIZED);

  if (!isUuid(patientId)) return { ok: false, message: NOT_FOUND };

  const validation = validateHistoryEntryInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      message: "Please correct the highlighted fields.",
      errors: validation.errors,
    };
  }

  const supabase = createSupabaseAdmin({ actorId: staff.id });

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id")
    .eq("id", patientId)
    .eq("clinic_id", staff.clinic_id)
    .is("archived_at", null)
    .maybeSingle();

  if (patientError) {
    console.error("Failed to validate patient:", patientError);
    return { ok: false, message: "Unable to save the history entry." };
  }

  if (!patient) {
    return { ok: false, message: "Patient not found or archived." };
  }

  const { data, error } = await supabase
    .from("patient_history_entries")
    .insert({
      clinic_id: staff.clinic_id,
      patient_id: patientId,
      ...validation.value,
      created_by: staff.id,
      updated_by: staff.id,
    })
    .select(HISTORY_COLUMNS)
    .single();

  if (error || !data) {
    console.error("Failed to add history entry:", error);
    return { ok: false, message: "Unable to save the history entry." };
  }

  revalidatePath(`/patients/${patientId}`);

  return { ok: true, entry: toHistoryEntry(data as HistoryRow) };
}

export async function updatePatientHistoryEntry(
  entryId: string,
  input: HistoryEntryInput,
): Promise<HistoryResult> {
  const { staff } = await requirePermission("patient.update", UNAUTHORIZED);

  if (!isUuid(entryId)) return { ok: false, message: "History entry not found." };

  const validation = validateHistoryEntryInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      message: "Please correct the highlighted fields.",
      errors: validation.errors,
    };
  }

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patient_history_entries")
    .update({ ...validation.value, updated_by: staff.id })
    .eq("id", entryId)
    .eq("clinic_id", staff.clinic_id)
    .select(HISTORY_COLUMNS)
    .maybeSingle();

  if (error) {
    console.error("Failed to update history entry:", error);
    return { ok: false, message: "Unable to save the history entry." };
  }

  if (!data) return { ok: false, message: "History entry not found." };

  revalidatePath(`/patients/${(data as HistoryRow).patient_id}`);

  return { ok: true, entry: toHistoryEntry(data as HistoryRow) };
}

export async function deletePatientHistoryEntry(
  entryId: string,
): Promise<SimpleResult> {
  const { staff } = await requirePermission("patient.update", UNAUTHORIZED);

  if (!isUuid(entryId)) return { ok: false, message: "History entry not found." };

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patient_history_entries")
    .delete()
    .eq("id", entryId)
    .eq("clinic_id", staff.clinic_id)
    .select("id, patient_id")
    .maybeSingle();

  if (error) {
    console.error("Failed to delete history entry:", error);
    return { ok: false, message: "Unable to delete the history entry." };
  }

  if (!data) return { ok: false, message: "History entry not found." };

  revalidatePath(`/patients/${(data as { patient_id: string }).patient_id}`);

  return { ok: true };
}
