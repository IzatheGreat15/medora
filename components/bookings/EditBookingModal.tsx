
"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  getBookingEditOptions,
  getPendingBookingEditSlots,
  updatePendingBooking,
  createBooking,
  type BookingEditOptions,
  type DashboardBooking,
} from "@/app/(dashboard)/bookings/actions";
import { X, Loader2, CalendarDays, Clock3, Plus, Trash2 } from "lucide-react";

type Props = {
  booking: DashboardBooking | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onMessage: (message: string, type: "success" | "error") => void;
};

type ServiceSelection = {
  serviceId: string;
  doctorId: string;
  time: string;
};

function clockTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function appointmentTimeToMinutes(time: string): number {
  const match = time.match(/^(\d{1,2}):(\d{2})(?:\s?(AM|PM))?$/i);
  if (!match) return -1;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3]?.toUpperCase();

  if (!period) return hour * 60 + minute;

  return ((hour % 12) + (period === "PM" ? 12 : 0)) * 60 + minute;
}

function formatAppointmentTime(time: string): string {
  const match = time.match(/^(\d{2}):(\d{2})$/);
  if (!match) return time;

  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;

  return `${displayHour}:${minutes} ${period}`;
}

function hasAvailableTimeForDate(
  doctor: BookingEditOptions["doctors"][number],
  branchId: string,
  serviceId: string,
  date: string,
  defaultDuration: number,
): boolean {
  const assignment = doctor.branchServices.find(
    (item) => item.branchId === branchId && item.serviceId === serviceId,
  );
  if (!assignment) return false;
  if (!date) return true;

  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const duration = assignment?.durationMinutes ?? defaultDuration;

  if (duration <= 0) return false;

  const unavailableTimes = doctor.unavailableTimes.filter(
    (range) => date >= range.startDate && date <= range.endDate,
  );

  return (doctor.workingHoursByBranch[branchId] ?? []).some((range) => {
    if (range.dayOfWeek !== weekday) return false;

    const start = clockTimeToMinutes(range.startTime);
    const end = clockTimeToMinutes(range.endTime);

    for (let slotStart = start; slotStart + duration <= end; slotStart += 15) {
      const slotEnd = slotStart + duration;
      const unavailable = unavailableTimes.some(
        (time) =>
          slotStart < clockTimeToMinutes(time.endTime) &&
          clockTimeToMinutes(time.startTime) < slotEnd,
      );

      if (!unavailable) return true;
    }

    return false;
  });
}

const inputClassName =
  "w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#176B55]";

const readonlyClassName =
  "w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 outline-none";

