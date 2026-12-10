
"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  Clock3,
  Loader2,
  Stethoscope,
  UserRound,
} from "lucide-react";

import type {
  Doctor,
  Service,
  BookingServiceSelection,
} from "@/lib/booking/types";
import { BookingDoctorOption, getAvailableBookingSlots } from "@/app/book-an-appointment/actions";

type GetAvailableSlots = typeof getAvailableBookingSlots;

type ScheduleServicesStepProps = {
  clinicId: string;
  branchId: string;
  services: BookingServiceSelection[];
  availableServices: Service[];
  doctors: BookingDoctorOption[];
  date: string;
  onDateChange: (date: string) => void;
  onScheduleChange: (
    serviceId: string,
    doctorId: string,
    time: string,
  ) => void;
  getAvailableSlots: GetAvailableSlots;
};

function timeToMinutes(time: string): number {
  const match = time.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);

  if (!match) return -1;

  const [, hour, minute, period] = match;

  return (
    ((Number(hour) % 12) + (period === "PM" ? 12 : 0)) * 60 +
    Number(minute)
  );
}

function clockTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export default function ScheduleServicesStep({
  clinicId,
  branchId,
  services,
  availableServices,
  doctors,
  date,
  onDateChange,
  onScheduleChange,
  getAvailableSlots,
}: ScheduleServicesStepProps) {
  const today = new Date();

  const minDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");

  const getBlockedSlots = (currentServiceId: string): string[] => {
    const currentService = availableServices.find(
      (service) => service.id === currentServiceId,
    );

    if (!currentService) return [];

    const currentDoctor = doctors.find((doctor) =>
      doctor.branchServices?.some(
        (assignment) =>
          assignment.branchId === branchId &&
          assignment.serviceId === currentServiceId,
      ),
    );

    const currentAssignment = currentDoctor?.branchServices?.find(
      (assignment) =>
        assignment.branchId === branchId &&
        assignment.serviceId === currentServiceId,
    );

    const currentDuration =
      currentAssignment?.durationMinutes ?? currentService.durationMinutes;

    const blocked: string[] = [];

    for (const other of services) {
      if (
        other.serviceId === currentServiceId ||
        !other.doctorId ||
        !other.time
      ) {
        continue;
      }

      // Only prevent conflicts when the same doctor is selected.
      // The current card's selected doctor is checked separately below.
      const otherService = availableServices.find(
        (service) => service.id === other.serviceId,
      );

      const otherDoctor = doctors.find(
        (doctor) => doctor.id === other.doctorId,
      );

      const otherAssignment = otherDoctor?.branchServices?.find(
        (assignment) =>
          assignment.branchId === branchId &&
          assignment.serviceId === other.serviceId,
      );

      if (!otherService) continue;

      const otherDuration =
        otherAssignment?.durationMinutes ?? otherService.durationMinutes;

      const otherStart = timeToMinutes(other.time);

      if (otherStart < 0) continue;

      // Keep the selected time as a blocked candidate.
      blocked.push(
        `${other.doctorId}|${otherStart}|${otherStart + otherDuration}`,
      );
    }

    return blocked;
  };

  const selectedWeekday = date
    ? new Date(`${date}T00:00:00`).getDay()
    : null;

  return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Step 3 of 5
      </p>

      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        Schedule your services
      </h1>

      <p className="mt-2 text-sm leading-6 text-slate-500 sm:text-base">
        Choose your appointment date, then select a doctor and available time
        for each service.
      </p>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
        <label
          htmlFor="booking-date"
          className="flex items-center gap-2 text-sm font-semibold text-slate-800"
        >
          <CalendarDays size={18} className="text-[#176B55]" />
          Appointment date
        </label>

        <input
          id="booking-date"
          type="date"
          min={minDate}
          value={date}
          onChange={(event) => onDateChange(event.target.value)}
          className="mt-3 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-800 outline-none transition focus:border-[#176B55] focus:ring-2 focus:ring-[#176B55]/10 sm:max-w-xs"
        />

        <p className="mt-2 text-xs leading-5 text-slate-500">
          All selected services must be scheduled on this date. You can choose
          different appointment times and doctors for each service.
        </p>
      </div>

      <div className="mt-7 space-y-5">
        {services.map((selection, index) => {
          const service = availableServices.find(
            (item) => item.id === selection.serviceId,
          );

          if (!service) {
            return (
              <div
                key={selection.serviceId}
                className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700"
              >
                The selected service could not be found. Please go back and
                select your services again.
              </div>
            );
          }

          const assignedDoctors = doctors.filter((doctor) =>
            doctor.branchServices?.some(
              (assignment) =>
                assignment.branchId === branchId &&
                assignment.serviceId === service.id,
            ),
          );
          const eligibleDoctors = assignedDoctors.filter(
            (doctor) => {
              if (!date || selectedWeekday === null) return true;

              const doctorAssignment = doctor.branchServices.find(
                (assignment) =>
                  assignment.branchId === branchId &&
                  assignment.serviceId === service.id,
              );
              const duration =
                doctorAssignment?.durationMinutes ?? service.durationMinutes;
              const unavailableTimes = doctor.unavailableTimes.filter(
                (range) =>
                  date >= range.startDate && date <= range.endDate,
              );

              return (doctor.workingHoursByBranch[branchId] ?? []).some(
                (workingHours) => {
                  if (workingHours.dayOfWeek !== selectedWeekday) {
                    return false;
                  }

                  const start = clockTimeToMinutes(workingHours.startTime);
                  const end = clockTimeToMinutes(workingHours.endTime);

                  for (
                    let slotStart = start;
                    slotStart + duration <= end;
                    slotStart += 15
                  ) {
                    const slotEnd = slotStart + duration;
                    const isUnavailable = unavailableTimes.some(
                      (unavailable) =>
                        slotStart <
                          clockTimeToMinutes(unavailable.endTime) &&
                        clockTimeToMinutes(unavailable.startTime) < slotEnd,
                    );

                    if (!isUnavailable) return true;
                  }

                  return false;
                },
              );
            },
          );

          return (
            <ServiceScheduleCard
              key={selection.serviceId}
              index={index}
              clinicId={clinicId}
              branchId={branchId}
              date={date}
              service={service}
              doctors={eligibleDoctors}
              hasAssignedDoctors={assignedDoctors.length > 0}
              selection={selection}
              onScheduleChange={onScheduleChange}
              getAvailableSlots={getAvailableSlots}
              blockedSlots={getBlockedSlots(selection.serviceId)}
            />
          );
        })}
      </div>

      {services.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center">
          <Stethoscope
            size={26}
            className="mx-auto text-slate-400"
          />

          <h2 className="mt-3 font-semibold text-slate-800">
            No services selected
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Go back and select at least one service.
          </p>
        </div>
      )}
    </section>
  );
}

