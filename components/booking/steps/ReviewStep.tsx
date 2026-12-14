
import {
  CalendarDays,
  Info,
  Mail,
  MapPin,
  Phone,
  Stethoscope,
} from "lucide-react";

import type {
  Branch,
  PatientDetails,
  ScheduledBookingService,
} from "@/lib/booking/types";

type ReviewStepProps = {
  branch?: Branch;
  services: ScheduledBookingService[];
  date: string;
  patient: PatientDetails;
};

export default function ReviewStep({
  branch,
  services,
  date,
  patient,
}: ReviewStepProps) {
  const dateLabel = date
    ? new Date(`${date}T12:00:00`).toLocaleDateString("en-PH", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "Not selected";

  // Use doctor-specific prices and durations.
  const estimatedTotal = services.reduce(
    (total, item) => total + item.price,
    0
  );

  const totalDuration = services.reduce(
    (total, item) => total + item.durationMinutes,
    0
  );

  return (
    <section>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Step 5 of 5
      </p>

      <h1 className="mt-2 text-2xl font-bold text-[#173F35]">
        Review your appointment
      </h1>

      <p className="mt-2 text-sm text-slate-500">
        Please review your appointment details before confirming.
      </p>

      {/* Branch and date */}
      <div className="mt-6 rounded-xl border border-slate-200 p-4">
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 text-[#176B55]" size={18} />
          <div>
            <p className="text-xs text-slate-500">Branch</p>
            <p className="font-semibold text-slate-900">
              {branch?.name || "Not selected"}
            </p>
            {branch?.address && (
              <p className="mt-1 text-sm text-slate-500">
                {branch.address}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-start gap-3 border-t border-slate-100 pt-4">
          <CalendarDays className="mt-0.5 text-[#176B55]" size={18} />
          <div>
            <p className="text-xs text-slate-500">Appointment date</p>
            <p className="font-semibold text-slate-900">{dateLabel}</p>
          </div>
        </div>
      </div>

      {/* Services */}
      <div className="mt-6">
        <h2 className="font-semibold text-slate-900">
          Scheduled services ({services.length})
        </h2>

        <div className="mt-3 space-y-3">
          {services.map(
            ({ service, doctor, time, price, durationMinutes }) => (
              <div
                key={service.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {service.name}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {doctor?.name || "Doctor not selected"}
                    </p>
                  </div>

                  <p className="shrink-0 font-semibold text-[#176B55]">
                    ₱{price.toLocaleString("en-PH")}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-500">
                  <span>{time}</span>
                  <span>{durationMinutes} minutes</span>
                </div>
              </div>
            )
          )}
        </div>
      </div>

      {/* Patient details */}
      <div className="mt-6 rounded-xl border border-slate-200 p-4">
        <h2 className="font-semibold text-slate-900">
          Patient details
        </h2>

        <p className="mt-3 font-medium text-slate-900">
          {patient.fullName}
        </p>

        <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          <Mail size={15} />
          {patient.email}
        </div>

        <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          <Phone size={15} />
          {patient.phone}
        </div>

        {patient.notes && (
          <p className="mt-3 text-sm text-slate-500">
            Notes: {patient.notes}
          </p>
        )}
      </div>

      {/* Total */}
      <div className="mt-6 rounded-xl bg-[#F7F9F6] p-5">
        <div className="flex justify-between text-sm text-slate-600">
          <span>Total services</span>
          <span>{services.length}</span>
        </div>

        <div className="mt-2 flex justify-between text-sm text-slate-600">
          <span>Combined duration</span>
          <span>{totalDuration} minutes</span>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4">
          <span className="font-semibold text-slate-900">
            Estimated total
          </span>
          <span className="text-xl font-bold text-[#176B55]">
            ₱{estimatedTotal.toLocaleString("en-PH")}
          </span>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
        <Info size={18} className="mt-0.5 shrink-0" />
        <p>
          <strong>Please note:</strong> The combined duration and total price
          shown are estimates. The clinic will confirm the final duration and
          price.
        </p>
      </div>
    </section>
  );
}
