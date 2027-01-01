
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck2,
  HeartPulse,
} from "lucide-react";

import BookingProgress from "./BookingProgress";
import BookingSummary from "./BookingSummary";
import BranchStep from "./steps/BranchStep";
import ServiceStep from "./steps/ServiceStep";
import ScheduleServicesStep from "./steps/ScheduleServicesStep";
import PatientDetailsStep from "./steps/PatientDetailsStep";
import ReviewStep from "./steps/ReviewStep";
import LoadingSpinner from "@/components/shared/LoadingSpinner";

import {
  checkExistingPublicBooking,
  createPublicBooking,
  getAvailableBookingSlots,
  type BookingOptions,
} from "@/app/book-an-appointment/actions";

import type {
  BookingState,
  Doctor,
  ScheduledBookingService,
} from "@/lib/booking/types";

const initialState: BookingState = {
  branchId: "",
  services: [],
  date: "",
  patient: {
    fullName: "",
    email: "",
    phone: "",
    notes: "",
  },
};

export default function BookingWizard({
  options,
}: {
  options: BookingOptions;
}) {
  const [step, setStep] = useState(1);
  const [booking, setBooking] = useState<BookingState>(initialState);
  const [submitted, setSubmitted] = useState(false);
  const [bookingId, setBookingId] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showExistingBookingModal, setShowExistingBookingModal] =
    useState(false);

  const [, setExistingBookingId] = useState<string | null>(null);

  const branches = options.branches;
  const services = options.services;
  const doctors = options.doctors;

  const branch = branches.find(
    (item) => item.id === booking.branchId,
  );

  // Only show services offered by doctors assigned to the selected branch.
  const availableServices = useMemo(() => {
    if (!booking.branchId) return [];

    return services.filter((service) =>
      doctors.some((doctor) =>
        doctor.branchServices?.some(
          (assignment) =>
            assignment.branchId === booking.branchId &&
            assignment.serviceId === service.id,
        ),
      ),
    );
  }, [services, doctors, booking.branchId]);

  // Resolve each selected service with its doctor-specific price and duration.
  const scheduledServices: ScheduledBookingService[] = useMemo(() => {
    return booking.services.flatMap((selection) => {
      const service = availableServices.find(
        (item) => item.id === selection.serviceId,
      );

      if (!service) return [];

      const bookingDoctor = doctors.find(
        (item) => item.id === selection.doctorId,
      );

      if (!bookingDoctor) return [];

      const doctor: Doctor = {
        ...bookingDoctor,
        branchServices: bookingDoctor.branchServices?.map(
          (assignment) => ({
            ...assignment,
            price: assignment.price ?? undefined,
            durationMinutes:
              assignment.durationMinutes ?? undefined,
          }),
        ),
      };

      const assignment = doctor.branchServices?.find(
        (item) =>
          item.branchId === booking.branchId &&
          item.serviceId === service.id,
      );

      return [
        {
          service,
          doctor,
          time: selection.time,
          price: assignment?.price ?? service.price,
          durationMinutes:
            assignment?.durationMinutes ?? service.durationMinutes,
        },
      ];
    });
  }, [
    booking.services,
    booking.branchId,
    availableServices,
    doctors,
  ]);


  // Calculate the total using actual scheduled prices.
  const totalPrice = scheduledServices.reduce(
    (total, item) => total + item.price,
    0,
  );

  const update = (patch: Partial<BookingState>) => {
    setBooking((current) => ({
      ...current,
      ...patch,
    }));

    setError("");
  };

  const changeBranch = (branchId: string) => {
    update({
      branchId,
      services: [],
      date: "",
    });
  };

  const changeServices = (serviceIds: string[]) => {
    setBooking((current) => {
      const existingSelections = current.services.filter((selection) =>
        serviceIds.includes(selection.serviceId),
      );

      const newSelections = serviceIds
        .filter(
          (serviceId) =>
            !existingSelections.some(
              (selection) => selection.serviceId === serviceId,
            ),
        )
        .map((serviceId) => ({
          serviceId,
          doctorId: "",
          time: "",
        }));

      return {
        ...current,
        services: [...existingSelections, ...newSelections],
      };
    });

    setError("");
  };

  const changeDate = (date: string) => {
    setBooking((current) => ({
      ...current,
      date,
      services: current.services.map((selection) => ({
        ...selection,
        doctorId: "",
        time: "",
      })),
    }));

    setError("");
  };

  const changeServiceSchedule = (
    serviceId: string,
    doctorId: string,
    time: string,
  ) => {
    setBooking((current) => ({
      ...current,
      services: current.services.map((selection) =>
        selection.serviceId === serviceId
          ? {
            ...selection,
            doctorId,
            time,
          }
          : selection,
      ),
    }));

    setError("");
  };

  const canContinue = () => {
    if (step === 1) {
      return Boolean(booking.branchId);
    }

    if (step === 2) {
      return booking.services.length > 0;
    }

    if (step === 3) {
      return Boolean(
        booking.date &&
        booking.services.length > 0 &&
        booking.services.every(
          (selection) =>
            selection.serviceId &&
            selection.doctorId &&
            selection.time,
        ),
      );
    }

    if (step === 4) {
      return Boolean(
        booking.patient.fullName.trim() &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
          booking.patient.email.trim(),
        ) &&
        booking.patient.phone.trim(),
      );
    }

    return true;
  };

  const next = async () => {
    if (!canContinue() || isSubmitting) return;

    setError("");

    if (step < 5) {
      setStep((current) => current + 1);

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });

      return;
    }

    setIsSubmitting(true);

    try {
      const existingBooking = await checkExistingPublicBooking({
        clinicId: options.clinicId,
        email: booking.patient.email,
        date: booking.date,
      });

      if (existingBooking) {
        setExistingBookingId(existingBooking.id);
        setShowExistingBookingModal(true);
        return;
      }

      await submitBooking();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to submit your booking. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitBooking = async () => {
    setIsSubmitting(true);
    setError("");

    try {
      const result = await createPublicBooking({
        clinicId: options.clinicId,
        branchId: booking.branchId,
        date: booking.date,
        services: booking.services.map((selection) => ({
          serviceId: selection.serviceId,
          doctorId: selection.doctorId,
          time: selection.time,
        })),
        patient: booking.patient,
      });

      setBookingId(result.bookingId);
      setSubmitted(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to submit your booking. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetBooking = () => {
    setBooking(initialState);
    setStep(1);
    setSubmitted(false);
    setBookingId("");
    setError("");
  };

  if (submitted) {
    return (
      <main className="min-h-screen bg-[#F7F9F6] px-4 py-8 sm:px-6 sm:py-12">
        <section className="mx-auto w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#DDF3E7] text-[#176B55]">
            <CalendarCheck2 size={30} />
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-[#173F35] sm:text-3xl">
            Booking request received
          </h1>

          <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-500 sm:text-base">
            Thank you for booking with {options.clinicName}. Your
            appointment request has been submitted and is awaiting
            confirmation from the clinic. Please check your email for
            more details.
          </p>

          <div className="mt-7 space-y-4 rounded-2xl border border-slate-100 bg-[#F7F9F6] p-5 text-left">
            <div>
              <p className="font-semibold text-slate-900">
                {branch?.name}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {new Date(`${booking.date}T12:00:00`).toLocaleDateString(
                  "en-PH",
                  {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  },
                )}
              </p>
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-4">
              {scheduledServices.map(
                ({ service, doctor, time, price, durationMinutes }) => (
                  <div key={service.id}>
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900">
                        {service.name}
                      </p>
                      <p className="shrink-0 text-sm font-semibold text-[#176B55]">
                        ₱{price.toLocaleString("en-PH")}
                      </p>
                    </div>

                    <p className="mt-1 text-sm text-slate-600">
                      {doctor?.name || "Doctor"} · {time}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {durationMinutes} minutes
                    </p>
                  </div>
                ),
              )}
            </div>

            <div className="border-t border-slate-200 pt-4">
              <p className="text-sm text-slate-600">
                Patient: {booking.patient.fullName}
              </p>

              <p className="mt-2 font-semibold text-[#176B55]">
                Estimated total: ₱
                {totalPrice.toLocaleString("en-PH")}
              </p>

              <p className="mt-3 text-sm text-slate-600">
                Reference: {bookingId}
              </p>

              <p className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                Pending approval
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={resetBooking}
            className="mt-7 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#176B55] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#125642]"
          >
            Make another booking
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F7F9F6] px-3 py-5 sm:px-6 sm:py-8 lg:py-10">
      <div className="mx-auto w-full max-w-7xl overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm sm:rounded-3xl">
        <header className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-3 rounded-lg text-lg font-bold tracking-tight text-[#173F35]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-100 bg-white">
              {options.clinicLogoUrl ? (
                <img
                  src={options.clinicLogoUrl}
                  alt={`${options.clinicName} logo`}
                  className="h-full w-full object-contain"
                />
              ) : (
                <HeartPulse size={22} className="text-[#176B55]" />
              )}
            </span>

            <span className="truncate">{options.clinicName}</span>
          </Link>

          <p className="text-sm font-medium text-slate-500">
            Book your appointment online
          </p>
        </header>

        <BookingProgress currentStep={step} />

        <div className="grid min-w-0 grid-cols-1 items-start gap-5 p-3 sm:gap-6 sm:p-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6 lg:p-8">
          <section className="min-w-0 rounded-2xl border border-slate-100 bg-white p-4 sm:p-6 lg:p-7">
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            {step === 1 && (
              <BranchStep
                branches={branches}
                selectedId={booking.branchId}
                onSelect={changeBranch}
              />
            )}

            {step === 2 && (
              <ServiceStep
                services={availableServices}
                selectedIds={booking.services.map(
                  (selection) => selection.serviceId,
                )}
                onChange={changeServices}
              />
            )}

            {step === 3 && (
              <ScheduleServicesStep
                clinicId={options.clinicId}
                branchId={booking.branchId}
                services={booking.services}
                availableServices={availableServices}
                doctors={doctors}
                date={booking.date}
                onDateChange={changeDate}
                onScheduleChange={changeServiceSchedule}
                getAvailableSlots={getAvailableBookingSlots}
              />
            )}

            {step === 4 && (
              <PatientDetailsStep
                patient={booking.patient}
                onChange={(patient) => update({ patient })}
              />
            )}

            {step === 5 && (
              <ReviewStep
                branch={branch}
                services={scheduledServices}
                date={booking.date}
                patient={booking.patient}
              />
            )}

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setError("");

                  if (step === 1) {
                    window.location.assign("/");
                  } else {
                    setStep((current) => current - 1);
                  }
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
              >
                <ArrowLeft size={16} />
                {step === 1 ? "Cancel" : "Back"}
              </button>

              <button
                type="button"
                onClick={next}
                disabled={!canContinue() || isSubmitting}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#176B55] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#125642] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
              >
                {isSubmitting ? (
                  <LoadingSpinner label="Submitting..." size={16} />
                ) : (
                  <>
                    {step === 5
                      ? "Confirm booking"
                      : step === 4
                        ? "Review booking"
                        : "Continue"}
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </div>

            {!canContinue() && (
              <p className="mt-3 text-right text-xs text-slate-400">
                Complete the required selections or fields to continue.
              </p>
            )}
          </section>

          <div className="hidden min-w-0 lg:sticky lg:top-6 lg:block">
            <BookingSummary
              branch={branch}
              services={scheduledServices}
              date={booking.date}
              patientName={booking.patient.fullName}
            />
          </div>
        </div>

        <footer className="flex w-full justify-center gap-2 border-t border-slate-100 px-5 py-4 text-center text-xs text-slate-400">
          Appointment booking made simple · Powered by
          <img
            src="/full-logo.webp"
            alt="Medora"
            className="w-16"
          />
        </footer>
      </div>

      {showExistingBookingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="existing-booking-modal-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2
              id="existing-booking-modal-title"
              className="text-lg font-semibold text-gray-900"
            >
              Existing Appointment Found
            </h2>

            <p className="mt-3 text-sm leading-6 text-gray-600">
              You already have an appointment booked with this clinic
              on this date. If you proceed, your previous booking will
              be replaced with the new appointment details.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowExistingBookingModal(false);
                  setExistingBookingId(null);
                }}
                className="rounded-lg border px-4 py-2 text-sm"
              >
                Go Back
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  setShowExistingBookingModal(false);
                  await submitBooking();
                }}
                className="rounded-lg bg-[#52765E] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {isSubmitting ? (
                  <LoadingSpinner label="Processing booking..." size={16} />
                ) : (
                  "Replace Booking"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
