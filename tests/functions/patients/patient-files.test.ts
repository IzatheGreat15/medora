// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import {
  deletePatientHistoryEntry,
  deletePatientHistoryFile,
  getPatientHistory,
  getPatientHistoryFileUrl,
  uploadPatientHistoryFile,
} from "@/app/(dashboard)/patients/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { MAX_FILE_BYTES } from "@/lib/patients/files";
import { installInMemorySupabase } from "../../helpers/supabase-double";
import {
  CLINIC_A,
  CLINIC_B,
  ENTRY_A,
  ENTRY_B,
  PATIENT_A,
  PATIENT_A2,
  PATIENT_B,
  STAFF_ID,
  historyRow,
  makePermissionTables,
  makeStaffContext,
  patientRow,
} from "../../helpers/patients";

const FILE_A = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const FILE_B = "ffffffff-ffff-4fff-8fff-fffffffffff2";
const ENTRY_FULL = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9";

const PDF_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];

function fileRow(overrides: Record<string, unknown> = {}) {
  return {
    id: FILE_A,
    clinic_id: CLINIC_A,
    patient_id: PATIENT_A,
    entry_id: ENTRY_A,
    storage_path: `${CLINIC_A}/${PATIENT_A}/${ENTRY_A}/${FILE_A}-report.pdf`,
    file_name: "report.pdf",
    mime_type: "application/pdf",
    size_bytes: 2048,
    created_at: "2026-12-11T00:00:00Z",
    created_by: STAFF_ID,
    ...overrides,
  };
}

function tables() {
  return {
    patients: [
      patientRow(),
      patientRow({ id: PATIENT_A2, archived_at: "2026-12-20T00:00:00Z" }),
      patientRow({ id: PATIENT_B, clinic_id: CLINIC_B }),
    ],
    patient_history_entries: [
      historyRow({ id: ENTRY_A }),
      historyRow({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3", patient_id: PATIENT_A2 }),
      historyRow({ id: ENTRY_B, clinic_id: CLINIC_B, patient_id: PATIENT_B }),
      historyRow({ id: ENTRY_FULL }),
    ],
    patient_history_files: [
      fileRow(),
      fileRow({
        id: FILE_B,
        clinic_id: CLINIC_B,
        patient_id: PATIENT_B,
        entry_id: ENTRY_B,
        storage_path: `${CLINIC_B}/${PATIENT_B}/${ENTRY_B}/${FILE_B}-other.pdf`,
        file_name: "other.pdf",
      }),
      ...[1, 2, 3, 4, 5].map((n) =>
        fileRow({
          id: `ffffffff-ffff-4fff-8fff-aaaaaaaaaaa${n}`,
          entry_id: ENTRY_FULL,
          storage_path: `${CLINIC_A}/${PATIENT_A}/${ENTRY_FULL}/${n}.pdf`,
        }),
      ),
    ],
  };
}

function setup(
  initial: Record<string, Record<string, unknown>[]> = tables(),
  options: Parameters<typeof installInMemorySupabase>[1] = {},
) {
  const db = installInMemorySupabase(initial, options);
  const storage = {
    upload: vi.fn(async () => ({ data: {}, error: null })),
    remove: vi.fn(async () => ({ data: [], error: null })),
    createSignedUrl: vi.fn(async (path: string) => ({
      data: { signedUrl: `https://storage.test/signed/${path}` },
      error: null,
    })),
  };
  Object.assign(db.client, { storage: { from: vi.fn(() => storage) } });
  return { db, storage };
}

function upload(
  entryId: string,
  bytes: number[] | Uint8Array = PDF_BYTES,
  name = "report.pdf",
  type = "application/pdf",
) {
  const data = new FormData();
  data.set("file", new File([new Uint8Array(bytes)], name, { type }));
  return uploadPatientHistoryFile(entryId, data);
}

const NO_PERMISSION = (key: string) =>
  `You do not have permission ("${key}") to perform this action.`;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext("owner"));
});

