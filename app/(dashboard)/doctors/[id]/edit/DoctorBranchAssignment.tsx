import { useState } from "react";
import type { ReactNode } from "react";
import {
  Building2,
  ChevronDown,
  Clock3,
  MapPin,
  Stethoscope,
} from "lucide-react";
import type {
  Branch,
  BranchSchedule,
  DayKey,
  Service,
  ServiceAssignment,
  WorkingHourRule,
} from "./actions";

type DayOption = {
  key: DayKey;
  label: string;
  short: string;
};

type DoctorBranchAssignmentProps = {
  branch: Branch;
  checked: boolean;
  schedule: BranchSchedule | undefined;
  services: Service[];
  days: DayOption[];
  inputClass: string;
  onToggleBranch: () => void;
  onUpdateRule: (
    ruleId: string,
    patch: Partial<WorkingHourRule>,
  ) => void;
  onAddWorkingHours: () => void;
  onRemoveWorkingHours: (ruleId: string) => void;
  getAssignment: (serviceId: string) => ServiceAssignment;
  onUpdateAssignment: (
    serviceId: string,
    patch: Partial<ServiceAssignment>,
  ) => void;
};

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-700">
        {label}
      </span>
      {children}
    </label>
  );
}

export default function DoctorBranchAssignment({
  branch,
  checked,
  schedule,
  services,
  days,
  inputClass,
  onToggleBranch,
  onUpdateRule,
  onAddWorkingHours,
  onRemoveWorkingHours,
  getAssignment,
  onUpdateAssignment,
}: DoctorBranchAssignmentProps) {
  const [isExpanded, setIsExpanded] = useState(checked);

  return (
    <div
      className={`overflow-hidden rounded-2xl border transition ${
        checked ? "border-[#B8D8C7]" : "border-slate-200"
      }`}
    >
      <div
        className={`flex items-center gap-3 ${
          checked ? "bg-[#F0F8F2]" : "bg-white hover:bg-slate-50"
        }`}
      >
        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 p-4">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => {
              setIsExpanded(!checked);
              onToggleBranch();
            }}
            className="h-4 w-4 accent-[#176B55]"
          />
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#176B55] ring-1 ring-slate-200">
            <Building2 className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[#173F35]">
              {branch.name}
            </span>
            <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5" />
              {branch.address}
            </span>
          </span>
          {checked ? (
            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#176B55] ring-1 ring-[#B8D8C7]">
              Enabled
            </span>
          ) : (
            <span className="text-xs text-slate-400">Disabled</span>
          )}
        </label>
        <button
          type="button"
          disabled={!checked}
          aria-expanded={isExpanded}
          aria-controls={
            checked && isExpanded
              ? `branch-assignment-${branch.id}`
              : undefined
          }
          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${branch.name} details`}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className="mr-4 rounded-lg p-2 text-slate-500 transition hover:bg-white/70 hover:text-[#176B55] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B55]/30 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 transition-transform ${
              isExpanded ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {checked && schedule && isExpanded && (
        <div
          id={`branch-assignment-${branch.id}`}
          className="border-t border-[#DDE9E1] p-4 sm:p-5"
        >
          <div className="grid gap-6 xl:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-4 flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DDF3E7] text-[#176B55]">
                  <Clock3 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#173F35]">
                    Working hours
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Set the days and times this doctor works at{" "}
                    {branch.name}.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {schedule.rules.map((rule, ruleIndex) => (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-[#DDE9E1] bg-white p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-[#173F35]">
                        Working hours {ruleIndex + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveWorkingHours(rule.id)
                        }
                        className="text-xs font-medium text-rose-600 hover:text-rose-700"
                      >
                        Remove
                      </button>
                    </div>

                    <p className="mb-2 text-xs font-medium text-slate-500">
                      Select days
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {days.map(({ key, short }) => {
                        const selected =
                          rule.selectedDays.includes(key);

                        return (
                          <label
                            key={key}
                            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                              selected
                                ? "border-[#82A995] bg-[#F0F8F2] text-[#176B55]"
                                : "border-slate-200 text-slate-500 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(event) =>
                                onUpdateRule(rule.id, {
                                  selectedDays: event.target.checked
                                    ? [...rule.selectedDays, key]
                                    : rule.selectedDays.filter(
                                        (day) => day !== key,
                                      ),
                                })
                              }
                              className="h-3.5 w-3.5 accent-[#176B55]"
                            />
                            {short}
                          </label>
                        );
                      })}
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <Field label="Start time">
                        <input
                          type="time"
                          required
                          value={rule.startTime}
                          onChange={(event) =>
                            onUpdateRule(rule.id, {
                              startTime: event.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </Field>
                      <Field label="End time">
                        <input
                          type="time"
                          required
                          value={rule.endTime}
                          onChange={(event) =>
                            onUpdateRule(rule.id, {
                              endTime: event.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </Field>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={onAddWorkingHours}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#82A995] bg-[#F8FCF9] px-4 py-3 text-sm font-semibold text-[#176B55] transition hover:bg-[#F0F8F2]"
                >
                  <span className="text-lg leading-none">+</span>
                  Add new working hours
                </button>
              </div>

              <div className="mt-3 rounded-xl bg-[#F0F8F2] p-3 text-xs leading-5 text-[#53645D]">
                {schedule.rules.some(
                  (rule) => rule.selectedDays.length > 0,
                )
                  ? schedule.rules
                      .filter(
                        (rule) => rule.selectedDays.length > 0,
                      )
                      .map(
                        (rule) =>
                          `${rule.selectedDays
                            .map(
                              (dayKey) =>
                                days.find(
                                  (day) => day.key === dayKey,
                                )?.short,
                            )
                            .join(", ")} ${rule.startTime}–${rule.endTime}`,
                      )
                      .join(" · ")
                  : "No working hours configured for this branch yet."}
              </div>
            </div>

            <div className="min-w-0">
              <div className="mb-4 flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DDF3E7] text-[#176B55]">
                  <Stethoscope className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#173F35]">
                    Services at {branch.name}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Assign services for this branch. Leave overrides
                    blank to use default values.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {services.map((service) => {
                  const assignment = getAssignment(service.id);

                  return (
                    <div
                      key={service.id}
                      className={`rounded-xl border p-3.5 ${
                        assignment.assigned
                          ? "border-[#B8D8C7] bg-white"
                          : "border-slate-200 bg-slate-50/50"
                      }`}
                    >
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={assignment.assigned}
                          onChange={(event) =>
                            onUpdateAssignment(
                              service.id,
                              { assigned: event.target.checked },
                            )
                          }
                          className="mt-1 h-4 w-4 accent-[#176B55]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-800">
                            {service.name}
                          </span>
                          <span className="mt-1 block text-xs text-slate-500">
                            Default: ₱
                            {service.defaultPrice.toLocaleString()}
                            {" · "}
                            {service.defaultDuration} min
                          </span>
                          {assignment.assigned && (
                            <span className="mt-1 block text-xs font-medium text-[#176B55]">
                              Applied: ₱
                              {assignment.priceOverride.trim()
                                ? Number(
                                    assignment.priceOverride,
                                  ).toLocaleString()
                                : service.defaultPrice.toLocaleString()}
                              {" · "}
                              {assignment.durationOverride.trim()
                                ? Number(
                                    assignment.durationOverride,
                                  )
                                : service.defaultDuration}{" "}
                              min
                            </span>
                          )}
                                </span>
                              </label>

                              {assignment.assigned && (
                                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                  <Field label="Rate override (₱)">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={assignment.priceOverride}
                                      onChange={(event) =>
                                        onUpdateAssignment(
                                          service.id,
                                          {
                                            priceOverride:
                                              event.target.value,
                                          },
                                        )
                                      }
                                      placeholder={`Default ₱${service.defaultPrice}`}
                                      className={inputClass}
                                    />
                                  </Field>
                                  <Field label="Duration override (min)">
                                    <input
                                      type="number"
                                      min="1"
                                      step="1"
                                      value={assignment.durationOverride}
                                      onChange={(event) =>
                                        onUpdateAssignment(
                                          service.id,
                                          {
                                            durationOverride:
                                              event.target.value,
                                          },
                                        )
                                      }
                                      placeholder={`Default ${service.defaultDuration} min`}
                                      className={inputClass}
                                    />
                                  </Field>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
    </div>
  );
}
