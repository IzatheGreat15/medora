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
import {
  MAX_FILES_PER_ENTRY,
  PATIENT_FILES_BUCKET,
  sanitizeFileName,
  sniffFileType,
  validateAttachment,
} from "@/lib/patients/files";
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

export type PatientHistoryFile = {
  id: string;
  entryId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

export type PatientHistoryEntry = {
  id: string;
  patientId: string;
  entryDate: string;
  title: string;
  details: string;
  createdAt: string;
  updatedAt: string;
  files: PatientHistoryFile[];
};

export type PatientListStatus = "active" | "archived";

export type PatientResult =
  | { ok: true; patient: Patient }
  | { ok: false; message: string; errors?: PatientFieldErrors };

export type HistoryResult =
  | { ok: true; entry: PatientHistoryEntry }
  | { ok: false; message: string; errors?: HistoryFieldErrors };

export type HistoryFileResult =
  | { ok: true; file: PatientHistoryFile }
  | { ok: false; message: string };

export type FileUrlResult =
  | { ok: true; url: string }
  | { ok: false; message: string };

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

type FileRow = {
  id: string;
  entry_id: string;
  storage_path?: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
};

const FILE_COLUMNS = "id, entry_id, file_name, mime_type, size_bytes, created_at";

function toHistoryFile(row: FileRow): PatientHistoryFile {
  return {
    id: row.id,
    entryId: row.entry_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    createdAt: row.created_at,
  };
}

function toHistoryEntry(
  row: HistoryRow,
  files: PatientHistoryFile[] = [],
): PatientHistoryEntry {
  return {
    id: row.id,
    patientId: row.patient_id,
    entryDate: row.entry_date,
    title: row.title,
    details: row.details ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    files,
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

  const { data: fileData, error: fileError } = await supabase
    .from("patient_history_files")
    .select(FILE_COLUMNS)
    .eq("clinic_id", staff.clinic_id)
    .eq("patient_id", patientId)
    .order("created_at", { ascending: true });

  if (fileError) {
    console.error("Failed to load patient history files:", fileError);
    throw new Error("Unable to load the patient history.");
  }

  const filesByEntry = new Map<string, PatientHistoryFile[]>();
  for (const row of (fileData ?? []) as FileRow[]) {
    const list = filesByEntry.get(row.entry_id) ?? [];
    list.push(toHistoryFile(row));
    filesByEntry.set(row.entry_id, list);
  }

  return ((data ?? []) as HistoryRow[]).map((row) =>
    toHistoryEntry(row, filesByEntry.get(row.id) ?? []),
  );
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

  // Remember the stored files so their objects can be removed once the
  // entry (and, by cascade, its file rows) is gone.
  const { data: storedFiles } = await supabase
    .from("patient_history_files")
    .select("storage_path")
    .eq("clinic_id", staff.clinic_id)
    .eq("entry_id", entryId);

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

  await removeStoredObjects(
    supabase,
    ((storedFiles ?? []) as { storage_path: string }[]).map((f) => f.storage_path),
  );

  revalidatePath(`/patients/${(data as { patient_id: string }).patient_id}`);

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Patient history files
// ---------------------------------------------------------------------------

const SIGNED_URL_SECONDS = 60;

async function removeStoredObjects(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  paths: string[],
) {
  if (paths.length === 0) return;

  const { error } = await supabase.storage
    .from(PATIENT_FILES_BUCKET)
    .remove(paths);

  if (error) {
    // The metadata is already gone; an orphaned object is not reachable.
    console.error("Failed to remove stored patient files:", error);
  }
}

/** Uploads one file (`formData` field `file`) and attaches it to a history entry. */
export async function uploadPatientHistoryFile(
  entryId: string,
  formData: FormData,
): Promise<HistoryFileResult> {
  const { staff } = await requirePermission("patient.update", UNAUTHORIZED);

  if (!isUuid(entryId)) return { ok: false, message: "History entry not found." };

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, message: "Please choose a file to attach." };
  }

  const invalid = validateAttachment(file);
  if (invalid) return { ok: false, message: invalid };

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (sniffFileType(bytes) !== file.type) {
    return {
      ok: false,
      message: `${file.name} does not look like a valid ${file.type.split("/")[1].toUpperCase()} file.`,
    };
  }

  const supabase = createSupabaseAdmin({ actorId: staff.id });

  const { data: entry, error: entryError } = await supabase
    .from("patient_history_entries")
    .select("id, patient_id")
    .eq("id", entryId)
    .eq("clinic_id", staff.clinic_id)
    .maybeSingle();

  if (entryError) {
    console.error("Failed to validate history entry:", entryError);
    return { ok: false, message: "Unable to attach the file." };
  }

  if (!entry) return { ok: false, message: "History entry not found." };

  const patientId = (entry as { patient_id: string }).patient_id;

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id")
    .eq("id", patientId)
    .eq("clinic_id", staff.clinic_id)
    .is("archived_at", null)
    .maybeSingle();

  if (patientError) {
    console.error("Failed to validate patient:", patientError);
    return { ok: false, message: "Unable to attach the file." };
  }

  if (!patient) return { ok: false, message: "Patient not found or archived." };

  const { data: existing, error: countError } = await supabase
    .from("patient_history_files")
    .select("id")
    .eq("clinic_id", staff.clinic_id)
    .eq("entry_id", entryId);

  if (countError) {
    console.error("Failed to count history files:", countError);
    return { ok: false, message: "Unable to attach the file." };
  }

  if ((existing ?? []).length >= MAX_FILES_PER_ENTRY) {
    return {
      ok: false,
      message: `An entry can have at most ${MAX_FILES_PER_ENTRY} files.`,
    };
  }

  const storagePath = `${staff.clinic_id}/${patientId}/${entryId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;

  const { error: uploadError } = await supabase.storage
    .from(PATIENT_FILES_BUCKET)
    .upload(storagePath, bytes, { contentType: file.type, upsert: false });

  if (uploadError) {
    console.error("Failed to upload patient file:", uploadError);
    return { ok: false, message: "Unable to upload the file. Please try again." };
  }

  const { data, error } = await supabase
    .from("patient_history_files")
    .insert({
      clinic_id: staff.clinic_id,
      patient_id: patientId,
      entry_id: entryId,
      storage_path: storagePath,
      file_name: file.name.trim(),
      mime_type: file.type,
      size_bytes: file.size,
      created_by: staff.id,
    })
    .select(FILE_COLUMNS)
    .single();

  if (error || !data) {
    console.error("Failed to save patient file metadata:", error);
    await removeStoredObjects(supabase, [storagePath]);
    return { ok: false, message: "Unable to attach the file. Please try again." };
  }

  revalidatePath(`/patients/${patientId}`);

  return { ok: true, file: toHistoryFile(data as FileRow) };
}

/** Returns a short-lived signed URL for viewing an attached file. */
export async function getPatientHistoryFileUrl(
  fileId: string,
): Promise<FileUrlResult> {
  const { staff } = await requirePermission("patient.view", UNAUTHORIZED);

  if (!isUuid(fileId)) return { ok: false, message: "File not found." };

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patient_history_files")
    .select("storage_path")
    .eq("id", fileId)
    .eq("clinic_id", staff.clinic_id)
    .maybeSingle();

  if (error) {
    console.error("Failed to load patient file:", error);
    return { ok: false, message: "Unable to open the file." };
  }

  if (!data) return { ok: false, message: "File not found." };

  const { data: signed, error: signError } = await supabase.storage
    .from(PATIENT_FILES_BUCKET)
    .createSignedUrl((data as { storage_path: string }).storage_path, SIGNED_URL_SECONDS);

  if (signError || !signed?.signedUrl) {
    console.error("Failed to sign patient file URL:", signError);
    return { ok: false, message: "Unable to open the file." };
  }

  return { ok: true, url: signed.signedUrl };
}

export async function deletePatientHistoryFile(
  fileId: string,
): Promise<SimpleResult> {
  const { staff } = await requirePermission("patient.update", UNAUTHORIZED);

  if (!isUuid(fileId)) return { ok: false, message: "File not found." };

  const supabase = createSupabaseAdmin({ actorId: staff.id });
  const { data, error } = await supabase
    .from("patient_history_files")
    .delete()
    .eq("id", fileId)
    .eq("clinic_id", staff.clinic_id)
    .select("storage_path, patient_id")
    .maybeSingle();

  if (error) {
    console.error("Failed to delete patient file:", error);
    return { ok: false, message: "Unable to remove the file." };
  }

  if (!data) return { ok: false, message: "File not found." };

  const row = data as { storage_path: string; patient_id: string };
  await removeStoredObjects(supabase, [row.storage_path]);

  revalidatePath(`/patients/${row.patient_id}`);

  return { ok: true };
}
