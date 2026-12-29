// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import {
  createBranch,
  deleteBranch,
  getBranchById,
  getBranches,
  updateBranch,
} from "@/app/(dashboard)/branches/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROLE_VIEW_CREATE = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ROLE_UPDATE_DEL = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const BRANCH_1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";

describe("Branch actions RBAC guard enforcement (S9.1.3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: STAFF_A } as never,
      staff: {
        id: STAFF_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Elena",
        last_name: "Santos",
        role: "clinic_user",
        clinic_role: "staff",
      },
    });
  });

  it("S9.1.3:T3 [OK] — staff member with combined multi-role branch.* permissions can view, create, update, and delete branches in clinic_id", async () => {
    const db = installInMemorySupabase({
      roles: [
        { id: ROLE_VIEW_CREATE, clinic_id: CLINIC_A, name: "Viewer Creator" },
        { id: ROLE_UPDATE_DEL, clinic_id: CLINIC_A, name: "Editor Deleter" },
      ],
      role_permissions: [
        { role_id: ROLE_VIEW_CREATE, permission_key: "branch.view" },
        { role_id: ROLE_VIEW_CREATE, permission_key: "branch.create" },
        { role_id: ROLE_UPDATE_DEL, permission_key: "branch.update" },
        { role_id: ROLE_UPDATE_DEL, permission_key: "branch.delete" },
      ],
      staff_roles: [
        { staff_id: STAFF_A, role_id: ROLE_VIEW_CREATE },
        { staff_id: STAFF_A, role_id: ROLE_UPDATE_DEL },
      ],
      branches: [
        {
          id: BRANCH_1,
          clinic_id: CLINIC_A,
          name: "Makati Main",
          code: "MKT-01",
          address: "120 Ayala Ave",
          phone: "0288120000",
          email: "makati@clinic.test",
          status: "Active",
          opening_hours: null,
        },
      ],
      doctor_branches: [],
    });

    const list = await callAction(getBranches());
    expect(list).toHaveLength(1);

    const detail = await callAction(getBranchById(BRANCH_1));
    expect(detail.name).toBe("Makati Main");

    const created = await callAction(createBranch({
      name: "BGC Clinic",
      code: "BGC-02",
      address: "High Street",
      phone: "0288450000",
      email: "bgc@clinic.test",
      status: "Active",
    }));
    expect(created.success).toBe(true);

    await callAction(updateBranch(BRANCH_1, {
      name: "Makati Updated",
      code: "MKT-01",
      address: "120 Ayala Ave",
      phone: "0288120000",
      email: "makati@clinic.test",
      status: "Active",
    }));
    expect(db.tables.branches.find((b) => b.id === BRANCH_1)?.name).toBe(
      "Makati Updated",
    );

    await callAction(deleteBranch(BRANCH_1));
    expect(db.tables.branches.some((b) => b.id === BRANCH_1)).toBe(false);
  });

  it("S9.1.3:T4 [NG] — staff member with 0 roles or missing branch.* permission is denied across branch actions", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      branches: [
        {
          id: BRANCH_1,
          clinic_id: CLINIC_A,
          name: "Makati Main",
          code: "MKT-01",
          address: "120 Ayala Ave",
          phone: "0288120000",
          email: "makati@clinic.test",
          status: "Active",
        },
      ],
      doctor_branches: [],
    });

    await expect(callAction(getBranches())).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(getBranchById(BRANCH_1))).rejects.toThrow(
      /authorized|permission/i,
    );
    await expect(
      callAction(createBranch({
        name: "Blocked",
        code: "BLK-01",
        address: "Nowhere",
        phone: "0288000000",
        email: "blk@clinic.test",
        status: "Active",
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(updateBranch(BRANCH_1, {
        name: "Blocked Edit",
        code: "MKT-01",
        address: "120 Ayala Ave",
        phone: "0288120000",
        email: "makati@clinic.test",
        status: "Active",
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(deleteBranch(BRANCH_1))).rejects.toThrow(
      /authorized|permission/i,
    );

    expect(db.tables.branches).toHaveLength(1);
    expect(db.tables.branches[0].name).toBe("Makati Main");
  });
});
