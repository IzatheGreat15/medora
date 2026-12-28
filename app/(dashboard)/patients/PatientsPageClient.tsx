"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Eye,
  Pencil,
  Plus,
  Search,
  UserRound,
  X,
} from "lucide-react";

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

function initials(patient: Patient) {
  return `${patient.firstName[0] ?? ""}${patient.lastName[0] ?? ""}`.toUpperCase();
}

function StatusBadge({ archived }: { archived: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
        archived
          ? "bg-slate-100 text-slate-600 ring-slate-500/20"
          : "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          archived ? "bg-slate-400" : "bg-emerald-500"
        }`}
      />
      {archived ? "Archived" : "Active"}
    </span>
  );
}

const iconButtonClass =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-[#82A995] hover:bg-[#DDF3E7] hover:text-[#176B55] focus:outline-none focus:ring-4 focus:ring-[#DDF3E7]";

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
    <div className="mx-auto space-y-7 pb-10">
      {toast ? (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      ) : null}

      {pageError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{pageError}</span>
          <button
            type="button"
            onClick={() => setPageError("")}
            aria-label="Dismiss error"
            className="rounded-md p-1 hover:bg-red-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <h2 className="font-semibold text-[#173F35]">All patients</h2>
          <p className="mt-1 text-sm text-slate-500">
            Search patients and manage their records and history.
          </p>
        </div>

        {/* Table toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div className="text-sm text-slate-500">
              <span className="font-semibold text-slate-800">{patients.length}</span>{" "}
              {patients.length === 1 ? "patient" : "patients"}
            </div>

            <div
              role="group"
              aria-label="Patient status"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1"
            >
              {(["active", "archived"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition ${
                    status === value
                      ? "bg-white text-[#176B55] shadow-sm"
                      : "text-slate-500 hover:text-[#176B55]"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <div className="flex w-full min-w-0 items-center gap-2 sm:gap-3 lg:w-auto lg:justify-end">
            <div className="relative min-w-0 flex-1 lg:w-72 lg:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                aria-label="Search patients"
                placeholder="Search patients..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-4 focus:ring-[#DDF3E7]"
              />
            </div>

            {canCreate ? (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                aria-label="Add patient"
                title="Add patient"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#176B55] text-white shadow-sm transition hover:bg-[#125744] focus:outline-none focus:ring-4 focus:ring-[#DDF3E7]"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center gap-2 p-8 text-sm text-slate-500">
            <LoadingSpinner label="Loading patients..." size={22} />
          </div>
        ) : patients.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead className="bg-[#F7F9F6]">
                <tr className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th scope="col" className="px-5 py-3.5 sm:px-6">Patient</th>
                  <th scope="col" className="px-5 py-3.5">Sex</th>
                  <th scope="col" className="px-5 py-3.5">Contact</th>
                  <th scope="col" className="px-5 py-3.5">Status</th>
                  <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {patients.map((patient) => (
                  <tr key={patient.id} className="transition hover:bg-[#F7F9F6]">
                    <td className="px-5 py-4 sm:px-6">
                      <div className="flex items-center gap-3">
                        <div
                          aria-hidden="true"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDF3E7] text-sm font-bold text-[#176B55]"
                        >
                          {initials(patient)}
                        </div>
                        <div>
                          <Link
                            href={`/patients/${patient.id}`}
                            className="font-semibold text-[#173F35] hover:underline"
                          >
                            {fullName(patient)}
                          </Link>
                          <p className="mt-0.5 text-sm text-slate-500">
                            {formatAge(patient.birthday)}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-sm text-slate-700">{patient.sex}</td>

                    <td className="px-5 py-4">
                      <p className="text-sm text-slate-700">{patient.mobile || "—"}</p>
                      {patient.email ? (
                        <p className="mt-0.5 text-sm text-slate-500">{patient.email}</p>
                      ) : null}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge archived={patient.archivedAt !== null} />
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/patients/${patient.id}`}
                          aria-label={`View ${fullName(patient)}`}
                          title="View patient"
                          className={iconButtonClass}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Link>

                        {status === "active" && canUpdate ? (
                          <button
                            type="button"
                            aria-label={`Edit ${fullName(patient)}`}
                            title="Edit patient"
                            onClick={() => router.push(`/patients/${patient.id}/edit`)}
                            className={iconButtonClass}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : null}

                        {canArchive ? (
                          status === "active" ? (
                            <button
                              type="button"
                              aria-label={`Archive ${fullName(patient)}`}
                              title="Archive patient"
                              onClick={() => setArchiveTarget(patient)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-4 focus:ring-red-100"
                            >
                              <Archive className="h-4 w-4" aria-hidden="true" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Restore ${fullName(patient)}`}
                              title="Restore patient"
                              onClick={() => void handleRestore(patient)}
                              className={iconButtonClass}
                            >
                              <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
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
        ) : !pageError ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F7F9F6] text-slate-400">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-700">
              {query ? "No matching patients" : "No patients found"}
            </p>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {query
                ? "No patients match your search."
                : status === "archived"
                  ? "No archived patients."
                  : "No patients have been added yet."}
            </p>
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-3 text-sm font-semibold text-[#176B55] hover:underline"
              >
                Clear search
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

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
