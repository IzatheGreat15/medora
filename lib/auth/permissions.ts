export type PermissionObject =
  | "branch"
  | "doctor"
  | "service"
  | "booking"
  | "patient"
  | "staff"
  | "role"
  | "email_template"
  | "clinic_settings";

export type PermissionAction = "view" | "create" | "update" | "delete";

export type PermissionKey =
  | "branch.view"
  | "branch.create"
  | "branch.update"
  | "branch.delete"
  | "doctor.view"
  | "doctor.create"
  | "doctor.update"
  | "doctor.delete"
  | "service.view"
  | "service.create"
  | "service.update"
  | "service.delete"
  | "booking.view"
  | "booking.create"
  | "booking.update"
  | "patient.view"
  | "patient.create"
  | "patient.update"
  | "patient.delete"
  | "staff.view"
  | "staff.create"
  | "staff.update"
  | "staff.delete"
  | "role.view"
  | "role.create"
  | "role.update"
  | "role.delete"
  | "email_template.view"
  | "email_template.update"
  | "clinic_settings.view"
  | "clinic_settings.update";

export type PermissionDefinition = {
  key: PermissionKey;
  object: PermissionObject;
  action: PermissionAction;
  label: string;
  active: boolean;
};

export type PermissionCategory = {
  object: PermissionObject;
  label: string;
  permissions: PermissionDefinition[];
};

export const PERMISSION_CATEGORIES: PermissionCategory[] = [
  {
    object: "branch",
    label: "Branches",
    permissions: [
      { key: "branch.view", object: "branch", action: "view", label: "View Branch", active: true },
      { key: "branch.create", object: "branch", action: "create", label: "Add Branch", active: true },
      { key: "branch.update", object: "branch", action: "update", label: "Edit Branch", active: true },
      { key: "branch.delete", object: "branch", action: "delete", label: "Delete Branch", active: true },
    ],
  },
  {
    object: "doctor",
    label: "Doctors",
    permissions: [
      { key: "doctor.view", object: "doctor", action: "view", label: "View Doctor", active: true },
      { key: "doctor.create", object: "doctor", action: "create", label: "Add Doctor", active: true },
      { key: "doctor.update", object: "doctor", action: "update", label: "Edit Doctor", active: true },
      { key: "doctor.delete", object: "doctor", action: "delete", label: "Delete Doctor", active: true },
    ],
  },
  {
    object: "service",
    label: "Services",
    permissions: [
      { key: "service.view", object: "service", action: "view", label: "View Service", active: true },
      { key: "service.create", object: "service", action: "create", label: "Add Service", active: true },
      { key: "service.update", object: "service", action: "update", label: "Edit Service", active: true },
      { key: "service.delete", object: "service", action: "delete", label: "Delete Service", active: true },
    ],
  },
  {
    object: "booking",
    label: "Bookings",
    permissions: [
      { key: "booking.view", object: "booking", action: "view", label: "View Booking", active: true },
      { key: "booking.create", object: "booking", action: "create", label: "Add Booking", active: true },
      { key: "booking.update", object: "booking", action: "update", label: "Edit Booking", active: true },
    ],
  },
  {
    object: "patient",
    label: "Patients",
    permissions: [
      { key: "patient.view", object: "patient", action: "view", label: "View Patient", active: true },
      { key: "patient.create", object: "patient", action: "create", label: "Add Patient", active: true },
      { key: "patient.update", object: "patient", action: "update", label: "Edit Patient", active: true },
      // Patients are never hard-deleted; this permission archives and restores records.
      { key: "patient.delete", object: "patient", action: "delete", label: "Archive Patient", active: true },
    ],
  },
  {
    object: "staff",
    label: "Staff",
    permissions: [
      { key: "staff.view", object: "staff", action: "view", label: "View Staff", active: true },
      { key: "staff.create", object: "staff", action: "create", label: "Add Staff", active: true },
      { key: "staff.update", object: "staff", action: "update", label: "Edit Staff", active: true },
      { key: "staff.delete", object: "staff", action: "delete", label: "Delete Staff", active: true },
    ],
  },
  {
    object: "role",
    label: "Roles",
    permissions: [
      { key: "role.view", object: "role", action: "view", label: "View Role", active: true },
      { key: "role.create", object: "role", action: "create", label: "Add Role", active: true },
      { key: "role.update", object: "role", action: "update", label: "Edit Role", active: true },
      { key: "role.delete", object: "role", action: "delete", label: "Delete Role", active: true },
    ],
  },
  {
    object: "email_template",
    label: "Email Templates",
    permissions: [
      { key: "email_template.view", object: "email_template", action: "view", label: "View Email Template", active: true },
      { key: "email_template.update", object: "email_template", action: "update", label: "Edit Email Template", active: true },
    ],
  },
  {
    object: "clinic_settings",
    label: "Clinic Settings",
    permissions: [
      { key: "clinic_settings.view", object: "clinic_settings", action: "view", label: "View Clinic Settings", active: true },
      { key: "clinic_settings.update", object: "clinic_settings", action: "update", label: "Edit Clinic Settings", active: true },
    ],
  },
];

export const PERMISSION_REGISTRY: PermissionDefinition[] =
  PERMISSION_CATEGORIES.flatMap((category) => category.permissions);

export const ALL_PERMISSION_KEYS: ReadonlySet<PermissionKey> = new Set(
  PERMISSION_REGISTRY.map((entry) => entry.key),
);

/**
 * Checks whether a string is a registered clinic permission key.
 */
export function isValidPermissionKey(key: string): key is PermissionKey {
  return ALL_PERMISSION_KEYS.has(key as PermissionKey);
}

/**
 * Aggregates the unique union of permission keys across multiple assigned roles.
 */
export function aggregateRolePermissions(
  rolePermissionLists: readonly (readonly PermissionKey[])[],
): Set<PermissionKey> {
  const effective = new Set<PermissionKey>();

  for (const list of rolePermissionLists) {
    for (const key of list) {
      if (isValidPermissionKey(key)) {
        effective.add(key);
      }
    }
  }

  return effective;
}
