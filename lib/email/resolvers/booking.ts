
import "server-only";

import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { createBookingActionToken } from "@/lib/booking/action-token";
import type { EmailVariables } from "../types";

export async function resolveBookingVariables(
  bookingId: string
): Promise<EmailVariables> {
  const supabase = createSupabaseAdmin();

  // Fetch the parent booking and its services.
  const { data: booking, error } = await supabase
    .from("bookings")
    .select(`
      id,
      clinic_id,
      branch_id,
      patient_full_name,
      patient_email,
      patient_phone,
      patient_notes,
      clinic_edit_reason,
      clinic_reject_reason,
      appointment_date,
      booking_services (
        id,
        doctor_id,
        service_id,
        service_name,
        service_price,
        service_duration,
        appointment_time
      )
    `)
    .eq("id", bookingId)
    .single();

  if (error || !booking) {
    throw new Error("Unable to retrieve booking information.");
  }

  const { data: clinic } = await supabase
    .from("clinics")
    .select(`
      id,
      name,
      contact_email,
      phone,
      logo_url,
      website_url,
      contact_url,
      email_header_image_url
    `)
    .eq("id", booking.clinic_id)
    .single();

  const { data: branch } = await supabase
    .from("branches")
    .select("id, name, address, phone, email, clinic_id")
    .eq("id", booking.branch_id)
    .single();

  if (
    !clinic ||
    !branch ||
    branch.clinic_id !== booking.clinic_id
  ) {
    throw new Error("Unable to retrieve valid booking relationships.");
  }

  const bookingServices = booking.booking_services ?? [];

  if (bookingServices.length === 0) {
    throw new Error("This booking has no associated services.");
  }

  // Fetch all doctors assigned to the booking's services.
  const doctorIds = [
    ...new Set(
      bookingServices.map((service) => service.doctor_id)
    ),
  ];

  const { data: doctors, error: doctorsError } = await supabase
    .from("doctors")
    .select("id, name, specialty, email, phone, clinic_id")
    .in("id", doctorIds);

  if (doctorsError || !doctors) {
    throw new Error("Unable to retrieve booking doctors.");
  }

  const doctorMap = new Map(
    doctors.map((doctor) => [doctor.id, doctor])
  );

  const formatPHP = (value: number | string | null) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(Number(value ?? 0));

  // Validate doctor relationships and build the services array.
  const services = bookingServices.map((service) => {
    const doctor = doctorMap.get(service.doctor_id);

    if (!doctor || doctor.clinic_id !== booking.clinic_id) {
      throw new Error("Unable to retrieve valid booking doctor.");
    }

    return {
      service_name: service.service_name,
      service_price: formatPHP(service.service_price),
      price: formatPHP(service.service_price),
      service_duration: service.service_duration + ' minutes',
      duration: service.service_duration + ' minutes',
      doctor_name: doctor.name,
      doctor_email: doctor.email,
      doctor_phone: doctor.phone,
      doctor_specialty: doctor.specialty,
      appointment_time: new Date(
        `1970-01-01T${service.appointment_time}`
      ).toLocaleTimeString("en-PH", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }),
    };
  });

  return {
    patient_name: booking.patient_full_name,
    patient_email: booking.patient_email,
    patient_phone: booking.patient_phone,
    patient_notes: booking.patient_notes,
    clinic_edit_reason:
      booking.clinic_edit_reason ?? "No reason was provided by the clinic.",
    clinic_reject_reason:
      booking.clinic_reject_reason ?? "No reason was provided by the clinic.",

    clinic_name: clinic.name,
    clinic_email: clinic.contact_email,
    clinic_phone: clinic.phone,
    clinic_logo_url: clinic.logo_url,
    clinic_website_url: clinic.website_url,
    clinic_contact_url: clinic.contact_url,
    clinic_header_image_url: clinic.email_header_image_url,

    branch_name: branch.name,
    branch_address: branch.address,
    branch_phone: branch.phone,
    branch_email: branch.email,

    appointment_date: new Date(
      `${booking.appointment_date}T00:00:00`
    ).toLocaleDateString("en-PH", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),

    services,

    booking_id: booking.id,
    decline_url: `${process.env.NEXT_PUBLIC_APP_URL}/bookings/${booking.id}/decline-changes?token=${createBookingActionToken(
      { bookingId: booking.id, clinicId: booking.clinic_id },
    )}`,
  };
}
