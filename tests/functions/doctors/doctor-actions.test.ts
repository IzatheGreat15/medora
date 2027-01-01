// @vitest-environment node
import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import {
  createDoctor,
  deleteDoctor,
  getDoctorBranchOptions,
  getDoctorLimit,
  getDoctors,
  getDoctorSchedules,
  type CreateDoctorInput,
} from "@/app/(dashboard)/doctors/actions";
import {
  deleteDoctorUnavailableTime,
  getDoctorEditData,
  saveDoctorEdit,
  saveDoctorUnavailableTime,
  type SaveDoctorUnavailableTimeInput,
  type SaveInput,
} from "@/app/(dashboard)/doctors/[id]/edit/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { CurrentStaff } from "@/lib/auth/types";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { revalidatePath } from "next/cache";
import { callAction, nextRedirectError } from "@/tests/helpers/action-result";
import { DEFAULT_ACTION_ERROR_MESSAGE } from "@/lib/actions/result";

const CLINIC_A = "11111111-1111-4111-8111-111111111111";
const CLINIC_B = "22222222-2222-4222-8222-222222222222";
const STAFF_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_USER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ROLE_ALL = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ROLE_LIMITED = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const BRANCH_A1 = "10000000-0000-4000-8000-000000000001";
const BRANCH_A2 = "10000000-0000-4000-8000-000000000002";
const BRANCH_A_INACTIVE = "10000000-0000-4000-8000-000000000003";
const BRANCH_B1 = "20000000-0000-4000-8000-000000000001";

const DOC_A1 = "30000000-0000-4000-8000-000000000001";
const DOC_A2 = "30000000-0000-4000-8000-000000000002";
const DOC_B1 = "40000000-0000-4000-8000-000000000001";

const SERVICE_A1 = "50000000-0000-4000-8000-000000000001";
const SERVICE_A2 = "50000000-0000-4000-8000-000000000002";
const SERVICE_B1 = "60000000-0000-4000-8000-000000000001";

const ASSIGN_A1 = "70000000-0000-4000-8000-000000000001";
const ASSIGN_A2 = "70000000-0000-4000-8000-000000000002";
const ASSIGN_A3 = "70000000-0000-4000-8000-000000000003";
const ASSIGN_B1 = "80000000-0000-4000-8000-000000000001";

const UNAVAIL_A1 = "90000000-0000-4000-8000-000000000001";
const UNAVAIL_B1 = "90000000-0000-4000-8000-000000000002";

const PLAN_FINITE = "a0000000-0000-4000-8000-000000000001";
const PLAN_UNLIMITED = "a0000000-0000-4000-8000-000000000002";
const PLAN_NULL_LIMIT = "a0000000-0000-4000-8000-000000000003";

type ClinicUserStaff = Extract<CurrentStaff, { role: "clinic_user" }>;

function makeUser(id: string): User {
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00Z",
  };
}

function mockStaffContext(
  overrides: Partial<ClinicUserStaff> = {},
  userId: string = overrides.id ?? STAFF_A,
) {
  const staff: ClinicUserStaff = {
    id: STAFF_A,
    clinic_id: CLINIC_A,
    clinic_name: "Clinic A",
    first_name: "Elena",
    last_name: "Santos",
    role: "clinic_user",
    clinic_role: "staff",
    ...overrides,
  };
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: makeUser(userId),
    staff,
  });
}

function mockPlatformAdminContext(userId: string = ADMIN_USER) {
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: makeUser(userId),
    staff: {
      id: userId,
      clinic_id: null,
      clinic_name: "",
      first_name: "Platform",
      last_name: "Admin",
      role: "platform_admin",
      clinic_role: null,
    },
  });
}

function makePermissionTables(
  staffId: string,
  clinicId: string,
  permissions: string[],
  roleId: string = ROLE_ALL,
) {
  return {
    clinics: [{ id: clinicId, status: "active", subscription_plan_id: PLAN_UNLIMITED }],
    roles: [{ id: roleId, clinic_id: clinicId, name: "Custom Role" }],
    staff_roles: [{ staff_id: staffId, role_id: roleId }],
    role_permissions: permissions.map((permission_key) => ({
      role_id: roleId,
      permission_key,
    })),
  };
}

function makeValidSaveInput(overrides: Partial<SaveInput> = {}): SaveInput {
  return {
    doctor: {
      id: DOC_A1,
      name: "Dr. Maria Santos",
      specialty: "Cardiology",
      email: "maria@clinic.test",
      phone: "+63 917 100 0001",
      licenseNumber: "PRC-1234",
      status: "Active",
      bio: "Heart specialist",
      ...(overrides.doctor ?? {}),
    },
    schedules: overrides.schedules ?? [
      {
        branchId: BRANCH_A1,
        rules: [
          {
            id: "r1",
            selectedDays: ["monday"],
            startTime: "08:00",
            endTime: "12:00",
          },
        ],
      },
    ],
    assignments: overrides.assignments ?? [],
  };
}

