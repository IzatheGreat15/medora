import type { AuditActorDisplay, AuditRecordType } from "./types";

const MANILA_TIME_ZONE = "Asia/Manila";

const timestampFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: MANILA_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** e.g. "Jan 1, 2027, 12:30 AM", always in Asia/Manila. */
export function formatAuditTimestamp(iso: string): string {
  const parts = Object.fromEntries(
    timestampFormatter
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.month} ${parts.day}, ${parts.year}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toUpperCase()}`;
}

const ACTION_LABELS: Record<string, string> = {
  insert: "Created",
  update: "Updated",
  delete: "Deleted",
  context_switch: "Admin accessed clinic",
  export: "Exported audit log",
};

export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export const AUDIT_RECORD_TYPE_LABELS: Record<AuditRecordType, string> = {
  clinics: "Clinic",
  subscription_plans: "Subscription plan",
  staff: "Staff member",
  branches: "Branch",
  doctors: "Doctor",
  doctor_branches: "Doctor branch assignment",
  doctor_branch_services: "Doctor service assignment",
  doctor_working_hours: "Doctor working hours",
  doctor_unavailable_times: "Doctor unavailable time",
  services: "Service",
  roles: "Role",
  role_permissions: "Role permission",
  staff_roles: "Staff role assignment",
  clinic_settings: "Clinic settings",
  email_templates: "Email template",
  bookings: "Booking",
  booking_services: "Booking service",
  audit_logs: "Audit log",
};

export function auditRecordTypeLabel(table: string): string {
  return AUDIT_RECORD_TYPE_LABELS[table as AuditRecordType] ?? table;
}

export type AuditFieldChange = { field: string; before?: string; after?: string };

export type AuditChangeSummary =
  | { kind: "fields"; fields: AuditFieldChange[] }
  | { kind: "columns"; columns: string[] }
  | { kind: "none" };

export function formatChangeValue(value: unknown): string {
  if (value === null || value === undefined) return "(empty)";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Turns an audit row's `changes` into display fields. Redacted rows
 * (`{ columns }`, patient tables) only ever yield field names.
 */
export function summarizeChanges(
  changes: Record<string, unknown> | null | undefined,
  action: string,
): AuditChangeSummary {
  const payload = asRecord(changes);
  if (!payload) return { kind: "none" };

  if (Array.isArray(payload.columns)) {
    return { kind: "columns", columns: payload.columns.map(String) };
  }

  const before = asRecord(payload.old);
  const after = asRecord(payload.new);

  if (before || after) {
    const keys = [
      ...Object.keys(after ?? {}),
      ...Object.keys(before ?? {}).filter((key) => !after || !(key in after)),
    ];
    const fields = keys.map((field) => {
      const change: AuditFieldChange = { field };
      if (before && field in before) change.before = formatChangeValue(before[field]);
      if (after && field in after) change.after = formatChangeValue(after[field]);
      return change;
    });
    return fields.length ? { kind: "fields", fields } : { kind: "none" };
  }

  // Other shapes (e.g. an export's { filters, row_count }): show each value.
  void action;
  const fields = Object.entries(payload).map(([field, value]) => ({
    field,
    after: formatChangeValue(value),
  }));
  return fields.length ? { kind: "fields", fields } : { kind: "none" };
}

export function formatFieldChange(change: AuditFieldChange): string {
  if (change.before !== undefined && change.after !== undefined) {
    return `${change.field}: ${change.before} → ${change.after}`;
  }
  return `${change.field}: ${change.after ?? change.before ?? ""}`;
}

export function formatChangeSummaryText(summary: AuditChangeSummary): string {
  if (summary.kind === "columns") {
    return `Changed fields: ${summary.columns.join(", ")}`;
  }
  if (summary.kind === "fields") {
    return summary.fields.map(formatFieldChange).join("; ");
  }
  return "";
}

const CLINIC_ROLE_BADGES: Record<string, string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
};

export type AuditActorInput = {
  actorRole: string;
  actorClinicRole: string | null;
  actorStaffId: string | null;
};

export type AuditActorStaff = {
  first_name: string | null;
  last_name: string | null;
  clinic_name?: string | null;
};

function recordedBadge(input: AuditActorInput): string | null {
  if (input.actorRole === "platform_admin") return "Platform admin";
  return input.actorClinicRole ? CLINIC_ROLE_BADGES[input.actorClinicRole] ?? null : null;
}

/**
 * Display label for an entry's actor. The badge is the role recorded on the
 * entry, so a later promotion does not rewrite history; name and clinic come
 * from the current staff row, resolved only within the caller's clinic or
 * from platform admins.
 */
export function formatActor(
  input: AuditActorInput,
  staff: AuditActorStaff | null | undefined,
): AuditActorDisplay {
  if (input.actorRole === "public" && !input.actorStaffId) {
    return { name: "Public booking", badge: null, clinicName: null };
  }
  if (!input.actorStaffId) {
    return { name: "System", badge: null, clinicName: null };
  }

  const badge = recordedBadge(input);
  if (!staff) {
    return { name: "Removed user", badge, clinicName: null };
  }

  const name = [staff.first_name, staff.last_name].filter(Boolean).join(" ").trim();
  return {
    name: name || "Unnamed user",
    badge,
    clinicName: input.actorRole === "platform_admin" ? null : staff.clinic_name ?? null,
  };
}
