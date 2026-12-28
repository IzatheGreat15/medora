"use client";

import { useId, useMemo, useState, type FormEvent } from "react";

import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { formatAge } from "@/lib/patients/age";
import {
  validatePatientInput,
  type PatientFieldErrors,
  type PatientInput,
} from "@/lib/patients/validation";

export const EMPTY_PATIENT_INPUT: PatientInput = {
  firstName: "",
  middleName: "",
  lastName: "",
  birthday: "",
  sex: "",
  mobile: "",
  email: "",
  address: "",
};

type SubmitResult =
  | { ok: true }
  | { ok: false; message: string; errors?: PatientFieldErrors };

type PatientFormProps = {
  initialValues?: PatientInput;
  submitLabel: string;
  savingLabel?: string;
  /** Today's Manila date, supplied for deterministic age display in tests. */
  today?: string;
  /** Stacks fields in one column, for narrow containers (modal, half-width column). */
  compact?: boolean;
  /** Renders the sections without card borders, shadow or padding (for use inside a modal). */
  bare?: boolean;
  /** Places personal information and contact details side by side (stacked on small screens). */
  split?: boolean;
  onSubmit: (input: PatientInput) => Promise<SubmitResult>;
  onCancel: () => void;
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-[#263B33] outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-4 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";
const labelClass = "mb-2 block text-sm font-medium text-slate-700";

export default function PatientForm({
  initialValues = EMPTY_PATIENT_INPUT,
  submitLabel,
  savingLabel = "Saving...",
  today,
  compact = false,
  bare = false,
  split = false,
  onSubmit,
  onCancel,
}: PatientFormProps) {
  const formId = useId();
  const [values, setValues] = useState<PatientInput>(initialValues);
  const [errors, setErrors] = useState<PatientFieldErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const age = useMemo(
    () => (values.birthday ? formatAge(values.birthday, today) : ""),
    [values.birthday, today],
  );

  function setField<K extends keyof PatientInput>(key: K, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setFormError("");

    const validation = validatePatientInput(values, today);
    if (!validation.ok) {
      setErrors(validation.errors);
      setFormError("Please correct the highlighted fields.");
      return;
    }

    setSaving(true);
    try {
      const result = await onSubmit(values);
      if (!result.ok) {
        setErrors(result.errors ?? {});
        setFormError(result.message);
      }
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save the patient.",
      );
    } finally {
      setSaving(false);
    }
  }

  function field(
    key: keyof PatientInput,
    label: string,
    options: {
      type?: string;
      required?: boolean;
      placeholder?: string;
      autoComplete?: string;
      max?: string;
    } = {},
  ) {
    const id = `${formId}-${key}`;
    const errorId = `${id}-error`;
    return (
      <div>
        <label htmlFor={id} className={labelClass}>
          {label}
          {options.required ? <span aria-hidden="true"> *</span> : null}
        </label>
        <input
          id={id}
          name={key}
          type={options.type ?? "text"}
          value={values[key]}
          required={options.required}
          placeholder={options.placeholder}
          autoComplete={options.autoComplete}
          max={options.max}
          disabled={saving}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={errors[key] ? errorId : undefined}
          onChange={(event) => setField(key, event.target.value)}
          className={inputClass}
        />
        {errors[key] ? (
          <p id={errorId} className="mt-1.5 text-xs text-rose-600">
            {errors[key]}
          </p>
        ) : null}
      </div>
    );
  }

  const sexId = `${formId}-sex`;
  const sectionClass = bare
    ? ""
    : "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6";

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {formError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {formError}
        </div>
      ) : null}

      <div className={split ? "grid items-start gap-6 md:grid-cols-2" : "space-y-6"}>
        <section className={sectionClass}>
          <h2 className="mb-4 text-base font-semibold text-[#173F35]">
            Personal information
          </h2>
          <div className={compact ? "grid gap-4" : "grid gap-4 sm:grid-cols-3"}>
            {field("firstName", "First name", { required: true, autoComplete: "off" })}
            {field("middleName", "Middle name", { autoComplete: "off" })}
            {field("lastName", "Last name", { required: true, autoComplete: "off" })}
          </div>

          <div className={compact ? "mt-4 grid gap-4 sm:grid-cols-2" : "mt-4 grid gap-4 sm:grid-cols-3"}>
            {field("birthday", "Birthday", {
              type: "date",
              required: true,
              max: today,
            })}

            <div>
              <p className={labelClass} id={`${formId}-age-label`}>
                Age
              </p>
              <output
                aria-labelledby={`${formId}-age-label`}
                className="flex min-h-[46px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-600"
              >
                {age || "Calculated from the birthday"}
              </output>
            </div>

            <div className={compact ? "sm:col-span-2" : undefined}>
              <label htmlFor={sexId} className={labelClass}>
                Sex<span aria-hidden="true"> *</span>
              </label>
              <select
                id={sexId}
                name="sex"
                value={values.sex}
                required
                disabled={saving}
                aria-invalid={errors.sex ? true : undefined}
                aria-describedby={errors.sex ? `${sexId}-error` : undefined}
                onChange={(event) => setField("sex", event.target.value)}
                className={inputClass}
              >
                <option value="">Select sex</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
              {errors.sex ? (
                <p id={`${sexId}-error`} className="mt-1.5 text-xs text-rose-600">
                  {errors.sex}
                </p>
              ) : null}
            </div>
          </div>
        </section>

        <section className={sectionClass}>
          <h2 className="mb-4 text-base font-semibold text-[#173F35]">
            Contact details
          </h2>
          <div className={compact ? "grid gap-4" : "grid gap-4 sm:grid-cols-2"}>
            {field("mobile", "Mobile number", {
              type: "tel",
              placeholder: "09XX XXX XXXX",
              autoComplete: "off",
            })}
            {field("email", "Email", {
              type: "email",
              placeholder: "name@example.com",
              autoComplete: "off",
            })}
          </div>
          <div className="mt-4">
            {field("address", "Address", { autoComplete: "off" })}
          </div>
        </section>
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#52765E] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#476A53] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? (
            <>
              <LoadingSpinner label="Saving patient" showLabel={false} size={16} />
              {savingLabel}
            </>
          ) : (
            submitLabel
          )}
        </button>
      </div>
    </form>
  );
}