describe("F2.2 Doctors Server Actions characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================================================
  // S2.2.1 Create a doctor
  // =========================================================================

  it("S2.2.1:T1 [OK] — createDoctor normalizes fields, deduplicates clinic branchIds, and records created_by/updated_by", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "Main Branch", status: "Active" },
      ],
      doctors: [],
      doctor_branches: [],
    });

    const input: CreateDoctorInput = {
      name: "  Dr. Maria Santos  ",
      specialty: "  General Practice  ",
      email: "  MARIA.SANTOS@CLINIC.COM ",
      phone: "  +63 917 123 4567  ",
      status: "Active",
      branchIds: [BRANCH_A1, BRANCH_A1],
    };

    const result = await callAction(createDoctor(input));
    expect(result).toEqual({ success: true });
    expect(db.tables.doctors).toHaveLength(1);
    expect(db.tables.doctors[0]).toMatchObject({
      clinic_id: CLINIC_A,
      name: "Dr. Maria Santos",
      specialty: "General Practice",
      email: "maria.santos@clinic.com",
      phone: "+63 917 123 4567",
      status: "Active",
      created_by: STAFF_A,
      updated_by: STAFF_A,
    });
    expect(db.tables.doctor_branches).toHaveLength(1);
    expect(db.tables.doctor_branches[0]).toMatchObject({
      clinic_id: CLINIC_A,
      doctor_id: db.tables.doctors[0].id,
      branch_id: BRANCH_A1,
    });
  });

  it("S2.2.1:T2 [OK] — createDoctor supports Inactive status and empty branchIds without querying branches", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
      branches: [],
      doctors: [],
      doctor_branches: [],
    });

    const result = await callAction(createDoctor({
      name: "Dr. Idle One",
      specialty: "Dermatology",
      email: "idle@clinic.test",
      phone: "09170002222",
      status: "Inactive",
      branchIds: [],
    }));

    expect(result).toEqual({ success: true });
    expect(db.tables.doctors[0]).toMatchObject({
      status: "Inactive",
      email: "idle@clinic.test",
    });
    expect(db.tables.doctor_branches).toHaveLength(0);
    expect(db.calls.filter((c) => c.table === "branches")).toHaveLength(0);
  });

  it.each([
    { label: "blank name", patch: { name: "   " } },
    { label: "blank specialty", patch: { specialty: "  " } },
    { label: "blank email", patch: { email: "\t " } },
    { label: "blank phone", patch: { phone: "  " } },
  ])("S2.2.1:T3 [NG] — createDoctor rejects $label without inserting records", async ({ patch }) => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" }],
      doctors: [],
    });

    await expect(
      callAction(createDoctor({
        name: "Dr. Valid",
        specialty: "Pediatrics",
        email: "doc@clinic.test",
        phone: "09170003333",
        status: "Active",
        branchIds: [BRANCH_A1],
        ...patch,
      })),
    ).rejects.toThrow("Please complete all required fields.");

    expect(db.tables.doctors).toHaveLength(0);
  });

  it("S2.2.1:T4 [NG] — NG-Auth: createDoctor denies unauthenticated, platform_admin, and callers lacking doctor.create", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase({ doctors: [] });
    await expect(
      callAction(createDoctor({
        name: "Dr. Unauth",
        specialty: "General",
        email: "u@clinic.test",
        phone: "09171111111",
        status: "Active",
        branchIds: [],
      })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.doctors).toHaveLength(0);

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase({ doctors: [] });
    await expect(
      callAction(createDoctor({
        name: "Dr. Admin",
        specialty: "General",
        email: "a@clinic.test",
        phone: "09171111111",
        status: "Active",
        branchIds: [],
      })),
    ).rejects.toThrow("You are not authorized to perform this action.");
    expect(adminDb.tables.doctors).toHaveLength(0);

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"], ROLE_LIMITED),
      doctors: [],
    });
    await expect(
      callAction(createDoctor({
        name: "Dr. Denied",
        specialty: "General",
        email: "d@clinic.test",
        phone: "09171111111",
        status: "Active",
        branchIds: [],
      })),
    ).rejects.toThrow(
      'You do not have permission ("doctor.create") to perform this action.',
    );
    expect(viewOnlyDb.tables.doctors).toHaveLength(0);
  });

  it("S2.2.1:T5 [NG] — NG-Tenant & invalid branches: createDoctor rejects foreign-clinic or unknown branchIds and lookup errors", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" },
        { id: BRANCH_B1, clinic_id: CLINIC_B, status: "Active" },
      ],
      doctors: [],
      doctor_branches: [],
    });

    await expect(
      callAction(createDoctor({
        name: "Dr. Cross",
        specialty: "General",
        email: "cross@clinic.test",
        phone: "09170004444",
        status: "Active",
        branchIds: [BRANCH_B1],
      })),
    ).rejects.toThrow("One or more selected branches are invalid.");
    expect(db.tables.doctors).toHaveLength(0);

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
        branches: [],
      },
      { errors: { "branches:select": "DB branches error" } },
    );
    await expect(
      callAction(createDoctor({
        name: "Dr. DbErr",
        specialty: "General",
        email: "err@clinic.test",
        phone: "09170004444",
        status: "Active",
        branchIds: [BRANCH_A1],
      })),
    ).rejects.toThrow("Unable to validate the selected branches.");
  });

  it("S2.2.1:T6 [NG] — createDoctor rejects on doctor insert failure and rolls back doctor when doctor_branches insert fails", async () => {
    mockStaffContext();
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" }],
        doctors: [],
      },
      { errors: { "doctors:insert": "Insert doctor failed" } },
    );

    await expect(
      callAction(createDoctor({
        name: "Dr. InsertFail",
        specialty: "General",
        email: "fail@clinic.test",
        phone: "09170005555",
        status: "Active",
        branchIds: [BRANCH_A1],
      })),
    ).rejects.toThrow("Unable to create the doctor.");

    const rollbackDb = installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" }],
        doctors: [],
        doctor_branches: [],
      },
      { errors: { "doctor_branches:insert": "Assignment FK failure" } },
    );

    await expect(
      callAction(createDoctor({
        name: "Dr. Rollback",
        specialty: "General",
        email: "rb@clinic.test",
        phone: "09170005555",
        status: "Active",
        branchIds: [BRANCH_A1],
      })),
    ).rejects.toThrow("The doctor could not be assigned to the selected branches.");
    expect(rollbackDb.tables.doctors).toHaveLength(0);

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.create"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" }],
        doctors: [],
        doctor_branches: [],
      },
      {
        errors: {
          "doctor_branches:insert": "Assignment failed",
          "doctors:delete": "Rollback delete failed",
        },
      },
    );

    await expect(
      callAction(createDoctor({
        name: "Dr. RollbackFail",
        specialty: "General",
        email: "rbf@clinic.test",
        phone: "09170005555",
        status: "Active",
        branchIds: [BRANCH_A1],
      })),
    ).rejects.toThrow("The doctor could not be assigned to the selected branches.");
    errSpy.mockRestore();
  });

  // =========================================================================
  // S2.2.2 List and view doctors
  // =========================================================================

  it("S2.2.2:T1 [OK] — getDoctors returns clinic doctors sorted by name with branches and normalized nulls; getDoctorBranchOptions filters Active clinic branches", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      branches: [
        { id: BRANCH_A2, clinic_id: CLINIC_A, name: "Zebra Branch", status: "Active" },
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "Alpha Branch", status: "Active" },
        { id: BRANCH_A_INACTIVE, clinic_id: CLINIC_A, name: "Closed Branch", status: "Inactive" },
        { id: BRANCH_B1, clinic_id: CLINIC_B, name: "Foreign Branch", status: "Active" },
      ],
      doctors: [
        {
          id: DOC_A2,
          clinic_id: CLINIC_A,
          name: "Dr. Zara",
          specialty: null,
          email: null,
          phone: null,
          status: "Inactive",
        },
        {
          id: DOC_A1,
          clinic_id: CLINIC_A,
          name: "Dr. Abel",
          specialty: "Cardiology",
          email: "abel@clinic.test",
          phone: "09170001111",
          status: "Active",
        },
        {
          id: DOC_B1,
          clinic_id: CLINIC_B,
          name: "Dr. Foreign",
          specialty: "Oncology",
          email: "foreign@clinic.test",
          phone: "09179999999",
          status: "Active",
        },
      ],
      doctor_branches: [
        { id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 },
        { id: ASSIGN_A2, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A2 },
        { id: ASSIGN_B1, clinic_id: CLINIC_B, doctor_id: DOC_B1, branch_id: BRANCH_B1 },
      ],
    });

    const doctors = await callAction(getDoctors());
    expect(doctors).toEqual([
      {
        id: DOC_A1,
        name: "Dr. Abel",
        specialty: "Cardiology",
        email: "abel@clinic.test",
        phone: "09170001111",
        status: "Active",
        branches: ["Alpha Branch", "Zebra Branch"],
      },
      {
        id: DOC_A2,
        name: "Dr. Zara",
        specialty: "",
        email: "",
        phone: "",
        status: "Inactive",
        branches: [],
      },
    ]);

    const options = await callAction(getDoctorBranchOptions());
    expect(options).toEqual([
      { id: BRANCH_A1, name: "Alpha Branch" },
      { id: BRANCH_A2, name: "Zebra Branch" },
    ]);
  });

  it("S2.2.2:T2 [OK] — getDoctorSchedules returns [] when unassigned and joins sorted clinic schedules when present", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      doctor_branches: [],
    });
    expect(await callAction(getDoctorSchedules())).toEqual([]);

    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "Alpha Branch", status: "Inactive" },
        { id: BRANCH_B1, clinic_id: CLINIC_B, name: "Foreign Branch", status: "Active" },
      ],
      doctors: [
        { id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Ben", specialty: "General", status: "Active" },
        { id: DOC_A2, clinic_id: CLINIC_A, name: "Dr. Ana", specialty: null, status: "Active" },
        { id: DOC_B1, clinic_id: CLINIC_B, name: "Dr. Foreign", specialty: "Ortho", status: "Active" },
      ],
      doctor_branches: [
        { id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 },
        { id: ASSIGN_A2, clinic_id: CLINIC_A, doctor_id: DOC_A2, branch_id: BRANCH_A1 },
        { id: ASSIGN_B1, clinic_id: CLINIC_B, doctor_id: DOC_B1, branch_id: BRANCH_B1 },
      ],
      doctor_working_hours: [
        { id: "h1", doctor_branch_id: ASSIGN_A1, day_of_week: 2, start_time: "08:00:00", end_time: "12:00:00" },
        { id: "h2", doctor_branch_id: ASSIGN_A1, day_of_week: 1, start_time: "09:00:00", end_time: "12:00:00" },
        { id: "h3", doctor_branch_id: ASSIGN_A2, day_of_week: 1, start_time: "09:00:00", end_time: "11:00:00" },
      ],
    });

    const schedules = await callAction(getDoctorSchedules());
    expect(schedules).toEqual([
      {
        id: "h3",
        doctorId: DOC_A2,
        doctorName: "Dr. Ana",
        specialty: "",
        branchId: BRANCH_A1,
        branchName: "Alpha Branch",
        dayOfWeek: 1,
        startTime: "09:00:00",
        endTime: "11:00:00",
      },
      {
        id: "h2",
        doctorId: DOC_A1,
        doctorName: "Dr. Ben",
        specialty: "General",
        branchId: BRANCH_A1,
        branchName: "Alpha Branch",
        dayOfWeek: 1,
        startTime: "09:00:00",
        endTime: "12:00:00",
      },
      {
        id: "h1",
        doctorId: DOC_A1,
        doctorName: "Dr. Ben",
        specialty: "General",
        branchId: BRANCH_A1,
        branchName: "Alpha Branch",
        dayOfWeek: 2,
        startTime: "08:00:00",
        endTime: "12:00:00",
      },
    ]);
  });

  it("S2.2.2:T3 [NG] — list queries propagate domain errors when Supabase reads fail", async () => {
    mockStaffContext();
    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      { errors: { "doctors:select": "doctors fail" } },
    );
    await expect(callAction(getDoctors())).rejects.toThrow("Unable to load doctors.");

    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      { errors: { "branches:select": "branches fail" } },
    );
    await expect(callAction(getDoctorBranchOptions())).rejects.toThrow("Unable to load branches.");

    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      { errors: { "doctor_branches:select": "db fail" } },
    );
    await expect(callAction(getDoctorSchedules())).rejects.toThrow("Unable to load doctor schedules.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "doctor_working_hours:select": "hours fail" } },
    );
    await expect(callAction(getDoctorSchedules())).rejects.toThrow("Unable to load doctor working hours.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "doctors:select": "docs fail" } },
    );
    await expect(callAction(getDoctorSchedules())).rejects.toThrow("Unable to load doctors for the schedule.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "branches:select": "branches fail" } },
    );
    await expect(callAction(getDoctorSchedules())).rejects.toThrow("Unable to load branches for the schedule.");
  });

  it("S2.2.2:T4 [NG] — NG-Auth: getDoctors, getDoctorBranchOptions, and getDoctorSchedules reject unauthorized callers", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    await expect(callAction(getDoctors())).rejects.toThrow("NEXT_REDIRECT");
    await expect(callAction(getDoctorBranchOptions())).rejects.toThrow("NEXT_REDIRECT");
    await expect(callAction(getDoctorSchedules())).rejects.toThrow("NEXT_REDIRECT");

    mockPlatformAdminContext();
    installInMemorySupabase({});
    await expect(callAction(getDoctors())).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    await expect(callAction(getDoctorBranchOptions())).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    await expect(callAction(getDoctorSchedules())).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    mockStaffContext();
    installInMemorySupabase(makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_LIMITED));
    await expect(callAction(getDoctors())).rejects.toThrow(
      'You do not have permission ("doctor.view") to perform this action.',
    );
    await expect(callAction(getDoctorBranchOptions())).rejects.toThrow(
      'You do not have permission ("doctor.view") to perform this action.',
    );
    await expect(callAction(getDoctorSchedules())).rejects.toThrow(
      'You do not have permission ("doctor.view") to perform this action.',
    );
  });

  // =========================================================================
  // S2.2.3 Update a doctor
  // =========================================================================

  it("S2.2.3:T1 [OK] — getDoctorEditData loads doctor profile, normalizing nullable strings, branches, services, and unavailable times", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      doctors: [
        {
          id: DOC_A1,
          clinic_id: CLINIC_A,
          name: "Dr. Maria",
          specialty: "General",
          email: "maria@clinic.test",
          phone: null,
          license_number: null,
          status: "Active",
          bio: null,
        },
      ],
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "Branch One", address: null, status: "Inactive" },
      ],
      services: [
        { id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult", rate: 600, duration: 30 },
      ],
      doctor_branches: [],
      doctor_unavailable_times: [
        {
          id: UNAVAIL_A1,
          clinic_id: CLINIC_A,
          doctor_id: DOC_A1,
          start_date: "2026-12-24",
          end_date: "2026-12-24",
          start_time: "09:00:00",
          end_time: "12:00:00",
          reason: "Holiday",
        },
      ],
    });

    const data = await callAction(getDoctorEditData(DOC_A1));
    expect(data.doctor).toEqual({
      id: DOC_A1,
      name: "Dr. Maria",
      specialty: "General",
      email: "maria@clinic.test",
      phone: "",
      licenseNumber: "",
      status: "Active",
      bio: "",
    });
    expect(data.branches).toEqual([{ id: BRANCH_A1, name: "Branch One", address: "" }]);
    expect(data.services).toEqual([
      { id: SERVICE_A1, name: "Consult", defaultPrice: 600, defaultDuration: 30 },
    ]);
    expect(data.unavailableTimes).toEqual([
      {
        id: UNAVAIL_A1,
        startDate: "2026-12-24",
        endDate: "2026-12-24",
        startTime: "09:00",
        endTime: "12:00",
        reason: "Holiday",
      },
    ]);
  });

  it("S2.2.3:T2 [NG] — NG-Tenant & DB failures: getDoctorEditData rejects missing/foreign doctor and read errors", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      doctors: [{ id: DOC_B1, clinic_id: CLINIC_B, name: "Dr. B", specialty: "Ent", email: "b@t.com", status: "Active" }],
    });

    await expect(callAction(getDoctorEditData(DOC_B1))).rejects.toThrow("Doctor not found.");
    await expect(callAction(getDoctorEditData(DOC_A1))).rejects.toThrow("Doctor not found.");

    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      { errors: { "doctors:select": "DB error" } },
    );
    await expect(callAction(getDoctorEditData(DOC_A1))).rejects.toThrow("Failed to load doctor: DB error");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A", specialty: "Gen", email: "a@t.com", status: "Active" }],
      },
      { errors: { "branches:select": "Branch DB fail" } },
    );
    await expect(callAction(getDoctorEditData(DOC_A1))).rejects.toThrow("Failed to load branches: Branch DB fail");
  });

  it("S2.2.3:T3 [OK] — saveDoctorEdit updates doctor personal profile, nulls blank optional fields, sets updated_by, and revalidates paths", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [
        {
          id: DOC_A1,
          clinic_id: CLINIC_A,
          name: "Dr. Old",
          specialty: "General",
          email: "old@clinic.test",
          phone: "0917",
          license_number: "OLD",
          status: "Active",
          bio: "Old bio",
        },
      ],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      doctor_branches: [],
    });

    const res = await callAction(saveDoctorEdit({
      doctor: {
        id: DOC_A1,
        name: "  Dr. Updated  ",
        specialty: "  Cardiology ",
        email: "  updated@clinic.test ",
        phone: "   ",
        licenseNumber: "  ",
        status: "Inactive",
        bio: "",
      },
      schedules: [],
      assignments: [],
    }));

    expect(res).toEqual({ success: true });
    expect(db.tables.doctors[0]).toMatchObject({
      name: "Dr. Updated",
      specialty: "Cardiology",
      email: "updated@clinic.test",
      phone: null,
      license_number: null,
      status: "Inactive",
      bio: null,
      updated_by: STAFF_A,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/doctors");
    expect(revalidatePath).toHaveBeenCalledWith(`/doctors/${DOC_A1}/edit`);
  });

  it.each([
    {
      label: "missing doctorId",
      input: () => makeValidSaveInput({ doctor: { id: "", name: "Dr. A", specialty: "Gen", email: "a@t.com", phone: "", licenseNumber: "", status: "Active", bio: "" }, schedules: [] }),
      expected: "Missing doctor ID.",
    },
    {
      label: "blank name",
      input: () => makeValidSaveInput({ doctor: { id: DOC_A1, name: "   ", specialty: "Gen", email: "a@t.com", phone: "", licenseNumber: "", status: "Active", bio: "" }, schedules: [] }),
      expected: "Doctor name is required.",
    },
    {
      label: "blank specialty",
      input: () => makeValidSaveInput({ doctor: { id: DOC_A1, name: "Dr. A", specialty: "  ", email: "a@t.com", phone: "", licenseNumber: "", status: "Active", bio: "" }, schedules: [] }),
      expected: "Doctor specialty is required.",
    },
    {
      label: "invalid status",
      input: () =>
        makeValidSaveInput({
          doctor: {
            id: DOC_A1,
            name: "Dr. A",
            specialty: "Gen",
            email: "a@t.com",
            phone: "",
            licenseNumber: "",
            status: "Suspended" as "Active",
            bio: "",
          },
          schedules: [],
        }),
      expected: "Invalid doctor status.",
    },
  ])("S2.2.3:T4 [NG] — saveDoctorEdit rejects $label", async ({ input, expected }) => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A", specialty: "Gen", email: "a@t.com", status: "Active" }],
    });

    await expect(callAction(saveDoctorEdit(input()))).rejects.toThrow(expected);
    expect(db.tables.doctors[0].name).toBe("Dr. A");
  });

  it("S2.2.3:T13 [NG] — saveDoctorEdit propagates doctors update DB errors", async () => {
    mockStaffContext();
    const db = installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A", specialty: "Gen", email: "a@t.com", status: "Active" }],
      },
      { errors: { "doctors:update": "update failed" } },
    );

    await expect(callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [] })))).rejects.toThrow(
      "Failed to update doctor: update failed",
    );
    expect(db.tables.doctors[0].name).toBe("Dr. A");
  });

  it("S2.2.3:T5 [NG] — NG-Auth: getDoctorEditData requires doctor.view and saveDoctorEdit requires doctor.update", async () => {
    const seedTarget = () => ({
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Original", specialty: "Gen", email: "a@t.com", status: "Active" }],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedTarget());
    await expect(callAction(getDoctorEditData(DOC_A1))).rejects.toThrow("NEXT_REDIRECT");
    await expect(callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [] })))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.doctors[0].name).toBe("Dr. Original");

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedTarget());
    await expect(callAction(getDoctorEditData(DOC_A1))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    await expect(callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [] })))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    expect(adminDb.tables.doctors[0].name).toBe("Dr. Original");

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"], ROLE_LIMITED),
      ...seedTarget(),
    });
    await expect(callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [] })))).rejects.toThrow(
      'You do not have permission ("doctor.update") to perform this action.',
    );
    expect(viewOnlyDb.tables.doctors[0].name).toBe("Dr. Original");

    const updateOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"], ROLE_LIMITED),
      ...seedTarget(),
    });
    await expect(callAction(getDoctorEditData(DOC_A1))).rejects.toThrow(
      'You do not have permission ("doctor.view") to perform this action.',
    );
    expect(updateOnlyDb.tables.doctors[0].name).toBe("Dr. Original");
  });

  it("S2.2.3:T6 [NG] — NG-Tenant: saveDoctorEdit denies editing a doctor belonging to another clinic", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_B1, clinic_id: CLINIC_B, name: "Dr. B", specialty: "Gen", email: "b@t.com", status: "Active" }],
    });

    await expect(
      callAction(saveDoctorEdit({
        doctor: {
          id: DOC_B1,
          name: "Dr. Hacked",
          specialty: "Gen",
          email: "b@t.com",
          phone: "",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [],
        assignments: [],
      })),
    ).rejects.toThrow("Doctor not found or you do not have permission to edit it.");

    expect(db.tables.doctors[0].name).toBe("Dr. B");
  });

  // =========================================================================
  // S2.2.4 Delete a doctor
  // =========================================================================

  it("S2.2.4:T1 [OK] — deleteDoctor removes working hours, services, branches, and doctor scoped to clinicId", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.delete"]),
      doctors: [
        { id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Delete" },
        { id: DOC_B1, clinic_id: CLINIC_B, name: "Dr. Foreign" },
      ],
      doctor_branches: [
        { id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 },
        { id: ASSIGN_B1, clinic_id: CLINIC_B, doctor_id: DOC_B1, branch_id: BRANCH_B1 },
      ],
      doctor_working_hours: [
        { id: "h-a1", doctor_branch_id: ASSIGN_A1, day_of_week: 1, start_time: "09:00", end_time: "12:00" },
        { id: "h-b1", doctor_branch_id: ASSIGN_B1, day_of_week: 1, start_time: "09:00", end_time: "12:00" },
      ],
      doctor_branch_services: [
        { id: "s-a1", doctor_branch_id: ASSIGN_A1, service_id: SERVICE_A1 },
        { id: "s-b1", doctor_branch_id: ASSIGN_B1, service_id: SERVICE_B1 },
      ],
    });

    const res = await callAction(deleteDoctor(DOC_A1));
    expect(res).toEqual({ success: true });
    expect(db.tables.doctor_working_hours.map((r) => r.id)).toEqual(["h-b1"]);
    expect(db.tables.doctor_branch_services.map((r) => r.id)).toEqual(["s-b1"]);
    expect(db.tables.doctor_branches.map((r) => r.id)).toEqual([ASSIGN_B1]);
    expect(db.tables.doctors.map((r) => r.id)).toEqual([DOC_B1]);
  });

  it("S2.2.4:T2 [OK] — deleteDoctor skips child deletes when doctor has no branch assignments", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.delete"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Lonely" }],
      doctor_branches: [],
    });

    const res = await callAction(deleteDoctor(DOC_A1));
    expect(res).toEqual({ success: true });
    expect(db.tables.doctors).toHaveLength(0);
    expect(db.calls.filter((c) => c.table === "doctor_working_hours")).toHaveLength(0);
    expect(db.calls.filter((c) => c.table === "doctor_branch_services")).toHaveLength(0);
  });

  it("S2.2.4:T3 [NG] — deleteDoctor rejects missing doctor and failures at each deletion stage", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.delete"]),
      doctors: [],
    });
    await expect(callAction(deleteDoctor(DOC_A1))).rejects.toThrow("Doctor not found.");

    const stageErrors: Array<[string, Record<string, string>, string]> = [
      ["doctors select", { "doctors:select": "verify err" }, "Unable to verify this doctor."],
      ["doctor_branches select", { "doctor_branches:select": "assign err" }, "Unable to delete this doctor."],
      ["doctor_working_hours delete", { "doctor_working_hours:delete": "hrs err" }, "Unable to delete the doctor's working hours."],
      ["doctor_branch_services delete", { "doctor_branch_services:delete": "svc err" }, "Unable to delete the doctor's service assignments."],
      ["doctor_branches delete", { "doctor_branches:delete": "db err" }, "Unable to delete the doctor's branch assignments."],
      ["doctors delete", { "doctors:delete": "doc err" }, "Unable to delete this doctor."],
    ];

    for (const [, errors, expected] of stageErrors) {
      installInMemorySupabase(
        {
          ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.delete"]),
          doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1" }],
          doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
        },
        { errors },
      );
      await expect(callAction(deleteDoctor(DOC_A1))).rejects.toThrow(expected);
    }
  });

  it("S2.2.4:T4 [NG] — NG-Auth & NG-Tenant: deleteDoctor denies unauthorized callers and cross-clinic targets", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase({
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Protected" }],
    });
    await expect(callAction(deleteDoctor(DOC_A1))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.doctors).toHaveLength(1);

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase({
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Protected" }],
    });
    await expect(callAction(deleteDoctor(DOC_A1))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    expect(adminDb.tables.doctors).toHaveLength(1);

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"], ROLE_LIMITED),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. Protected" }],
    });
    await expect(callAction(deleteDoctor(DOC_A1))).rejects.toThrow(
      'You do not have permission ("doctor.delete") to perform this action.',
    );
    expect(viewOnlyDb.tables.doctors).toHaveLength(1);

    const tenantDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.delete"]),
      doctors: [{ id: DOC_B1, clinic_id: CLINIC_B, name: "Dr. Foreign" }],
      doctor_branches: [{ id: ASSIGN_B1, clinic_id: CLINIC_B, doctor_id: DOC_B1, branch_id: BRANCH_B1 }],
    });
    await expect(callAction(deleteDoctor(DOC_B1))).rejects.toThrow("Doctor not found.");
    expect(tenantDb.tables.doctors).toHaveLength(1);
    expect(tenantDb.tables.doctor_branches).toHaveLength(1);
  });

  // =========================================================================
  // S2.2.5 Assign doctors to branches
  // =========================================================================

  it("S2.2.5:T1 [OK] — saveDoctorEdit retains existing doctor_branches.id, adds new branch, and deletes deselected branch", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" },
        { id: BRANCH_A2, clinic_id: CLINIC_A, name: "B2" },
        { id: BRANCH_A_INACTIVE, clinic_id: CLINIC_A, name: "B3" },
      ],
      doctor_branches: [
        { id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 },
        { id: ASSIGN_A3, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A_INACTIVE },
      ],
      doctor_working_hours: [],
      doctor_branch_services: [],
    });

    await callAction(saveDoctorEdit(
      makeValidSaveInput({
        schedules: [
          { branchId: BRANCH_A1, rules: [] },
          { branchId: BRANCH_A2, rules: [{ id: "r2", selectedDays: ["tuesday"], startTime: "09:00", endTime: "13:00" }] },
        ],
      }),
    ));

    const remainingBranches = db.tables.doctor_branches.map((row) => row.branch_id).sort();
    expect(remainingBranches).toEqual([BRANCH_A1, BRANCH_A2].sort());
    expect(db.tables.doctor_branches.find((row) => row.branch_id === BRANCH_A1)?.id).toBe(ASSIGN_A1);
    expect(db.tables.doctor_branches.some((row) => row.branch_id === BRANCH_A_INACTIVE)).toBe(false);
  });

  it("S2.2.5:T2 [OK] — saveDoctorEdit with empty schedules deletes all doctor branch assignments", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      doctor_working_hours: [],
      doctor_branch_services: [],
    });

    await callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [], assignments: [] })));
    expect(db.tables.doctor_branches).toHaveLength(0);
  });

  it("S2.2.5:T3 [NG] — NG-Tenant & validation: saveDoctorEdit rejects duplicate branchId, foreign branchId, and branch validation DB errors", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" },
        { id: BRANCH_B1, clinic_id: CLINIC_B, name: "Foreign B1" },
      ],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
    });

    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [
            { branchId: BRANCH_A1, rules: [] },
            { branchId: BRANCH_A1, rules: [] },
          ],
        }),
      )),
    ).rejects.toThrow("A branch has been assigned more than once.");

    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [{ branchId: BRANCH_B1, rules: [] }],
        }),
      )),
    ).rejects.toThrow("One or more selected branches are invalid.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      },
      { errors: { "branches:select": "branch lookup error" } },
    );
    await expect(
      callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [{ branchId: BRANCH_A1, rules: [] }] }))),
    ).rejects.toThrow("Failed to validate branches: branch lookup error");
  });

  it("S2.2.5:T4 [NG] — NG-Auth: saveDoctorEdit denies branch mutation for unauthenticated, platform_admin, or lacking doctor.update", async () => {
    const seedBranchState = () => ({
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedBranchState());
    await expect(callAction(saveDoctorEdit(makeValidSaveInput()))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.doctor_branches).toHaveLength(1);

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedBranchState());
    await expect(callAction(saveDoctorEdit(makeValidSaveInput()))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    expect(adminDb.tables.doctor_branches).toHaveLength(1);

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"], ROLE_LIMITED),
      ...seedBranchState(),
    });
    await expect(callAction(saveDoctorEdit(makeValidSaveInput()))).rejects.toThrow(
      'You do not have permission ("doctor.update") to perform this action.',
    );
    expect(viewOnlyDb.tables.doctor_branches).toHaveLength(1);
  });

  it("S2.2.5:T5 [NG] — saveDoctorEdit propagates DB errors when loading, deleting, inserting, or reloading doctor_branches", async () => {
    mockStaffContext();
    const cases: Array<{ errors: Record<string, string>; callErrorMatch: RegExp; schedules: SaveInput["schedules"]; existingBranches: Array<Record<string, unknown>> }> = [
      {
        errors: { "doctor_branches:select": "load fail" },
        callErrorMatch: /Failed to load existing doctor branches: load fail/,
        schedules: [{ branchId: BRANCH_A1, rules: [] }],
        existingBranches: [],
      },
      {
        errors: { "doctor_branches:delete": "remove fail" },
        callErrorMatch: /Failed to remove deselected branches: remove fail/,
        schedules: [],
        existingBranches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      {
        errors: { "doctor_branches:insert": "insert fail" },
        callErrorMatch: /Failed to add doctor branches: insert fail/,
        schedules: [{ branchId: BRANCH_A1, rules: [] }],
        existingBranches: [],
      },
    ];

    for (const c of cases) {
      installInMemorySupabase(
        {
          ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
          doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
          branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
          doctor_branches: c.existingBranches,
        },
        { errors: c.errors },
      );
      await expect(callAction(saveDoctorEdit(makeValidSaveInput({ schedules: c.schedules })))).rejects.toThrow(c.callErrorMatch);
    }

    let selectCount = 0;
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
        doctor_branches: [],
      },
      {
        errorForCall: (call) => {
          if (call.table === "doctor_branches" && call.operation === "select") {
            selectCount += 1;
            if (selectCount === 2) return "reload fail";
          }
          return null;
        },
      },
    );
    await expect(
      callAction(saveDoctorEdit(makeValidSaveInput({ schedules: [{ branchId: BRANCH_A1, rules: [] }] }))),
    ).rejects.toThrow("Failed to reload doctor branches: reload fail");
  });

  // =========================================================================
  // S2.2.6 Set doctor working hours & unavailable times
  // =========================================================================

  it("S2.2.6:T1 [OK] — saveDoctorEdit replaces working hours supporting same-branch split shifts and adjacent cross-branch boundaries", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" },
        { id: BRANCH_A2, clinic_id: CLINIC_A, name: "B2" },
      ],
      doctor_branches: [
        { id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 },
        { id: ASSIGN_A2, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A2 },
      ],
      doctor_working_hours: [
        { id: "old-h", doctor_branch_id: ASSIGN_A1, day_of_week: 5, start_time: "09:00", end_time: "10:00" },
      ],
      doctor_branch_services: [],
    });

    await callAction(saveDoctorEdit(
      makeValidSaveInput({
        schedules: [
          {
            branchId: BRANCH_A1,
            rules: [
              { id: "r1", selectedDays: ["monday", "wednesday"], startTime: "08:00", endTime: "12:00" },
              { id: "r2", selectedDays: ["monday"], startTime: "13:00", endTime: "17:00" },
            ],
          },
          {
            branchId: BRANCH_A2,
            rules: [{ id: "r3", selectedDays: ["monday"], startTime: "12:00", endTime: "13:00" }],
          },
        ],
      }),
    ));

    expect(db.tables.doctor_working_hours.some((row) => row.id === "old-h")).toBe(false);
    expect(db.tables.doctor_working_hours).toHaveLength(4);
    expect(db.tables.doctor_working_hours.map((r) => ({ d: r.day_of_week, s: r.start_time, e: r.end_time }))).toEqual([
      { d: 1, s: "08:00", e: "12:00" },
      { d: 3, s: "08:00", e: "12:00" },
      { d: 1, s: "13:00", e: "17:00" },
      { d: 1, s: "12:00", e: "13:00" },
    ]);
  });

  it("S2.2.6:T2 [OK] — getDoctorEditData groups weekday rows with equal start_time and end_time into ScheduleRules trimmed to HH:MM", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      services: [],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      doctor_working_hours: [
        { doctor_branch_id: ASSIGN_A1, day_of_week: 1, start_time: "08:30:00", end_time: "12:00:00" },
        { doctor_branch_id: ASSIGN_A1, day_of_week: 3, start_time: "08:30:00", end_time: "12:00:00" },
        { doctor_branch_id: ASSIGN_A1, day_of_week: 1, start_time: "13:30:00", end_time: "17:00:00" },
      ],
      doctor_branch_services: [],
      doctor_unavailable_times: [],
    });

    const data = await callAction(getDoctorEditData(DOC_A1));
    expect(data.schedules).toEqual([
      {
        branchId: BRANCH_A1,
        rules: [
          {
            id: `${BRANCH_A1}-0`,
            selectedDays: ["monday", "wednesday"],
            startTime: "08:30",
            endTime: "12:00",
          },
          {
            id: `${BRANCH_A1}-1`,
            selectedDays: ["monday"],
            startTime: "13:30",
            endTime: "17:00",
          },
        ],
      },
    ]);
  });

  it.each([
    {
      label: "rule with no selected days",
      schedules: [{ branchId: BRANCH_A1, rules: [{ id: "r", selectedDays: [], startTime: "08:00", endTime: "12:00" }] }] as SaveInput["schedules"],
      expected: "Please select at least one day for each working-hours rule.",
    },
    {
      label: "startTime >= endTime",
      schedules: [{ branchId: BRANCH_A1, rules: [{ id: "r", selectedDays: ["monday"], startTime: "17:00", endTime: "09:00" }] }] as SaveInput["schedules"],
      expected: "Each working-hours rule must end later than it starts.",
    },
    {
      label: "invalid HH:MM format",
      schedules: [{ branchId: BRANCH_A1, rules: [{ id: "r", selectedDays: ["monday"], startTime: "9:00", endTime: "17:00" }] }] as SaveInput["schedules"],
      expected: "Each working-hours rule must end later than it starts.",
    },
    {
      label: "endTime beyond 23:59",
      schedules: [{ branchId: BRANCH_A1, rules: [{ id: "r", selectedDays: ["monday"], startTime: "08:00", endTime: "24:00" }] }] as SaveInput["schedules"],
      expected: "Please provide valid working hours.",
    },
    {
      label: "invalid DayKey",
      schedules: [{ branchId: BRANCH_A1, rules: [{ id: "r", selectedDays: ["funday" as "monday"], startTime: "08:00", endTime: "12:00" }] }] as SaveInput["schedules"],
      expected: "A working-hours rule contains an invalid day.",
    },
    {
      label: "cross-branch overlap on shared day",
      schedules: [
        { branchId: BRANCH_A1, rules: [{ id: "r1", selectedDays: ["monday", "friday"], startTime: "08:00", endTime: "13:00" }] },
        { branchId: BRANCH_A2, rules: [{ id: "r2", selectedDays: ["friday"], startTime: "12:00", endTime: "17:00" }] },
      ] as SaveInput["schedules"],
      expected: "The doctor's working hours overlap between two branches on friday. Please adjust the schedule.",
    },
  ])("S2.2.6:T3 [NG] — validateSchedules rejects $label", async ({ schedules, expected }) => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
    });

    await expect(callAction(saveDoctorEdit(makeValidSaveInput({ schedules })))).rejects.toThrow(expected);
  });

  it("S2.2.6:T16 [NG] — saveDoctorEdit propagates doctor_working_hours delete and insert DB errors", async () => {
    mockStaffContext();
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "doctor_working_hours:delete": "del hours fail" } },
    );
    await expect(callAction(saveDoctorEdit(makeValidSaveInput()))).rejects.toThrow(
      "Failed to update working hours: del hours fail",
    );

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "doctor_working_hours:insert": "ins hours fail" } },
    );
    await expect(callAction(saveDoctorEdit(makeValidSaveInput()))).rejects.toThrow(
      "Failed to save working hours: ins hours fail",
    );
  });

  it("S2.2.6:T4 [OK] — saveDoctorUnavailableTime inserts new blackout and updates existing blackout with trimmed reason", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1" }],
      doctor_unavailable_times: [],
    });

    const createdId = await callAction(saveDoctorUnavailableTime(DOC_A1, {
      startDate: "2026-12-25",
      endDate: "2026-12-26",
      startTime: "09:00",
      endTime: "17:00",
      reason: "  Holiday break  ",
    }));

    expect(createdId).toBeTruthy();
    expect(db.tables.doctor_unavailable_times).toHaveLength(1);
    expect(db.tables.doctor_unavailable_times[0]).toMatchObject({
      doctor_id: DOC_A1,
      clinic_id: CLINIC_A,
      reason: "Holiday break",
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/doctors/${DOC_A1}/edit`);

    const updatedId = await callAction(saveDoctorUnavailableTime(DOC_A1, {
      id: createdId,
      startDate: "2026-12-27",
      endDate: "2026-12-27",
      startTime: "10:00",
      endTime: "14:00",
      reason: "  Medical conference  ",
    }));
    expect(updatedId).toBe(createdId);
    expect(db.tables.doctor_unavailable_times[0]).toMatchObject({
      start_date: "2026-12-27",
      start_time: "10:00",
      end_time: "14:00",
      reason: "Medical conference",
    });
  });

  it.each([
    {
      label: "malformed date format",
      input: { startDate: "2026/12/25", endDate: "2026-12-25", startTime: "09:00", endTime: "17:00", reason: "Leave" },
      expected: "Please provide a valid start and end date.",
    },
    {
      label: "impossible Gregorian date",
      input: { startDate: "2026-02-30", endDate: "2026-03-01", startTime: "09:00", endTime: "17:00", reason: "Leave" },
      expected: "Please provide a valid start and end date.",
    },
    {
      label: "endDate before startDate",
      input: { startDate: "2026-12-26", endDate: "2026-12-25", startTime: "09:00", endTime: "17:00", reason: "Leave" },
      expected: "Please provide a valid start and end date.",
    },
    {
      label: "endTime <= startTime",
      input: { startDate: "2026-12-25", endDate: "2026-12-25", startTime: "17:00", endTime: "17:00", reason: "Leave" },
      expected: "Please ensure the end time is later than the start time.",
    },
    {
      label: "blank reason",
      input: { startDate: "2026-12-25", endDate: "2026-12-25", startTime: "09:00", endTime: "17:00", reason: "   " },
      expected: "Please provide a reason for this unavailable time.",
    },
  ])("S2.2.6:T5 [NG] — saveDoctorUnavailableTime rejects $label", async ({ input, expected }) => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A }],
      doctor_unavailable_times: [],
    });

    await expect(callAction(saveDoctorUnavailableTime(DOC_A1, input))).rejects.toThrow(expected);
  });

  it("S2.2.6:T17 [NG] — saveDoctorUnavailableTime rejects missing target id and DB insert errors", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A }],
      doctor_unavailable_times: [],
    });

    await expect(
      callAction(saveDoctorUnavailableTime(DOC_A1, {
        id: UNAVAIL_A1,
        startDate: "2026-12-25",
        endDate: "2026-12-25",
        startTime: "09:00",
        endTime: "12:00",
        reason: "Missing row",
      })),
    ).rejects.toThrow("Unavailable time not found.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A }],
      },
      { errors: { "doctor_unavailable_times:insert": "insert fail" } },
    );
    await expect(
      callAction(saveDoctorUnavailableTime(DOC_A1, {
        startDate: "2026-12-25",
        endDate: "2026-12-25",
        startTime: "09:00",
        endTime: "12:00",
        reason: "Leave",
      })),
    ).rejects.toThrow("Failed to add unavailable time: insert fail");
  });

  it("S2.2.6:T6 [OK] — deleteDoctorUnavailableTime removes clinic-scoped blackout and revalidates path", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A }],
      doctor_unavailable_times: [
        { id: UNAVAIL_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1 },
      ],
    });

    await callAction(deleteDoctorUnavailableTime(DOC_A1, UNAVAIL_A1));
    expect(db.tables.doctor_unavailable_times).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledWith(`/doctors/${DOC_A1}/edit`);
  });

  it("S2.2.6:T7 [NG] — NG-Auth: saveDoctorUnavailableTime and deleteDoctorUnavailableTime reject unauthorized callers", async () => {
    const validInput: SaveDoctorUnavailableTimeInput = {
      startDate: "2026-12-25",
      endDate: "2026-12-25",
      startTime: "09:00",
      endTime: "12:00",
      reason: "Leave",
    };
    const seedUnavailState = () => ({
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A }],
      doctor_unavailable_times: [
        { id: UNAVAIL_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, reason: "Keep" },
      ],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedUnavailState());
    await expect(callAction(saveDoctorUnavailableTime(DOC_A1, validInput))).rejects.toThrow("NEXT_REDIRECT");
    await expect(callAction(deleteDoctorUnavailableTime(DOC_A1, UNAVAIL_A1))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.doctor_unavailable_times).toHaveLength(1);
    expect(unauthDb.tables.doctor_unavailable_times[0].reason).toBe("Keep");

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedUnavailState());
    await expect(callAction(saveDoctorUnavailableTime(DOC_A1, validInput))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    await expect(callAction(deleteDoctorUnavailableTime(DOC_A1, UNAVAIL_A1))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    expect(adminDb.tables.doctor_unavailable_times).toHaveLength(1);
    expect(adminDb.tables.doctor_unavailable_times[0].reason).toBe("Keep");

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"], ROLE_LIMITED),
      ...seedUnavailState(),
    });
    await expect(callAction(saveDoctorUnavailableTime(DOC_A1, validInput))).rejects.toThrow(
      'You do not have permission ("doctor.update") to perform this action.',
    );
    await expect(callAction(deleteDoctorUnavailableTime(DOC_A1, UNAVAIL_A1))).rejects.toThrow(
      'You do not have permission ("doctor.update") to perform this action.',
    );
    expect(viewOnlyDb.tables.doctor_unavailable_times).toHaveLength(1);
    expect(viewOnlyDb.tables.doctor_unavailable_times[0].reason).toBe("Keep");
  });

  it("S2.2.6:T8 [NG] — NG-Tenant & missing record: unavailable-time actions deny foreign clinic doctors and missing blackout ids", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [
        { id: DOC_A1, clinic_id: CLINIC_A },
        { id: DOC_B1, clinic_id: CLINIC_B },
      ],
      doctor_unavailable_times: [
        { id: UNAVAIL_B1, clinic_id: CLINIC_B, doctor_id: DOC_B1, reason: "Foreign" },
      ],
    });

    await expect(
      callAction(saveDoctorUnavailableTime(DOC_B1, {
        startDate: "2026-12-25",
        endDate: "2026-12-25",
        startTime: "09:00",
        endTime: "12:00",
        reason: "Cross",
      })),
    ).rejects.toThrow("Doctor not found or you do not have permission to edit it.");

    await expect(callAction(deleteDoctorUnavailableTime(DOC_B1, UNAVAIL_B1))).rejects.toThrow(
      "Doctor not found or you do not have permission to edit it.",
    );
    await expect(callAction(deleteDoctorUnavailableTime(DOC_A1, UNAVAIL_B1))).rejects.toThrow(
      "Unavailable time not found.",
    );
    expect(db.tables.doctor_unavailable_times).toHaveLength(1);
  });

  // =========================================================================
  // S2.2.7 Assign services to doctors
  // =========================================================================

  it("S2.2.7:T1 [OK] — getDoctorEditData maps clinic services and formats null vs numeric overrides as strings", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      services: [
        { id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult", rate: 850, duration: 30 },
        { id: SERVICE_A2, clinic_id: CLINIC_A, name: "Checkup", rate: 500, duration: 20 },
        { id: SERVICE_B1, clinic_id: CLINIC_B, name: "Foreign Service", rate: 999, duration: 60 },
      ],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      doctor_working_hours: [],
      doctor_branch_services: [
        { doctor_branch_id: ASSIGN_A1, service_id: SERVICE_A1, price_override: null, duration_override: 45 },
        { doctor_branch_id: ASSIGN_A1, service_id: SERVICE_A2, price_override: 650, duration_override: null },
      ],
      doctor_unavailable_times: [],
    });

    const data = await callAction(getDoctorEditData(DOC_A1));
    expect(data.services).toEqual([
      { id: SERVICE_A2, name: "Checkup", defaultPrice: 500, defaultDuration: 20 },
      { id: SERVICE_A1, name: "Consult", defaultPrice: 850, defaultDuration: 30 },
    ]);
    expect(data.assignments).toEqual([
      { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "45" },
      { branchId: BRANCH_A1, serviceId: SERVICE_A2, assigned: true, priceOverride: "650", durationOverride: "" },
    ]);
  });

  it("S2.2.7:T2 [OK] — saveDoctorEdit replaces service assignments, converting blank overrides to null and skipping unassigned items", async () => {
    mockStaffContext();
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      services: [
        { id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult", rate: 850, duration: 30 },
        { id: SERVICE_A2, clinic_id: CLINIC_A, name: "Checkup", rate: 500, duration: 20 },
      ],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      doctor_working_hours: [],
      doctor_branch_services: [
        { id: "old-s", doctor_branch_id: ASSIGN_A1, service_id: SERVICE_A2, price_override: 400, duration_override: 15 },
      ],
    });

    await callAction(saveDoctorEdit(
      makeValidSaveInput({
        schedules: [{ branchId: BRANCH_A1, rules: [] }],
        assignments: [
          { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: " 0 ", durationOverride: " 45 " },
          { branchId: BRANCH_A1, serviceId: SERVICE_A2, assigned: false, priceOverride: "", durationOverride: "" },
        ],
      }),
    ));

    expect(db.tables.doctor_branch_services).toHaveLength(1);
    expect(db.tables.doctor_branch_services[0]).toMatchObject({
      doctor_branch_id: ASSIGN_A1,
      service_id: SERVICE_A1,
      price_override: 0,
      duration_override: 45,
    });

    await callAction(saveDoctorEdit(
      makeValidSaveInput({
        schedules: [{ branchId: BRANCH_A1, rules: [] }],
        assignments: [
          { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "1250.5", durationOverride: "" },
        ],
      }),
    ));
    expect(db.tables.doctor_branch_services[0]).toMatchObject({
      price_override: 1250.5,
      duration_override: null,
    });
  });

  it("S2.2.7:T3 [NG] — NG-Tenant & branch consistency: rejects foreign serviceId, DB errors, and services mapped to unselected branches", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      services: [
        { id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult" },
        { id: SERVICE_B1, clinic_id: CLINIC_B, name: "Foreign" },
      ],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
    });

    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [{ branchId: BRANCH_A1, rules: [] }],
          assignments: [{ branchId: BRANCH_A1, serviceId: SERVICE_B1, assigned: true, priceOverride: "", durationOverride: "" }],
        }),
      )),
    ).rejects.toThrow("One or more selected services are invalid.");

    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [],
          assignments: [{ branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "" }],
        }),
      )),
    ).rejects.toThrow("A service is assigned to a branch that is not selected.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      },
      { errors: { "services:select": "svc lookup fail" } },
    );
    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [{ branchId: BRANCH_A1, rules: [] }],
          assignments: [{ branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "" }],
        }),
      )),
    ).rejects.toThrow("Failed to validate services: svc lookup fail");
  });

  it.each([
    {
      label: "negative priceOverride",
      assignment: { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "-1", durationOverride: "" },
      expected: "Service price overrides must be non-negative numbers.",
    },
    {
      label: "non-numeric priceOverride",
      assignment: { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "abc", durationOverride: "" },
      expected: "Service price overrides must be non-negative numbers.",
    },
    {
      label: "Infinity priceOverride",
      assignment: { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "Infinity", durationOverride: "" },
      expected: "Service price overrides must be non-negative numbers.",
    },
    {
      label: "zero durationOverride",
      assignment: { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "0" },
      expected: "Service duration overrides must be positive whole numbers.",
    },
    {
      label: "negative durationOverride",
      assignment: { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "-15" },
      expected: "Service duration overrides must be positive whole numbers.",
    },
    {
      label: "fractional durationOverride",
      assignment: { branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "12.5" },
      expected: "Service duration overrides must be positive whole numbers.",
    },
  ])("S2.2.7:T4 [NG] — saveDoctorEdit rejects $label", async ({ assignment, expected }) => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      services: [{ id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult" }],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
    });

    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [{ branchId: BRANCH_A1, rules: [] }],
          assignments: [assignment],
        }),
      )),
    ).rejects.toThrow(expected);
  });

  it("S2.2.7:T10 [NG] — saveDoctorEdit propagates doctor_branch_services delete and insert DB errors", async () => {
    mockStaffContext();
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
        services: [{ id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult" }],
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "doctor_branch_services:delete": "del svc fail" } },
    );
    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [{ branchId: BRANCH_A1, rules: [] }],
          assignments: [{ branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "" }],
        }),
      )),
    ).rejects.toThrow("Failed to update service assignments: del svc fail");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.update"]),
        doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
        services: [{ id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult" }],
        doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      },
      { errors: { "doctor_branch_services:insert": "ins svc fail" } },
    );
    await expect(
      callAction(saveDoctorEdit(
        makeValidSaveInput({
          schedules: [{ branchId: BRANCH_A1, rules: [] }],
          assignments: [{ branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "" }],
        }),
      )),
    ).rejects.toThrow("Failed to save service assignments: ins svc fail");
  });

  it("S2.2.7:T5 [NG] — NG-Auth: saveDoctorEdit denies service assignment updates without doctor.update", async () => {
    const payload = makeValidSaveInput({
      schedules: [{ branchId: BRANCH_A1, rules: [] }],
      assignments: [{ branchId: BRANCH_A1, serviceId: SERVICE_A1, assigned: true, priceOverride: "", durationOverride: "" }],
    });
    const seedAssignmentState = () => ({
      doctors: [{ id: DOC_A1, clinic_id: CLINIC_A, name: "Dr. A1", specialty: "Gen", email: "a@t.com", status: "Active" }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "B1" }],
      services: [{ id: SERVICE_A1, clinic_id: CLINIC_A, name: "Consult" }],
      doctor_branches: [{ id: ASSIGN_A1, clinic_id: CLINIC_A, doctor_id: DOC_A1, branch_id: BRANCH_A1 }],
      doctor_branch_services: [
        { id: "dbs-keep", clinic_id: CLINIC_A, doctor_branch_id: ASSIGN_A1, service_id: SERVICE_A1, price_override: 500, duration_override: 30 },
      ],
    });

    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    const unauthDb = installInMemorySupabase(seedAssignmentState());
    await expect(callAction(saveDoctorEdit(payload))).rejects.toThrow("NEXT_REDIRECT");
    expect(unauthDb.tables.doctor_branch_services).toHaveLength(1);
    expect(unauthDb.tables.doctor_branch_services[0].price_override).toBe(500);

    mockPlatformAdminContext();
    const adminDb = installInMemorySupabase(seedAssignmentState());
    await expect(callAction(saveDoctorEdit(payload))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );
    expect(adminDb.tables.doctor_branch_services).toHaveLength(1);
    expect(adminDb.tables.doctor_branch_services[0].price_override).toBe(500);

    mockStaffContext();
    const viewOnlyDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"], ROLE_LIMITED),
      ...seedAssignmentState(),
    });
    await expect(callAction(saveDoctorEdit(payload))).rejects.toThrow(
      'You do not have permission ("doctor.update") to perform this action.',
    );
    expect(viewOnlyDb.tables.doctor_branch_services).toHaveLength(1);
    expect(viewOnlyDb.tables.doctor_branch_services[0].price_override).toBe(500);
  });

  // =========================================================================
  // S2.2.8 View doctor plan allowance
  // =========================================================================

  it("S2.2.8:T1 [OK] — getDoctorLimit returns finite, unlimited (-1), or 0 when subscription_plan_id or max_doctors is null", async () => {
    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      clinics: [
        { id: CLINIC_A, status: "active", subscription_plan_id: PLAN_FINITE },
        { id: CLINIC_B, status: "active", subscription_plan_id: PLAN_UNLIMITED },
      ],
      subscription_plans: [
        { id: PLAN_FINITE, max_doctors: 5 },
        { id: PLAN_UNLIMITED, max_doctors: -1 },
      ],
    });
    expect(await callAction(getDoctorLimit())).toBe(5);

    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      clinics: [{ id: CLINIC_A, status: "active", subscription_plan_id: PLAN_UNLIMITED }],
      subscription_plans: [{ id: PLAN_UNLIMITED, max_doctors: -1 }],
    });
    expect(await callAction(getDoctorLimit())).toBe(-1);

    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      clinics: [{ id: CLINIC_A, status: "active", subscription_plan_id: null }],
      subscription_plans: [],
    });
    expect(await callAction(getDoctorLimit())).toBe(0);

    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      clinics: [{ id: CLINIC_A, status: "active", subscription_plan_id: PLAN_NULL_LIMIT }],
      subscription_plans: [{ id: PLAN_NULL_LIMIT, max_doctors: null }],
    });
    expect(await callAction(getDoctorLimit())).toBe(0);
  });

  it("S2.2.8:T2 [NG] — NG-Auth: getDoctorLimit rejects unauthenticated, platform_admin, and callers lacking doctor.view", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(nextRedirectError("/login"));
    await expect(callAction(getDoctorLimit())).rejects.toThrow("NEXT_REDIRECT");

    mockPlatformAdminContext();
    installInMemorySupabase({});
    await expect(callAction(getDoctorLimit())).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    mockStaffContext();
    installInMemorySupabase(makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_LIMITED));
    await expect(callAction(getDoctorLimit())).rejects.toThrow(
      'You do not have permission ("doctor.view") to perform this action.',
    );
  });

  it("S2.2.8:T3 [NG] — getDoctorLimit hides raw clinics or subscription_plans lookup errors behind the generic message", async () => {
    mockStaffContext();
    installInMemorySupabase(
      makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
      {
        errorForCall: (call) => {
          if (call.table === "clinics" && call.selected === "subscription_plan_id") {
            return "clinic plan err";
          }
          return null;
        },
      },
    );
    await expect(callAction(getDoctorLimit())).rejects.toThrow(new Error(DEFAULT_ACTION_ERROR_MESSAGE));

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["doctor.view"]),
        clinics: [{ id: CLINIC_A, status: "active", subscription_plan_id: PLAN_FINITE }],
      },
      { errors: { "subscription_plans:select": "plan lookup err" } },
    );
    await expect(callAction(getDoctorLimit())).rejects.toThrow(new Error(DEFAULT_ACTION_ERROR_MESSAGE));
  });
});
