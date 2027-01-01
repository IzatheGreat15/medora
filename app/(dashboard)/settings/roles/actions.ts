"use server";

import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";
import "server-only";
import { revalidatePath } from "next/cache";
import { isValidPermissionKey, type PermissionKey } from "@/lib/auth/permissions";
import {
  getEffectivePermissions,
  requirePermission,
} from "@/lib/auth/require-permission";
import type { DashboardStaff } from "@/lib/auth/types";

export type ClinicRole = {
  id: string;
  clinic_id: string;
  name: string;
  permissions: PermissionKey[];
  permissionCount: number;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
  updated_by?: string;
};

export type CreateRoleInput = {
  name: string;
  permissions: string[];
};

export type UpdateRoleInput = {
  id: string;
  name: string;
  permissions: string[];
};

function validateAndNormalizeRoleInput(
  nameRaw: string,
  permissionsRaw: string[],
): { name: string; permissions: PermissionKey[] } {
  const name = typeof nameRaw === "string" ? nameRaw.trim() : "";

  if (!name) {
    throw new ActionError("Role name is required.");
  }

  if (name.length > 80) {
    throw new ActionError("Role name must be 80 characters or fewer.");
  }

  const uniqueKeys = Array.from(
    new Set(Array.isArray(permissionsRaw) ? permissionsRaw : []),
  );

  for (const key of uniqueKeys) {
    if (typeof key !== "string" || !isValidPermissionKey(key)) {
      throw new ActionError(`Invalid permission key: ${String(key)}`);
    }
  }

  return {
    name,
    permissions: uniqueKeys as PermissionKey[],
  };
}

/**
 * Ensures non-owner callers only grant permissions they already hold.
 */
async function assertCallerHoldsRequestedPermissions(
  staff: DashboardStaff,
  clinicId: string,
  requestedPermissions: PermissionKey[],
) {
  if (staff.clinic_role === "owner" || requestedPermissions.length === 0) {
    return;
  }

  const callerPermissions = await getEffectivePermissions(
    staff.id,
    clinicId,
    staff.role,
    staff.clinic_role,
  );
  const disallowed = requestedPermissions.filter(
    (permission) => !callerPermissions.has(permission),
  );

  if (disallowed.length > 0) {
    throw new ActionError(
      `You cannot grant permissions you do not hold (${disallowed.join(", ")}).`,
    );
  }
}

/**
 * Lists all custom roles belonging to the caller's clinic with permission keys and counts.
 */
export async function getClinicRoles(): Promise<ActionResult<ClinicRole[]>> {
  return runAction(async () => {
    const { admin, clinicId } = await requirePermission("role.view");

    const { data: roleRows, error: rolesError } = await admin
      .from("roles")
      .select("id, clinic_id, name, created_at, updated_at")
      .eq("clinic_id", clinicId)
      .order("name", { ascending: true });

    if (rolesError) {
      throw new Error(rolesError.message);
    }

    const roles = roleRows ?? [];
    const roleIds = roles.map((r) => r.id);

    let permRows: { role_id: string; permission_key: string }[] = [];
    if (roleIds.length > 0) {
      const { data, error: permError } = await admin
        .from("role_permissions")
        .select("role_id, permission_key")
        .in("role_id", roleIds);

      if (permError) {
        throw new Error(permError.message);
      }

      permRows = (data ?? []) as { role_id: string; permission_key: string }[];
    }

    const permsByRole = new Map<string, PermissionKey[]>();
    for (const row of permRows) {
      if (!isValidPermissionKey(row.permission_key)) continue;
      const existing = permsByRole.get(row.role_id) ?? [];
      existing.push(row.permission_key);
      permsByRole.set(row.role_id, existing);
    }

    return roles.map((role) => {
      const permissions = permsByRole.get(role.id) ?? [];
      return {
        id: role.id,
        clinic_id: role.clinic_id,
        name: role.name,
        permissions,
        permissionCount: permissions.length,
        created_at: role.created_at,
        updated_at: role.updated_at,
      };
    });
  });
}

/**
 * Fetches a single role scoped to the caller's clinic.
 */
export async function getClinicRoleById(roleId: string): Promise<ActionResult<ClinicRole>> {
  return runAction(async () => {
    const { admin, clinicId } = await requirePermission("role.view");

    const { data: role, error } = await admin
      .from("roles")
      .select("id, clinic_id, name, created_at, updated_at")
      .eq("id", roleId)
      .eq("clinic_id", clinicId)
      .maybeSingle();

    if (error || !role) {
      throw new ActionError("Role not found.");
    }

    const { data: permRows, error: permError } = await admin
      .from("role_permissions")
      .select("permission_key")
      .eq("role_id", role.id);

    if (permError) {
      throw new Error(permError.message);
    }

    const permissions = (permRows ?? [])
      .map((r) => r.permission_key)
      .filter((k): k is PermissionKey =>
        typeof k === "string" && isValidPermissionKey(k),
      );

    return {
      id: role.id,
      clinic_id: role.clinic_id,
      name: role.name,
      permissions,
      permissionCount: permissions.length,
      created_at: role.created_at,
      updated_at: role.updated_at,
    };
  });
}

/**
 * Creates a clinic-scoped role and its assigned hardcoded permission keys.
 */
