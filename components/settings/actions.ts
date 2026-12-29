
"use server";


import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";
import { revalidatePath } from "next/cache";
import { isValidPermissionKey } from "@/lib/auth/permissions";
import {
    getEffectivePermissions,
    requirePermission,
} from "@/lib/auth/require-permission";
import type { DashboardStaff } from "@/lib/auth/types";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getEmailTemplate } from "@/lib/email/render-email-template";

type StaffStatus = "Active" | "Inactive";

export type StaffRoleSummary = {
    id: string;
    name: string;
};

export type ClinicStaffMember = {
    id: string;
    first_name: string;
    last_name: string;
    name: string;
    email: string;
    status: StaffStatus;
    clinic_role: "owner" | "manager" | "staff";
    roles: StaffRoleSummary[];
};

export type ClinicSubscription = {
    clinic_name: string;
    clinic_status: string;
    trial_ends_at: string | null;
    plan: {
        id: string;
        name: string;
        description: string | null;
        price: number;
        billing_interval: string;
        features: unknown;
        max_doctors: number;
        max_branches: number;
        is_active: boolean;
    } | null;
};

function getFullName(firstName: string, lastName: string) {
    return `${firstName} ${lastName}`.trim();
}

function splitName(name: string) {
    const parts = name.trim().split(/\s+/);
    const firstName = parts.shift() ?? "";
    const lastName = parts.join(" ");

    return { firstName, lastName };
}

function isUserBanned(bannedUntil?: string | null) {
    if (!bannedUntil) return false;

    return new Date(bannedUntil).getTime() > Date.now();
}

async function validateClinicRoleIds(
    admin: ReturnType<typeof createSupabaseAdmin>,
    clinicId: string,
    roleIds: string[],
): Promise<string[]> {
    const uniqueRoleIds = Array.from(
        new Set(roleIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)),
    );

    if (uniqueRoleIds.length === 0) {
        return [];
    }

    const { data: matchingRoles, error } = await admin
        .from("roles")
        .select("id")
        .eq("clinic_id", clinicId)
        .in("id", uniqueRoleIds);

    if (error) {
        throw new Error(error.message);
    }

    if ((matchingRoles ?? []).length !== uniqueRoleIds.length) {
        throw new ActionError("One or more selected roles are invalid for this clinic.");
    }

    return uniqueRoleIds;
}

/**
 * Ensures non-owner staff assigning roles hold `role.view` and every
 * permission granted by the requested clinic roles.
 */
async function assertCallerCanAssignRoles(
    admin: ReturnType<typeof createSupabaseAdmin>,
    clinicId: string,
    staff: DashboardStaff,
    roleIds: string[],
) {
    if (staff.clinic_role === "owner") {
        return;
    }

    const effectivePermissions = await getEffectivePermissions(
        staff.id,
        clinicId,
        staff.role,
        staff.clinic_role,
    );

    if (!effectivePermissions.has("role.view")) {
        throw new ActionError(
            'You do not have permission ("role.view") to assign roles.',
        );
    }

    if (roleIds.length === 0) {
        return;
    }

    const { data: requestedRolePermissions, error: rolePermsError } = await admin
        .from("role_permissions")
        .select("permission_key")
        .in("role_id", roleIds);

    if (rolePermsError) {
        throw new Error(rolePermsError.message);
    }

    const disallowedPermissions = Array.from(
        new Set(
            (requestedRolePermissions ?? [])
                .map((row) => row.permission_key)
                .filter(
                    (key): key is string =>
                        typeof key === "string" &&
                        (!isValidPermissionKey(key) || !effectivePermissions.has(key)),
                ),
        ),
    );

    if (disallowedPermissions.length > 0) {
        throw new ActionError(
            `You cannot assign roles that grant permissions you do not hold (${disallowedPermissions.join(", ")}).`,
        );
    }
}

/**
 * READ
 */
