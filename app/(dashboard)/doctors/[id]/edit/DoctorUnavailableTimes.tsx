"use client";

import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import {
  deleteDoctorUnavailableTime,
  saveDoctorUnavailableTime,
  type DoctorUnavailableTime as DoctorUnavailableTimeData,
} from "./actions";
import { unwrapActionResult } from "@/lib/actions/result";

type UnavailableTimeRow = DoctorUnavailableTimeData & {
  rowKey: string;
  isSaving: boolean;
  error: string;
};

type DoctorUnavailableTimesProps = {
  doctorId: string;
  times: DoctorUnavailableTimeData[];
  canEdit?: boolean;
};

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#263B33] outline-none transition focus:border-[#82A995] focus:ring-4 focus:ring-[#DDF3E7] disabled:bg-slate-50";

function getLocalToday(): string {
  const now = new Date();

  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function createRows(times: DoctorUnavailableTimeData[]): UnavailableTimeRow[] {
  return times.map((time) => ({
    ...time,
    rowKey: time.id,
    isSaving: false,
    error: "",
  }));
}

export default function DoctorUnavailableTimes({
  doctorId,
  times,
  canEdit,
}: DoctorUnavailableTimesProps) {
  const { hasPermission } = usePermissions();
  const isEditable = canEdit ?? hasPermission("doctor.update");
  const [rows, setRows] = useState(() => createRows(times));

  function updateRow(rowKey: string, patch: Partial<UnavailableTimeRow>) {
    setRows((current) =>
      current.map((row) =>
        row.rowKey === rowKey
          ? { ...row, ...patch, error: patch.error ?? "" }
          : row,
      ),
    );
  }

  function addRow() {
    const today = getLocalToday();
    const rowKey = `new-${Date.now()}-${Math.random()}`;

    setRows((current) => [
      ...current,
      {
        id: "",
        rowKey,
        startDate: today,
        endDate: today,
        startTime: "09:00",
        endTime: "17:00",
        reason: "",
        isSaving: false,
        error: "",
      },
    ]);
  }

  async function saveRow(row: UnavailableTimeRow) {
    updateRow(row.rowKey, { isSaving: true });

    try {
      const id = unwrapActionResult(await saveDoctorUnavailableTime(doctorId, {
        id: row.id || undefined,
        startDate: row.startDate,
        endDate: row.endDate,
        startTime: row.startTime,
        endTime: row.endTime,
        reason: row.reason,
      }));

      setRows((current) =>
        current.map((item) =>
          item.rowKey === row.rowKey
            ? { ...item, id, isSaving: false, error: "" }
            : item,
        ),
      );
    } catch (error) {
      updateRow(row.rowKey, {
        isSaving: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to save unavailable time.",
      });
    }
  }

  async function deleteRow(row: UnavailableTimeRow) {
    if (!row.id) {
      setRows((current) =>
        current.filter((item) => item.rowKey !== row.rowKey),
      );
      return;
    }

    updateRow(row.rowKey, { isSaving: true });

    try {
      unwrapActionResult(await deleteDoctorUnavailableTime(doctorId, row.id));
      setRows((current) =>
        current.filter((item) => item.rowKey !== row.rowKey),
      );
    } catch (error) {
      updateRow(row.rowKey, {
        isSaving: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to delete unavailable time.",
      });
    }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
        <h2 className="font-semibold text-[#173F35]">Doctor unavailable times</h2>
        <p className="mt-1 text-sm text-slate-500">
          Record date ranges and times when this doctor cannot take appointments.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] border-collapse text-left">
          <thead className="bg-[#F7F9F6]">
            <tr className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-3">Start date</th>
              <th className="px-4 py-3">End date</th>
              <th className="px-4 py-3">Start time</th>
              <th className="px-4 py-3">End time</th>
              <th className="px-4 py-3">Reason</th>
              {isEditable && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, index) => (
              <tr key={row.rowKey} className="align-top">
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`${row.rowKey}-start-date`}>
                    Start date for unavailable time {index + 1}
                  </label>
                  <input
                    id={`${row.rowKey}-start-date`}
                    type="date"
                    value={row.startDate}
                    disabled={!isEditable || row.isSaving}
                    onChange={(event) =>
                      updateRow(row.rowKey, { startDate: event.target.value })
                    }
                    className={inputClass}
                  />
                </td>
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`${row.rowKey}-end-date`}>
                    End date for unavailable time {index + 1}
                  </label>
                  <input
                    id={`${row.rowKey}-end-date`}
                    type="date"
                    value={row.endDate}
                    disabled={!isEditable || row.isSaving}
                    onChange={(event) =>
                      updateRow(row.rowKey, { endDate: event.target.value })
                    }
                    className={inputClass}
                  />
                </td>
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`${row.rowKey}-start-time`}>
                    Start time for unavailable time {index + 1}
                  </label>
                  <input
                    id={`${row.rowKey}-start-time`}
                    type="time"
                    value={row.startTime}
                    disabled={!isEditable || row.isSaving}
                    onChange={(event) =>
                      updateRow(row.rowKey, { startTime: event.target.value })
                    }
                    className={inputClass}
                  />
                </td>
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`${row.rowKey}-end-time`}>
                    End time for unavailable time {index + 1}
                  </label>
                  <input
                    id={`${row.rowKey}-end-time`}
                    type="time"
                    value={row.endTime}
                    disabled={!isEditable || row.isSaving}
                    onChange={(event) =>
                      updateRow(row.rowKey, { endTime: event.target.value })
                    }
                    className={inputClass}
                  />
                </td>
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`${row.rowKey}-reason`}>
                    Reason for unavailable time {index + 1}
                  </label>
                  <input
                    id={`${row.rowKey}-reason`}
                    type="text"
                    value={row.reason}
                    disabled={!isEditable || row.isSaving}
                    onChange={(event) =>
                      updateRow(row.rowKey, { reason: event.target.value })
                    }
                    placeholder="Reason"
                    className={inputClass}
                  />
                  {row.error && (
                    <p className="mt-1.5 text-xs text-rose-600" role="alert">
                      {row.error}
                    </p>
                  )}
                </td>
                {isEditable && (
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => void saveRow(row)}
                        disabled={row.isSaving}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B55] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#125744] disabled:cursor-wait disabled:opacity-60"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        {row.isSaving ? "Saving" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteRow(row)}
                        disabled={row.isSaving}
                        aria-label={`Delete unavailable time ${index + 1}`}
                        className="inline-flex items-center justify-center rounded-lg border border-rose-200 px-2.5 py-2 text-rose-600 transition hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={isEditable ? 6 : 5} className="px-4 py-8 text-center text-sm text-slate-500">
                  No unavailable times added.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isEditable && (
        <div className="border-t border-slate-100 px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-2 rounded-xl border border-dashed border-[#82A995] bg-[#F8FCF9] px-4 py-2.5 text-sm font-semibold text-[#176B55] transition hover:bg-[#F0F8F2]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add unavailable time
          </button>
        </div>
      )}
    </section>
  );
}