export async function createClinicRole(input: CreateRoleInput) {
  return runAction(async () => {
    const { admin, clinicId, staff } = await requirePermission("role.create");
    const { name, permissions } = validateAndNormalizeRoleInput(
      input.name,
      input.permissions,
    );

    await assertCallerHoldsRequestedPermissions(staff, clinicId, permissions);

    const { data: existingRoles, error: dupError } = await admin
      .from("roles")
      .select("id, name")
      .eq("clinic_id", clinicId);

    if (dupError) {
      throw new Error(dupError.message);
    }

    const duplicate = (existingRoles ?? []).some(
      (r) => String(r.name ?? "").trim().toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      throw new ActionError(`A role named "${name}" already exists in this clinic.`);
    }

    const { data: createdRole, error: insertError } = await admin
      .from("roles")
      .insert({
        clinic_id: clinicId,
        name,
        created_by: staff.id,
        updated_by: staff.id,
      })
      .select()
      .single();

    if (insertError || !createdRole) {
      if (insertError) {
        console.error("Failed to create role:", insertError.message);
      }
      throw new ActionError("Failed to create role.");
    }

    if (permissions.length > 0) {
      const { error: permError } = await admin.from("role_permissions").insert(
        permissions.map((permission_key) => ({
          role_id: createdRole.id,
          permission_key,
        })),
      );

      if (permError) {
        await admin
          .from("roles")
          .delete()
          .eq("id", createdRole.id)
          .eq("clinic_id", clinicId);
        throw new Error(permError.message);
      }
    }

    revalidatePath("/settings/roles");
    revalidatePath("/settings/staff");

    return {
      ...createdRole,
      permissions,
      permissionCount: permissions.length,
    };
  });
}

/**
 * Updates an existing clinic-scoped role's name and assigned permissions.
 */
export async function updateClinicRole(input: UpdateRoleInput) {
  return runAction(async () => {
    const { admin, clinicId, staff } = await requirePermission("role.update");
    const { name, permissions } = validateAndNormalizeRoleInput(
      input.name,
      input.permissions,
    );

    const { data: existing, error: existingError } = await admin
      .from("roles")
      .select("id")
      .eq("id", input.id)
      .eq("clinic_id", clinicId)
      .maybeSingle();

    if (existingError || !existing) {
      throw new ActionError("Role not found.");
    }

    if (staff.clinic_role !== "owner") {
      const { data: selfAssigned, error: selfAssignError } = await admin
        .from("staff_roles")
        .select("role_id")
        .eq("staff_id", staff.id)
        .eq("role_id", input.id)
        .maybeSingle();

      if (selfAssignError) {
        throw new Error(selfAssignError.message);
      }

      if (selfAssigned) {
        throw new ActionError(
          "You cannot edit a role currently assigned to your own account.",
        );
      }
    }

    await assertCallerHoldsRequestedPermissions(staff, clinicId, permissions);

    const { data: clinicRoles, error: listError } = await admin
      .from("roles")
      .select("id, name")
      .eq("clinic_id", clinicId);

    if (listError) {
      throw new Error(listError.message);
    }

    const duplicate = (clinicRoles ?? []).some(
      (r) =>
        r.id !== input.id &&
        String(r.name ?? "").trim().toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      throw new ActionError(`A role named "${name}" already exists in this clinic.`);
    }

    const { error: updateError } = await admin
      .from("roles")
      .update({
        name,
        updated_by: staff.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.id)
      .eq("clinic_id", clinicId);

    if (updateError) {
      throw new Error(updateError.message);
    }

    const { error: deletePermsError } = await admin
      .from("role_permissions")
      .delete()
      .eq("role_id", input.id);

    if (deletePermsError) {
      throw new Error(deletePermsError.message);
    }

    if (permissions.length > 0) {
      const { error: insertPermsError } = await admin
        .from("role_permissions")
        .insert(
          permissions.map((permission_key) => ({
            role_id: input.id,
            permission_key,
          })),
        );

      if (insertPermsError) {
        throw new Error(insertPermsError.message);
      }
    }

    revalidatePath("/settings/roles");
    revalidatePath("/settings/staff");
    revalidatePath("/", "layout");

    return { success: true };
  });
}

/**
 * Deletes a clinic-scoped role (cascading role_permissions and staff_roles).
 */
export async function deleteClinicRole(roleId: string) {
  return runAction(async () => {
    const { admin, clinicId, staff } = await requirePermission("role.delete");

    const { data: existing, error: existingError } = await admin
      .from("roles")
      .select("id")
      .eq("id", roleId)
      .eq("clinic_id", clinicId)
      .maybeSingle();

    if (existingError || !existing) {
      throw new ActionError("Role not found.");
    }

    if (staff.clinic_role !== "owner") {
      const { data: selfAssigned, error: selfAssignError } = await admin
        .from("staff_roles")
        .select("role_id")
        .eq("staff_id", staff.id)
        .eq("role_id", roleId)
        .maybeSingle();

      if (selfAssignError) {
        throw new Error(selfAssignError.message);
      }

      if (selfAssigned) {
        throw new ActionError(
          "You cannot delete a role currently assigned to your own account.",
        );
      }
    }

    const { error: deleteError } = await admin
      .from("roles")
      .delete()
      .eq("id", roleId)
      .eq("clinic_id", clinicId);

    if (deleteError) {
      throw new Error(deleteError.message);
    }

    revalidatePath("/settings/roles");
    revalidatePath("/settings/staff");
    revalidatePath("/", "layout");

    return { success: true };
  });
}
