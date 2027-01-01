"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, History, X } from "lucide-react";

import {
  exportAuditLogs,
  getAuditLogs,
} from "@/app/(dashboard)/settings/audit-logs/actions";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { unwrapActionResult } from "@/lib/actions/result";
import {
  AUDIT_RECORD_TYPE_LABELS,
  auditActionLabel,
  auditRecordTypeLabel,
  formatAuditTimestamp,
  formatChangeSummaryText,
  formatFieldChange,
  summarizeChanges,
} from "@/lib/audit-logs/format";
import {
  buildAuditLogSearchParams,
  normalizeAuditLogFilters,
  readAuditLogSearchParams,
} from "@/lib/audit-logs/filters";
import {
  AUDIT_ACTIONS,
  type AuditLogEntry,
  type AuditLogFilters,
  type AuditLogPage,
  type AuditRecordType,
} from "@/lib/audit-logs/types";

// Platform-level tables never carry a clinic_id, so they cannot appear here.
const RECORD_TYPE_OPTIONS = (Object.entries(AUDIT_RECORD_TYPE_LABELS) as [AuditRecordType, string][])
  .filter(([table]) => table !== "subscription_plans")
  .sort((a, b) => a[1].localeCompare(b[1]));

const ACTOR_KIND_OPTIONS = [
  { value: "platform_admin", label: "Platform admin" },
  { value: "public", label: "Public booking" },
  { value: "system", label: "System" },
];

const inputClass =
  "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-[#173F35] outline-none transition focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7]";

function EntryChanges({ entry }: { entry: AuditLogEntry }) {
  const summary = summarizeChanges(entry.changes, entry.action);

  if (summary.kind === "columns") {
    return <p className="text-xs text-slate-600">{formatChangeSummaryText(summary)}</p>;
  }
  if (summary.kind === "fields") {
    return (
      <ul className="space-y-1 text-xs text-slate-600">
        {summary.fields.map((change) => (
          <li key={change.field} className="break-words font-mono">
            {formatFieldChange(change)}
          </li>
        ))}
      </ul>
    );
  }
  return <p className="text-xs text-slate-400">No field changes recorded.</p>;
}

function EntryRow({ entry }: { entry: AuditLogEntry }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <tr className="align-top hover:bg-slate-50/60">
      <td className="whitespace-nowrap px-3 py-4 text-slate-600">
        {formatAuditTimestamp(entry.createdAt)}
      </td>
      <td className="px-3 py-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-[#173F35]">{entry.actor.name}</span>
          {entry.actor.badge && (
            <span className="inline-flex rounded-full border border-slate-200 bg-[#F7F9F6] px-2 py-0.5 text-xs font-medium text-[#176B55]">
              {entry.actor.badge}
            </span>
          )}
        </div>
        {entry.actor.clinicName && (
          <div className="mt-0.5 text-xs text-slate-500">{entry.actor.clinicName}</div>
        )}
      </td>
      <td className="px-3 py-4 text-[#173F35]">{auditActionLabel(entry.action)}</td>
      <td className="px-3 py-4 text-[#173F35]">{auditRecordTypeLabel(entry.recordType)}</td>
      <td className="max-w-[12rem] break-all px-3 py-4 font-mono text-xs text-slate-500">
        {entry.recordId ?? "—"}
      </td>
      <td className="px-3 py-4">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="text-xs font-semibold text-[#176B55] hover:text-[#173F35]"
        >
          {expanded ? "Hide changes" : "Show changes"}
        </button>
        {expanded && (
          <div className="mt-2 max-w-md">
            <EntryChanges entry={entry} />
          </div>
        )}
      </td>
    </tr>
  );
}

