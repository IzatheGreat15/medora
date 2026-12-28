"use client";

import { useRouter } from "next/navigation";

import PatientForm from "@/components/patients/PatientForm";
import { createPatient } from "../actions";

export default function NewPatientPageClient() {
  const router = useRouter();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#173F35]">Add a patient</h1>
        <p className="mt-1 text-sm text-slate-500">
          Enter the patient&apos;s details. You can add history entries after saving.
        </p>
      </div>

      <PatientForm
        submitLabel="Add patient"
        onSubmit={async (input) => {
          const result = await createPatient(input);
          if (result.ok) {
            router.push(`/patients/${result.patient.id}`);
            return { ok: true };
          }
          return result;
        }}
        onCancel={() => router.push("/patients")}
      />
    </div>
  );
}
