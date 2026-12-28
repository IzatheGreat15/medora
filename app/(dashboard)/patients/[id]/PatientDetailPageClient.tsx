"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import PatientHistorySection from "@/components/patients/PatientHistorySection";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import DeleteConfirmModal from "@/components/shared/DeleteConfirmModal";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Toast, { type ToastType } from "@/components/shared/Toast";
import { formatAge, formatPlainDate } from "@/lib/patients/age";
import { archivePatient, getPatient, restorePatient, type Patient } from "../actions";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; patient: Patient }
  | { status: "missing" }
  | { status: "error"; message: string };

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-[#263B33]">{value || "—"}</dd>
    </div>
  );
}

export default function PatientDetailPageClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const patientId = params.id;
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("patient.update");
  const canArchive = hasPermission("patient.delete");

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const load = useCallback(async () => {
    try {
      const patient = await getPatient(patientId);
      setState(patient ? { status: "ready", patient } : { status: "missing" });
    } catch (error) {
      setState({
        status: "error",
        message:
          error instanceof Error ? error.message : "Unable to load the patient.",
      });
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return <LoadingSpinner label="Loading patient" />;
  }

  if (state.status !== "ready") {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-[#173F35]">
          {state.status === "missing" ? "Patient not found" : "Something went wrong"}
        </h1>
        <p role="alert" className="mt-2 text-sm text-slate-600">
          {state.status === "missing"
            ? "This patient does not exist or belongs to another clinic."
            : state.message}
        </p>
        <Link
          href="/patients"
          className="mt-6 inline-block rounded-xl bg-[#52765E] px-5 py-3 text-sm font-semibold text-white"
        >
          Back to patients
        </Link>
      </section>
    );
  }

  const { patient } = state;
  const archived = patient.archivedAt !== null;
  const name = [patient.firstName, patient.middleName, patient.lastName]
    .filter(Boolean)
    .join(" ");

  async function applyArchive(archive: boolean) {
    setArchiving(true);
    const result = archive
      ? await archivePatient(patient.id)
      : await restorePatient(patient.id);
    setArchiving(false);
    setConfirmArchive(false);

    if (result.ok) {
      setToast({
        message: archive ? "Patient archived." : "Patient restored.",
        type: "success",
      });
      await load();
    } else {
      setToast({ message: result.message, type: "error" });
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {toast ? (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/patients" className="text-sm text-slate-500 hover:underline">
            ← Patients
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-[#173F35]">{name}</h1>
          {archived ? (
            <p className="mt-1 inline-block rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
              Archived
            </p>
          ) : null}
        </div>

        <div className="flex gap-2">
          {canUpdate && !archived ? (
            <button
              type="button"
              onClick={() => router.push(`/patients/${patient.id}/edit`)}
              className="rounded-xl bg-[#52765E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#476A53]"
            >
              Edit patient
            </button>
          ) : null}
          {canArchive ? (
            <button
              type="button"
              onClick={() => (archived ? void applyArchive(false) : setConfirmArchive(true))}
              className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {archived ? "Restore patient" : "Archive patient"}
            </button>
          ) : null}
        </div>
      </div>

      <section
        aria-labelledby="patient-details-heading"
        className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
      >
        <h2 id="patient-details-heading" className="mb-4 text-base font-semibold text-[#173F35]">
          Patient details
        </h2>
        <dl className="grid gap-5 sm:grid-cols-3">
          <Detail label="Birthday" value={formatPlainDate(patient.birthday)} />
          <Detail label="Age" value={formatAge(patient.birthday)} />
          <Detail label="Sex" value={patient.sex} />
          <Detail label="Mobile" value={patient.mobile} />
          <Detail label="Email" value={patient.email} />
          <Detail label="Address" value={patient.address} />
        </dl>
      </section>

      <PatientHistorySection patientId={patient.id} canEdit={canUpdate && !archived} />

      <DeleteConfirmModal
        open={confirmArchive}
        title="Archive patient?"
        description="The patient will be hidden from the active list. Their record and history are kept and can be restored."
        itemName={name}
        confirmLabel="Archive"
        loading={archiving}
        onClose={() => setConfirmArchive(false)}
        onConfirm={() => void applyArchive(true)}
      />
    </div>
  );
}