export async function getClinicStaff(): Promise<ActionResult<ClinicStaffMember[]>> {
    return runAction(async () => {
        const { admin, clinicId } = await requirePermission("staff.view");

        const { data: staffMembers, error } = await admin
            .from("staff")
            .select("id, first_name, last_name, clinic_role")
            .eq("clinic_id", clinicId)
            .eq("role", "clinic_user")
            .order("first_name", { ascending: true });

        if (error) {
            throw new Error(error.message);
        }

        const staffList = staffMembers ?? [];
        const staffIds = staffList.map((m) => m.id);

        const roleMap = new Map<string, string>();
        const staffRolesByStaff = new Map<string, StaffRoleSummary[]>();

        if (staffIds.length > 0) {
            const [{ data: clinicRoles }, { data: staffRoleRows }] = await Promise.all([
                admin.from("roles").select("id, name").eq("clinic_id", clinicId),
                admin.from("staff_roles").select("staff_id, role_id").in("staff_id", staffIds),
            ]);

            for (const r of clinicRoles ?? []) {
                roleMap.set(r.id, r.name);
            }

            for (const link of staffRoleRows ?? []) {
                const roleName = roleMap.get(link.role_id);
                if (!roleName) continue;
                const list = staffRolesByStaff.get(link.staff_id) ?? [];
                list.push({ id: link.role_id, name: roleName });
                staffRolesByStaff.set(link.staff_id, list);
            }
        }

        const results: ClinicStaffMember[] = [];

        for (const member of staffList) {
            const { data, error: authError } =
                await admin.auth.admin.getUserById(member.id);

            if (authError || !data.user) {
                continue;
            }

            const user = data.user;
            const firstName = member.first_name ?? "";
            const lastName = member.last_name ?? "";

            results.push({
                id: member.id,
                first_name: firstName,
                last_name: lastName,
                name: getFullName(firstName, lastName),
                email: user.email ?? "",
                status: isUserBanned(user.banned_until)
                    ? "Inactive"
                    : "Active",
                clinic_role: member.clinic_role,
                roles: staffRolesByStaff.get(member.id) ?? [],
            });
        }

        return results;
    });
}

/**
 * CREATE
 */
export async function createClinicStaff(input: {
    name: string;
    email: string;
    roleIds?: string[];
}) {
    return runAction(async () => {
        const { admin, clinicId, staff } =
            await requirePermission("staff.create");
        const currentUserId = staff.id;

        const name = input.name.trim();
        const email = input.email.trim().toLowerCase();

        if (!name || !email) {
            throw new ActionError("Name and email are required.");
        }

        const { firstName, lastName } = splitName(name);

        if (!firstName) {
            throw new ActionError("Please enter a valid name.");
        }

        const validRoleIds = await validateClinicRoleIds(
            admin,
            clinicId,
            input.roleIds ?? [],
        );

        if (validRoleIds.length > 0) {
            await assertCallerCanAssignRoles(admin, clinicId, staff, validRoleIds);
        }

        const temporaryPassword = `${crypto.randomUUID()}-Aa1!`;

        // Create Supabase Auth user.
        const { data: createdUser, error: createUserError } =
            await admin.auth.admin.createUser({
                email,
                password: temporaryPassword,
                email_confirm: true,
                user_metadata: {
                    first_name: firstName,
                    last_name: lastName,
                    clinic_id: clinicId,
                },
            });

        if (createUserError || !createdUser.user) {
            // Raw Supabase Auth messages are not sent to the browser; only the
            // duplicate-email case gets a specific, user-facing message.
            if (createUserError?.code === "email_exists") {
                throw new ActionError(
                    "A user with this email address already exists.",
                );
            }

            console.error(
                "Failed to create staff auth user:",
                createUserError?.message,
            );
            throw new ActionError("Failed to create the staff account.");
        }

        const userId = createdUser.user.id;

        // Create staff database record.
        const { error: staffError } = await admin.from("staff").insert({
            id: userId,
            clinic_id: clinicId,
            first_name: firstName,
            last_name: lastName,
            role: "clinic_user",
            clinic_role: "staff",
            id_user_created: currentUserId,
            id_user_last_modified: currentUserId,
        });

        if (staffError) {
            await admin.auth.admin.deleteUser(userId);
            throw new Error(staffError.message);
        }

        if (validRoleIds.length > 0) {
            const { error: roleAssignError } = await admin
                .from("staff_roles")
                .insert(
                    validRoleIds.map((roleId) => ({
                        staff_id: userId,
                        role_id: roleId,
                    })),
                );

            if (roleAssignError) {
                await admin.auth.admin.deleteUser(userId);
                throw new Error(roleAssignError.message);
            }
        }

        try {
            const emailTemplate = await getEmailTemplate(
                "clinic_account_invitation",
                clinicId,
            );

            if (!emailTemplate) {
                throw new ActionError(
                    "The clinic account invitation email template is not configured.",
                );
            }
            // Send custom Medora invitation email.
            await sendEmail({
                templateId: emailTemplate.id,
                clinicId,
                to: email,
                recipientName: name,
                resolverIds: {
                    id_clinic: clinicId,
                    id_staff: userId,
                },
            });

        } catch (error) {
            return {
                success: true,
                warning:
                    error instanceof Error
                        ? `The staff account was created, but the invitation email failed: ${error.message}`
                        : "The staff account was created, but the invitation email failed.",
            };
        }

        return {
            success: true,
            message: `An account was created and a password setup email was sent to ${email}.`,
        };
    });
}
/**
 * UPDATE
 */
