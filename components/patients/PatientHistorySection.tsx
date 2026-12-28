"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { FileText, Paperclip, Plus, X } from "lucide-react";

import CustomSelect from "@/components/shared/CustomSelect";
import DeleteConfirmModal from "@/components/shared/DeleteConfirmModal";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import {
  addPatientHistoryEntry,
  deletePatientHistoryEntry,
  deletePatientHistoryFile,
  getPatientHistory,
  getPatientHistoryFileUrl,
  getPatientHistoryOptions,
  updatePatientHistoryEntry,
  uploadPatientHistoryFile,
  type PatientHistoryEntry,
  type PatientHistoryFile,
} from "@/app/(dashboard)/patients/actions";
import {
  ALLOWED_FILE_LABEL,
  FILE_INPUT_ACCEPT,
  MAX_FILES_PER_ENTRY,
  MAX_FILE_BYTES,
  formatFileSize,
  validateAttachment,
} from "@/lib/patients/files";
import { formatPlainDate, getManilaToday, isValidIsoDate } from "@/lib/patients/age";
import type { AvailableDoctor } from "@/lib/patients/doctor-services";
import {
  MAX_HISTORY_SERVICE_LINES,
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
    services: [{ doctorId: "", serviceId: "" }],
    details: "",
  });
  const [options, setOptions] = useState<AvailableDoctor[]>([]);
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const [optionsError, setOptionsError] = useState("");
  const [errors, setErrors] = useState<HistoryFieldErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PatientHistoryEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editingEntry = entries.find((entry) => entry.id === editingId);
  const existingFileCount = editingEntry?.files.length ?? 0;

  // Lines already stored on the entry stay selectable while its date is
  // unchanged, even if the doctor's schedule has since changed.
  const keptPairs =
    editingEntry && editingEntry.entryDate === form.entryDate
      ? editingEntry.services.filter((line) => line.doctorId && line.serviceId)
      : [];

  const doctorChoices: AvailableDoctor[] = (() => {
    const merged = options.map((doctor) => ({
      ...doctor,
      services: [...doctor.services],
    }));

    for (const line of keptPairs) {
      let doctor = merged.find((item) => item.doctorId === line.doctorId);
      if (!doctor) {
        doctor = { doctorId: line.doctorId!, doctorName: line.doctorName, services: [] };
        merged.push(doctor);
      }
      if (!doctor.services.some((service) => service.serviceId === line.serviceId)) {
        doctor.services.push({ serviceId: line.serviceId!, serviceName: line.serviceName });
      }
    }

    return merged;
  })();

  // Load the doctors who work on the chosen date whenever it changes.
  useEffect(() => {
    if (!showForm || !isValidIsoDate(form.entryDate)) return;

    let cancelled = false;

    getPatientHistoryOptions(form.entryDate).then((result) => {
      if (cancelled) return;

      if (result.ok) {
        setOptions(result.doctors);
        setOptionsError("");
      } else {
        setOptions([]);
        setOptionsError(result.message);
      }
      setOptionsLoaded(true);
    });

    return () => {
      cancelled = true;
    };
  }, [showForm, form.entryDate]);

  // Clear any line whose doctor and service no longer fit the chosen date.
  useEffect(() => {
    if (!optionsLoaded) return;

    setForm((current) => {
      let changed = false;
      const services = current.services.map((line) => {
        if (!line.doctorId && !line.serviceId) return line;

        const doctor = doctorChoices.find((item) => item.doctorId === line.doctorId);
        const valid =
          doctor &&
          (!line.serviceId ||
            doctor.services.some((service) => service.serviceId === line.serviceId));

        if (valid) return line;

        changed = true;
        return { doctorId: "", serviceId: "" };
      });

      return changed ? { ...current, services } : current;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsLoaded, options]);

  function setLine(index: number, patch: Partial<{ doctorId: string; serviceId: string }>) {
    setForm((current) => ({
      ...current,
      services: current.services.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));
    setErrors((current) => ({ ...current, services: undefined }));
  }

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
    setForm({
      entryDate: getManilaToday(),
      services: [{ doctorId: "", serviceId: "" }],
      details: "",
    });
    setOptions([]);
    setOptionsLoaded(false);
    setOptionsError("");
    setErrors({});
    setFormError("");
    setPendingFiles([]);
    setFileError("");
    setShowForm(true);
  }

  function openEdit(entry: PatientHistoryEntry) {
    setEditingId(entry.id);
    setForm({
      entryDate: entry.entryDate,
      services:
        entry.services.length > 0
          ? entry.services.map((line) => ({
              doctorId: line.doctorId ?? "",
              serviceId: line.serviceId ?? "",
            }))
          : [{ doctorId: "", serviceId: "" }],
      details: entry.details,
    });
    setOptions([]);
    setOptionsLoaded(false);
    setOptionsError("");
    setErrors({});
    setFormError("");
    setPendingFiles([]);
    setFileError("");
    setShowForm(true);
  }

  function handleFilesChosen(chosen: FileList | null) {
    if (!chosen) return;

    const next = [...pendingFiles];
    let error = "";

    for (const file of Array.from(chosen)) {
      const invalid = validateAttachment(file);
      if (invalid) {
        error = invalid;
        continue;
      }
      if (existingFileCount + next.length >= MAX_FILES_PER_ENTRY) {
        error = `An entry can have at most ${MAX_FILES_PER_ENTRY} files.`;
        break;
      }
      next.push(file);
    }

    setPendingFiles(next);
    setFileError(error);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function openFile(file: PatientHistoryFile) {
    const result = await getPatientHistoryFileUrl(file.id);
    if (result.ok) {
      window.open(result.url, "_blank", "noopener,noreferrer");
    } else {
      setLoadError(result.message);
    }
  }

  async function removeFile(file: PatientHistoryFile) {
    const result = await deletePatientHistoryFile(file.id);
    if (result.ok) {
      await load();
    } else {
      setLoadError(result.message);
    }
  }

  /** Uploads one file per request; returns the names that failed. */
  async function uploadPending(entryId: string): Promise<string[]> {
    const failed: string[] = [];

    for (const file of pendingFiles) {
      const data = new FormData();
      data.set("file", file);
      const result = await uploadPatientHistoryFile(entryId, data);
      if (!result.ok) failed.push(`${file.name} (${result.message})`);
    }

    return failed;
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

      const failedUploads =
        pendingFiles.length > 0 ? await uploadPending(result.entry.id) : [];

      setShowForm(false);
      setEditingId(null);
      setPendingFiles([]);
      setNotice(
        failedUploads.length > 0
          ? `The entry was saved, but these files could not be attached: ${failedUploads.join("; ")}`
          : "",
      );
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
    setNotice("");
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
  const servicesId = `${formId}-services`;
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

          </div>

          <fieldset aria-describedby={errors.services ? `${servicesId}-error` : undefined} className="space-y-3">
            <legend className="mb-2 block text-sm font-medium text-slate-700">Doctor and service</legend>

            {optionsError ? (
              <p role="alert" className="text-xs text-rose-600">{optionsError}</p>
            ) : optionsLoaded && doctorChoices.length === 0 ? (
              <p className="text-xs text-amber-700">
                No doctor is scheduled to work on the selected day. Choose another date.
              </p>
            ) : null}

            {form.services.map((line, index) => {
              const doctor = doctorChoices.find((item) => item.doctorId === line.doctorId);

              return (
                <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <div>
                    <label htmlFor={`${servicesId}-doctor-${index}`} className="mb-1.5 block text-xs font-medium text-slate-600">
                      Doctor {index + 1}
                    </label>
                    <CustomSelect
                      id={`${servicesId}-doctor-${index}`}
                      aria-label={`Doctor ${index + 1}`}
                      value={line.doctorId}
                      disabled={saving || !optionsLoaded}
                      onValueChange={(value) => setLine(index, { doctorId: value, serviceId: "" })}
                      className={inputClass}
                    >
                      <option value="">Select doctor</option>
                      {doctorChoices.map((item) => (
                        <option key={item.doctorId} value={item.doctorId}>{item.doctorName}</option>
                      ))}
                    </CustomSelect>
                  </div>

                  <div>
                    <label htmlFor={`${servicesId}-service-${index}`} className="mb-1.5 block text-xs font-medium text-slate-600">
                      Service {index + 1}
                    </label>
                    <CustomSelect
                      id={`${servicesId}-service-${index}`}
                      aria-label={`Service ${index + 1}`}
                      value={line.serviceId}
                      disabled={saving || !doctor}
                      onValueChange={(value) => setLine(index, { serviceId: value })}
                      className={inputClass}
                    >
                      <option value="">Select service</option>
                      {(doctor?.services ?? []).map((item) => (
                        <option key={item.serviceId} value={item.serviceId}>{item.serviceName}</option>
                      ))}
                    </CustomSelect>
                  </div>

                  {form.services.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Remove doctor and service line ${index + 1}`}
                      title="Remove line"
                      disabled={saving}
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          services: current.services.filter((_, i) => i !== index),
                        }))
                      }
                      className="mb-1 rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}

            {form.services.length < MAX_HISTORY_SERVICE_LINES ? (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    services: [...current.services, { doctorId: "", serviceId: "" }],
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus size={14} aria-hidden="true" />
                Add another service
              </button>
            ) : null}

            {errors.services ? (
              <p id={`${servicesId}-error`} className="text-xs text-rose-600">{errors.services}</p>
            ) : null}
          </fieldset>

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

          <div>
            <p className="mb-2 block text-sm font-medium text-slate-700">Attachments</p>

            {editingEntry && editingEntry.files.length > 0 ? (
              <ul className="mb-2 space-y-1.5">
                {editingEntry.files.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-slate-700">
                      <FileText size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                      <span className="truncate">{file.fileName}</span>
                      <span className="shrink-0 text-xs text-slate-400">{formatFileSize(file.sizeBytes)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove file ${file.fileName}`}
                      title="Remove file"
                      disabled={saving}
                      onClick={() => void removeFile(file)}
                      className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {pendingFiles.length > 0 ? (
              <ul className="mb-2 space-y-1.5">
                {pendingFiles.map((file, index) => (
                  <li
                    key={`${file.name}-${index}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-slate-700">
                      <Paperclip size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                      <span className="truncate">{file.name}</span>
                      <span className="shrink-0 text-xs text-slate-400">{formatFileSize(file.size)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove attachment ${file.name}`}
                      title="Remove attachment"
                      disabled={saving}
                      onClick={() =>
                        setPendingFiles(pendingFiles.filter((_, i) => i !== index))
                      }
                      className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            <input
              ref={fileInputRef}
              id={`${formId}-files`}
              type="file"
              multiple
              accept={FILE_INPUT_ACCEPT}
              aria-label="Attach files"
              disabled={saving}
              onChange={(event) => handleFilesChosen(event.target.files)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-200 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              {ALLOWED_FILE_LABEL}, up to {MAX_FILE_BYTES / (1024 * 1024)} MB each and {MAX_FILES_PER_ENTRY} files per entry.
            </p>
            {fileError ? (
              <p role="alert" className="mt-1.5 text-xs text-rose-600">{fileError}</p>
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

      {notice ? (
        <div role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {notice}
        </div>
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
                  {entry.services.length > 0 ? (
                    <ul aria-label={`Services on ${formatPlainDate(entry.entryDate)}`} className="mt-1 space-y-0.5">
                      {entry.services.map((line) => (
                        <li key={line.id} className="text-sm font-semibold text-[#173F35]">
                          <span>{line.doctorName}</span>
                          <span className="font-normal text-slate-500"> — </span>
                          <span>{line.serviceName}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">No doctor or service recorded.</p>
                  )}
                  {entry.details ? (
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">
                      {entry.details}
                    </p>
                  ) : null}
                  {entry.files.length > 0 ? (
                    <ul aria-label={`Files on ${formatPlainDate(entry.entryDate)}`} className="mt-3 flex flex-wrap gap-2">
                      {entry.files.map((file) => (
                        <li key={file.id}>
                          <button
                            type="button"
                            aria-label={`Open ${file.fileName}`}
                            title={`Open ${file.fileName}`}
                            onClick={() => void openFile(file)}
                            className="inline-flex max-w-[16rem] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#82A995] hover:bg-[#DDF3E7] hover:text-[#176B55]"
                          >
                            <FileText size={14} aria-hidden="true" className="shrink-0" />
                            <span className="truncate">{file.fileName}</span>
                            <span className="shrink-0 text-slate-400">{formatFileSize(file.sizeBytes)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                {canEdit ? (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      aria-label={`Edit history entry of ${formatPlainDate(entry.entryDate)}`}
                      onClick={() => openEdit(entry)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete history entry of ${formatPlainDate(entry.entryDate)}`}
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
        itemName={deleteTarget ? `Entry of ${formatPlainDate(deleteTarget.entryDate)}` : undefined}
        confirmLabel="Delete"
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );
}
