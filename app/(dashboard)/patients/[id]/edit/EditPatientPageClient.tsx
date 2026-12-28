"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import PatientForm from "@/components/patients/PatientForm";
import PatientHistorySection from "@/components/patients/PatientHistorySection";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { getPatient, updatePatient, type Patient } from "../../actions";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; patient: Patient }
  | { status: "missing" }
  | { status: "error"; message: string };

export default function EditPatientPageClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const patientId = params.id;
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;

    getPatient(patientId)
      .then((patient) => {
        if (cancelled) return;
        setState(
          patient && !patient.archivedAt
            ? { status: "ready", patient }
            : { status: "missing" },
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message:
            error instanceof Error ? error.message : "Unable to load the patient.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [patientId]);

  if (state.status === "loading") {
    return <LoadingSpinner label="Loading patient" />;
  }

  if (state.status === "missing" || state.status === "error") {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-[#173F35]">
          {state.status === "missing" ? "Patient not found" : "Something went wrong"}
        </h1>
        <p role="alert" className="mt-2 text-sm text-slate-600">
          {state.status === "missing"
            ? "This patient does not exist, is archived, or belongs to another clinic."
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

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#173F35]">Edit patient</h1>
        <p className="mt-1 text-sm text-slate-500">
          {patient.firstName} {patient.lastName}
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <PatientForm
          compact
          initialValues={{
            firstName: patient.firstName,
            middleName: patient.middleName,
            lastName: patient.lastName,
            birthday: patient.birthday,
            sex: patient.sex,
            mobile: patient.mobile,
            email: patient.email,
            address: patient.address,
          }}
          submitLabel="Save changes"
          onSubmit={async (input) => {
            const result = await updatePatient(patient.id, input);
            if (result.ok) {
              router.push(`/patients/${patient.id}`);
              return { ok: true };
            }
            return result;
          }}
          onCancel={() => router.push(`/patients/${patient.id}`)}
        />

        <PatientHistorySection patientId={patient.id} canEdit />
      </div>
    </div>
  );
}
