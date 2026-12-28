import type { PermissionKey } from "./permissions";

export type RolePreset = {
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
};

export const ROLE_PRESETS: readonly RolePreset[] = [
  {
    name: "Clinic Manager",
    description: "Manage clinic operations, staff, and roles.",
    permissions: [
      "branch.view",
      "branch.create",
      "branch.update",
      "branch.delete",
      "doctor.view",
      "doctor.create",
      "doctor.update",
      "doctor.delete",
      "service.view",
      "service.create",
      "service.update",
      "service.delete",
      "booking.view",
      "booking.create",
      "booking.update",
      "patient.view",
      "patient.create",
      "patient.update",
      "patient.delete",
      "staff.view",
      "staff.create",
      "staff.update",
      "staff.delete",
      "role.view",
      "role.create",
      "role.update",
      "role.delete",
      "email_template.view",
      "email_template.update",
      "clinic_settings.view",
      "clinic_settings.update",
    ],
  },
  {
    name: "Front Desk",
    description: "Handle bookings and view supporting clinic records.",
    permissions: [
      "branch.view",
      "doctor.view",
      "service.view",
      "booking.view",
      "booking.create",
      "booking.update",
      "patient.view",
      "patient.create",
      "patient.update",
    ],
  },
  {
    name: "Dentist",
    description: "View bookings and supporting doctor, branch, and service records.",
    permissions: [
      "branch.view",
      "doctor.view",
      "service.view",
      "booking.view",
      "booking.update",
      "patient.view",
      "patient.update",
    ],
  },
] as const;
