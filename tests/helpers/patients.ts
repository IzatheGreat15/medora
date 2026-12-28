import type { User } from "@supabase/supabase-js";

export const CLINIC_A = "11111111-1111-4111-8111-111111111111";
export const CLINIC_B = "22222222-2222-4222-8222-222222222222";
export const STAFF_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const ROLE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const PATIENT_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
export const PATIENT_A2 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
export const PATIENT_B = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
export const ENTRY_A = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
export const ENTRY_B = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";

export function makeUser(id: string): User {
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00Z",
  };
}

/** Clinic owners implicitly hold every permission; "staff" holds only granted ones. */
export function makeStaffContext(
  clinicRole: "owner" | "staff" = "owner",
  clinicId: string = CLINIC_A,
) {
  return {
    user: makeUser(STAFF_ID),
    staff: {
      id: STAFF_ID,
      first_name: "Staff",
      last_name: "User",
      role: "clinic_user" as const,
      clinic_role: clinicRole,
      clinic_id: clinicId,
      clinic_name: "Test Clinic",
    },
  };
}

export function makePlatformAdminContext() {
  return {
    user: makeUser("admin-1"),
    staff: {
      id: "admin-1",
      first_name: "Platform",
      last_name: "Admin",
      role: "platform_admin" as const,
      clinic_role: null,
      clinic_id: null,
      clinic_name: "",
    },
  };
}

export function makePermissionTables(permissions: string[]) {
  return {
    roles: [{ id: ROLE_ID, clinic_id: CLINIC_A, name: "Patient Role" }],
    role_permissions: permissions.map((permission_key) => ({
      role_id: ROLE_ID,
      permission_key,
    })),
    staff_roles: [{ staff_id: STAFF_ID, role_id: ROLE_ID }],
  };
}

export function patientRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PATIENT_A,
    clinic_id: CLINIC_A,
    first_name: "Maria",
    middle_name: "Santos",
    last_name: "Cruz",
    birthday: "1990-05-20",
    sex: "Female",
    mobile: "09171234567",
    email: "maria@example.test",
    address: "1 Test Street",
    archived_at: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    created_by: STAFF_ID,
    updated_by: STAFF_ID,
    ...overrides,
  };
}

export function historyRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ENTRY_A,
    clinic_id: CLINIC_A,
    patient_id: PATIENT_A,
    entry_date: "2026-12-10",
    details: "First visit.",
    created_at: "2026-12-10T00:00:00Z",
    updated_at: "2026-12-10T00:00:00Z",
    created_by: STAFF_ID,
    updated_by: STAFF_ID,
    ...overrides,
  };
}

export const validPatientInput = {
  firstName: "  Maria ",
  middleName: " Santos ",
  lastName: "Cruz",
  birthday: "1990-05-20",
  sex: "Female",
  mobile: "0917 123 4567",
  email: "Maria@Example.test",
  address: " 1 Test Street ",
};

function uuid(n: number) {
  return `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

// 2026-12-10 is a Thursday (day_of_week 4); 2026-12-11 is a Friday (5).
export const HISTORY_DATE = "2026-12-10";
export const DOCTOR_REYES = uuid(1); // works Thu; offers Cleaning + Filling
export const DOCTOR_LIM = uuid(2); // works Thu; offers Filling
export const DOCTOR_INACTIVE = uuid(3); // works Thu; inactive
export const DOCTOR_FRIDAY = uuid(4); // works Fri only
export const DOCTOR_OTHER_CLINIC = uuid(5);
export const SERVICE_CLEANING = uuid(11);
export const SERVICE_FILLING = uuid(12);
export const SERVICE_EXTRACTION = uuid(13); // offered by nobody
export const SERVICE_OTHER_CLINIC = uuid(14);

/** Doctors, assignments, working hours and services for the history options. */
export function doctorServiceTables() {
  const assignment = (n: number) => uuid(100 + n);

  return {
    doctors: [
      { id: DOCTOR_REYES, clinic_id: CLINIC_A, name: "Dr. Reyes", status: "Active" },
      { id: DOCTOR_LIM, clinic_id: CLINIC_A, name: "Dr. Lim", status: "Active" },
      { id: DOCTOR_INACTIVE, clinic_id: CLINIC_A, name: "Dr. Inactive", status: "Inactive" },
      { id: DOCTOR_FRIDAY, clinic_id: CLINIC_A, name: "Dr. Friday", status: "Active" },
      { id: DOCTOR_OTHER_CLINIC, clinic_id: CLINIC_B, name: "Dr. Other", status: "Active" },
    ],
    services: [
      { id: SERVICE_CLEANING, clinic_id: CLINIC_A, name: "Cleaning", status: "Active" },
      { id: SERVICE_FILLING, clinic_id: CLINIC_A, name: "Filling", status: "Active" },
      { id: SERVICE_EXTRACTION, clinic_id: CLINIC_A, name: "Extraction", status: "Active" },
      { id: SERVICE_OTHER_CLINIC, clinic_id: CLINIC_B, name: "Other service", status: "Active" },
    ],
    doctor_branches: [
      { id: assignment(1), clinic_id: CLINIC_A, doctor_id: DOCTOR_REYES },
      { id: assignment(2), clinic_id: CLINIC_A, doctor_id: DOCTOR_LIM },
      { id: assignment(3), clinic_id: CLINIC_A, doctor_id: DOCTOR_INACTIVE },
      { id: assignment(4), clinic_id: CLINIC_A, doctor_id: DOCTOR_FRIDAY },
      { id: assignment(5), clinic_id: CLINIC_B, doctor_id: DOCTOR_OTHER_CLINIC },
    ],
    doctor_working_hours: [
      { doctor_branch_id: assignment(1), day_of_week: 4 },
      { doctor_branch_id: assignment(2), day_of_week: 4 },
      { doctor_branch_id: assignment(3), day_of_week: 4 },
      { doctor_branch_id: assignment(4), day_of_week: 5 },
      { doctor_branch_id: assignment(5), day_of_week: 4 },
    ],
    doctor_branch_services: [
      { doctor_branch_id: assignment(1), service_id: SERVICE_CLEANING },
      { doctor_branch_id: assignment(1), service_id: SERVICE_FILLING },
      { doctor_branch_id: assignment(2), service_id: SERVICE_FILLING },
      { doctor_branch_id: assignment(3), service_id: SERVICE_CLEANING },
      { doctor_branch_id: assignment(4), service_id: SERVICE_CLEANING },
      { doctor_branch_id: assignment(5), service_id: SERVICE_OTHER_CLINIC },
    ],
  };
}

export function serviceLineRow(overrides: Record<string, unknown> = {}) {
  return {
    id: uuid(200),
    clinic_id: CLINIC_A,
    patient_id: PATIENT_A,
    entry_id: ENTRY_A,
    doctor_id: DOCTOR_REYES,
    service_id: SERVICE_CLEANING,
    doctor_name: "Dr. Reyes",
    service_name: "Cleaning",
    created_at: "2026-12-10T00:00:00Z",
    created_by: STAFF_ID,
    ...overrides,
  };
}

export const validHistoryInput = {
  entryDate: HISTORY_DATE,
  services: [{ doctorId: DOCTOR_REYES, serviceId: SERVICE_CLEANING }],
  details: " Routine cleaning. ",
};
