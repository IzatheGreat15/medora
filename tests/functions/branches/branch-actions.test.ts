// @vitest-environment node
import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import {
  createBranch,
  deleteBranch,
  getBranchById,
  getBranchLimit,
  getBranches,
  updateBranch,
  type BranchStatus,
} from "@/app/(dashboard)/branches/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { CurrentStaff } from "@/lib/auth/types";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction, nextRedirectError } from "@/tests/helpers/action-result";
import { DEFAULT_ACTION_ERROR_MESSAGE } from "@/lib/actions/result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const CLINIC_B = "22222222-2222-2222-2222-222222222222";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const STAFF_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ADMIN_USER = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const ROLE_ALL = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const ROLE_VIEW_ONLY = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const BRANCH_A1 = "10000000-0000-4000-8000-000000000001";
const BRANCH_A2 = "10000000-0000-4000-8000-000000000002";
const BRANCH_B1 = "20000000-0000-4000-8000-000000000001";
const DOC_A1 = "30000000-0000-4000-8000-000000000001";
const DOC_A2 = "30000000-0000-4000-8000-000000000002";
const DOC_B1 = "40000000-0000-4000-8000-000000000001";
const PLAN_BASIC = "50000000-0000-4000-8000-000000000001";
const PLAN_UNLIMITED = "50000000-0000-4000-8000-000000000002";
const PLAN_NULL_LIMIT = "50000000-0000-4000-8000-000000000003";

function makeUser(id: string): User {
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00Z",
  };
}

type ClinicUserStaff = Extract<CurrentStaff, { role: "clinic_user" }>;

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
    roles: [{ id: roleId, clinic_id: clinicId, name: "Branch Role" }],
    role_permissions: permissions.map((permission_key) => ({
      role_id: roleId,
      permission_key,
    })),
    staff_roles: [{ staff_id: staffId, role_id: roleId }],
  };
}