export async function updateClinicStaff(input: {
    id: string;
    name: string;
    email: string;
    roleIds?: string[];
}) {
    return runAction(async () => {
        const { admin, clinicId, staff } =
            await requirePermission("staff.update");
        const currentUserId = staff.id;

        const name = input.name.trim();
        const email = input.email.trim().toLowerCase();

        if (!input.id || !name || !email) {
            throw new ActionError("Staff ID, name, and email are required.");
        }

        const { firstName, lastName } = splitName(name);

        const { data: member, error: memberError } = await admin
            .from("staff")
            .select("id, clinic_role")
            .eq("id", input.id)
            .eq("clinic_id", clinicId)
            .maybeSingle();

        if (memberError || !member) {
            throw new ActionError("Staff member not found.");
        }

        if (member.clinic_role === "owner") {
            throw new ActionError("The clinic owner's account cannot be edited here.");
        }

        if (input.id === currentUserId) {
            throw new ActionError("You cannot edit your own staff account here.");
        }

        const validRoleIds =
            input.roleIds !== undefined
                ? await validateClinicRoleIds(admin, clinicId, input.roleIds)
                : null;

        if (validRoleIds !== null) {
            await assertCallerCanAssignRoles(admin, clinicId, staff, validRoleIds);
        }

        const { data: existingAuth, error: existingAuthError } =
            await admin.auth.admin.getUserById(input.id);

        if (existingAuthError || !existingAuth.user) {
            throw new ActionError("Unable to find the staff authentication account.");
        }

        const previousEmail = existingAuth.user.email;

        const { error: authError } =
            await admin.auth.admin.updateUserById(input.id, {
                email,
                email_confirm: true,
                user_metadata: {
                    ...existingAuth.user.user_metadata,
                    first_name: firstName,
                    last_name: lastName,
                },
            });

        if (authError) {
            throw new Error(authError.message);
        }

        const { error: staffError } = await admin
            .from("staff")
            .update({
                first_name: firstName,
                last_name: lastName,
                id_user_last_modified: currentUserId,
            })
            .eq("id", input.id)
            .eq("clinic_id", clinicId);

        if (staffError) {
            // Attempt to restore the previous Auth details if the
            // staff record update fails.
            await admin.auth.admin.updateUserById(input.id, {
                email: previousEmail,
                email_confirm: true,
                user_metadata: existingAuth.user.user_metadata,
            });

            throw new Error(staffError.message);
        }

        if (validRoleIds !== null) {
            const { error: deleteRolesError } = await admin
                .from("staff_roles")
                .delete()
                .eq("staff_id", input.id);

            if (deleteRolesError) {
                throw new Error(deleteRolesError.message);
            }

            if (validRoleIds.length > 0) {
                const { error: insertRolesError } = await admin
                    .from("staff_roles")
                    .insert(
                        validRoleIds.map((roleId) => ({
                            staff_id: input.id,
                            role_id: roleId,
                        })),
                    );

                if (insertRolesError) {
                    throw new Error(insertRolesError.message);
                }
            }
        }

        revalidatePath("/settings/staff");
        revalidatePath("/", "layout");

        return {
            success: true,
            message: `${name}'s details were updated successfully.`,
        };
    });
}

/**
 * ACTIVATE / DEACTIVATE
 */
