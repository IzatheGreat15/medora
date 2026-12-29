import "server-only";
import type { User } from "@supabase/supabase-js";
import { getCurrentStaff } from "./get-current-staff";
import { requireClinicUser } from "./require-clinic-user";
import type { DashboardStaff } from "./types";
import {
  ALL_PERMISSION_KEYS,
  aggregateRolePermissions,
  isValidPermissionKey,
  type PermissionKey,
} from "./permissions";
import { createSupabaseAdmin } from "../supabase/admin";
import { ActionError } from "../actions/result";

/**
 * Evaluates a staff member's effective permissions as the unique union across
 * all roles assigned to them within their clinic_id. Platform admins and
 * clinic owners implicitly receive all registered permissions.
 */
export async function getEffectivePermissions(
  staffId: string,
  clinicId: string | null,
  staffRole?: "clinic_user" | "platform_admin",
  clinicRole?: "owner" | "manager" | "staff" | null,
): Promise<Set<PermissionKey>> {
  if (staffRole === "platform_admin" || clinicRole === "owner") {
    return new Set(ALL_PERMISSION_KEYS);
  }

  if (!clinicId) {
    return new Set<PermissionKey>();
  }

  const admin = createSupabaseAdmin();

  const { data: staffRoleRows, error: staffRolesError } = await admin
    .from("staff_roles")
    .select("role_id")
    .eq("staff_id", staffId);

  if (staffRolesError) {
    throw new Error(staffRolesError.message);
  }

  const assignedRoleIds = Array.from(
    new Set(
      (staffRoleRows ?? [])
        .map((row) => row.role_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  if (assignedRoleIds.length === 0) {
    return new Set<PermissionKey>();
  }

  const { data: clinicRoleRows, error: rolesError } = await admin
    .from("roles")
    .select("id")
    .eq("clinic_id", clinicId)
    .in("id", assignedRoleIds);

  if (rolesError) {
    throw new Error(rolesError.message);
  }

  const clinicRoleIds = (clinicRoleRows ?? [])
    .map((row) => row.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  if (clinicRoleIds.length === 0) {
    return new Set<PermissionKey>();
  }

  const { data: permissionRows, error: permissionsError } = await admin
    .from("role_permissions")
    .select("permission_key")
    .in("role_id", clinicRoleIds);

  if (permissionsError) {
    throw new Error(permissionsError.message);
  }

  const validKeys = (permissionRows ?? [])
    .map((row) => row.permission_key)
    .filter((key): key is PermissionKey =>
      typeof key === "string" && isValidPermissionKey(key),
    );

  return aggregateRolePermissions([validKeys]);
}

/**
 * Authorizes a clinic user for a specific clinic-scoped permission key,
 * returning the narrowed staff context and Supabase admin client.
 */
export async function requirePermission(
  permission: PermissionKey,
  unauthorizedMessage = "You are not authorized to perform this action.",
) {
  const { user, staff } = await getCurrentStaff();

  if (!user || !staff || staff.role !== "clinic_user" || !staff.clinic_id) {
    throw new ActionError(unauthorizedMessage);
  }

  const effectivePermissions = await getEffectivePermissions(
    staff.id,
    staff.clinic_id,
    staff.role,
    staff.clinic_role,
  );

  if (!effectivePermissions.has(permission)) {
    throw new ActionError(
      `You do not have permission ("${permission}") to perform this action.`,
    );
  }

  return {
    user,
    staff,
    clinicId: staff.clinic_id,
    // Writes through this client are attributed to the caller in audit_logs.
    admin: createSupabaseAdmin({ actorId: staff.id }),
  };
}

export type PagePermissionResult =
  | {
      allowed: true;
      user: User;
      staff: DashboardStaff;
      clinicId: string;
      permissions: Set<PermissionKey>;
    }
  | {
      allowed: false;
      user: User;
      staff: DashboardStaff;
      clinicId: string;
      permissions: Set<PermissionKey>;
      requiredPermission: PermissionKey;
    };

/**
 * Verifies clinic user authentication, active/trial clinic access, and
 * whether the caller holds the required page-level permission.
 */
export async function checkPagePermission(
  permission: PermissionKey,
): Promise<PagePermissionResult> {
  const { user, staff, clinicId } = await requireClinicUser();
  const permissions = await getEffectivePermissions(
    staff.id,
    clinicId,
    staff.role,
    staff.clinic_role,
  );

  if (!permissions.has(permission)) {
    return {
      allowed: false,
      user,
      staff,
      clinicId,
      permissions,
      requiredPermission: permission,
    };
  }

  return {
    allowed: true,
    user,
    staff,
    clinicId,
    permissions,
  };
}
