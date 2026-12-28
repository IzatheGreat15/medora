// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { revalidatePath } from "next/cache";

import {
  addPatientHistoryEntry,
  archivePatient,
  createPatient,
  deletePatientHistoryEntry,
  getPatient,
  getPatientHistory,
  getPatientHistoryOptions,
  getPatients,
  restorePatient,
  updatePatient,
  updatePatientHistoryEntry,
} from "@/app/(dashboard)/patients/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { installInMemorySupabase } from "../../helpers/supabase-double";
import {
  CLINIC_A,
  CLINIC_B,
  ENTRY_A,
  DOCTOR_FRIDAY,
  DOCTOR_LIM,
  DOCTOR_OTHER_CLINIC,
  DOCTOR_REYES,
  ENTRY_B,
  HISTORY_DATE,
  PATIENT_A,
  PATIENT_A2,
  PATIENT_B,
  SERVICE_CLEANING,
  SERVICE_FILLING,
  SERVICE_OTHER_CLINIC,
  STAFF_ID,
  doctorServiceTables,
  historyRow,
  makePermissionTables,
  makePlatformAdminContext,
  makeStaffContext,
  patientRow,
  serviceLineRow,
  validHistoryInput,
  validPatientInput,
} from "../../helpers/patients";

const NO_PERMISSION = (key: string) =>
  `You do not have permission ("${key}") to perform this action.`;

/** A clinic "staff" member who holds none of the patient permissions. */
function restrictedStaff() {
  vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext("staff"));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext("owner"));
});

describe("create a patient", () => {
  it("S10.1.1:T7 [OK] inserts a normalized patient for the caller's clinic with audit attribution", async () => {
    const db = installInMemorySupabase({ patients: [] });

    const result = await createPatient(validPatientInput);

    expect(result.ok).toBe(true);
    expect(db.tables.patients).toHaveLength(1);
    expect(db.tables.patients[0]).toMatchObject({
      clinic_id: CLINIC_A,
      first_name: "Maria",
      middle_name: "Santos",
      last_name: "Cruz",
      birthday: "1990-05-20",
      sex: "Female",
      email: "maria@example.test",
      created_by: STAFF_ID,
      updated_by: STAFF_ID,
    });
    expect(db.tables.patients[0].archived_at).toBeUndefined();
    expect(revalidatePath).toHaveBeenCalledWith("/patients");
  });

  it("S10.1.1:T8 [NG] returns field errors and inserts nothing for invalid input", async () => {
    const db = installInMemorySupabase({ patients: [] });

    const result = await createPatient({ ...validPatientInput, firstName: "", sex: "" });

    expect(result).toMatchObject({
      ok: false,
      errors: {
        firstName: "Please enter the first name.",
        sex: "Please select the sex.",
      },
    });
    expect(db.tables.patients).toHaveLength(0);
  });

  it("S10.1.1:T9 [NG] denies a clinic member without patient.create (NG-Auth) and inserts nothing", async () => {
    const db = installInMemorySupabase({
      patients: [],
      ...makePermissionTables(["patient.view"]),
    });
    restrictedStaff();

    await expect(createPatient(validPatientInput)).rejects.toThrow(
      NO_PERMISSION("patient.create"),
    );
    expect(db.tables.patients).toHaveLength(0);
  });
});