export default function EditBookingModal({
  booking,
  onClose,
  onSaved,
  onMessage,
}: Props) {
  const isEditing = Boolean(booking);

  const [options, setOptions] = useState<BookingEditOptions | null>(null);

  const [branchId, setBranchId] = useState("");
  const [services, setServices] = useState<ServiceSelection[]>([]);
  const [date, setDate] = useState(
    booking?.date ??
      new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Manila",
      }),
  );

  const [slotsByService, setSlotsByService] = useState<
    Record<string, string[]>
  >({});

  const [fullName, setFullName] = useState(booking?.patient ?? "");
  const [email, setEmail] = useState(booking?.email ?? "");
  const [phone, setPhone] = useState(booking?.phone ?? "");
  const [notes, setNotes] = useState(booking?.notes ?? "");

  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load booking options and existing booking selections.
  useEffect(() => {
    let active = true;

    async function loadOptions() {
      try {
        const result = await getBookingEditOptions();

        if (!active) return;

        setOptions(result);

        if (booking) {
          const initialBranch = result.branches.find(
            (item) => item.name === booking.branch,
          );

          setBranchId(initialBranch?.id ?? "");

          setServices(
            booking.services.map((item) => {
              const doctor = result.doctors.find(
                (option) => option.id === item.doctorId,
              );
              const service = result.services.find(
                (option) => option.id === item.serviceId,
              );
              const available =
                doctor &&
                service &&
                hasAvailableTimeForDate(
                  doctor,
                  initialBranch?.id ?? "",
                  item.serviceId,
                  booking.date,
                  service.durationMinutes,
                );
              const duration =
                doctor?.branchServices.find(
                  (assignment) =>
                    assignment.branchId === (initialBranch?.id ?? "") &&
                    assignment.serviceId === item.serviceId,
                )?.durationMinutes ??
                service?.durationMinutes ??
                0;
              const appointmentStart = appointmentTimeToMinutes(item.time);
              const overlapsUnavailableTime =
                doctor?.unavailableTimes.some(
                  (range) =>
                    booking.date >= range.startDate &&
                    booking.date <= range.endDate &&
                    appointmentStart >= 0 &&
                    appointmentStart <
                      clockTimeToMinutes(range.endTime) &&
                    clockTimeToMinutes(range.startTime) <
                      appointmentStart + duration,
                ) ?? false;
              const canKeepTime = Boolean(
                available && !overlapsUnavailableTime,
              );

              return {
                serviceId: item.serviceId,
                doctorId: available ? item.doctorId : "",
                time: canKeepTime
                  ? formatAppointmentTime(item.time)
                  : "",
              };
            }),
          );
        }
      } catch (error) {
        onMessage(
          error instanceof Error
            ? error.message
            : "Unable to load booking options.",
          "error",
        );
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    void loadOptions();

    return () => {
      active = false;
    };
  }, [booking, onMessage]);

  // Services available at the selected branch.
  const availableServices = useMemo(() => {
    if (!options || !branchId) return [];

    return options.services.filter((service) =>
      options.doctors.some((doctor) =>
        doctor.branchServices.some(
          (assignment) =>
            assignment.branchId === branchId &&
            assignment.serviceId === service.id,
        ),
      ),
    );
  }, [options, branchId]);

  // Service IDs already selected.
  const selectedServiceIds = useMemo(
    () => services.map((item) => item.serviceId),
    [services],
  );

  // Add a service. Only available when creating a booking.
  function handleAddService() {
    if (isEditing) return;

    const nextService = availableServices.find(
      (service) => !selectedServiceIds.includes(service.id),
    );

    if (!nextService) return;

    setServices((current) => [
      ...current,
      {
        serviceId: nextService.id,
        doctorId: "",
        time: "",
      },
    ]);
  }

  // Remove a service. Only available when creating a booking.
  function handleRemoveService(index: number) {
    if (isEditing) return;

    setServices((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    );
  }

  // Change a service selection. Only available when creating a booking.
  function handleServiceChange(index: number, serviceId: string) {
    if (isEditing) return;

    setServices((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              serviceId,
              doctorId: "",
              time: "",
            }
          : item,
      ),
    );
  }

  // Change the assigned doctor.
  function handleDoctorChange(index: number, doctorId: string) {
    setServices((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              doctorId,
              time: "",
            }
          : item,
      ),
    );
  }

  // Change appointment time.
  function handleTimeChange(index: number, time: string) {
    setServices((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, time } : item,
      ),
    );
  }

  // Change branch.
  function handleBranchChange(value: string) {
    setBranchId(value);
    setServices([]);
    setSlotsByService({});
  }

  function handleDateChange(value: string) {
    setDate(value);
    setServices((current) =>
      current.map((item) => ({
        ...item,
        doctorId: "",
        time: "",
      })),
    );
    setSlotsByService({});
  }

  // Get doctors available for a particular service.
  function getAvailableDoctors(serviceId: string) {
    if (!options || !branchId || !serviceId) return [];

    const service = options.services.find((item) => item.id === serviceId);
    if (!service) return [];

    return options.doctors.filter((doctor) =>
      hasAvailableTimeForDate(
        doctor,
        branchId,
        serviceId,
        date,
        service.durationMinutes,
      ),
    );
  }

  // Get the effective price and duration for a service/doctor combination.
  function getServiceDetails(selection: ServiceSelection) {
    const service = options?.services.find(
      (item) => item.id === selection.serviceId,
    );

    const doctor = options?.doctors.find(
      (item) => item.id === selection.doctorId,
    );

    const assignment = doctor?.branchServices.find(
      (item) =>
        item.branchId === branchId &&
        item.serviceId === selection.serviceId,
    );

    return {
      service,
      doctor,
      duration:
        assignment?.durationMinutes ??
        service?.durationMinutes ??
        0,
      price:
        assignment?.price ??
        service?.price ??
        0,
    };
  }

  // Use a stable key for slot loading so changing a time doesn't reload slots.
  const slotRequestKey = useMemo(
    () =>
      JSON.stringify({
        branchId,
        date,
        selections: services.map(({ serviceId, doctorId }) => ({
          serviceId,
          doctorId,
        })),
      }),
    [branchId, date, services],
  );

  // Load available slots separately for every service.
  useEffect(() => {
    if (!branchId || !date || services.length === 0) {
      setSlotsByService({});
      setLoadingSlots(false);
      return;
    }

    const completeSelections = services.filter(
      (item) => item.serviceId && item.doctorId,
    );

    if (completeSelections.length === 0) {
      setSlotsByService({});
      setLoadingSlots(false);
      return;
    }

    let active = true;

    async function loadSlots() {
      setLoadingSlots(true);
      setSlotsByService({});

      try {
        const results = await Promise.all(
          completeSelections.map(async (selection) => {
            const slots = await getPendingBookingEditSlots(
              booking?.id ?? null,
              {
                branchId,
                serviceId: selection.serviceId,
                doctorId: selection.doctorId,
                date,
              },
            );

            return {
              serviceId: selection.serviceId,
              slots,
            };
          }),
        );

        if (!active) return;

        const mappedSlots: Record<string, string[]> = {};

        results.forEach((result) => {
          mappedSlots[result.serviceId] = result.slots;
        });

        setSlotsByService(mappedSlots);
      } catch (error) {
        if (active) {
          onMessage(
            error instanceof Error
              ? error.message
              : "Unable to load available times.",
            "error",
          );
        }
      } finally {
        if (active) setLoadingSlots(false);
      }
    }

    void loadSlots();

    return () => {
      active = false;
    };
  }, [booking?.id, slotRequestKey, onMessage]);

  const totalPrice = services.reduce((total, selection) => {
    return total + getServiceDetails(selection).price;
  }, 0);

  const totalDuration = services.reduce((total, selection) => {
    return total + getServiceDetails(selection).duration;
  }, 0);

  const allServicesComplete =
    services.length > 0 &&
    services.every(
      (item) =>
        item.serviceId &&
        item.doctorId &&
        item.time,
    );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!branchId) {
      onMessage("Please select a branch.", "error");
      return;
    }

    if (services.length === 0) {
      onMessage("Please add at least one service.", "error");
      return;
    }

    if (!allServicesComplete) {
      onMessage(
        "Please select a service, doctor, and time for every appointment.",
        "error",
      );
      return;
    }

    setSaving(true);

    try {
      const input = {
        branchId,
        date,
        services: services.map((selection) => ({
          serviceId: selection.serviceId,
          doctorId: selection.doctorId,
          time: selection.time,
        })),
        patient: {
          fullName,
          email,
          phone,
          notes,
        },
      };

      if (booking) {
        await updatePendingBooking({
          bookingId: booking.id,
          ...input,
        });

        onMessage("Booking updated successfully.", "success");
      } else {
        await createBooking(input);

        onMessage("Booking created successfully.", "success");
      }

      await onSaved();
    } catch (error) {
      onMessage(
        error instanceof Error
          ? error.message
          : booking
            ? "Unable to update booking."
            : "Unable to create booking.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loadingOptions) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4">
        <div className="rounded-xl bg-white px-6 py-5 text-sm text-slate-600 shadow-xl">
          <Loader2 className="mr-2 inline animate-spin" size={17} />
          Loading booking details...
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {booking ? "Pending booking" : "New booking"}
            </p>

            <h2 className="mt-1 text-xl font-bold text-[#173F35]">
              {booking ? "Edit booking" : "Add booking"}
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {booking
                ? "Update the patient's doctor assignments and appointment schedules."
                : "Enter patient details and schedule one or more services."}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Close edit form"
          >
            <X size={20} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Patient information */}
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#173F35]">
                  Patient information
                </h3>

                {isEditing && (
                  <span className="text-xs text-slate-400">
                    Read-only
                  </span>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium text-slate-600">
                    Full name
                  </span>

                  <input
                    required
                    maxLength={150}
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    readOnly={isEditing}
                    className={isEditing ? readonlyClassName : inputClassName}
                  />
                </label>

                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-600">
                    Email
                  </span>

                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    readOnly={isEditing}
                    className={isEditing ? readonlyClassName : inputClassName}
                  />
                </label>

                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-600">
                    Phone
                  </span>

                  <input
                    required
                    maxLength={40}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    readOnly={isEditing}
                    className={isEditing ? readonlyClassName : inputClassName}
                  />
                </label>
              </div>
            </section>

            {/* Appointment details */}
            <section className="border-t border-slate-100 pt-5">
              <h3 className="mb-3 text-sm font-semibold text-[#173F35]">
                Appointment details
              </h3>

              <div className="space-y-4">
                {/* Branch */}
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-600">
                    Branch
                  </span>

                  <select
                    required
                    value={branchId}
                    onChange={(event) =>
                      handleBranchChange(event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#176B55]"
                  >
                    <option value="">Select branch</option>

                    {options?.branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Shared appointment date */}
                <label className="block">
                  <span className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-600">
                    <CalendarDays size={15} />
                    Appointment date
                  </span>

                  <input
                    required
                    type="date"
                    min={new Date().toLocaleDateString("en-CA", {
                      timeZone: "Asia/Manila",
                    })}
                    value={date}
                    onChange={(event) =>
                      handleDateChange(event.target.value)
                    }
                    className={inputClassName}
                  />
                </label>
              </div>

              {/* Services */}
              <div className="mt-6">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-[#173F35]">
                      Services and schedules
                    </h4>

                    <p className="mt-1 text-xs text-slate-500">
                      Assign a doctor and appointment time for each service.
                    </p>
                  </div>

                  <span className="rounded-full bg-[#DDF3E7] px-3 py-1 text-xs font-semibold text-[#176B55]">
                    {services.length} selected
                  </span>
                </div>

                <div className="space-y-4">
                  {services.map((selection, index) => {
                    const availableDoctors = getAvailableDoctors(
                      selection.serviceId,
                    );

                    const details = getServiceDetails(selection);

                    const slots =
                      slotsByService[selection.serviceId] ?? [];

                    return (
                      <div
                        key={`${selection.serviceId}-${index}`}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="mb-4 flex items-center justify-between">
                          <h5 className="text-sm font-semibold text-[#173F35]">
                            Service {index + 1}
                          </h5>

                          {/* Only available when adding */}
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => handleRemoveService(index)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-500 hover:bg-red-50"
                            >
                              <Trash2 size={14} />
                              Remove
                            </button>
                          )}
                        </div>

                        <div className="space-y-3">
                          {/* Service */}
                          <label className="block">
                            <span className="mb-1.5 block text-sm font-medium text-slate-600">
                              Service
                            </span>

                            <select
                              required
                              value={selection.serviceId}
                              onChange={(event) =>
                                handleServiceChange(
                                  index,
                                  event.target.value,
                                )
                              }
                              disabled={isEditing || !branchId}
                              className={`w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#176B55] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500`}
                            >
                              <option value="">Select service</option>

                              {availableServices.map((service) => (
                                <option
                                  key={service.id}
                                  value={service.id}
                                  disabled={
                                    selectedServiceIds.includes(service.id) &&
                                    service.id !== selection.serviceId
                                  }
                                >
                                  {service.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          {/* Doctor */}
                          <label className="block">
                            <span className="mb-1.5 block text-sm font-medium text-slate-600">
                              Doctor
                            </span>

                            <select
                              required
                              value={selection.doctorId}
                              onChange={(event) =>
                                handleDoctorChange(
                                  index,
                                  event.target.value,
                                )
                              }
                              disabled={!selection.serviceId}
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#176B55] disabled:bg-slate-50"
                            >
                              <option value="">
                                {availableDoctors.length
                                  ? "Select doctor"
                                  : "No doctors available on this date"}
                              </option>

                              {availableDoctors.map((doctor) => (
                                <option key={doctor.id} value={doctor.id}>
                                  {doctor.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          {/* Appointment time */}
                          <label className="block">
                            <span className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-600">
                              <Clock3 size={15} />
                              Appointment time
                            </span>

                            <select
                              required
                              value={selection.time}
                              onChange={(event) =>
                                handleTimeChange(index, event.target.value)
                              }
                              disabled={
                                !selection.doctorId ||
                                loadingSlots ||
                                slots.length === 0
                              }
                              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[#176B55] disabled:bg-slate-50"
                            >
                              <option value="">
                                {loadingSlots
                                  ? "Loading available times..."
                                  : slots.length
                                    ? "Select time"
                                    : "No available times"}
                              </option>

                              {slots.map((slot) => (
                                <option key={slot} value={slot}>
                                  {slot}
                                </option>
                              ))}
                            </select>
                          </label>

                          {/* Service price and duration */}
                          {details.service && selection.doctorId && (
                            <div className="rounded-xl bg-[#DDF3E7]/50 p-3">
                              <div className="flex justify-between text-sm">
                                <span className="text-slate-600">
                                  Duration
                                </span>

                                <strong className="text-[#173F35]">
                                  {details.duration} minutes
                                </strong>
                              </div>

                              <div className="mt-2 flex justify-between text-sm">
                                <span className="text-slate-600">
                                  Service price
                                </span>

                                <strong className="text-[#173F35]">
                                  ₱
                                  {details.price.toLocaleString("en-PH", {
                                    minimumFractionDigits: 2,
                                  })}
                                </strong>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add service - only available when adding */}
                {!isEditing && (
                  <button
                    type="button"
                    onClick={handleAddService}
                    disabled={
                      !branchId ||
                      availableServices.length === 0 ||
                      services.length >= availableServices.length ||
                      availableServices.every((service) =>
                        selectedServiceIds.includes(service.id),
                      )
                    }
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#176B55] px-4 py-3 text-sm font-semibold text-[#176B55] hover:bg-[#DDF3E7]/40 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus size={16} />
                    Add another service
                  </button>
                )}

                {/* Total */}
                {services.length > 0 && (
                  <div className="mt-4 rounded-xl bg-[#F5F8F5] p-4">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">
                        Total duration
                      </span>

                      <strong className="text-[#173F35]">
                        {totalDuration} minutes
                      </strong>
                    </div>

                    <div className="mt-2 flex justify-between">
                      <span className="text-sm font-semibold text-[#173F35]">
                        Estimated total
                      </span>

                      <strong className="text-lg text-[#173F35]">
                        ₱
                        {totalPrice.toLocaleString("en-PH", {
                          minimumFractionDigits: 2,
                        })}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Patient notes */}
            <section className="border-t border-slate-100 pt-5">
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="booking-patient-notes"
                  className="text-sm font-medium text-slate-600"
                >
                  Patient notes
                </label>

                {isEditing && (
                  <span className="text-xs text-slate-400">
                    Read-only
                  </span>
                )}
              </div>

              <textarea
                id="booking-patient-notes"
                rows={4}
                maxLength={1000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                readOnly={isEditing}
                className={`resize-y ${
                  isEditing ? readonlyClassName : inputClassName
                }`}
                placeholder="Additional notes..."
              />
            </section>
          </div>

          {/* Footer */}
          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 px-6 py-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={
                saving ||
                loadingSlots ||
                !branchId ||
                !allServicesComplete
              }
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#176B55] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#173F35] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && (
                <Loader2 size={16} className="animate-spin" />
              )}

              {saving
                ? booking
                  ? "Saving changes..."
                  : "Creating booking..."
                : booking
                  ? "Save changes"
                  : "Create booking"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
