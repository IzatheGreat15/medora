"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search, X } from "lucide-react";

import PatientForm from "@/components/patients/PatientForm";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import DeleteConfirmModal from "@/components/shared/DeleteConfirmModal";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Toast, { type ToastType } from "@/components/shared/Toast";
import { formatAge } from "@/lib/patients/age";
import {
  archivePatient,
  createPatient,
  getPatients,
  restorePatient,
  type Patient,
  type PatientListStatus,
} from "./actions";

function fullName(patient: Patient) {
  return [patient.firstName, patient.middleName, patient.lastName]
    .filter(Boolean)
    .join(" ");
}

export default function PatientsPageClient() {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission("patient.create");
  const canUpdate = hasPermission("patient.update");
  const canArchive = hasPermission("patient.delete");

  const [status, setStatus] = useState<PatientListStatus>("active");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Patient | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const createTitleId = useId();

  // Debounce the search box.
  useEffect(() => {
    const timeout = window.setTimeout(() => setQuery(search), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setPageError("");
    try {
      setPatients(await getPatients({ search: query, status }));
    } catch (error) {
      setPageError(
        error instanceof Error ? error.message : "Unable to load patients.",
      );
    } finally {
      setLoading(false);
    }
  }, [query, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirmArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    const result = await archivePatient(archiveTarget.id);
    setArchiving(false);

    if (result.ok) {
      setToast({ message: "Patient archived.", type: "success" });
      setArchiveTarget(null);
      await load();
    } else {
      setToast({ message: result.message, type: "error" });
      setArchiveTarget(null);
    }
  }

  async function handleRestore(patient: Patient) {
    const result = await restorePatient(patient.id);
    setToast(
      result.ok
        ? { message: "Patient restored.", type: "success" }
        : { message: result.message, type: "error" },
    );
    if (result.ok) await load();
  }

  return (
    <div className="space-y-6">
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#173F35]">Patients</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your clinic&apos;s patient records.
          </p>
        </div>
        {canCreate ? (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#52765E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#476A53]"
          >
            <Plus size={16} aria-hidden="true" />
            Add patient
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            aria-label="Search patients"
            placeholder="Search by name"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3.5 text-sm outline-none focus:border-[#82A995] focus:ring-4 focus:ring-[#DDF3E7]"
          />
        </div>

        <div role="group" aria-label="Patient status" className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          {(["active", "archived"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
              className={`rounded-lg px-4 py-2 text-sm font-medium capitalize transition ${
                status === value
                  ? "bg-[#DDF3E7] text-[#176B55]"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {pageError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {pageError}
        </div>
      ) : null}

      {loading ? (
        <LoadingSpinner label="Loading patients" />
      ) : patients.length === 0 && !pageError ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {query
            ? "No patients match your search."
            : status === "archived"
              ? "No archived patients."
              : "No patients have been added yet."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Name</th>
                <th scope="col" className="px-5 py-3 font-medium">Age</th>
                <th scope="col" className="px-5 py-3 font-medium">Sex</th>
                <th scope="col" className="px-5 py-3 font-medium">Mobile</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {patients.map((patient) => (
                <tr key={patient.id}>
                  <th scope="row" className="px-5 py-4 font-medium text-[#173F35]">
                    <Link href={`/patients/${patient.id}`} className="hover:underline">
                      {fullName(patient)}
                    </Link>
                  </th>
                  <td className="px-5 py-4 text-slate-600">{formatAge(patient.birthday)}</td>
                  <td className="px-5 py-4 text-slate-600">{patient.sex}</td>
                  <td className="px-5 py-4 text-slate-600">{patient.mobile || "—"}</td>
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <Link
                        href={`/patients/${patient.id}`}
                        aria-label={`View ${fullName(patient)}`}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        View
                      </Link>
                      {status === "active" && canUpdate ? (
                        <button
                          type="button"
                          aria-label={`Edit ${fullName(patient)}`}
                          onClick={() => router.push(`/patients/${patient.id}/edit`)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                      ) : null}
                      {canArchive ? (
                        status === "active" ? (
                          <button
                            type="button"
                            aria-label={`Archive ${fullName(patient)}`}
                            onClick={() => setArchiveTarget(patient)}
                            className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Archive
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Restore ${fullName(patient)}`}
                            onClick={() => void handleRestore(patient)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Restore
                          </button>
                        )
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate ? (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-950/40 p-4 backdrop-blur-sm sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowCreate(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={createTitleId}
            className="my-4 w-full max-w-4xl rounded-2xl bg-slate-50 p-5 shadow-2xl sm:p-6"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id={createTitleId} className="text-lg font-semibold text-[#173F35]">
                  Add a patient
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter the patient&apos;s details. You can add history after saving.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <PatientForm
              compact
              bare
              split
              submitLabel="Add patient"
              onSubmit={async (input) => {
                const result = await createPatient(input);
                if (!result.ok) return result;

                setShowCreate(false);
                setToast({ message: "Patient added.", type: "success" });
                if (status !== "active") setStatus("active");
                else await load();
                return { ok: true };
              }}
              onCancel={() => setShowCreate(false)}
            />
          </div>
        </div>
      ) : null}

      <DeleteConfirmModal
        open={archiveTarget !== null}
        title="Archive patient?"
        description="The patient will be hidden from the active list. Their record and history are kept and can be restored."
        itemName={archiveTarget ? fullName(archiveTarget) : undefined}
        confirmLabel="Archive"
        loading={archiving}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => void confirmArchive()}
      />
    </div>
  );
}