type ServiceScheduleCardProps = {
  index: number;
  clinicId: string;
  branchId: string;
  date: string;
  service: Service;
  doctors: BookingDoctorOption[];
  hasAssignedDoctors: boolean;
  selection: BookingServiceSelection;
  onScheduleChange: (
    serviceId: string,
    doctorId: string,
    time: string,
  ) => void;
  getAvailableSlots: GetAvailableSlots;
  blockedSlots: string[];
};

function ServiceScheduleCard({
  index,
  clinicId,
  branchId,
  date,
  service,
  doctors,
  hasAssignedDoctors,
  selection,
  onScheduleChange,
  getAvailableSlots,
  blockedSlots,
}: ServiceScheduleCardProps) {
  const [slots, setSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState("");

  const selectedDoctor = doctors.find(
    (doctor) => doctor.id === selection.doctorId,
  );

  const doctorAssignment = selectedDoctor?.branchServices?.find(
    (assignment) =>
      assignment.branchId === branchId &&
      assignment.serviceId === service.id,
  );

  const duration =
    doctorAssignment?.durationMinutes ?? service.durationMinutes;

  const price =
    doctorAssignment?.price ?? service.price;

  useEffect(() => {
    let active = true;

    async function loadSlots() {
      if (!date || !selection.doctorId) {
        setSlots([]);
        setSlotError("");
        setLoadingSlots(false);
        return;
      }

      setLoadingSlots(true);
      setSlots([]);
      setSlotError("");

      try {
        const result = await getAvailableSlots({
          clinicId,
          branchId,
          serviceId: service.id,
          doctorId: selection.doctorId,
          date,
        });

        if (!active) return;

        setSlots(result);
      } catch (error) {
        if (!active) return;

        setSlotError(
          error instanceof Error
            ? error.message
            : "Unable to load available times. Please try again.",
        );
      } finally {
        if (active) {
          setLoadingSlots(false);
        }
      }
    }

    void loadSlots();

    return () => {
      active = false;
    };
  }, [
    clinicId,
    branchId,
    service.id,
    selection.doctorId,
    date,
    getAvailableSlots,
  ]);

  const selectedTimeStillAvailable =
    Boolean(selection.time) && slots.includes(selection.time);

  const handleDoctorChange = (doctorId: string) => {
    if (doctorId === selection.doctorId) return;

    // Clear the previously selected time when changing doctors.
    onScheduleChange(service.id, doctorId, "");
  };

  const handleTimeChange = (time: string) => {
    if (!selection.doctorId || !slots.includes(time)) return;

    onScheduleChange(service.id, selection.doctorId, time);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-slate-50 px-4 py-4 sm:px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#DDF3E7] text-sm font-bold text-[#176B55]">
          {index + 1}
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="break-words font-semibold text-slate-900">
            {service.name}
          </h2>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Clock3 size={13} />
              {duration} minutes
            </span>

            <span className="font-semibold text-slate-700">
              ₱{price.toLocaleString("en-PH")}
            </span>
          </div>
        </div>

        {selectedTimeStillAvailable && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#176B55] text-white">
            <Check size={15} />
          </span>
        )}
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <div>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <UserRound size={16} className="text-[#176B55]" />
            Select a doctor
          </label>

          {doctors.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {doctors.map((doctor) => {
                const selected = selection.doctorId === doctor.id;

                return (
                  <button
                    key={doctor.id}
                    type="button"
                    onClick={() => handleDoctorChange(doctor.id)}
                    aria-pressed={selected}
                    className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition ${selected
                        ? "border-[#176B55] bg-[#F0F8F3]"
                        : "border-slate-200 hover:border-[#82A995]"
                      }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#DDF3E7] text-[#176B55]">
                      <Stethoscope size={17} />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-800">
                        {doctor.name}
                      </span>

                      <span className="mt-0.5 block text-xs text-slate-500">
                        Available at this branch
                      </span>
                    </span>

                    {selected && (
                      <Check
                        size={17}
                        className="shrink-0 text-[#176B55]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700">
              {hasAssignedDoctors
                ? "No doctors are available for this service on the selected date."
                : "No doctors are currently assigned to this service at this branch."}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Clock3 size={16} className="text-[#176B55]" />
              Available appointment times
            </label>

            {loadingSlots && (
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 size={13} className="animate-spin" />
                Loading
              </span>
            )}
          </div>

          {!date ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              Select an appointment date first.
            </p>
          ) : !selection.doctorId ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              Select a doctor to see available times.
            </p>
          ) : loadingSlots ? (
            <div className="mt-3 flex items-center justify-center rounded-xl border border-slate-100 py-8 text-sm text-slate-500">
              <Loader2 size={17} className="mr-2 animate-spin" />
              Finding available times...
            </div>
          ) : slotError ? (
            <p
              role="alert"
              className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {slotError}
            </p>
          ) : slots.length > 0 ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {slots.map((slot) => {
                        const selected = selection.time === slot;
                        const slotStart = timeToMinutes(slot);
                        const slotEnd = slotStart + duration;

                        const hasConflict = blockedSlots.some((blocked) => {
                          const [doctorId, start, end] = blocked.split("|");

                          if (doctorId !== selection.doctorId) return false;

                          const otherStart = Number(start);
                          const otherEnd = Number(end);

                          return slotStart < otherEnd && otherStart < slotEnd;
                        });

                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={hasConflict}
                            onClick={() => handleTimeChange(slot)}
                            aria-pressed={selected}
                            title={hasConflict ? "This doctor is already scheduled for another service at this time." : undefined}
                            className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition ${hasConflict
                                ? "cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400"
                                : selected
                                  ? "border-[#176B55] bg-[#176B55] text-white"
                                  : "border-slate-200 text-slate-700 hover:border-[#82A995] hover:bg-[#F0F8F3]"
                              }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
          ) : (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              No available times for this doctor on the selected date. Please
              try another date or doctor.
            </p>
          )}

          {selection.time &&
            !loadingSlots &&
            !selectedTimeStillAvailable && (
              <p className="mt-2 text-xs text-amber-700">
                Your previously selected time is no longer available. Please
                select another time.
              </p>
            )}
        </div>

        {selectedTimeStillAvailable && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F0F8F3] px-4 py-3 text-sm text-[#176B55]">
            <Check size={16} />
            <span>
              Scheduled with <strong>{selectedDoctor?.name}</strong> at{" "}
              <strong>{selection.time}</strong>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
