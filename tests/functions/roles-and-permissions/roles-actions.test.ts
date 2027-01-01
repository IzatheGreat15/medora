// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import {
  createClinicRole,
  deleteClinicRole,
  getClinicRoleById,
  getClinicRoles,
  updateClinicRole,
} from "@/app/(dashboard)/settings/roles/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const CLINIC_B = "22222222-2222-2222-2222-222222222222";
const OWNER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OWNER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ROLE_A1 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const ROLE_B1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";

function mockClinicAUser() {
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: { id: OWNER_A } as never,
    staff: {
      id: OWNER_A,
      clinic_id: CLINIC_A,
      clinic_name: "Clinic A",
      first_name: "Ana",
      last_name: "Cruz",
      role: "clinic_user",
      clinic_role: "owner",
    },
  });
}

describe("Clinic roles CRUD server actions (S9.1.1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClinicAUser();
  });

  it("S9.1.1:T2 [OK] — getClinicRoles returns roles scoped to clinic_id with permission counts and keys", async () => {
    installInMemorySupabase({
      roles: [
        {
          id: ROLE_A1,
          clinic_id: CLINIC_A,
          name: "Branch Manager",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
        {
          id: ROLE_B1,
          clinic_id: CLINIC_B,
          name: "Other Clinic Role",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ],
      role_permissions: [
        { role_id: ROLE_A1, permission_key: "branch.view" },
        { role_id: ROLE_A1, permission_key: "branch.update" },
        { role_id: ROLE_B1, permission_key: "branch.delete" },
      ],
    });

    const roles = await callAction(getClinicRoles());

    expect(roles).toHaveLength(1);
    expect(roles[0]).toMatchObject({
      id: ROLE_A1,
      name: "Branch Manager",
      permissionCount: 2,
    });
    expect(roles[0].permissions).toEqual(
      expect.arrayContaining(["branch.view", "branch.update"]),
    );
  });

  it("S9.1.1:T3 [OK] — createClinicRole inserts role scoped to clinic_id and role_permissions", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
    });

    const created = await callAction(createClinicRole({
      name: "  Branch Creator  ",
      permissions: ["branch.view", "branch.create"],
    }));

    expect(created).toMatchObject({
      name: "Branch Creator",
      clinic_id: CLINIC_A,
      created_by: OWNER_A,
      updated_by: OWNER_A,
    });
    expect(db.tables.roles).toHaveLength(1);
    expect(db.tables.role_permissions).toHaveLength(2);
    expect(revalidatePath).toHaveBeenCalledWith("/settings/roles");
  });

  it("S9.1.1:T4 [NG] — createClinicRole rejects empty or whitespace-only role name without DB write", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
    });

    await expect(
      callAction(createClinicRole({ name: "   ", permissions: ["branch.view"] })),
    ).rejects.toThrow(/role name/i);
    expect(db.tables.roles).toHaveLength(0);
    expect(db.tables.role_permissions).toHaveLength(0);
  });

  it("S9.1.1:T5 [NG] — createClinicRole rejects case-insensitive duplicate role name in same clinic", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_A1, clinic_id: CLINIC_A, name: "Branch Manager" }],
      role_permissions: [],
    });

    await expect(
      callAction(createClinicRole({ name: "branch manager", permissions: ["branch.view"] })),
    ).rejects.toThrow(/already exists|duplicate/i);
    expect(db.tables.roles).toHaveLength(1);
  });

  it("S9.1.1:T6 [NG] — createClinicRole rejects unknown permission_key without DB write", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
    });

    await expect(
      callAction(createClinicRole({ name: "Custom", permissions: ["branch.hack"] })),
    ).rejects.toThrow(/invalid permission|unknown permission/i);
    expect(db.tables.roles).toHaveLength(0);
    expect(db.tables.role_permissions).toHaveLength(0);
  });

  it("S9.1.1:T7 [OK] — updateClinicRole updates name, syncs role_permissions, and sets updated_by", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_A1, clinic_id: CLINIC_A, name: "Old Role" }],
      role_permissions: [{ role_id: ROLE_A1, permission_key: "branch.view" }],
    });

    await callAction(updateClinicRole({
      id: ROLE_A1,
      name: "Branch Editor",
      permissions: ["branch.view", "branch.update"],
    }));

    expect(db.tables.roles[0]).toMatchObject({
      id: ROLE_A1,
      name: "Branch Editor",
      updated_by: OWNER_A,
    });
    expect(db.tables.role_permissions.map((r) => r.permission_key).sort()).toEqual([
      "branch.update",
      "branch.view",
    ]);
  });

  it("S9.1.1:T8 [OK] — deleteClinicRole removes role scoped to clinic_id without orphan errors", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_A1, clinic_id: CLINIC_A, name: "Temp Role" }],
      role_permissions: [{ role_id: ROLE_A1, permission_key: "branch.view" }],
      staff_roles: [{ staff_id: OWNER_A, role_id: ROLE_A1 }],
    });

    await callAction(deleteClinicRole(ROLE_A1));

    expect(db.tables.roles).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledWith("/settings/roles");
  });

  it("S9.1.1:T9 [NG] — unauthenticated caller or platform_admin is denied across role actions", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_A1, clinic_id: CLINIC_A, name: "Branch Manager" }],
      role_permissions: [],
    });

    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: "admin-1" } as never,
      staff: {
        id: "admin-1",
        clinic_id: null,
        clinic_name: "Medora",
        first_name: "Platform",
        last_name: "Admin",
        role: "platform_admin",
        clinic_role: null,
      },
    });

    await expect(callAction(getClinicRoles())).rejects.toThrow(/authorized/i);
    await expect(
      callAction(createClinicRole({ name: "Rogue", permissions: ["branch.view"] })),
    ).rejects.toThrow(/authorized/i);
    await expect(
      callAction(updateClinicRole({ id: ROLE_A1, name: "Edited", permissions: [] })),
    ).rejects.toThrow(/authorized/i);
    await expect(callAction(deleteClinicRole(ROLE_A1))).rejects.toThrow(/authorized/i);
    expect(db.tables.roles).toHaveLength(1);
  });

  it("S9.1.1:T10 [NG] — Clinic B caller cannot read, update, or delete Clinic A role", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_A1, clinic_id: CLINIC_A, name: "Clinic A Role" }],
      role_permissions: [{ role_id: ROLE_A1, permission_key: "branch.view" }],
    });

    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: OWNER_B } as never,
      staff: {
        id: OWNER_B,
        clinic_id: CLINIC_B,
        clinic_name: "Clinic B",
        first_name: "Ben",
        last_name: "Lee",
        role: "clinic_user",
        clinic_role: "owner",
      },
    });

    await expect(callAction(getClinicRoleById(ROLE_A1))).rejects.toThrow(/not found|authorized/i);
    await expect(
      callAction(updateClinicRole({ id: ROLE_A1, name: "Hijacked", permissions: [] })),
    ).rejects.toThrow(/not found|authorized/i);
    await expect(callAction(deleteClinicRole(ROLE_A1))).rejects.toThrow(/not found|authorized/i);
    expect(db.tables.roles[0].name).toBe("Clinic A Role");
  });

  it("S9.1.1:T19 [NG] — non-owner cannot grant unheld permissions or edit/delete a role assigned to themselves", async () => {
    const STAFF_A1 = "12121212-1212-1212-1212-121212121212";
    const ROLE_SELF = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
    const ROLE_OTHER = "ffffffff-ffff-ffff-ffff-ffffffffffff";

    const db = installInMemorySupabase({
      roles: [
        { id: ROLE_SELF, clinic_id: CLINIC_A, name: "Self Role" },
        { id: ROLE_OTHER, clinic_id: CLINIC_A, name: "Other Role" },
      ],
      role_permissions: [
        { role_id: ROLE_SELF, permission_key: "role.view" },
        { role_id: ROLE_SELF, permission_key: "role.create" },
        { role_id: ROLE_SELF, permission_key: "role.update" },
        { role_id: ROLE_SELF, permission_key: "role.delete" },
        { role_id: ROLE_OTHER, permission_key: "branch.view" },
      ],
      staff_roles: [{ staff_id: STAFF_A1, role_id: ROLE_SELF }],
    });

    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: STAFF_A1 } as never,
      staff: {
        id: STAFF_A1,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Elena",
        last_name: "Santos",
        role: "clinic_user",
        clinic_role: "staff",
      },
    });

    await expect(
      callAction(createClinicRole({
        name: "Escalated Role",
        permissions: ["branch.view", "clinic_settings.update"],
      })),
    ).rejects.toThrow(/cannot grant permissions you do not hold/i);

    await expect(
      callAction(updateClinicRole({
        id: ROLE_OTHER,
        name: "Other Role Escalated",
        permissions: ["doctor.delete"],
      })),
    ).rejects.toThrow(/cannot grant permissions you do not hold/i);

    await expect(
      callAction(updateClinicRole({
        id: ROLE_SELF,
        name: "Self Edited",
        permissions: ["role.view"],
      })),
    ).rejects.toThrow(/currently assigned to your own account/i);

    await expect(callAction(deleteClinicRole(ROLE_SELF))).rejects.toThrow(
      /currently assigned to your own account/i,
    );

    expect(db.tables.roles).toHaveLength(2);
    expect(db.tables.roles.find((r) => r.id === ROLE_OTHER)?.name).toBe("Other Role");
    expect(db.tables.role_permissions.filter((p) => p.role_id === ROLE_OTHER)).toEqual([
      { role_id: ROLE_OTHER, permission_key: "branch.view" },
    ]);
  });
});