describe("attach a file to a history entry", () => {
  it("S10.1.6:T7 [OK] stores the file in the clinic's folder and records its metadata", async () => {
    const { db, storage } = setup();

    const result = await upload(ENTRY_A);

    expect(result).toMatchObject({
      ok: true,
      file: { entryId: ENTRY_A, fileName: "report.pdf", mimeType: "application/pdf", sizeBytes: PDF_BYTES.length },
    });
    expect(storage.upload).toHaveBeenCalledTimes(1);
    const [path, , options] = storage.upload.mock.calls[0] as unknown as [string, unknown, { contentType: string; upsert: boolean }];
    expect(path.startsWith(`${CLINIC_A}/${PATIENT_A}/${ENTRY_A}/`)).toBe(true);
    expect(path.endsWith("-report.pdf")).toBe(true);
    expect(options).toEqual({ contentType: "application/pdf", upsert: false });
    const inserted = db.tables.patient_history_files.at(-1);
    expect(inserted).toMatchObject({
      clinic_id: CLINIC_A,
      patient_id: PATIENT_A,
      entry_id: ENTRY_A,
      storage_path: path,
      file_name: "report.pdf",
      size_bytes: PDF_BYTES.length,
      created_by: STAFF_ID,
    });
  });

  it("S10.1.6:T8 [NG] cannot attach to another clinic's entry (NG-Tenant)", async () => {
    const { db, storage } = setup();
    const before = db.tables.patient_history_files.length;

    await expect(upload(ENTRY_B)).resolves.toEqual({ ok: false, message: "History entry not found." });
    expect(storage.upload).not.toHaveBeenCalled();
    expect(db.tables.patient_history_files).toHaveLength(before);
  });

  it("S10.1.6:T9 [NG] denies a clinic member without patient.update (NG-Auth)", async () => {
    const { storage } = setup({ ...tables(), ...makePermissionTables(["patient.view"]) });
    vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext("staff"));

    await expect(upload(ENTRY_A)).rejects.toThrow(NO_PERMISSION("patient.update"));
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("S10.1.6:T10 [NG] rejects a file whose content does not match its declared type", async () => {
    const { storage } = setup();

    const result = await upload(ENTRY_A, [0x4d, 0x5a, 0x90, 0x00], "scan.pdf", "application/pdf");

    expect(result).toEqual({ ok: false, message: "scan.pdf does not look like a valid PDF file." });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("S10.1.6:T11 [NG] rejects an unsupported file type", async () => {
    const { storage } = setup();

    const result = await upload(ENTRY_A, [0x4d, 0x5a], "run.exe", "application/x-msdownload");

    expect(result).toEqual({ ok: false, message: "run.exe must be a PDF, PNG, JPG or WEBP file." });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("S10.1.6:T12 [NG] rejects a file over the size limit", async () => {
    const { storage } = setup();
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(PDF_BYTES);

    const result = await upload(ENTRY_A, big, "big.pdf");

    expect(result).toEqual({ ok: false, message: "big.pdf is larger than 4 MB." });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("S10.1.6:T13 [NG] rejects a sixth file on an entry that already has five", async () => {
    const { storage } = setup();

    const result = await upload(ENTRY_FULL);

    expect(result).toEqual({ ok: false, message: "An entry can have at most 5 files." });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("S10.1.6:T14 [NG] cannot attach a file to an entry of an archived patient", async () => {
    const { storage } = setup();

    const result = await upload("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3");

    expect(result).toEqual({ ok: false, message: "Patient not found or archived." });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("S10.1.6:T15 [NG] removes the uploaded object when saving its metadata fails", async () => {
    const { db, storage } = setup(tables(), {
      errors: { "patient_history_files:insert": "insert failed" },
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const before = db.tables.patient_history_files.length;

    const result = await upload(ENTRY_A);

    expect(result).toEqual({ ok: false, message: "Unable to attach the file. Please try again." });
    expect(storage.remove).toHaveBeenCalledTimes(1);
    expect(db.tables.patient_history_files).toHaveLength(before);
  });
});

describe("open an attached file", () => {
  it("S10.1.6:T16 [OK] returns a 60 second signed URL for a file of the caller clinic", async () => {
    const { storage } = setup();

    const result = await getPatientHistoryFileUrl(FILE_A);

    expect(result).toEqual({
      ok: true,
      url: `https://storage.test/signed/${CLINIC_A}/${PATIENT_A}/${ENTRY_A}/${FILE_A}-report.pdf`,
    });
    expect(storage.createSignedUrl).toHaveBeenCalledWith(expect.stringContaining(FILE_A), 60);
  });

  it("S10.1.6:T17 [NG] does not sign another clinic's file (NG-Tenant)", async () => {
    const { storage } = setup();

    await expect(getPatientHistoryFileUrl(FILE_B)).resolves.toEqual({ ok: false, message: "File not found." });
    expect(storage.createSignedUrl).not.toHaveBeenCalled();
  });

  it("S10.1.6:T18 [NG] denies a clinic member without patient.view (NG-Auth)", async () => {
    const { storage } = setup({ ...tables(), ...makePermissionTables(["booking.view"]) });
    vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext("staff"));

    await expect(getPatientHistoryFileUrl(FILE_A)).rejects.toThrow(NO_PERMISSION("patient.view"));
    expect(storage.createSignedUrl).not.toHaveBeenCalled();
  });
});

describe("remove files", () => {
  it("S10.1.6:T19 [OK] removes the file's metadata and stored object", async () => {
    const { db, storage } = setup();

    await expect(deletePatientHistoryFile(FILE_A)).resolves.toEqual({ ok: true });

    expect(db.tables.patient_history_files.map((f) => f.id)).not.toContain(FILE_A);
    expect(storage.remove).toHaveBeenCalledWith([
      `${CLINIC_A}/${PATIENT_A}/${ENTRY_A}/${FILE_A}-report.pdf`,
    ]);
  });

  it("S10.1.6:T20 [NG] cannot remove another clinic's file (NG-Tenant)", async () => {
    const { db, storage } = setup();
    const before = db.tables.patient_history_files.length;

    await expect(deletePatientHistoryFile(FILE_B)).resolves.toEqual({ ok: false, message: "File not found." });
    expect(db.tables.patient_history_files).toHaveLength(before);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it("S10.1.6:T21 [OK] deleting a history entry also removes its stored files", async () => {
    const { storage } = setup();

    await expect(deletePatientHistoryEntry(ENTRY_A)).resolves.toEqual({ ok: true });

    expect(storage.remove).toHaveBeenCalledWith([
      `${CLINIC_A}/${PATIENT_A}/${ENTRY_A}/${FILE_A}-report.pdf`,
    ]);
  });
});

describe("list files with the history", () => {
  it("S10.1.6:T22 [OK] returns each entry with only its own clinic's files", async () => {
    setup();

    const entries = await getPatientHistory(PATIENT_A);

    const entry = entries.find((e) => e.id === ENTRY_A);
    expect(entry?.files).toEqual([
      {
        id: FILE_A,
        entryId: ENTRY_A,
        fileName: "report.pdf",
        mimeType: "application/pdf",
        sizeBytes: 2048,
        createdAt: "2026-12-11T00:00:00Z",
      },
    ]);
    expect(entries.find((e) => e.id === ENTRY_FULL)?.files).toHaveLength(5);
    expect(entries.flatMap((e) => e.files).map((f) => f.fileName)).not.toContain("other.pdf");
  });
});
