"use client";

import {
  Suspense,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Building2,
  Check,
  Clock3,
  Mail,
  MapPin,
  Phone,
  Save,
  Users,
} from "lucide-react";

import DoctorsTable, {
  type DoctorTableItem,
} from "@/components/doctor/DoctorsTable";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import CustomSelect from "@/components/shared/CustomSelect";
import { usePermissions } from "@/components/providers/PermissionsProvider";

import {
  getBranchById,
  updateBranch,
  type BranchStatus,
} from "../../actions";

import Toast from "@/components/shared/Toast";
import { unwrapActionResult } from "@/lib/actions/result";

type BranchForm = {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  status: BranchStatus;
  openingHours: Record<
    string,
    { open: boolean; start: string; end: string }
  >;
};

type BranchDoctor = DoctorTableItem;

const defaultHours: BranchForm["openingHours"] = {
  Monday: { open: true, start: "09:00", end: "17:00" },
  Tuesday: { open: true, start: "09:00", end: "17:00" },
  Wednesday: { open: true, start: "09:00", end: "17:00" },
  Thursday: { open: true, start: "09:00", end: "17:00" },
  Friday: { open: true, start: "09:00", end: "17:00" },
  Saturday: { open: true, start: "09:00", end: "13:00" },
  Sunday: { open: false, start: "09:00", end: "17:00" },
};

function Field({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700">
        {icon}
        {label}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-4 focus:ring-[#DDF3E7]";

export default function EditBranchPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto animate-pulse space-y-6 pb-10">
          <div className="h-8 w-48 rounded-lg bg-slate-200" />
          <div className="grid gap-6 md:grid-cols-2">
            <div className="h-80 rounded-2xl bg-white" />
            <div className="h-80 rounded-2xl bg-white" />
          </div>
          <div className="h-48 rounded-2xl bg-white" />
        </div>
      }
    >
      <EditBranchForm />
    </Suspense>
  );
}