describe("list and view patients", () => {
  const listTables = () => ({
    patients: [
      patientRow({ id: PATIENT_A, last_name: "Cruz", first_name: "Maria" }),
      patientRow({ id: PATIENT_A2, last_name: "Abad", first_name: "Ben" }),
      patientRow({ id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc3", last_name: "Zamora", archived_at: "2026-12-20T00:00:00Z" }),
      patientRow({ id: PATIENT_B, clinic_id: CLINIC_B, last_name: "Other" }),
    ],
  });

  it("S10.1.2:T1 [OK] lists only the caller clinic's active patients ordered by name", async () => {
    const db = installInMemorySupabase(listTables());

    const patients = await getPatients();

    expect(patients.map((p) => p.id)).toEqual([PATIENT_A2, PATIENT_A]);
    expect(patients[0]).toMatchObject({ firstName: "Ben", lastName: "Abad" });
    expect(db.calls[0].filters).toEqual(
      expect.arrayContaining([
        ["eq", "clinic_id", CLINIC_A],
        ["is", "archived_at", null],
      ]),
    );
  });

  it("S10.1.2:T2 [OK] lists only archived patients of the caller clinic when asked", async () => {
    installInMemorySupabase(listTables());

    const patients = await getPatients({ status: "archived" });

    expect(patients.map((p) => p.lastName)).toEqual(["Zamora"]);
    expect(patients[0].archivedAt).not.toBeNull();
  });

  it("S10.1.2:T3 [NG] denies listing without patient.view (NG-Auth)", async () => {
    const db = installInMemorySupabase({
      ...listTables(),
      ...makePermissionTables(["booking.view"]),
    });
    restrictedStaff();

    await expect(getPatients()).rejects.toThrow(NO_PERMISSION("patient.view"));
    expect(db.calls.some((call) => call.table === "patients")).toBe(false);
  });

  it("S10.1.2:T4 [OK] returns one patient of the caller clinic with its details", async () => {
    installInMemorySupabase(listTables());

    const patient = await getPatient(PATIENT_A);

    expect(patient).toMatchObject({
      id: PATIENT_A,
      firstName: "Maria",
      middleName: "Santos",
      lastName: "Cruz",
      birthday: "1990-05-20",
      sex: "Female",
      mobile: "09171234567",
      email: "maria@example.test",
      address: "1 Test Street",
      archivedAt: null,
    });
  });

  it("S10.1.2:T5 [NG] returns null for another clinic's patient (NG-Tenant)", async () => {
    installInMemorySupabase(listTables());

    await expect(getPatient(PATIENT_B)).resolves.toBeNull();
  });

  it("S10.1.2:T6 [NG] returns null for a malformed id without querying", async () => {
    const db = installInMemorySupabase(listTables());

    await expect(getPatient("not-a-uuid")).resolves.toBeNull();
    expect(db.calls.some((call) => call.table === "patients")).toBe(false);
  });
});

describe("edit a patient", () => {
  const tables = () => ({
    patients: [
      patientRow(),
      patientRow({ id: PATIENT_B, clinic_id: CLINIC_B, first_name: "Other" }),
      patientRow({ id: PATIENT_A2, archived_at: "2026-12-20T00:00:00Z" }),
    ],
  });

  it("S10.1.3:T1 [OK] updates the patient scoped by id and clinic and records the editor", async () => {
    const db = installInMemorySupabase(tables());

    const result = await updatePatient(PATIENT_A, {
      ...validPatientInput,
      firstName: "Mariana",
    });

    expect(result).toMatchObject({ ok: true, patient: { id: PATIENT_A, firstName: "Mariana" } });
    expect(db.tables.patients[0]).toMatchObject({ first_name: "Mariana", updated_by: STAFF_ID });
    expect(db.calls[0].filters).toEqual(
      expect.arrayContaining([
        ["eq", "id", PATIENT_A],
        ["eq", "clinic_id", CLINIC_A],
      ]),
    );
    expect(revalidatePath).toHaveBeenCalledWith(`/patients/${PATIENT_A}`);
  });

  it("S10.1.3:T2 [NG] cannot edit another clinic's patient (NG-Tenant) and leaves it unchanged", async () => {
    const db = installInMemorySupabase(tables());

    const result = await updatePatient(PATIENT_B, validPatientInput);

    expect(result).toEqual({ ok: false, message: "Patient not found or already archived." });
    expect(db.tables.patients[1].first_name).toBe("Other");
  });

  it("S10.1.3:T3 [NG] denies a clinic member without patient.update (NG-Auth) and changes nothing", async () => {
    const db = installInMemorySupabase({
      ...tables(),
      ...makePermissionTables(["patient.view"]),
    });
    restrictedStaff();

    await expect(updatePatient(PATIENT_A, validPatientInput)).rejects.toThrow(
      NO_PERMISSION("patient.update"),
    );
    expect(db.tables.patients[0].first_name).toBe("Maria");
  });

  it("S10.1.3:T4 [NG] returns field errors and changes nothing for invalid input", async () => {
    const db = installInMemorySupabase(tables());

    const result = await updatePatient(PATIENT_A, { ...validPatientInput, email: "bad" });

    expect(result).toMatchObject({ ok: false, errors: { email: "Please enter a valid email address." } });
    expect(db.tables.patients[0].email).toBe("maria@example.test");
  });

  it("S10.1.3:T5 [NG] refuses to edit an archived patient", async () => {
    const db = installInMemorySupabase(tables());

    const result = await updatePatient(PATIENT_A2, { ...validPatientInput, firstName: "Changed" });

    expect(result).toEqual({ ok: false, message: "Patient not found or already archived." });
    expect(db.tables.patients[2].first_name).toBe("Maria");
  });
});

describe("archive and restore a patient", () => {
  const tables = () => ({
    patients: [
      patientRow(),
      patientRow({ id: PATIENT_A2, archived_at: "2026-12-20T00:00:00Z" }),
      patientRow({ id: PATIENT_B, clinic_id: CLINIC_B }),
    ],
  });

  it("S10.1.4:T1 [OK] archives an active patient of the caller clinic instead of deleting it", async () => {
    const db = installInMemorySupabase(tables());

    await expect(archivePatient(PATIENT_A)).resolves.toEqual({ ok: true });

    expect(db.tables.patients).toHaveLength(3);
    expect(db.tables.patients[0].archived_at).toEqual(expect.any(String));
    expect(db.tables.patients[0].updated_by).toBe(STAFF_ID);
  });

  it("S10.1.4:T2 [OK] restores an archived patient of the caller clinic", async () => {
    const db = installInMemorySupabase(tables());

    await expect(restorePatient(PATIENT_A2)).resolves.toEqual({ ok: true });

    expect(db.tables.patients[1].archived_at).toBeNull();
  });

  it("S10.1.4:T3 [NG] cannot archive or restore another clinic's patient (NG-Tenant)", async () => {
    const db = installInMemorySupabase(tables());

    await expect(archivePatient(PATIENT_B)).resolves.toMatchObject({ ok: false });
    expect(db.tables.patients[2].archived_at).toBeNull();
  });

  it("S10.1.4:T4 [NG] denies a clinic member without patient.delete (NG-Auth) and archives nothing", async () => {
    const db = installInMemorySupabase({
      ...tables(),
      ...makePermissionTables(["patient.view", "patient.update"]),
    });
    restrictedStaff();

    await expect(archivePatient(PATIENT_A)).rejects.toThrow(NO_PERMISSION("patient.delete"));
    expect(db.tables.patients[0].archived_at).toBeNull();
  });

  it("S10.1.4:T5 [NG] reports an already archived patient without changing it", async () => {
    const db = installInMemorySupabase(tables());
    const before = db.tables.patients[1].archived_at;

    await expect(archivePatient(PATIENT_A2)).resolves.toEqual({
      ok: false,
      message: "Patient not found or already archived.",
    });
    expect(db.tables.patients[1].archived_at).toBe(before);
  });
});

describe("patient history", () => {
  const tables = () => ({
    patients: [
      patientRow(),
      patientRow({ id: PATIENT_A2, archived_at: "2026-12-20T00:00:00Z" }),
      patientRow({ id: PATIENT_B, clinic_id: CLINIC_B }),
    ],
    patient_history_entries: [
      historyRow({ id: ENTRY_A, entry_date: "2026-12-01", details: "Older", created_at: "2026-12-01T00:00:00Z" }),
      historyRow({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3", entry_date: "2026-12-15", details: "Newer", created_at: "2026-12-15T00:00:00Z" }),
      historyRow({ id: ENTRY_B, clinic_id: CLINIC_B, patient_id: PATIENT_B, details: "Other clinic" }),
    ],
    patient_history_services: [
      serviceLineRow({ id: "10000000-0000-4000-8000-000000000201", entry_id: ENTRY_A }),
      serviceLineRow({
        id: "10000000-0000-4000-8000-000000000202",
        clinic_id: CLINIC_B,
        patient_id: PATIENT_B,
        entry_id: ENTRY_B,
        doctor_name: "Dr. Other",
        service_name: "Other service",
      }),
    ],
    ...doctorServiceTables(),
  });

  const twoLines = {
    ...validHistoryInput,
    services: [
      { doctorId: DOCTOR_REYES, serviceId: SERVICE_CLEANING },
      { doctorId: DOCTOR_LIM, serviceId: SERVICE_FILLING },
    ],
  };

  it("S10.1.5:T3 [OK] lists a patient's history newest first with its doctor and service lines, for the caller clinic only", async () => {
    installInMemorySupabase(tables());

    const entries = await getPatientHistory(PATIENT_A);

    expect(entries.map((entry) => entry.details)).toEqual(["Newer", "Older"]);
    expect(entries[1].services).toEqual([
      {
        id: "10000000-0000-4000-8000-000000000201",
        doctorId: DOCTOR_REYES,
        serviceId: SERVICE_CLEANING,
        doctorName: "Dr. Reyes",
        serviceName: "Cleaning",
      },
    ]);
    expect(entries.flatMap((entry) => entry.services).map((line) => line.doctorName)).not.toContain("Dr. Other");
  });

  it("S10.1.5:T4 [OK] adds an entry with two doctor and service lines, copying their names", async () => {
    const db = installInMemorySupabase(tables());

    const result = await addPatientHistoryEntry(PATIENT_A, twoLines);

    expect(result).toMatchObject({
      ok: true,
      entry: {
        details: "Routine cleaning.",
        services: [
          { doctorName: "Dr. Reyes", serviceName: "Cleaning" },
          { doctorName: "Dr. Lim", serviceName: "Filling" },
        ],
      },
    });
    expect(db.tables.patient_history_entries).toHaveLength(4);
    expect(db.tables.patient_history_entries[3]).toMatchObject({
      clinic_id: CLINIC_A,
      patient_id: PATIENT_A,
      entry_date: HISTORY_DATE,
      created_by: STAFF_ID,
    });
    expect(db.tables.patient_history_entries[3]).not.toHaveProperty("title");
    const lines = db.tables.patient_history_services.slice(2);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({
      clinic_id: CLINIC_A,
      patient_id: PATIENT_A,
      entry_id: db.tables.patient_history_entries[3].id,
      doctor_id: DOCTOR_REYES,
      service_id: SERVICE_CLEANING,
      created_by: STAFF_ID,
    });
  });

  it("S10.1.5:T5 [NG] cannot add an entry to another clinic's patient (NG-Tenant)", async () => {
    const db = installInMemorySupabase(tables());

    const result = await addPatientHistoryEntry(PATIENT_B, validHistoryInput);

    expect(result).toEqual({ ok: false, message: "Patient not found or archived." });
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T6 [NG] denies a clinic member without patient.update (NG-Auth) and adds nothing", async () => {
    const db = installInMemorySupabase({
      ...tables(),
      ...makePermissionTables(["patient.view"]),
    });
    restrictedStaff();

    await expect(addPatientHistoryEntry(PATIENT_A, validHistoryInput)).rejects.toThrow(
      NO_PERMISSION("patient.update"),
    );
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T7 [NG] cannot add an entry to an archived patient", async () => {
    const db = installInMemorySupabase(tables());

    const result = await addPatientHistoryEntry(PATIENT_A2, validHistoryInput);

    expect(result).toEqual({ ok: false, message: "Patient not found or archived." });
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T8 [OK] edits an entry: changes its details, adds a new line and removes a dropped line", async () => {
    const db = installInMemorySupabase(tables());

    const result = await updatePatientHistoryEntry(ENTRY_A, {
      entryDate: "2026-12-01",
      details: "Revised",
      services: [{ doctorId: DOCTOR_REYES, serviceId: SERVICE_CLEANING }],
    });

    // 2026-12-01 is a Tuesday and nobody works then, but the stored line is kept.
    expect(result).toMatchObject({ ok: true, entry: { id: ENTRY_A, details: "Revised" } });
    expect(db.tables.patient_history_entries[0]).toMatchObject({ details: "Revised", updated_by: STAFF_ID });
    expect(db.tables.patient_history_services).toHaveLength(2);

    const swap = await updatePatientHistoryEntry(ENTRY_A, {
      entryDate: HISTORY_DATE,
      details: "Revised",
      services: [{ doctorId: DOCTOR_LIM, serviceId: SERVICE_FILLING }],
    });

    expect(swap.ok).toBe(true);
    const lines = db.tables.patient_history_services.filter((line) => line.entry_id === ENTRY_A);
    expect(lines.map((line) => line.doctor_name)).toEqual(["Dr. Lim"]);
  });

  it("S10.1.5:T9 [NG] cannot edit another clinic's entry (NG-Tenant) and leaves it unchanged", async () => {
    const db = installInMemorySupabase(tables());

    const result = await updatePatientHistoryEntry(ENTRY_B, validHistoryInput);

    expect(result).toEqual({ ok: false, message: "History entry not found." });
    expect(db.tables.patient_history_entries[2].details).toBe("Other clinic");
  });

  it("S10.1.5:T10 [OK] deletes an entry of the caller clinic", async () => {
    const db = installInMemorySupabase(tables());

    await expect(deletePatientHistoryEntry(ENTRY_A)).resolves.toEqual({ ok: true });

    expect(db.tables.patient_history_entries.map((entry) => entry.id)).not.toContain(ENTRY_A);
    expect(revalidatePath).toHaveBeenCalledWith(`/patients/${PATIENT_A}`);
  });

  it("S10.1.5:T11 [NG] cannot delete another clinic's entry (NG-Tenant)", async () => {
    const db = installInMemorySupabase(tables());

    await expect(deletePatientHistoryEntry(ENTRY_B)).resolves.toEqual({
      ok: false,
      message: "History entry not found.",
    });
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T16 [OK] offers only active doctors who work on that weekday, with the services they offer", async () => {
    installInMemorySupabase(tables());

    const result = await getPatientHistoryOptions(HISTORY_DATE);

    expect(result).toEqual({
      ok: true,
      doctors: [
        {
          doctorId: DOCTOR_LIM,
          doctorName: "Dr. Lim",
          services: [{ serviceId: SERVICE_FILLING, serviceName: "Filling" }],
        },
        {
          doctorId: DOCTOR_REYES,
          doctorName: "Dr. Reyes",
          services: [
            { serviceId: SERVICE_CLEANING, serviceName: "Cleaning" },
            { serviceId: SERVICE_FILLING, serviceName: "Filling" },
          ],
        },
      ],
    });
  });

  it("S10.1.5:T17 [NG] rejects a doctor who does not work on the entry's weekday and adds nothing", async () => {
    const db = installInMemorySupabase(tables());

    const result = await addPatientHistoryEntry(PATIENT_A, {
      ...validHistoryInput,
      services: [{ doctorId: DOCTOR_FRIDAY, serviceId: SERVICE_CLEANING }],
    });

    expect(result).toMatchObject({
      ok: false,
      errors: { services: "A selected doctor is not available for that service on the selected date." },
    });
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T18 [NG] rejects a service the doctor does not offer and adds nothing", async () => {
    const db = installInMemorySupabase(tables());

    const result = await addPatientHistoryEntry(PATIENT_A, {
      ...validHistoryInput,
      services: [{ doctorId: DOCTOR_LIM, serviceId: SERVICE_CLEANING }],
    });

    expect(result).toMatchObject({ ok: false, errors: { services: expect.any(String) } });
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T19 [NG] rejects another clinic's doctor and service (NG-Tenant) and adds nothing", async () => {
    const db = installInMemorySupabase(tables());

    const result = await addPatientHistoryEntry(PATIENT_A, {
      ...validHistoryInput,
      services: [{ doctorId: DOCTOR_OTHER_CLINIC, serviceId: SERVICE_OTHER_CLINIC }],
    });

    expect(result).toMatchObject({ ok: false, errors: { services: expect.any(String) } });
    expect(db.tables.patient_history_entries).toHaveLength(3);
  });

  it("S10.1.5:T20 [OK] keeps an entry's stored line when it is edited on the same date although the schedule has changed", async () => {
    const db = installInMemorySupabase({
      ...tables(),
      patient_history_entries: [historyRow({ id: ENTRY_A, entry_date: "2026-12-11" })],
      patient_history_services: [
        serviceLineRow({ entry_id: ENTRY_A, doctor_id: DOCTOR_LIM, service_id: SERVICE_CLEANING, doctor_name: "Dr. Lim", service_name: "Cleaning" }),
      ],
    });

    const result = await updatePatientHistoryEntry(ENTRY_A, {
      entryDate: "2026-12-11",
      details: "Only the details changed",
      services: [{ doctorId: DOCTOR_LIM, serviceId: SERVICE_CLEANING }],
    });

    expect(result.ok).toBe(true);
    expect(db.tables.patient_history_services).toHaveLength(1);
    expect(db.tables.patient_history_services[0]).toMatchObject({ doctor_name: "Dr. Lim", service_name: "Cleaning" });
  });

  it("S10.1.5:T21 [NG] denies loading the options without patient.update (NG-Auth)", async () => {
    installInMemorySupabase({
      ...tables(),
      ...makePermissionTables(["patient.view"]),
    });
    restrictedStaff();

    await expect(getPatientHistoryOptions(HISTORY_DATE)).rejects.toThrow(
      NO_PERMISSION("patient.update"),
    );
  });

  it("S10.1.5:T22 [NG] rejects an invalid date when loading the options", async () => {
    const db = installInMemorySupabase(tables());

    await expect(getPatientHistoryOptions("2026-02-31")).resolves.toEqual({
      ok: false,
      message: "Please enter a valid date.",
    });
    expect(db.calls.some((call) => call.table === "doctor_branches")).toBe(false);
  });
});

it("S10.1.1:T12 [NG] denies a platform admin without a clinic override before touching the database", async () => {
  vi.mocked(getCurrentStaff).mockResolvedValue(makePlatformAdminContext());

  await expect(createPatient(validPatientInput)).rejects.toThrow();
  expect(createSupabaseAdmin).not.toHaveBeenCalled();
});
