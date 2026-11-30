
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import DeclineChangesClient from "./DeclineChangesClient";

export const instant = false;

interface PageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function DeclineChangesPage({
  params,
}: PageProps) {
  const { id } = await params;

  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidRegex.test(id)) {
    return (
      <DeclineChangesClient
        booking={null}
        initialError="Invalid appointment link."
      />
    );
  }

  const supabase = createSupabaseAdmin();

  const { data: booking, error } = await supabase
    .from("bookings")
    .select(`
      id,
      clinic_id,
      patient_full_name,
      appointment_date,
      status,
      is_updated,
      booking_services (
        id,
        service_name,
        appointment_time,
        service_duration,
        service_price
      )
    `)
    .eq("id", id)
    .maybeSingle();

  if (error || !booking) {
    return (
      <DeclineChangesClient
        booking={null}
        initialError="We couldn't find this appointment."
      />
    );
  }

  const services = (booking.booking_services ?? [])
    .map((service) => ({
      id: service.id,
      serviceName: service.service_name,
      appointmentTime: String(service.appointment_time).slice(0, 5),
      duration: Number(service.service_duration),
      price: Number(service.service_price),
    }))
    .sort((a, b) =>
      a.appointmentTime.localeCompare(b.appointmentTime),
    );

  return (
    <DeclineChangesClient
      booking={{
        id: booking.id,
        clinicId: booking.clinic_id,
        patientName: booking.patient_full_name,
        appointmentDate: booking.appointment_date,
        services,
        status: booking.status,
        isUpdated: booking.is_updated,
      }}
      initialError={
        booking.status !== "Cancelled" &&
        (booking.status !== "Approved" || !booking.is_updated)
          ? "This appointment cannot be cancelled through this link."
          : null
      }
    />
  );
}
