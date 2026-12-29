
"use client";

import { useId, useState } from 'react';
import type { PatientDetails } from '@/lib/booking/types';
import {
  PATIENT_LIMITS,
  validatePatientDetails,
  type PatientField,
} from '@/lib/booking/validation';

type PatientDetailsStepProps = {
  patient: PatientDetails;
  onChange: (patient: PatientDetails) => void;
};

export default function PatientDetailsStep({
  patient,
  onChange,
}: PatientDetailsStepProps) {
  const idPrefix = useId();
  const [touched, setTouched] = useState<Partial<Record<PatientField, boolean>>>(
    {},
  );

  const validation = validatePatientDetails(patient);
  const errors = validation.ok ? {} : validation.errors;

  const update = (key: PatientField, value: string) => {
    onChange({
      ...patient,
      [key]: value,
    });
  };

  const markTouched = (key: PatientField) => {
    setTouched((current) => (current[key] ? current : { ...current, [key]: true }));
  };

  // Show a field's error once the patient has left it, or immediately for notes
  // (which can only fail by exceeding the limit).
  const visibleError = (key: PatientField) =>
    touched[key] || key === 'notes' ? errors[key] : undefined;

  const errorId = (key: PatientField) => `${idPrefix}-${key}-error`;

  const fieldA11y = (key: PatientField, describedBy?: string) => {
    const error = visibleError(key);
    const ids = [describedBy, error ? errorId(key) : undefined]
      .filter(Boolean)
      .join(' ');

    return {
      'aria-invalid': error ? true : undefined,
      'aria-describedby': ids || undefined,
    } as const;
  };

  const renderError = (key: PatientField) => {
    const error = visibleError(key);

    return error ? (
      <span
        id={errorId(key)}
        className="mt-1.5 block text-xs font-normal leading-5 text-rose-600"
      >
        {error}
      </span>
    ) : null;
  };

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#176B55] focus:ring-2 focus:ring-[#176B55]/15 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:focus:ring-rose-200';

  const notesHintId = `${idPrefix}-notes-hint`;

  return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Step 4 of 5
      </p>

      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        Your details
      </h1>

      <p className="mt-2 text-sm leading-6 text-slate-500 sm:text-base">
        No account is needed. Enter your contact details so the clinic can
        manage your appointment.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-slate-700">
            Full name <span className="text-rose-500">*</span>

            <input
              required
              type="text"
              autoComplete="name"
              maxLength={PATIENT_LIMITS.fullNameMax}
              value={patient.fullName}
              onChange={(event) => update('fullName', event.target.value)}
              onBlur={() => markTouched('fullName')}
              placeholder="Enter your full name"
              className={inputClass}
              {...fieldA11y('fullName')}
            />
          </label>
          {renderError('fullName')}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            Email address <span className="text-rose-500">*</span>

            <input
              required
              type="email"
              autoComplete="email"
              maxLength={PATIENT_LIMITS.emailMax}
              value={patient.email}
              onChange={(event) => update('email', event.target.value)}
              onBlur={() => markTouched('email')}
              placeholder="you@example.com"
              className={inputClass}
              {...fieldA11y('email')}
            />
          </label>
          {renderError('email')}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            Phone number <span className="text-rose-500">*</span>

            <input
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={PATIENT_LIMITS.phoneMaxLength}
              value={patient.phone}
              onChange={(event) => update('phone', event.target.value)}
              onBlur={() => markTouched('phone')}
              placeholder="e.g. 0917 123 4567"
              className={inputClass}
              {...fieldA11y('phone')}
            />
          </label>
          {renderError('phone')}
        </div>

        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-slate-700">
            Reason for visit or additional notes{' '}
            <span className="font-normal text-slate-400">(optional)</span>

            <textarea
              rows={4}
              maxLength={PATIENT_LIMITS.notesMax}
              value={patient.notes}
              onChange={(event) => update('notes', event.target.value)}
              onBlur={() => markTouched('notes')}
              placeholder="Share anything you'd like the clinic to know before your visit."
              className={`${inputClass} resize-y`}
              {...fieldA11y('notes', notesHintId)}
            />
          </label>
          {renderError('notes')}

          <span
            id={notesHintId}
            className="mt-1.5 block text-xs font-normal leading-5 text-slate-400"
          >
            Please avoid including highly sensitive medical information in
            this field.
          </span>
        </div>
      </div>

      <p className="mt-5 text-xs leading-5 text-slate-500">
        By continuing, you agree that the clinic may use these details to
        contact you about this appointment.
      </p>
    </section>
  );
}
