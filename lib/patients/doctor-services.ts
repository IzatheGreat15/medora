import "server-only";

import type { createSupabaseAdmin } from "@/lib/supabase/admin";

export type AvailableDoctor = {
  doctorId: string;
  doctorName: string;
  services: { serviceId: string; serviceName: string }[];
};

/** 0 = Sunday ... 6 = Saturday, for a plain `YYYY-MM-DD` date (no timezone shift). */
export function weekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Doctors who can be recorded on a history entry for `date`, with the
 * services each one offers.
 *
 * A doctor qualifies for a service when, at one of their branches, they
 *  - have working hours on that day of the week, and
 *  - are assigned that service.
 * Only active doctors and active services are returned. Working hours' times
 * and the doctor's unavailable time blocks are not checked yet; only the day.
 */
export async function getAvailableDoctorServices(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  clinicId: string,
  date: string,
): Promise<AvailableDoctor[]> {
  const { data: assignments, error: assignmentError } = await supabase
    .from("doctor_branches")
    .select("id, doctor_id")
    .eq("clinic_id", clinicId);

  if (assignmentError) throw new Error("Unable to load doctors.");

  const assignmentRows = (assignments ?? []) as { id: string; doctor_id: string }[];
  if (assignmentRows.length === 0) return [];

  const { data: hours, error: hoursError } = await supabase
    .from("doctor_working_hours")
    .select("doctor_branch_id")
    .in("doctor_branch_id", assignmentRows.map((row) => row.id))
    .eq("day_of_week", weekdayOf(date));

  if (hoursError) throw new Error("Unable to load doctor schedules.");

  const workingAssignmentIds = [
    ...new Set(((hours ?? []) as { doctor_branch_id: string }[]).map((row) => row.doctor_branch_id)),
  ];
  if (workingAssignmentIds.length === 0) return [];

  const { data: assignedServices, error: servicesError } = await supabase
    .from("doctor_branch_services")
    .select("doctor_branch_id, service_id")
    .in("doctor_branch_id", workingAssignmentIds);

  if (servicesError) throw new Error("Unable to load doctor services.");

  const doctorByAssignment = new Map(assignmentRows.map((row) => [row.id, row.doctor_id]));
  const serviceIdsByDoctor = new Map<string, Set<string>>();

  for (const row of (assignedServices ?? []) as { doctor_branch_id: string; service_id: string }[]) {
    const doctorId = doctorByAssignment.get(row.doctor_branch_id);
    if (!doctorId) continue;
    const set = serviceIdsByDoctor.get(doctorId) ?? new Set<string>();
    set.add(row.service_id);
    serviceIdsByDoctor.set(doctorId, set);
  }

  const doctorIds = [...serviceIdsByDoctor.keys()];
  if (doctorIds.length === 0) return [];

  const allServiceIds = [
    ...new Set([...serviceIdsByDoctor.values()].flatMap((set) => [...set])),
  ];

  const [{ data: doctors, error: doctorsError }, { data: services, error: serviceNamesError }] =
    await Promise.all([
      supabase
        .from("doctors")
        .select("id, name")
        .eq("clinic_id", clinicId)
        .eq("status", "Active")
        .in("id", doctorIds),
      supabase
        .from("services")
        .select("id, name")
        .eq("clinic_id", clinicId)
        .eq("status", "Active")
        .in("id", allServiceIds),
    ]);

  if (doctorsError || serviceNamesError) throw new Error("Unable to load doctors and services.");

  const serviceNames = new Map(
    ((services ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name]),
  );

  return ((doctors ?? []) as { id: string; name: string }[])
    .map((doctor) => ({
      doctorId: doctor.id,
      doctorName: doctor.name,
      services: [...(serviceIdsByDoctor.get(doctor.id) ?? [])]
        .filter((serviceId) => serviceNames.has(serviceId))
        .map((serviceId) => ({ serviceId, serviceName: serviceNames.get(serviceId)! }))
        .sort((a, b) => a.serviceName.localeCompare(b.serviceName)),
    }))
    .filter((doctor) => doctor.services.length > 0)
    .sort((a, b) => a.doctorName.localeCompare(b.doctorName));
}