function EditBranchForm() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canUpdateBranch = hasPermission("branch.update");
  const canViewDoctors = hasPermission("doctor.view");
  const canUpdateDoctor = hasPermission("doctor.update");
  const branchId = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  const [form, setForm] = useState<BranchForm | null>(null);
  const [doctors, setDoctors] = useState<DoctorTableItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  const [messageType, setMessageType] = useState<
    "success" | "error"
  >("success");

  const loadBranch = useCallback(async () => {
    setIsLoading(true);
    setSavedMessage("");

    try {
      const branch = unwrapActionResult(await getBranchById(branchId));

      const savedHours = branch.opening_hours ?? {};

      setForm({
        id: branch.id,
        name: branch.name,
        code: branch.code,
        address: branch.address,
        phone: branch.phone,
        email: branch.email ?? "",
        status: branch.status,
        openingHours: Object.fromEntries(
          Object.entries({
            ...defaultHours,
            ...savedHours,
          }).map(([day, hours]) => [
            day,
            {
              ...defaultHours[day],
              ...hours,
            },
          ])
        ),
      });

      // Doctors are loaded from doctor_branches by getBranchById().
      setDoctors(branch.doctorList);
    } catch (error) {
      console.error("Failed to load branch:", error);
      setMessageType("error");
      setSavedMessage(
        error instanceof Error
          ? error.message
          : "Unable to load branch details."
      );
    } finally {
      setIsLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    void loadBranch();
  }, [loadBranch]);

  function updateField<K extends keyof BranchForm>(
    key: K,
    value: BranchForm[K]
  ) {
    setForm((current) =>
      current ? { ...current, [key]: value } : current
    );
    setSavedMessage("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!form) return;

    setIsSaving(true);
    setSavedMessage("");

    try {
      unwrapActionResult(await updateBranch(form.id, {
        name: form.name,
        code: form.code,
        address: form.address,
        phone: form.phone,
        email: form.email,
        status: form.status,
        openingHours: form.openingHours,
      }));

      setMessageType("success");
      setSavedMessage("Branch details saved successfully.");
    } catch (error) {
      console.error("Failed to save branch:", error);
      setMessageType("error");
      setSavedMessage(
        error instanceof Error
          ? error.message
          : "Unable to save branch changes."
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleHoursChange(
    day: string,
    key: "open" | "start" | "end",
    value: boolean | string
  ) {
    setForm((current) => {
      if (!current) return current;

      return {
        ...current,
        openingHours: {
          ...current.openingHours,
          [day]: {
            ...current.openingHours[day],
            [key]: value,
          },
        },
      };
    });

    setSavedMessage("");
  }

  function handleRemoveDoctorFromBranch(doctor: DoctorTableItem) {
    // Doctor removal should delete the doctor_branches assignment,
    // not delete the doctor record itself.
    router.push(`/doctors/${doctor.id}/edit`);
  }

  if (isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center text-sm text-slate-500">
        <LoadingSpinner label="Loading branch details..." size={20} />
      </div>
    );
  }

  if (!form) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <Building2 className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-xl font-bold text-[#173F35]">
          Branch not found
        </h2>
        {savedMessage && (
          <p className="mt-2 text-sm text-red-600">
            {savedMessage}
          </p>
        )}
        <button
          onClick={() => router.push("/branches")}
          className="mt-5 rounded-xl bg-[#176B55] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#125744]"
        >
          Back to branches
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto space-y-6 pb-10">
      {savedMessage && (
        <Toast
          message={savedMessage}
          type={messageType}
          onClose={() => setSavedMessage("")}
        />
      )}

      <form
        id="branch-edit-form"
        onSubmit={handleSave}
        className="flex flex-col gap-6 md:flex-row"
      >
        {/* Branch details */}
        <section className="w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 md:w-1/2">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF3E7] text-[#176B55]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-[#173F35]">
                Branch details
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                The basic information patients use to identify and contact
                this location.
              </p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Branch name *"
              icon={<Building2 className="h-4 w-4 text-slate-400" />}
            >
              <input
                required
                maxLength={150}
                value={form.name}
                onChange={(e) => updateField("name", e.target.value)}
                className={inputClass}
                placeholder="e.g. Cebu Branch"
              />
            </Field>

            <Field
              label="Branch code"
              icon={<Building2 className="h-4 w-4 text-slate-400" />}
            >
              <input
                value={form.code}
                readOnly
                className={`${inputClass} bg-slate-50 text-slate-500`}
              />
              <span className="mt-1.5 block text-xs text-slate-400">
                Branch code is read-only.
              </span>
            </Field>

            <div className="sm:col-span-2">
              <Field
                label="Address *"
                icon={<MapPin className="h-4 w-4 text-slate-400" />}
              >
                <input
                  required
                  value={form.address}
                  onChange={(e) => updateField("address", e.target.value)}
                  className={inputClass}
                  placeholder="Street, city, province"
                />
              </Field>
            </div>

            <Field
              label="Contact phone *"
              icon={<Phone className="h-4 w-4 text-slate-400" />}
            >
              <input
                required
                type="tel"
                value={form.phone}
                onChange={(e) => updateField("phone", e.target.value)}
                className={inputClass}
                placeholder="+63..."
              />
            </Field>

            <Field
              label="Contact email"
              icon={<Mail className="h-4 w-4 text-slate-400" />}
            >
              <input
                type="email"
                value={form.email}
                onChange={(e) => updateField("email", e.target.value)}
                className={inputClass}
                placeholder="branch@clinic.com"
              />
            </Field>

            <Field
              label="Branch status"
              icon={<Check className="h-4 w-4 text-slate-400" />}
            >
              <CustomSelect
                value={form.status}
                onValueChange={(value) =>
                  updateField("status", value as BranchStatus)
                }
                className={inputClass}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </CustomSelect>
            </Field>
          </div>
        </section>

        {/* Opening hours */}
        <section className="w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 md:w-1/2">
          <div className="mb-5 flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDF3E7] text-[#176B55]">
              <Clock3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-semibold text-[#173F35]">
                Opening hours
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Set the hours this branch is open to patients. Doctor
                schedules are managed separately.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {Object.entries(form.openingHours).map(([day, hours]) => (
              <div
                key={day}
                className="grid gap-3 py-3 sm:grid-cols-[140px_100px_1fr] sm:items-center"
              >
                <span
                  className={`text-sm font-medium ${
                    hours.open ? "text-slate-700" : "text-slate-400"
                  }`}
                >
                  {day}
                </span>

                <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={hours.open}
                    onChange={(e) =>
                      handleHoursChange(day, "open", e.target.checked)
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-[#176B55]"
                  />
                  Open
                </label>

                {hours.open ? (
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={`${day} opening time`}
                      type="time"
                      value={hours.start}
                      onChange={(e) =>
                        handleHoursChange(day, "start", e.target.value)
                      }
                      className={`${inputClass} max-w-[150px]`}
                    />
                    <span className="text-sm text-slate-400">to</span>
                    <input
                      aria-label={`${day} closing time`}
                      type="time"
                      value={hours.end}
                      onChange={(e) =>
                        handleHoursChange(day, "end", e.target.value)
                      }
                      className={`${inputClass} max-w-[150px]`}
                    />
                  </div>
                ) : (
                  <span className="text-sm text-slate-400">Closed</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </form>

      {/* Save */}
      {canUpdateBranch && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div />
          <div className="flex items-center gap-3">
            <button
              form="branch-edit-form"
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#176B55] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#125744] focus:outline-none focus:ring-4 focus:ring-[#DDF3E7] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? (
                <LoadingSpinner
                  label="Saving branch"
                  showLabel={false}
                  size={16}
                />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isSaving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </div>
      )}

      {/* Doctors */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#176B55]" />
              <h2 className="text-lg font-semibold text-[#173F35]">
                Doctors at this branch
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {doctors.length} {doctors.length === 1 ? "doctor" : "doctors"}{" "}
              assigned to this location. Open a doctor to manage their
              profile, services, and schedule.
            </p>
          </div>

          {canViewDoctors && (
            <button
              type="button"
              onClick={() => router.push("/doctors")}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-[#82A995] hover:text-[#176B55]"
            >
              Manage doctors
            </button>
          )}
        </div>

        <DoctorsTable
          doctors={doctors}
          title="Doctors at this branch"
          description="Manage doctors assigned to this location."
          emptyMessage="No doctors are currently assigned to this branch."
          onDoctorEdit={
            canUpdateDoctor
              ? (doctor) => router.push(`/doctors/${doctor.id}/edit`)
              : undefined
          }
          onDoctorDelete={
            canUpdateDoctor ? handleRemoveDoctorFromBranch : undefined
          }
        />
      </section>
    </div>
  );
}
