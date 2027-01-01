"use server";

import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";
import { auditCsvFilename, toAuditCsv } from "@/lib/audit-logs/csv";
import { formatActor, type AuditActorStaff } from "@/lib/audit-logs/format";
import {
  normalizeAuditLogFilters,
  parseAuditLogFilters,
  type ParsedAuditLogFilters,
} from "@/lib/audit-logs/filters";
import type {
  AuditActorOption,
  AuditLogEntry,
  AuditLogExport,
  AuditLogFilters,
  AuditLogPage,
} from "@/lib/audit-logs/types";
import { requirePermission } from "@/lib/auth/require-permission";

const PAGE_SIZE = 50;
const EXPORT_LIMIT = 10_000;
// PostgREST caps each response at `max_rows` (1000 in supabase/config.toml).
const EXPORT_BATCH_SIZE = 1000;

const AUDIT_COLUMNS =
  "id, created_at, clinic_id, actor_staff_id, actor_role, actor_clinic_role, action, table_name, record_id, changes, via_admin_override";

type AuditRow = {
  id: string;
  created_at: string;
  actor_staff_id: string | null;
  actor_role: string;
  actor_clinic_role: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  changes: Record<string, unknown> | null;
  via_admin_override: boolean;
};

type Admin = Awaited<ReturnType<typeof requirePermission>>["admin"];
type Staff = Awaited<ReturnType<typeof requirePermission>>["staff"];

// The two builders below repeat the same filter chain on purpose: a shared
// generic helper over supabase-js builders is too deep for TypeScript (TS2589).

/** The caller's clinic's audit rows matching the filters, newest first. */
function selectAuditRows(admin: Admin, clinicId: string, filters: ParsedAuditLogFilters) {
  let q = admin
    .from("audit_logs")
    .select(AUDIT_COLUMNS, { count: "exact" })
    .eq("clinic_id", clinicId);
  if (filters.fromUtc) q = q.gte("created_at", filters.fromUtc);
  if (filters.toUtcExclusive) q = q.lt("created_at", filters.toUtcExclusive);
  if (filters.recordType) q = q.eq("table_name", filters.recordType);
  if (filters.action) q = q.eq("action", filters.action);
  if (filters.actorStaffId) q = q.eq("actor_staff_id", filters.actorStaffId);
  if (filters.actorRole) q = q.eq("actor_role", filters.actorRole);
  return q.order("created_at", { ascending: false }).order("id", { ascending: false });
}

/** Count of the caller's clinic's audit rows matching the filters. */
function countAuditRows(admin: Admin, clinicId: string, filters: ParsedAuditLogFilters) {
  let q = admin
    .from("audit_logs")
    .select("id", { count: "exact", head: true })
    .eq("clinic_id", clinicId);
  if (filters.fromUtc) q = q.gte("created_at", filters.fromUtc);
  if (filters.toUtcExclusive) q = q.lt("created_at", filters.toUtcExclusive);
  if (filters.recordType) q = q.eq("table_name", filters.recordType);
  if (filters.action) q = q.eq("action", filters.action);
  if (filters.actorStaffId) q = q.eq("actor_staff_id", filters.actorStaffId);
  if (filters.actorRole) q = q.eq("actor_role", filters.actorRole);
  return q;
}

/**
 * Resolves actor names only from the caller's clinic staff and from platform
 * admins; any other staff ID shows as "Removed user".
 */
