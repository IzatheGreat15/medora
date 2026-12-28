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
    title: "Initial consultation",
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

export const validHistoryInput = {
  entryDate: "2026-12-10",
  title: "  Cleaning  ",
  details: " Routine cleaning. ",
};
