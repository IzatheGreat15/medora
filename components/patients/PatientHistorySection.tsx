"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";

import DeleteConfirmModal from "@/components/shared/DeleteConfirmModal";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import {
  addPatientHistoryEntry,
  deletePatientHistoryEntry,
  getPatientHistory,
  updatePatientHistoryEntry,
  type PatientHistoryEntry,
} from "@/app/(dashboard)/patients/actions";
import { formatPlainDate, getManilaToday } from "@/lib/patients/age";
import {
  validateHistoryEntryInput,
  type HistoryEntryInput,
  type HistoryFieldErrors,
} from "@/lib/patients/validation";

type Props = {
  patientId: string;
  /** True when the viewer may add, edit and delete entries. */
  canEdit: boolean;
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-[#263B33] outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-4 focus:ring-[#DDF3E7] disabled:bg-slate-50";

export default function PatientHistorySection({ patientId, canEdit }: Props) {
  const formId = useId();
  const [entries, setEntries] = useState<PatientHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<HistoryEntryInput>({
    entryDate: "",
    title: "",
    details: "",
  });
  const [errors, setErrors] = useState<HistoryFieldErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PatientHistoryEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      setEntries(await getPatientHistory(patientId));
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Unable to load the history.",
      );
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openAdd() {
    setEditingId(null);
    setForm({ entryDate: getManilaToday(), title: "", details: "" });
    setErrors({});
    setFormError("");
    setShowForm(true);
  }

  function openEdit(entry: PatientHistoryEntry) {
    setEditingId(entry.id);
    setForm({
      entryDate: entry.entryDate,
      title: entry.title,
      details: entry.details,
    });
    setErrors({});
    setFormError("");
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;
    setShowForm(false);
    setEditingId(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const validation = validateHistoryEntryInput(form);
    if (!validation.ok) {
      setErrors(validation.errors);
      setFormError("Please correct the highlighted fields.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      const result = editingId
        ? await updatePatientHistoryEntry(editingId, form)
        : await addPatientHistoryEntry(patientId, form);

      if (!result.ok) {
        setErrors(result.errors ?? {});
        setFormError(result.message);
        return;
      }

      setShowForm(false);
      setEditingId(null);
      await load();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save the history entry.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const result = await deletePatientHistoryEntry(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);

    if (result.ok) {
      await load();
    } else {
      setLoadError(result.message);
    }
  }

  const dateId = `${formId}-date`;
  const titleId = `${formId}-title`;
  const detailsId = `${formId}-details`;

  return (
    <section
      aria-labelledby={`${formId}-heading`}
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={`${formId}-heading`} className="text-base font-semibold text-[#173F35]">
          Patient history
        </h2>
        {canEdit && !showForm ? (
          <button
            type="button"
            onClick={openAdd}
            className="rounded-xl bg-[#52765E] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#476A53]"
          >
            Add history entry
          </button>
        ) : null}
      </div>

      {showForm ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          aria-label={editingId ? "Edit history entry" : "Add history entry"}
          className="mb-6 space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
        >
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor={dateId} className="mb-2 block text-sm font-medium text-slate-700">
                Date
              </label>
              <input
                id={dateId}
                type="date"
                value={form.entryDate}
                max={getManilaToday()}
                disabled={saving}
                aria-invalid={errors.entryDate ? true : undefined}
                aria-describedby={errors.entryDate ? `${dateId}-error` : undefined}
                onChange={(event) => setForm({ ...form, entryDate: event.target.value })}
                className={inputClass}
              />
              {errors.entryDate ? (
                <p id={`${dateId}-error`} className="mt-1.5 text-xs text-rose-600">{errors.entryDate}</p>
              ) : null}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor={titleId} className="mb-2 block text-sm font-medium text-slate-700">
                Title
              </label>
              <input
                id={titleId}
                type="text"
                value={form.title}
                maxLength={120}
                disabled={saving}
                placeholder="e.g. Tooth extraction"
                aria-invalid={errors.title ? true : undefined}
                aria-describedby={errors.title ? `${titleId}-error` : undefined}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                className={inputClass}
              />
              {errors.title ? (
                <p id={`${titleId}-error`} className="mt-1.5 text-xs text-rose-600">{errors.title}</p>
              ) : null}
            </div>
          </div>

          <div>
            <label htmlFor={detailsId} className="mb-2 block text-sm font-medium text-slate-700">
              Details
            </label>
            <textarea
              id={detailsId}
              rows={4}
              value={form.details}
              maxLength={4000}
              disabled={saving}
              aria-invalid={errors.details ? true : undefined}
              aria-describedby={errors.details ? `${detailsId}-error` : undefined}
              onChange={(event) => setForm({ ...form, details: event.target.value })}
              className={inputClass}
            />
            {errors.details ? (
              <p id={`${detailsId}-error`} className="mt-1.5 text-xs text-rose-600">{errors.details}</p>
            ) : null}
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#52765E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#476A53] disabled:opacity-60"
            >
              {saving ? "Saving..." : editingId ? "Save entry" : "Add entry"}
            </button>
          </div>
        </form>
      ) : null}

      {loadError ? (
        <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {loadError}
        </div>
      ) : null}

      {loading ? (
        <LoadingSpinner label="Loading history" />
      ) : entries.length === 0 ? (
        <p className="text-sm text-slate-500">No history has been recorded yet.</p>
      ) : (
        <ol className="space-y-4">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    {formatPlainDate(entry.entryDate)}
                  </p>
                  <h3 className="mt-1 text-sm font-semibold text-[#173F35]">{entry.title}</h3>
                  {entry.details ? (
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">
                      {entry.details}
                    </p>
                  ) : null}
                </div>
                {canEdit ? (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      aria-label={`Edit history entry ${entry.title}`}
                      onClick={() => openEdit(entry)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete history entry ${entry.title}`}
                      onClick={() => setDeleteTarget(entry)}
                      className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}

      <DeleteConfirmModal
        open={deleteTarget !== null}
        title="Delete history entry?"
        description="This history entry will be permanently removed."
        itemName={deleteTarget?.title}
        confirmLabel="Delete"
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );
}
