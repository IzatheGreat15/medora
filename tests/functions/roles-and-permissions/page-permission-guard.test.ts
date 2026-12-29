import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth/require-clinic-user", () => ({
  requireClinicUser: vi.fn(),
}));

vi.mock("@/lib/auth/get-current-staff", () => ({
  getCurrentStaff: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));

import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import {
  checkPagePermission,
  getEffectivePermissions,
} from "@/lib/auth/require-permission";
import { ALL_PERMISSION_KEYS } from "@/lib/auth/permissions";
import { updateClinicStaff } from "@/components/settings/actions";
import { updateClinicRole } from "@/app/(dashboard)/settings/roles/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const CLINIC_B = "22222222-2222-2222-2222-222222222222";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const STAFF_OTHER = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const OWNER_A = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ROLE_A = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const ROLE_B = "dddddddd-dddd-dddd-dddd-dddddddddddd";

describe("Server-side page RBAC guard & self-privilege checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const staffAuth = {
      user: { id: STAFF_A } as never,
      staff: {
        id: STAFF_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Elena",
        last_name: "Santos",
        role: "clinic_user" as const,
        clinic_role: "staff" as const,
      },
      clinicId: CLINIC_A,
    };
    vi.mocked(requireClinicUser).mockResolvedValue(staffAuth);
    vi.mocked(getCurrentStaff).mockResolvedValue(staffAuth);
  });

  it("[OK] — checkPagePermission allows clinic staff with the required role permission", async () => {
    installInMemorySupabase({
      roles: [{ id: ROLE_A, clinic_id: CLINIC_A, name: "Branch Viewer" }],
      role_permissions: [{ role_id: ROLE_A, permission_key: "branch.view" }],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_A }],
    });

    const result = await checkPagePermission("branch.view");

    expect(result.allowed).toBe(true);
    expect(result.clinicId).toBe(CLINIC_A);
    expect(result.permissions.has("branch.view")).toBe(true);
  });

  it("[OK] — checkPagePermission grants clinic owner implicit access to all clinic pages", async () => {
    vi.mocked(requireClinicUser).mockResolvedValue({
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
      clinicId: CLINIC_A,
    });
    installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
    });

    const result = await checkPagePermission("role.view");

    expect(result.allowed).toBe(true);
    expect(result.permissions.has("role.view")).toBe(true);
  });

  it("[OK] — getEffectivePermissions grants platform_admin all registered RBAC permissions without clinic_id or staff_roles", async () => {
    installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
    });

    const result = await getEffectivePermissions(
      STAFF_A,
      null,
      "platform_admin",
      null,
    );

    expect(result.size).toBe(ALL_PERMISSION_KEYS.size);
    for (const key of ALL_PERMISSION_KEYS) {
      expect(result.has(key)).toBe(true);
    }
  });

  it("[NG] — getEffectivePermissions returns empty set when clinicId is null for non-platform_admin", async () => {
    installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
    });

    const result = await getEffectivePermissions(
      STAFF_A,
      null,
      "clinic_user",
      "staff",
    );

    expect(result.size).toBe(0);
  });

  it("[NG] — checkPagePermission denies clinic staff lacking the required permission", async () => {
    installInMemorySupabase({
      roles: [{ id: ROLE_A, clinic_id: CLINIC_A, name: "Doctor Viewer" }],
      role_permissions: [{ role_id: ROLE_A, permission_key: "doctor.view" }],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_A }],
    });

    const result = await checkPagePermission("branch.view");

    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.requiredPermission).toBe("branch.view");
    }
  });

  it("[NG] — checkPagePermission ignores cross-clinic roles assigned to staff (NG-Tenant)", async () => {
    installInMemorySupabase({
      roles: [{ id: ROLE_B, clinic_id: CLINIC_B, name: "Clinic B Branch Viewer" }],
      role_permissions: [{ role_id: ROLE_B, permission_key: "branch.view" }],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_B }],
    });

    const result = await checkPagePermission("branch.view");

    expect(result.allowed).toBe(false);
  });

  it("[NG] — checkPagePermission propagates auth/session redirect when caller is unauthenticated or platform_admin (NG-Auth)", async () => {
    vi.mocked(requireClinicUser).mockRejectedValue(
      new Error("NEXT_REDIRECT:/login"),
    );

    await expect(checkPagePermission("branch.view")).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
  });

  it("[NG] — updateClinicStaff rejects self-editing staff account", async () => {
    installInMemorySupabase({
      staff: [
        { id: STAFF_A, clinic_id: CLINIC_A, clinic_role: "staff" },
        { id: STAFF_OTHER, clinic_id: CLINIC_A, clinic_role: "staff" },
      ],
      roles: [{ id: ROLE_A, clinic_id: CLINIC_A, name: "Staff Manager" }],
      role_permissions: [
        { role_id: ROLE_A, permission_key: "staff.update" },
        { role_id: ROLE_A, permission_key: "role.view" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_A }],
    });

    await expect(
      callAction(updateClinicStaff({
        id: STAFF_A,
        name: "Elena Santos",
        email: "elena@example.com",
        roleIds: [ROLE_A],
      })),
    ).rejects.toThrow(/cannot edit your own staff account/i);
  });

  it("[NG] — updateClinicStaff rejects assigning roleIds without role.view permission", async () => {
    installInMemorySupabase({
      staff: [
        { id: STAFF_A, clinic_id: CLINIC_A, clinic_role: "staff" },
        { id: STAFF_OTHER, clinic_id: CLINIC_A, clinic_role: "staff" },
      ],
      roles: [{ id: ROLE_A, clinic_id: CLINIC_A, name: "Staff Editor Only" }],
      role_permissions: [{ role_id: ROLE_A, permission_key: "staff.update" }],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_A }],
    });

    await expect(
      callAction(updateClinicStaff({
        id: STAFF_OTHER,
        name: "Carlos Reyes",
        email: "carlos@example.com",
        roleIds: [ROLE_A],
      })),
    ).rejects.toThrow(/role\.view/i);
  });

  it("[NG] — updateClinicRole rejects non-owner editing a role assigned to themselves", async () => {
    installInMemorySupabase({
      roles: [{ id: ROLE_A, clinic_id: CLINIC_A, name: "Self Role" }],
      role_permissions: [{ role_id: ROLE_A, permission_key: "role.update" }],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_A }],
    });

    await expect(
      callAction(updateClinicRole({
        id: ROLE_A,
        name: "Escalated Role",
        permissions: ["role.update", "clinic_settings.update"],
      })),
    ).rejects.toThrow(/cannot edit a role currently assigned to your own account/i);
  });
});
