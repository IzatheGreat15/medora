/** Tables with audit triggers (see 20261223160000_create_audit_logs.sql), plus `audit_logs` for export entries. */
export const AUDIT_RECORD_TYPES = [
  "clinics",
  "subscription_plans",
  "staff",
  "branches",
  "doctors",
  "doctor_branches",
  "doctor_branch_services",
  "doctor_working_hours",
  "doctor_unavailable_times",
  "services",
  "roles",
  "role_permissions",
  "staff_roles",
  "clinic_settings",
  "email_templates",
  "bookings",
  "booking_services",
  "audit_logs",
] as const;

export type AuditRecordType = (typeof AUDIT_RECORD_TYPES)[number];

export const AUDIT_ACTIONS = [
  "insert",
  "update",
  "delete",
  "context_switch",
  "export",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditActorRole = "platform_admin" | "clinic_user" | "public" | "system";

/** Actor kinds the actor filter accepts besides a staff UUID. */
export const AUDIT_ACTOR_KINDS = ["platform_admin", "public", "system"] as const;

export type AuditActorKind = (typeof AUDIT_ACTOR_KINDS)[number];

/** Raw filter input, as sent by the page or read from the URL. */
export type AuditLogFilters = {
  from?: string;
  to?: string;
  recordType?: string;
  actor?: string;
  action?: string;
};

export type AuditActorDisplay = {
  name: string;
  badge: string | null;
  clinicName: string | null;
};

export type AuditLogEntry = {
  id: string;
  createdAt: string;
  action: string;
  recordType: string;
  recordId: string | null;
  changes: Record<string, unknown> | null;
  viaAdminOverride: boolean;
  actor: AuditActorDisplay;
};

export type AuditActorOption = { value: string; label: string };

export type AuditLogPage = {
  entries: AuditLogEntry[];
  page: number;
  pageSize: number;
  total: number;
  /** Staff of the caller's clinic, for the "Changed by" filter. */
  actorOptions: AuditActorOption[];
};

export type AuditLogExport = { filename: string; csv: string };