async function toEntries(
  admin: Admin,
  staff: Staff,
  clinicId: string,
  rows: AuditRow[],
): Promise<AuditLogEntry[]> {
  const actorIds = [
    ...new Set(rows.map((row) => row.actor_staff_id).filter((id): id is string => Boolean(id))),
  ];
  const actors = new Map<string, AuditActorStaff>();

  if (actorIds.length > 0) {
    const [clinicStaff, platformAdmins] = await Promise.all([
      admin
        .from("staff")
        .select("id, first_name, last_name")
        .in("id", actorIds)
        .eq("clinic_id", clinicId),
      admin
        .from("staff")
        .select("id, first_name, last_name")
        .in("id", actorIds)
        .eq("role", "platform_admin"),
    ]);
    if (clinicStaff.error) throw new Error(clinicStaff.error.message);
    if (platformAdmins.error) throw new Error(platformAdmins.error.message);

    for (const row of clinicStaff.data ?? []) {
      actors.set(row.id, { ...row, clinic_name: staff.clinic_name });
    }
    for (const row of platformAdmins.data ?? []) {
      actors.set(row.id, { ...row, clinic_name: null });
    }
  }

  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    action: row.action,
    recordType: row.table_name,
    recordId: row.record_id,
    changes: row.changes,
    viaAdminOverride: row.via_admin_override,
    actor: formatActor(
      {
        actorRole: row.actor_role,
        actorClinicRole: row.actor_clinic_role,
        actorStaffId: row.actor_staff_id,
      },
      row.actor_staff_id ? actors.get(row.actor_staff_id) : null,
    ),
  }));
}

async function loadActorOptions(admin: Admin, clinicId: string): Promise<AuditActorOption[]> {
  const { data, error } = await admin
    .from("staff")
    .select("id, first_name, last_name")
    .eq("clinic_id", clinicId)
    .order("first_name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    value: row.id,
    label: [row.first_name, row.last_name].filter(Boolean).join(" ") || "Unnamed user",
  }));
}

export async function getAuditLogs(
  input: { page?: number; filters?: AuditLogFilters } = {},
): Promise<ActionResult<AuditLogPage>> {
  return runAction(async () => {
    const { staff, clinicId, admin } = await requirePermission("audit_log.view");
    const filters = parseAuditLogFilters(input.filters);
    const page =
      Number.isInteger(input.page) && (input.page as number) >= 1 ? (input.page as number) : 1;
    const offset = (page - 1) * PAGE_SIZE;

    const { data, error, count } = await selectAuditRows(admin, clinicId, filters).range(
      offset,
      offset + PAGE_SIZE - 1,
    );
    if (error) throw new Error(error.message);

    const [entries, actorOptions] = await Promise.all([
      toEntries(admin, staff, clinicId, (data ?? []) as AuditRow[]),
      loadActorOptions(admin, clinicId),
    ]);

    return { entries, page, pageSize: PAGE_SIZE, total: count ?? 0, actorOptions };
  });
}

export async function exportAuditLogs(
  input: { filters?: AuditLogFilters } = {},
): Promise<ActionResult<AuditLogExport>> {
  return runAction(async () => {
    await requirePermission("audit_log.view");
    const { staff, clinicId, admin } = await requirePermission("audit_log.export");
    const filters = parseAuditLogFilters(input.filters);

    const { count, error: countError } = await countAuditRows(admin, clinicId, filters);
    if (countError) throw new Error(countError.message);

    const total = count ?? 0;
    if (total > EXPORT_LIMIT) {
      throw new ActionError(
        `Too many entries to export (${total}). Narrow the filters to 10,000 or fewer.`,
      );
    }

    const rows: AuditRow[] = [];
    for (let offset = 0; offset < total; offset += EXPORT_BATCH_SIZE) {
      const { data, error } = await selectAuditRows(admin, clinicId, filters).range(
        offset,
        offset + EXPORT_BATCH_SIZE - 1,
      );
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as AuditRow[]));
    }

    const csv = toAuditCsv(await toEntries(admin, staff, clinicId, rows));

    // Record who took a copy of the clinic's history (INSERT is allowed on the append-only log).
    const { error: recordError } = await admin.from("audit_logs").insert({
      clinic_id: clinicId,
      actor_staff_id: staff.id,
      actor_role: "clinic_user",
      actor_clinic_role: staff.clinic_role,
      action: "export",
      table_name: "audit_logs",
      record_id: null,
      changes: { filters: normalizeAuditLogFilters(input.filters), row_count: rows.length },
      via_admin_override: false,
    });
    if (recordError) throw new Error(recordError.message);

    return { filename: auditCsvFilename(new Date()), csv };
  });
}