describe("F2.1 Branches server action characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStaffContext();
  });

  // ---------------------------------------------------------------------------
  // S2.1.1 — Create a branch
  // ---------------------------------------------------------------------------

  it("S2.1.1:T1 [OK] — createBranch trims inputs, applies defaults, stores openingHours and audit fields", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
      branches: [],
    });

    const openingHours = {
      Monday: { open: true, start: "08:00", end: "17:00" },
      Sunday: { open: false, start: "09:00", end: "17:00" },
    };

    const result = await callAction(createBranch({
      name: "  Cebu City Branch  ",
      code: "  CEB-001  ",
      address: "  123 Osmena Blvd  ",
      phone: "  09171234567  ",
      email: "   ",
      openingHours,
    }));

    expect(result.success).toBe(true);
    expect(result.branch).toMatchObject({
      clinic_id: CLINIC_A,
      name: "Cebu City Branch",
      code: "CEB-001",
      address: "123 Osmena Blvd",
      phone: "09171234567",
      email: null,
      status: "Active",
      opening_hours: openingHours,
      created_by: STAFF_A,
      updated_by: STAFF_A,
    });
    expect(db.tables.branches).toHaveLength(1);
  });

  it.each([
    {
      label: "whitespace-only name",
      input: { name: "   ", code: "C1", address: "Addr", phone: "123", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "whitespace-only code",
      input: { name: "Main", code: "   ", address: "Addr", phone: "123", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "whitespace-only address",
      input: { name: "Main", code: "C1", address: "  ", phone: "123", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "whitespace-only phone",
      input: { name: "Main", code: "C1", address: "Addr", phone: "  ", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "name exceeding 150 chars",
      input: {
        name: "A".repeat(151),
        code: "C1",
        address: "Addr",
        phone: "123",
        email: "",
      },
      expected: "The branch name or code is too long.",
    },
    {
      label: "code exceeding 50 chars",
      input: {
        name: "Main",
        code: "C".repeat(51),
        address: "Addr",
        phone: "123",
        email: "",
      },
      expected: "The branch name or code is too long.",
    },
    {
      label: "invalid status",
      input: {
        name: "Main",
        code: "C1",
        address: "Addr",
        phone: "123",
        email: "",
        status: "Archived" as unknown as BranchStatus,
      },
      expected: "Invalid branch status.",
    },
  ])(
    "S2.1.1:T2 [NG] — createBranch rejects invalid input ($label)",
    async ({ input, expected }) => {
      const db = installInMemorySupabase({
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
        branches: [],
      });

      await expect(callAction(createBranch(input))).rejects.toThrow(expected);
      expect(db.tables.branches).toHaveLength(0);
    },
  );

  it("S2.1.1:T3 [NG] — createBranch rejects duplicate (clinic_id, code) and lookup failures", async () => {
    const dupDb = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, code: "DUP-01" }],
    });

    await expect(
      callAction(createBranch({
        name: "Duplicate",
        code: "DUP-01",
        address: "Addr",
        phone: "09170000000",
        email: "",
      })),
    ).rejects.toThrow("This branch code is already in use.");
    expect(dupDb.tables.branches).toHaveLength(1);

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
        branches: [],
      },
      { errors: { "branches:select": "DB lookup failed" } },
    );

    await expect(
      callAction(createBranch({
        name: "Lookup Err",
        code: "ERR-01",
        address: "Addr",
        phone: "09170000000",
        email: "",
      })),
    ).rejects.toThrow("Unable to validate the branch code.");
  });

  it("S2.1.1:T4 [NG] — NG-Auth rejects unauthenticated, platform_admin, and staff lacking branch.create", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_VIEW_ONLY),
      branches: [],
    });

    const validPayload = {
      name: "Blocked",
      code: "BLK-1",
      address: "Addr",
      phone: "09170000000",
      email: "",
    };

    // Missing branch.create
    await expect(callAction(createBranch(validPayload))).rejects.toThrow(
      'You do not have permission ("branch.create")',
    );

    // platform_admin
    mockPlatformAdminContext(ADMIN_USER);
    await expect(callAction(createBranch(validPayload))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    // Unauthenticated
    vi.mocked(getCurrentStaff).mockRejectedValueOnce(nextRedirectError("/login"));
    await expect(callAction(createBranch(validPayload))).rejects.toThrow("NEXT_REDIRECT");

    expect(db.tables.branches).toHaveLength(0);
  });

  it("S2.1.1:T5 [OK] — cross-clinic code isolation allows Clinic A to reuse Clinic B's code and ignores extra runtime clinic_id", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
      branches: [
        {
          id: BRANCH_B1,
          clinic_id: CLINIC_B,
          name: "Clinic B Main",
          code: "MAIN-01",
          address: "B St",
          phone: "09170000002",
          email: null,
          status: "Active",
        },
      ],
    });

    const extraInput = {
      name: "Clinic A Main",
      code: "MAIN-01",
      address: "A St",
      phone: "09170000001",
      email: "a@example.invalid",
      clinic_id: CLINIC_B,
    };

    const result = await callAction(createBranch(extraInput));
    expect(result.success).toBe(true);
    expect(result.branch.clinic_id).toBe(CLINIC_A);
    expect(db.tables.branches).toHaveLength(2);
    expect(db.tables.branches.find((b) => b.id === BRANCH_B1)?.name).toBe(
      "Clinic B Main",
    );
  });

  it("S2.1.1:T6 [NG] — createBranch hides a raw createRecord insert failure behind the generic message", async () => {
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
        branches: [],
      },
      { errors: { "branches:insert": "duplicate key value violates unique constraint" } },
    );

    await expect(
      callAction(createBranch({
        name: "Race Branch",
        code: "RACE-01",
        address: "Addr",
        phone: "09170000000",
        email: "",
      })),
    ).rejects.toThrow(new Error(DEFAULT_ACTION_ERROR_MESSAGE));
  });

  // ---------------------------------------------------------------------------
  // S2.1.2 — List and view branches
  // ---------------------------------------------------------------------------

  it("S2.1.2:T1 [OK] — getBranches scopes to clinic_id, orders desc, defaults opening_hours, and deduplicates doctors", async () => {
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
      branches: [
        {
          id: BRANCH_A1,
          clinic_id: CLINIC_A,
          name: "Older Branch",
          code: "OLD-1",
          address: "Addr 1",
          phone: "111",
          email: null,
          status: "Active",
          opening_hours: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
        {
          id: BRANCH_A2,
          clinic_id: CLINIC_A,
          name: "Newer Branch",
          code: "NEW-2",
          address: "Addr 2",
          phone: "222",
          email: "new@example.invalid",
          status: "Inactive",
          opening_hours: { Monday: { open: true, start: "09:00", end: "17:00" } },
          created_at: "2026-12-05T00:00:00Z",
          updated_at: "2026-12-05T00:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
        {
          id: BRANCH_B1,
          clinic_id: CLINIC_B,
          name: "Foreign Branch",
          code: "FOR-1",
          address: "Addr B",
          phone: "333",
          email: null,
          status: "Active",
          opening_hours: {},
          created_at: "2026-12-06T00:00:00Z",
          updated_at: "2026-12-06T00:00:00Z",
          created_by: STAFF_B,
          updated_by: STAFF_B,
        },
      ],
      doctor_branches: [
        { id: "db-1", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A1 },
        { id: "db-2", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A1 },
        { id: "db-3", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A2 },
        { id: "db-4", clinic_id: CLINIC_B, branch_id: BRANCH_B1, doctor_id: DOC_B1 },
      ],
    });

    const list = await callAction(getBranches());

    expect(list.map((b) => b.id)).toEqual([BRANCH_A2, BRANCH_A1]);
    expect(list[0].doctors).toBe(0);
    expect(list[1].doctors).toBe(2);
    expect(list[1].opening_hours).toEqual({});
  });

  it("S2.1.2:T2 [NG] — getBranches throws sanitized error on DB failure and denies NG-Auth", async () => {
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
        branches: [],
      },
      { errors: { "branches:select": "connection reset" } },
    );
    await expect(callAction(getBranches())).rejects.toThrow("Unable to load branches.");

    vi.mocked(getCurrentStaff).mockRejectedValueOnce(nextRedirectError("/login"));
    await expect(callAction(getBranches())).rejects.toThrow("NEXT_REDIRECT");

    mockPlatformAdminContext();
    installInMemorySupabase({ branches: [] });
    await expect(callAction(getBranches())).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    mockStaffContext();
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, [], ROLE_VIEW_ONLY),
      branches: [],
    });
    await expect(callAction(getBranches())).rejects.toThrow(
      'You do not have permission ("branch.view")',
    );
  });

  it("S2.1.2:T3 [OK] — getBranchById returns clinic-scoped branch, opening_hours fallback, and deduplicated doctorList", async () => {
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
      branches: [
        {
          id: BRANCH_A1,
          clinic_id: CLINIC_A,
          name: "Makati Branch",
          code: "MKT-01",
          address: "120 Ayala",
          phone: "09171112222",
          email: null,
          status: "Active",
          opening_hours: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          created_by: STAFF_A,
          updated_by: STAFF_A,
        },
      ],
      doctors: [
        {
          id: DOC_A1,
          clinic_id: CLINIC_A,
          name: "Dr. Ana",
          specialty: "General Practice",
          email: null,
          phone: null,
          status: "Active",
        },
        {
          id: DOC_A2,
          clinic_id: CLINIC_A,
          name: "Dr. Ben",
          specialty: "Pediatrics",
          email: "ben@example.invalid",
          phone: "09170001111",
          status: "Inactive",
        },
      ],
      doctor_branches: [
        { id: "db-1", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A1 },
        { id: "db-2", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A1 },
        { id: "db-3", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A2 },
      ],
    });

    const detail = await callAction(getBranchById(BRANCH_A1));

    expect(detail.id).toBe(BRANCH_A1);
    expect(detail.opening_hours).toEqual({});
    expect(detail.doctors).toBe(2);
    expect(detail.doctorList).toEqual([
      {
        id: DOC_A1,
        name: "Dr. Ana",
        specialty: "General Practice",
        email: "",
        phone: "",
        status: "Active",
        branches: [],
      },
      {
        id: DOC_A2,
        name: "Dr. Ben",
        specialty: "Pediatrics",
        email: "ben@example.invalid",
        phone: "09170001111",
        status: "Inactive",
        branches: [],
      },
    ]);
  });

  it("S2.1.2:T4 [NG] — getBranchById rejects invalid ID, DB errors, NG-Auth, and NG-Tenant", async () => {
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
      branches: [{ id: BRANCH_B1, clinic_id: CLINIC_B, name: "Foreign" }],
    });

    await expect(callAction(getBranchById(""))).rejects.toThrow("Invalid branch ID.");
    await expect(
      callAction(getBranchById(123 as unknown as string)),
    ).rejects.toThrow("Invalid branch ID.");
    await expect(callAction(getBranchById(BRANCH_B1))).rejects.toThrow(
      "Branch not found or you are not authorized to access it.",
    );

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
        branches: [],
      },
      { errors: { "branches:select": "db error" } },
    );
    await expect(callAction(getBranchById(BRANCH_A1))).rejects.toThrow(
      "Unable to load branch details.",
    );

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "Mine" }],
      },
      { errors: { "doctor_branches:select": "join error" } },
    );
    await expect(callAction(getBranchById(BRANCH_A1))).rejects.toThrow(
      "Unable to load branch doctors.",
    );

    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, [], ROLE_VIEW_ONLY),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "Mine" }],
    });
    await expect(callAction(getBranchById(BRANCH_A1))).rejects.toThrow(
      'You do not have permission ("branch.view")',
    );
  });

  // ---------------------------------------------------------------------------
  // S2.1.3 — Update a branch
  // ---------------------------------------------------------------------------

  it("S2.1.3:T1 [OK] — updateBranch trims fields, persists updates + updated_by, and keeps code immutable", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.update"]),
      branches: [
        {
          id: BRANCH_A1,
          clinic_id: CLINIC_A,
          name: "Old Name",
          code: "ORIG-01",
          address: "Old Addr",
          phone: "09170000000",
          email: "old@example.invalid",
          status: "Active",
          opening_hours: {},
          updated_by: null,
        },
      ],
    });

    const newHours = {
      Monday: { open: false, start: "09:00", end: "17:00" },
    };

    const result = await callAction(updateBranch(BRANCH_A1, {
      name: "  Updated Name  ",
      code: "TAMPERED-99",
      address: "  New Addr  ",
      phone: "  09181112222  ",
      email: "  ",
      status: "Inactive",
      openingHours: newHours,
    }));

    expect(result).toEqual({ success: true });
    expect(db.tables.branches[0]).toMatchObject({
      id: BRANCH_A1,
      clinic_id: CLINIC_A,
      name: "Updated Name",
      code: "ORIG-01",
      address: "New Addr",
      phone: "09181112222",
      email: null,
      status: "Inactive",
      opening_hours: newHours,
      updated_by: STAFF_A,
    });
  });

  it.each([
    {
      label: "empty branchId",
      branchId: "",
      input: { name: "N", code: "C", address: "A", phone: "1", email: "" },
      expected: "Invalid branch ID.",
    },
    {
      label: "whitespace-only name",
      branchId: BRANCH_A1,
      input: { name: "   ", code: "C", address: "A", phone: "1", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "whitespace-only address",
      branchId: BRANCH_A1,
      input: { name: "N", code: "C", address: "   ", phone: "1", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "whitespace-only phone",
      branchId: BRANCH_A1,
      input: { name: "N", code: "C", address: "A", phone: "   ", email: "" },
      expected: "Please complete all required branch fields.",
    },
    {
      label: "name > 150 chars",
      branchId: BRANCH_A1,
      input: {
        name: "B".repeat(151),
        code: "C",
        address: "A",
        phone: "1",
        email: "",
      },
      expected: "The branch name is too long.",
    },
    {
      label: "invalid status",
      branchId: BRANCH_A1,
      input: {
        name: "N",
        code: "C",
        address: "A",
        phone: "1",
        email: "",
        status: "Suspended" as unknown as BranchStatus,
      },
      expected: "Invalid branch status.",
    },
  ])(
    "S2.1.3:T2 [NG] — updateBranch rejects invalid input ($label)",
    async ({ branchId, input, expected }) => {
      const db = installInMemorySupabase({
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.update"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "Keep" }],
      });

      await expect(callAction(updateBranch(branchId, input))).rejects.toThrow(expected);
      expect(db.tables.branches[0].name).toBe("Keep");
    },
  );

  it("S2.1.3:T3 [NG] — updateBranch maps lookup, 23505 duplicate, and generic DB update errors", async () => {
    const validInput = {
      name: "Name",
      code: "C",
      address: "Addr",
      phone: "123",
      email: "",
    };

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.update"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
      },
      { errors: { "branches:select": "lookup failed" } },
    );
    await expect(callAction(updateBranch(BRANCH_A1, validInput))).rejects.toThrow(
      "Unable to validate the branch.",
    );

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.update"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
      },
      { errors: { "branches:update": { code: "23505", message: "unique violation" } } },
    );
    await expect(callAction(updateBranch(BRANCH_A1, validInput))).rejects.toThrow(
      "A branch with these details already exists.",
    );

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.update"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
      },
      { errors: { "branches:update": "write timeout" } },
    );
    await expect(callAction(updateBranch(BRANCH_A1, validInput))).rejects.toThrow(
      "Unable to save branch changes.",
    );
  });

  it("S2.1.3:T4 [NG] — NG-Auth rejects unauthenticated, platform_admin, and staff lacking branch.update", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_VIEW_ONLY),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "Original" }],
    });

    const input = {
      name: "Changed",
      code: "C",
      address: "A",
      phone: "1",
      email: "",
    };

    await expect(callAction(updateBranch(BRANCH_A1, input))).rejects.toThrow(
      'You do not have permission ("branch.update")',
    );

    vi.mocked(getCurrentStaff).mockRejectedValueOnce(nextRedirectError("/login"));
    await expect(callAction(updateBranch(BRANCH_A1, input))).rejects.toThrow("NEXT_REDIRECT");

    mockPlatformAdminContext();
    await expect(callAction(updateBranch(BRANCH_A1, input))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    expect(db.tables.branches[0].name).toBe("Original");
  });

  it("S2.1.3:T5 [NG] — NG-Tenant rejects Clinic B updating Clinic A branch and leaves DB unchanged", async () => {
    mockStaffContext({ id: STAFF_B, clinic_id: CLINIC_B }, STAFF_B);
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_B, CLINIC_B, ["branch.update"]),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "Clinic A Branch" }],
    });

    await expect(
      callAction(updateBranch(BRANCH_A1, {
        name: "Hijacked",
        code: "C",
        address: "A",
        phone: "1",
        email: "",
      })),
    ).rejects.toThrow("Branch not found or you are not authorized to edit it.");
    expect(db.tables.branches[0].name).toBe("Clinic A Branch");
  });

  // ---------------------------------------------------------------------------
  // S2.1.4 — Activate or deactivate a branch
  // ---------------------------------------------------------------------------

  it("S2.1.4:T1 [OK] — createBranch and updateBranch transition Active and Inactive status without modifying bookings or doctor_branches", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create", "branch.update"]),
      branches: [],
      bookings: [{ id: "bk-1", clinic_id: CLINIC_A, branch_id: BRANCH_A1, status: "Pending" }],
      doctor_branches: [{ id: "db-1", clinic_id: CLINIC_A, branch_id: BRANCH_A1, doctor_id: DOC_A1 }],
    });

    const createdDefault = await callAction(createBranch({
      name: "Default Active",
      code: "ACT-1",
      address: "A",
      phone: "1",
      email: "",
    }));
    expect(createdDefault.branch.status).toBe("Active");

    const createdInactive = await callAction(createBranch({
      name: "Created Inactive",
      code: "INA-1",
      address: "A",
      phone: "1",
      email: "",
      status: "Inactive",
    }));
    expect(createdInactive.branch.status).toBe("Inactive");

    await callAction(updateBranch(createdDefault.branch.id, {
      name: "Default Active",
      code: "ACT-1",
      address: "A",
      phone: "1",
      email: "",
      status: "Inactive",
    }));
    expect(
      db.tables.branches.find((b) => b.id === createdDefault.branch.id)?.status,
    ).toBe("Inactive");

    await callAction(updateBranch(createdDefault.branch.id, {
      name: "Default Active",
      code: "ACT-1",
      address: "A",
      phone: "1",
      email: "",
      status: "Active",
    }));
    expect(
      db.tables.branches.find((b) => b.id === createdDefault.branch.id)?.status,
    ).toBe("Active");
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.doctor_branches).toHaveLength(1);
  });

  it("S2.1.4:T2 [NG] — createBranch and updateBranch reject unsupported status values", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create", "branch.update"]),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" }],
    });

    const badStatus = "Paused" as unknown as BranchStatus;
    await expect(
      callAction(createBranch({
        name: "Bad",
        code: "BAD-1",
        address: "A",
        phone: "1",
        email: "",
        status: badStatus,
      })),
    ).rejects.toThrow("Invalid branch status.");

    await expect(
      callAction(updateBranch(BRANCH_A1, {
        name: "Bad",
        code: "BAD-1",
        address: "A",
        phone: "1",
        email: "",
        status: badStatus,
      })),
    ).rejects.toThrow("Invalid branch status.");
    expect(db.tables.branches).toHaveLength(1);
    expect(db.tables.branches[0].status).toBe("Active");
  });

  it("S2.1.4:T3 [NG] — NG-Auth and NG-Tenant block unauthorized branch status changes", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_VIEW_ONLY),
      ...makePermissionTables(STAFF_B, CLINIC_B, ["branch.update"], "role-b"),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, status: "Active" }],
    });

    await expect(
      callAction(updateBranch(BRANCH_A1, {
        name: "Main",
        code: "M",
        address: "A",
        phone: "1",
        email: "",
        status: "Inactive",
      })),
    ).rejects.toThrow('You do not have permission ("branch.update")');

    mockStaffContext({ id: STAFF_B, clinic_id: CLINIC_B }, STAFF_B);
    await expect(
      callAction(updateBranch(BRANCH_A1, {
        name: "Main",
        code: "M",
        address: "A",
        phone: "1",
        email: "",
        status: "Inactive",
      })),
    ).rejects.toThrow("Branch not found or you are not authorized to edit it.");

    expect(db.tables.branches[0].status).toBe("Active");
  });

  // ---------------------------------------------------------------------------
  // S2.1.5 — Delete a branch
  // ---------------------------------------------------------------------------

  it("S2.1.5:T1 [OK] — deleteBranch hard-deletes a clinic-scoped branch and returns { success: true }", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.delete"]),
      branches: [
        { id: BRANCH_A1, clinic_id: CLINIC_A, name: "To Delete" },
        { id: BRANCH_B1, clinic_id: CLINIC_B, name: "Other Clinic" },
      ],
    });

    const result = await callAction(deleteBranch(BRANCH_A1));

    expect(result).toEqual({ success: true });
    expect(db.tables.branches).toHaveLength(1);
    expect(db.tables.branches[0].id).toBe(BRANCH_B1);
  });

  it("S2.1.5:T2 [NG] — deleteBranch rejects invalid branchId, lookup error, and FK/delete error", async () => {
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.delete"]),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
    });

    await expect(callAction(deleteBranch(""))).rejects.toThrow("Invalid branch ID.");
    await expect(
      callAction(deleteBranch(undefined as unknown as string)),
    ).rejects.toThrow("Invalid branch ID.");

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.delete"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
      },
      { errors: { "branches:select": "lookup failed" } },
    );
    await expect(callAction(deleteBranch(BRANCH_A1))).rejects.toThrow(
      "Unable to find the branch.",
    );

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.delete"]),
        branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
      },
      { errors: { "branches:delete": "violates foreign key constraint" } },
    );
    await expect(callAction(deleteBranch(BRANCH_A1))).rejects.toThrow(
      "Unable to delete this branch. Check whether it has related records.",
    );
  });

  it("S2.1.5:T3 [NG] — NG-Auth denies unauthenticated, platform_admin, and staff lacking branch.delete", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"], ROLE_VIEW_ONLY),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A }],
    });

    await expect(callAction(deleteBranch(BRANCH_A1))).rejects.toThrow(
      'You do not have permission ("branch.delete")',
    );

    mockPlatformAdminContext(ADMIN_USER);
    await expect(callAction(deleteBranch(BRANCH_A1))).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    vi.mocked(getCurrentStaff).mockRejectedValueOnce(nextRedirectError("/login"));
    await expect(callAction(deleteBranch(BRANCH_A1))).rejects.toThrow("NEXT_REDIRECT");

    expect(db.tables.branches).toHaveLength(1);
  });

  it("S2.1.5:T4 [NG] — NG-Tenant denies Clinic B deleting Clinic A branch and leaves row intact", async () => {
    mockStaffContext({ id: STAFF_B, clinic_id: CLINIC_B }, STAFF_B);
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_B, CLINIC_B, ["branch.delete"]),
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, name: "Clinic A Branch" }],
    });

    await expect(callAction(deleteBranch(BRANCH_A1))).rejects.toThrow(
      "Branch not found or you are not authorized to delete it.",
    );
    expect(db.tables.branches).toHaveLength(1);
  });

  // ---------------------------------------------------------------------------
  // S2.1.6 — View branch plan allowance
  // ---------------------------------------------------------------------------

  it.each([
    { label: "null subscription_plan_id", planId: null, expected: 0 },
    { label: "null max_branches", planId: PLAN_NULL_LIMIT, expected: 0 },
    { label: "unlimited (-1)", planId: PLAN_UNLIMITED, expected: -1 },
    { label: "finite limit (5)", planId: PLAN_BASIC, expected: 5 },
  ])(
    "S2.1.6:T1 [OK] — getBranchLimit resolves $label scoped to clinicId",
    async ({ planId, expected }) => {
      installInMemorySupabase({
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
        clinics: [
          { id: CLINIC_A, subscription_plan_id: planId },
          { id: CLINIC_B, subscription_plan_id: PLAN_BASIC },
        ],
        subscription_plans: [
          { id: PLAN_BASIC, max_branches: 5 },
          { id: PLAN_UNLIMITED, max_branches: -1 },
          { id: PLAN_NULL_LIMIT, max_branches: null },
        ],
      });

      const limit = await callAction(getBranchLimit());
      expect(limit).toBe(expected);
    },
  );

  it("S2.1.6:T2 [NG] — getBranchLimit hides raw clinicError and planError messages behind the generic message", async () => {
    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
        clinics: [{ id: CLINIC_A, subscription_plan_id: PLAN_BASIC }],
      },
      { errors: { "clinics:select": "clinics table unavailable" } },
    );
    await expect(callAction(getBranchLimit())).rejects.toThrow(new Error(DEFAULT_ACTION_ERROR_MESSAGE));

    installInMemorySupabase(
      {
        ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.view"]),
        clinics: [{ id: CLINIC_A, subscription_plan_id: PLAN_BASIC }],
        subscription_plans: [{ id: PLAN_BASIC, max_branches: 5 }],
      },
      { errors: { "subscription_plans:select": "plans table unavailable" } },
    );
    await expect(callAction(getBranchLimit())).rejects.toThrow(new Error(DEFAULT_ACTION_ERROR_MESSAGE));
  });

  it("S2.1.6:T3 [NG] — NG-Auth denies unauthenticated, platform_admin, and staff lacking branch.view on getBranchLimit", async () => {
    installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, [], ROLE_VIEW_ONLY),
      clinics: [{ id: CLINIC_A, subscription_plan_id: PLAN_BASIC }],
    });
    await expect(callAction(getBranchLimit())).rejects.toThrow(
      'You do not have permission ("branch.view")',
    );

    mockPlatformAdminContext(ADMIN_USER);
    await expect(callAction(getBranchLimit())).rejects.toThrow(
      "You are not authorized to perform this action.",
    );

    vi.mocked(getCurrentStaff).mockRejectedValueOnce(nextRedirectError("/login"));
    await expect(callAction(getBranchLimit())).rejects.toThrow("NEXT_REDIRECT");
  });

  it("S2.1.6:T4 [OK] — as-is characterization: createBranch succeeds even when clinic branch count already equals max_branches", async () => {
    const db = installInMemorySupabase({
      ...makePermissionTables(STAFF_A, CLINIC_A, ["branch.create"]),
      clinics: [{ id: CLINIC_A, subscription_plan_id: PLAN_BASIC }],
      subscription_plans: [{ id: PLAN_BASIC, max_branches: 1 }],
      branches: [{ id: BRANCH_A1, clinic_id: CLINIC_A, code: "FIRST-01" }],
    });

    const result = await callAction(createBranch({
      name: "Over Limit Branch",
      code: "OVER-02",
      address: "Addr",
      phone: "09170000000",
      email: "",
    }));

    expect(result.success).toBe(true);
    expect(db.tables.branches).toHaveLength(2);
  });
});
