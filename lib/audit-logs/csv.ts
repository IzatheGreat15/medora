import {
  auditActionLabel,
  auditRecordTypeLabel,
  formatAuditTimestamp,
  formatChangeSummaryText,
  summarizeChanges,
} from "./format";
import type { AuditLogEntry } from "./types";

export const AUDIT_CSV_HEADER =
  "Date and time (Asia/Manila),Actor,Actor role,Actor clinic,Action,Record type,Record ID,Changes,Admin override";

/**
 * RFC 4180 quoting, plus a leading `'` on cells a spreadsheet would treat as a
 * formula (OWASP CSV injection).
 */
export function escapeCsvCell(value: string): string {
  let cell = value;
  if (/^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
  if (/[",\r\n]/.test(cell)) cell = `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

function toRow(entry: AuditLogEntry): string {
  return [
    formatAuditTimestamp(entry.createdAt),
    entry.actor.name,
    entry.actor.badge ?? "",
    entry.actor.clinicName ?? "",
    auditActionLabel(entry.action),
    auditRecordTypeLabel(entry.recordType),
    entry.recordId ?? "",
    formatChangeSummaryText(summarizeChanges(entry.changes, entry.action)),
    entry.viaAdminOverride ? "Yes" : "No",
  ]
    .map(escapeCsvCell)
    .join(",");
}

/** UTF-8 BOM (for spreadsheet apps), header, one CRLF-terminated row per entry. */
export function toAuditCsv(entries: AuditLogEntry[]): string {
  return `\uFEFF${[AUDIT_CSV_HEADER, ...entries.map(toRow)].join("\r\n")}\r\n`;
}

const manilaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
});

export function auditCsvFilename(now: Date): string {
  return `audit-log-${manilaDateFormatter.format(now)}.csv`;
}