export default function AuditLogsSection() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { hasPermission } = usePermissions();
  const canExport = hasPermission("audit_log.export");

  const [initial] = useState(() => readAuditLogSearchParams(searchParams));
  const [filters, setFilters] = useState<AuditLogFilters>(initial.filters);
  const [page, setPage] = useState(initial.page);
  const [invalidParams] = useState(initial.invalid);
  const [data, setData] = useState<AuditLogPage | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // The request whose response was last applied, and whether it failed.
  const [settled, setSettled] = useState<{ key: string; failed: boolean } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const requestId = useRef(0);

  const requestKey = JSON.stringify({ page, filters: normalizeAuditLogFilters(filters), reloadKey });
  const isLoading = settled?.key !== requestKey;
  const loadFailed = !isLoading && settled.failed;

  useEffect(() => {
    const current = ++requestId.current;

    (async () => {
      let result: AuditLogPage | null = null;
      try {
        result = unwrapActionResult(
          await getAuditLogs({ page, filters: normalizeAuditLogFilters(filters) }),
        );
      } catch {
        result = null;
      }
      // Ignore responses that a newer request has superseded.
      if (current !== requestId.current) return;
      setData(result);
      setSettled({ key: requestKey, failed: result === null });
    })();
  }, [filters, page, reloadKey, requestKey]);

  const navigate = useCallback(
    (nextFilters: AuditLogFilters, nextPage: number) => {
      setFilters(nextFilters);
      setPage(nextPage);
      router.replace(`${pathname}?${buildAuditLogSearchParams(nextFilters, nextPage)}`, {
        scroll: false,
      });
    },
    [pathname, router],
  );

  const updateFilter = (key: keyof AuditLogFilters, value: string) => {
    navigate(normalizeAuditLogFilters({ ...filters, [key]: value }), 1);
  };

  const hasFilters = Object.keys(normalizeAuditLogFilters(filters)).length > 0;
  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 50;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  async function handleExport() {
    setIsExporting(true);
    setExportError(null);
    try {
      const { filename, csv } = unwrapActionResult(
        await exportAuditLogs({ filters: normalizeAuditLogFilters(filters) }),
      );
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Could not export the audit log.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#173F35]">Audit Logs</h1>
          <p className="mt-1 text-sm text-slate-500">
            A read-only history of who changed what in your clinic.
          </p>
        </div>

        {canExport && (
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#176B55] px-4 text-sm font-semibold text-white transition hover:bg-[#173F35] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Download size={17} aria-hidden="true" />
            {isExporting ? "Exporting…" : "Export CSV"}
          </button>
        )}
      </div>

      {exportError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {exportError}
        </div>
      )}

      {invalidParams && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          Some filters were invalid and were ignored.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div>
            <label htmlFor="auditFrom" className="mb-1 block text-xs font-semibold text-slate-500">
              From
            </label>
            <input
              id="auditFrom"
              type="date"
              value={filters.from ?? ""}
              onChange={(e) => updateFilter("from", e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="auditTo" className="mb-1 block text-xs font-semibold text-slate-500">
              To
            </label>
            <input
              id="auditTo"
              type="date"
              value={filters.to ?? ""}
              onChange={(e) => updateFilter("to", e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="auditRecordType" className="mb-1 block text-xs font-semibold text-slate-500">
              Record type
            </label>
            <select
              id="auditRecordType"
              value={filters.recordType ?? ""}
              onChange={(e) => updateFilter("recordType", e.target.value)}
              className={inputClass}
            >
              <option value="">All record types</option>
              {RECORD_TYPE_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="auditActor" className="mb-1 block text-xs font-semibold text-slate-500">
              Changed by
            </label>
            <select
              id="auditActor"
              value={filters.actor ?? ""}
              onChange={(e) => updateFilter("actor", e.target.value)}
              className={inputClass}
            >
              <option value="">Anyone</option>
              {(data?.actorOptions ?? []).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              {ACTOR_KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="auditAction" className="mb-1 block text-xs font-semibold text-slate-500">
              Action
            </label>
            <select
              id="auditAction"
              value={filters.action ?? ""}
              onChange={(e) => updateFilter("action", e.target.value)}
              className={inputClass}
            >
              <option value="">All actions</option>
              {AUDIT_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {auditActionLabel(action)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            {hasFilters && (
              <button
                type="button"
                onClick={() => navigate({}, 1)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                <X size={15} aria-hidden="true" />
                Clear filters
              </button>
            )}
          </div>
        </div>

        {loadFailed ? (
          <div role="alert" className="py-12 text-center text-sm text-slate-600">
            <p>Could not load audit entries.</p>
            <button
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              className="mt-3 inline-flex h-10 items-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-[#173F35] transition hover:bg-slate-50"
            >
              Retry
            </button>
          </div>
        ) : !data ? (
          <div aria-busy="true" className="py-12 text-center text-sm text-slate-500">
            Loading audit entries…
          </div>
        ) : data.entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-slate-500">
            <History size={22} className="text-slate-300" aria-hidden="true" />
            {hasFilters ? "No entries match these filters." : "No audit entries yet."}
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                {total} {total === 1 ? "entry" : "entries"}
              </span>
              {isLoading && <span aria-busy="true">Loading…</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    <th className="px-3 py-3">Date and time</th>
                    <th className="px-3 py-3">Changed by</th>
                    <th className="px-3 py-3">Action</th>
                    <th className="px-3 py-3">Record type</th>
                    <th className="px-3 py-3">Record ID</th>
                    <th className="px-3 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.entries.map((entry) => (
                    <EntryRow key={entry.id} entry={entry} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {data && data.entries.length > 0 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => navigate(filters, page - 1)}
              disabled={page <= 1}
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-3 font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-slate-500">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => navigate(filters, page + 1)}
              disabled={page >= totalPages}
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-3 font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