export async function updateClinicStaffStatus(input: {
    id: string;
    status: StaffStatus;
}) {
    return runAction(async () => {
        const { admin, clinicId, staff } =
            await requirePermission("staff.update");
        const currentUserId = staff.id;

        if (!input.id) {
            throw new ActionError("Staff ID is required.");
        }

        if (input.status !== "Active" && input.status !== "Inactive") {
            throw new ActionError("Invalid staff status.");
        }

        const { data: member, error: memberError } = await admin
            .from("staff")
            .select("id, clinic_role")
            .eq("id", input.id)
            .eq("clinic_id", clinicId)
            .maybeSingle();

        if (memberError || !member) {
            throw new ActionError("Staff member not found.");
        }

        if (member.clinic_role === "owner") {
            throw new ActionError("The clinic owner's account cannot be deactivated.");
        }

        if (input.id === currentUserId) {
            throw new ActionError("You cannot deactivate your own account.");
        }

        const { error: authError } =
            await admin.auth.admin.updateUserById(input.id, {
                ban_duration:
                    input.status === "Inactive" ? "876000h" : "none",
            });

        if (authError) {
            throw new Error(authError.message);
        }

        const { error: staffError } = await admin
            .from("staff")
            .update({
                id_user_last_modified: currentUserId,
            })
            .eq("id", input.id)
            .eq("clinic_id", clinicId);

        if (staffError) {
            throw new Error(staffError.message);
        }

        revalidatePath("/settings/staff");
        revalidatePath("/", "layout");

        return {
            success: true,
            message: `Staff member was ${input.status.toLowerCase()}.`,
        };
    });
}

/**
 * DELETE
 */
export async function deleteClinicStaff(id: string) {
    return runAction(async () => {
        const { admin, clinicId, staff } =
            await requirePermission("staff.delete");
        const currentUserId = staff.id;

        if (!id) {
            throw new ActionError("Staff ID is required.");
        }

        const { data: member, error: memberError } = await admin
            .from("staff")
            .select("id, clinic_role")
            .eq("id", id)
            .eq("clinic_id", clinicId)
            .maybeSingle();

        if (memberError || !member) {
            throw new ActionError("Staff member not found.");
        }

        if (member.clinic_role === "owner") {
            throw new ActionError("The clinic owner's account cannot be deleted.");
        }

        if (id === currentUserId) {
            throw new ActionError("You cannot delete your own account.");
        }

        // Delete the Auth account. If staff.id references auth.users.id
        // with ON DELETE CASCADE, the staff record is removed automatically.
        const { error: deleteError } =
            await admin.auth.admin.deleteUser(id);

        if (deleteError) {
            throw new Error(deleteError.message);
        }

        revalidatePath("/settings/staff");
        revalidatePath("/", "layout");

        return {
            success: true,
            message: "Staff member was deleted successfully.",
        };
    });
}

export async function getClinicSubscription(): Promise<ActionResult<ClinicSubscription>> {
    return runAction(async () => {
        const { admin, clinicId } = await requirePermission("clinic_settings.view");

        // 1. Get the clinic and its assigned subscription plan ID
        const { data: clinic, error: clinicError } = await admin
            .from("clinics")
            .select("name, status, trial_ends_at, subscription_plan_id")
            .eq("id", clinicId)
            .single();

        if (clinicError) {
            throw new Error(clinicError.message);
        }

        if (!clinic) {
            throw new ActionError("Clinic not found.");
        }

        // 2. If no plan is assigned, return the clinic without a plan
        if (!clinic.subscription_plan_id) {
            return {
                clinic_name: clinic.name,
                clinic_status: clinic.status,
                trial_ends_at: clinic.trial_ends_at,
                plan: null,
            };
        }

        // 3. Fetch the assigned subscription plan
        const { data: plan, error: planError } = await admin
            .from("subscription_plans")
            .select(`
      id,
      name,
      description,
      price,
      billing_interval,
      features,
      max_doctors,
      max_branches,
      is_active
    `)
            .eq("id", clinic.subscription_plan_id)
            .single();

        if (planError) {
            throw new Error(planError.message);
        }

        // 4. Return the clinic and its subscription plan
        return {
            clinic_name: clinic.name,
            clinic_status: clinic.status,
            trial_ends_at: clinic.trial_ends_at,
            plan,
        };
    });
}
