"use server";

import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";
import "server-only";
import { requirePermission } from "@/lib/auth/require-permission";
import type { PermissionKey } from "@/lib/auth/permissions";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getEmailTemplate } from "@/lib/email/render-email-template";
import { sendEmail } from "@/lib/email";
import { DashboardAppointmentStatus } from "@/lib/dashboard/get-dashboard-data";

export type DashboardBookingService = {
  id: string;
  serviceId: string;
  service: string;
  doctorId: string;
  doctor: string;
  time: string;
  duration: number;
  price: number;
};

export type DashboardBooking = {
  id: string;
  patient: string;
  email: string;
  phone: string;
  branch: string;
  date: string;
  status: DashboardAppointmentStatus;
  notes: string;
  clinicEditReason: string;
  services: DashboardBookingService[];
};

export type BookingEditOptions = {
  branches: {
    id: string;
    name: string;
  }[];
  services: {
    id: string;
    name: string;
    durationMinutes: number;
    price: number;
  }[];
  doctors: {
    id: string;
    name: string;
    branchServices: {
      branchId: string;
      serviceId: string;
      price: number | null;
      durationMinutes: number | null;
    }[];
    workingHoursByBranch: Record<
      string,
      {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
      }[]
    >;
    unavailableTimes: {
      startDate: string;
      endDate: string;
      startTime: string;
      endTime: string;
    }[];
  }[];
};

async function getClinicContext(
  permission: PermissionKey = "booking.view",
) {
  const { clinicId, admin } = await requirePermission(
    permission,
    "You are not authorized to access clinic bookings.",
  );
  return {
    clinicId,
    supabase: admin,
  };
}

function mapStatus(
  status: string,
): DashboardBooking["status"] {
  switch (status) {
    case "Pending":
      return "Pending";
    case "Approved":
      return "Approved";
    case "Rejected":
      return "Rejected";
    case "Completed":
      return "Completed";
    case "Cancelled":
      return "Cancelled";
    default:
      return "Pending";
  }
}

export async function getClinicBookings(): Promise<ActionResult<DashboardBooking[]>> {
  return runAction(async () => {
    const { clinicId, supabase } = await getClinicContext();

    const { data, error } = await supabase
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
      appointment_date,
      status,
      booking_services (
        id,
        service_id,
        doctor_id,
        appointment_time,
        service_name,
        service_duration,
        service_price
      )
    `)
      .eq("clinic_id", clinicId)
      .order("appointment_date", { ascending: false });

    if (error) {
      console.error("Failed to fetch bookings:", error.message);
      throw new ActionError("Unable to load bookings.");
    }

    const bookings = data ?? [];

    if (!bookings.length) return [];

    const branchIds = [
      ...new Set(bookings.map((booking) => booking.branch_id)),
    ];

    const doctorIds = [
      ...new Set(
        bookings.flatMap((booking) =>
          (booking.booking_services ?? []).map(
            (service) => service.doctor_id,
          ),
        ),
      ),
    ];

    const [branchResult, doctorResult] = await Promise.all([
      supabase
        .from("branches")
        .select("id, name")
        .eq("clinic_id", clinicId)
        .in("id", branchIds),

      doctorIds.length > 0
        ? supabase
            .from("doctors")
            .select("id, name")
            .eq("clinic_id", clinicId)
            .in("id", doctorIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (branchResult.error || doctorResult.error) {
      console.error(
        "Failed to load booking relationships:",
        branchResult.error?.message,
        doctorResult.error?.message,
      );

      throw new ActionError("Unable to load booking details.");
    }

    const branchMap = new Map(
      (branchResult.data ?? []).map((item) => [
        item.id,
        item.name,
      ]),
    );

    const doctorMap = new Map(
      (doctorResult.data ?? []).map((item) => [
        item.id,
        item.name,
      ]),
    );

    return bookings.map((booking) => ({
      id: booking.id,
      patient: booking.patient_full_name,
      email: booking.patient_email,
      phone: booking.patient_phone,
      branch: branchMap.get(booking.branch_id) ?? "Unknown branch",

      // Parent booking fields
      date: booking.appointment_date,
      status: mapStatus(booking.status),
      notes: booking.patient_notes ?? "",
      clinicEditReason: booking.clinic_edit_reason ?? "",

      // Individual appointment details from booking_services
      services: (booking.booking_services ?? [])
        .map((service) => ({
          id: service.id,
          serviceId: service.service_id,
          service: service.service_name,
          doctorId: service.doctor_id,
          doctor:
            doctorMap.get(service.doctor_id) ?? "Unknown doctor",
          time: String(service.appointment_time).slice(0, 5),
          duration: Number(service.service_duration),
          price: Number(service.service_price),
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
    }));
  });
}

export async function updateBookingStatus(
  bookingId: string,
  status: "Approved" | "Rejected",
  clinicRejectReason = "",
) {
  return runAction(async () => {
    if (
      typeof bookingId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        bookingId,
      )
    ) {
      throw new ActionError("Invalid booking.");
    }
    if (!["Approved", "Rejected"].includes(status)) {
      throw new ActionError("Invalid booking status.");
    }
    if (typeof clinicRejectReason !== "string") {
      throw new ActionError("Invalid rejection reason.");
    }
    const rejectionReason = clinicRejectReason.trim();
    if (status === "Rejected" && !rejectionReason) {
      throw new ActionError("Please provide a reason for rejecting this booking.");
    }
    if (rejectionReason.length > 1000) {
      throw new ActionError("The rejection reason must be 1000 characters or fewer.");
    }
    const { clinicId, supabase } = await getClinicContext("booking.update");
    // 1. Update booking status.
    const { data, error } = await supabase
      .from("bookings")
      .update({
        status,
        ...(status === "Rejected"
          ? { clinic_reject_reason: rejectionReason }
          : {}),
      })
      .eq("id", bookingId)
      .eq("clinic_id", clinicId)
      .eq("status", "Pending")
      .select("id, is_updated")
      .maybeSingle();
    if (error) {
      console.error("Failed to update booking:", error.message);
      throw new ActionError("Unable to update booking status.");
    }
    if (!data) {
      throw new ActionError(
        "This booking is no longer pending or is unavailable.",
      );
    }
    // 2. Notify the patient. The status change is already persisted, so any
    // email failure is logged and must not fail the action.
    try {
      const templateCode =
        status === "Rejected"
          ? "booking_declined"
          : data.is_updated
            ? "booking_updated"
            : "booking_approved";
      const emailTemplate = await getEmailTemplate(templateCode, clinicId);
  
      // Only fetch booking details if an email template exists.
      if (emailTemplate) {
        const { data: booking, error: bookingError } = await supabase
          .from("bookings")
          .select(`
            id,
            patient_full_name,
            patient_email
          `)
          .eq("id", bookingId)
          .eq("clinic_id", clinicId)
          .single();
  
        if (bookingError || !booking) {
          throw new Error(
            `Unable to retrieve booking details for email: ${bookingError?.message ?? "not found"}`,
          );
        }
  
        const result = await sendEmail({
          templateId: emailTemplate.id,
          clinicId,
          to: booking.patient_email,
          recipientName: booking.patient_full_name,
          resolverIds: {
            id_booking: booking.id,
          },
        });
  
        if (!result?.success) {
          console.error(
            `Failed to queue ${templateCode} email:`,
            result?.error,
          );
        }
      }
    } catch (emailError) {
      console.error(
        `Failed to send booking ${status.toLowerCase()} email:`,
        emailError,
      );
    }

    return {
      success: true,
    };
  });
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function fail(message: string): never {
  throw new ActionError(message);
}

function getManilaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function getManilaMinutes() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const hour = Number(
    parts.find((part) => part.type === "hour")?.value ?? 0,
  );
  const minute = Number(
    parts.find((part) => part.type === "minute")?.value ?? 0,
  );
  return hour * 60 + minute;
}

function parseBookingDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    fail("Please select a valid appointment date.");
  }
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    fail("Please select a valid appointment date.");
  }
  if (date < getManilaDate()) {
    fail("Please select today or a future date.");
  }
  return parsed.getUTCDay();
}

function timeToMinutes(value: string) {
  const match = value.slice(0, 5).match(/^(\d{2}):(\d{2})$/);
  if (!match) {
    fail("Invalid appointment time.");
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function toSqlTime(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})\s?(AM|PM)$/i);
  if (!match) {
    fail("Please select a valid appointment time.");
  }
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) {
    fail("Please select a valid appointment time.");
  }
  hour = (hour % 12) + (meridiem === "PM" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
}

function minutesToLabel(total: number) {
  const hour24 = Math.floor(total / 60);
  const minute = total % 60;
  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${meridiem}`;
}
async function getEditBookingContext(
  bookingId: string,
  permission: PermissionKey = "booking.update",
) {
  if (!isUuid(bookingId)) {
    fail("Invalid booking.");
  }
  const context = await getClinicContext(permission);
  const { data: booking, error } = await context.supabase
    .from("bookings")
    .select("id, status")
    .eq("id", bookingId)
    .eq("clinic_id", context.clinicId)
    .maybeSingle();
  if (error) {
    console.error("Failed to load booking:", error.message);
    fail("Unable to load this booking.");
  }
  if (!booking) {
    fail("Booking not found.");
  }
  if (booking.status !== "Pending") {
    fail("Only pending bookings can be edited.");
  }
  return context;
}

/**
 * Returns only active branches, services, and doctors
 * belonging to the authenticated clinic.
 */

async function fetchBookingEditOptions(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  clinicId: string,
): Promise<BookingEditOptions> {
  const [
    branchResult,
    serviceResult,
    doctorResult,
    assignmentResult,
    unavailableTimeResult,
  ] =
    await Promise.all([
      supabase
        .from("branches")
        .select("id, name")
        .eq("clinic_id", clinicId)
        .eq("status", "Active")
        .order("name"),
      supabase
        .from("services")
        .select("id, name, duration, rate")
        .eq("clinic_id", clinicId)
        .eq("status", "Active")
        .order("name"),
      supabase
        .from("doctors")
        .select("id, name")
        .eq("clinic_id", clinicId)
        .eq("status", "Active")
        .order("name"),
      supabase
        .from("doctor_branches")
        .select("id, doctor_id, branch_id")
        .eq("clinic_id", clinicId),
      supabase
        .from("doctor_unavailable_times")
        .select("doctor_id, start_date, end_date, start_time, end_time")
        .eq("clinic_id", clinicId)
        .gte("end_date", getManilaDate()),
    ]);
  if (
    branchResult.error ||
    serviceResult.error ||
    doctorResult.error ||
    assignmentResult.error ||
    unavailableTimeResult.error
  ) {
    console.error(
      "Failed to load edit options:",
      branchResult.error?.message,
      serviceResult.error?.message,
      doctorResult.error?.message,
      assignmentResult.error?.message,
      unavailableTimeResult.error?.message,
    );
    fail("Unable to load booking options.");
  }
  const assignments = assignmentResult.data ?? [];
  const assignmentIds = assignments.map((item) => item.id);
  let serviceAssignments: {
    doctor_branch_id: string;
    service_id: string;
    price_override: number | null;
    duration_override: number | null;
  }[] = [];
  let workingHours: {
    doctor_branch_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
  }[] = [];
  if (assignmentIds.length) {
    const [
      { data: serviceRows, error: serviceError },
      { data: workingHourRows, error: workingHoursError },
    ] = await Promise.all([
      supabase
        .from("doctor_branch_services")
        .select(
          "doctor_branch_id, service_id, price_override, duration_override",
        )
        .in("doctor_branch_id", assignmentIds),
      supabase
        .from("doctor_working_hours")
        .select("doctor_branch_id, day_of_week, start_time, end_time")
        .in("doctor_branch_id", assignmentIds),
    ]);

    if (serviceError || workingHoursError) {
      console.error("Failed to load doctor schedules:", {
        services: serviceError?.message,
        workingHours: workingHoursError?.message,
      });
      fail("Unable to load doctor schedules.");
    }

    serviceAssignments = serviceRows ?? [];
    workingHours = workingHourRows ?? [];
  }
  return {
    branches: branchResult.data ?? [],
    services: (serviceResult.data ?? []).map((service) => ({
      id: service.id,
      name: service.name,
      durationMinutes: Number(service.duration),
      price: Number(service.rate),
    })),
    doctors: (doctorResult.data ?? []).map((doctor) => {
      const doctorAssignments = assignments.filter(
        (item) => item.doctor_id === doctor.id,
      );
      const workingHoursByBranch = Object.fromEntries(
        doctorAssignments.map((assignment) => [
          assignment.branch_id,
          workingHours
            .filter((hour) => hour.doctor_branch_id === assignment.id)
            .map((hour) => ({
              dayOfWeek: Number(hour.day_of_week),
              startTime: String(hour.start_time).slice(0, 5),
              endTime: String(hour.end_time).slice(0, 5),
            })),
        ]),
      );

      return {
        id: doctor.id,
        name: doctor.name,
        branchServices: serviceAssignments.flatMap((item) => {
          const assignment = doctorAssignments.find(
            (candidate) => candidate.id === item.doctor_branch_id,
          );
          if (!assignment) return [];
          return [{
            branchId: assignment.branch_id,
            serviceId: item.service_id,
            price:
              item.price_override == null
                ? null
                : Number(item.price_override),
            durationMinutes:
              item.duration_override == null
                ? null
                : Number(item.duration_override),
          }];
        }),
        workingHoursByBranch,
        unavailableTimes: (unavailableTimeResult.data ?? [])
          .filter((item) => item.doctor_id === doctor.id)
          .map((item) => ({
            startDate: item.start_date,
            endDate: item.end_date,
            startTime: String(item.start_time).slice(0, 5),
            endTime: String(item.end_time).slice(0, 5),
          })),
      };
    }),
  };
}

export async function getBookingEditOptions(): Promise<ActionResult<BookingEditOptions>> {
  return runAction(async () => {
    const { clinicId, supabase } = await getClinicContext("booking.view");
    return fetchBookingEditOptions(supabase, clinicId);
  });
}

/**
 * Retrieves available appointment times.
 * The current booking is excluded from the conflict check.
 */


/**
 * Retrieves available appointment times for one service.
 * The current parent booking and all its child services are excluded
 * from the conflict check when editing.
 */
export async function getPendingBookingEditSlots(
  bookingId: string | null,
  input: {
    branchId: string;
    serviceId: string;
    doctorId: string;
    date: string;
  },
): Promise<ActionResult<string[]>> {
  return runAction(async () => {
    const { clinicId, supabase } = bookingId
      ? await getEditBookingContext(bookingId, "booking.view")
      : await getClinicContext("booking.view");

    if (
      !isUuid(input.branchId) ||
      !isUuid(input.serviceId) ||
      !isUuid(input.doctorId)
    ) {
      fail("Please select a valid branch, service, and doctor.");
    }

    const weekday = parseBookingDate(input.date);
    const options = await fetchBookingEditOptions(supabase, clinicId);

    const branch = options.branches.find(
      (item) => item.id === input.branchId,
    );

    const service = options.services.find(
      (item) => item.id === input.serviceId,
    );

    const doctor = options.doctors.find(
      (item) => item.id === input.doctorId,
    );

    if (!branch || !service || !doctor) {
      fail("One of your selections is no longer available.");
    }

    const doctorService = doctor.branchServices.find(
      (item) =>
        item.branchId === input.branchId &&
        item.serviceId === input.serviceId,
    );

    if (!doctorService) {
      fail("This doctor does not offer the selected service at this branch.");
    }

    const assignment = await supabase
      .from("doctor_branches")
      .select("id")
      .eq("clinic_id", clinicId)
      .eq("doctor_id", input.doctorId)
      .eq("branch_id", input.branchId)
      .maybeSingle();

    if (assignment.error || !assignment.data) {
      fail("The selected doctor is not assigned to this branch.");
    }

    const duration =
      doctorService.durationMinutes ?? service.durationMinutes;
    const unavailableTimes = doctor.unavailableTimes.filter(
      (range) =>
        input.date >= range.startDate && input.date <= range.endDate,
    );

    const { data: workingHours, error: hoursError } = await supabase
      .from("doctor_working_hours")
      .select("start_time, end_time")
      .eq("doctor_branch_id", assignment.data.id)
      .eq("day_of_week", weekday);

    if (hoursError) {
      console.error("Failed to load schedule:", hoursError.message);
      fail("Unable to load the doctor's schedule.");
    }

    if (!workingHours?.length) return [];

    // Check child services instead of the old single-service booking fields.
    let bookingsQuery = supabase
      .from("booking_services")
      .select(`
      appointment_time,
      service_duration,
      bookings!inner (
        id,
        clinic_id,
        appointment_date,
        status
      )
    `)
      .eq("doctor_id", input.doctorId)
      .eq("bookings.clinic_id", clinicId)
      .eq("bookings.appointment_date", input.date)
      .not("bookings.status", "in", '("Rejected","Cancelled")');

    if (bookingId) {
      bookingsQuery = bookingsQuery.neq("booking_id", bookingId);
    }

    const { data: bookings, error: bookingsError } =
      await bookingsQuery;

    if (bookingsError) {
      console.error(
        "Failed to load existing bookings:",
        bookingsError.message,
      );
      fail("Unable to check appointment availability.");
    }

    const busy = (bookings ?? []).map((booking) => {
      const start = timeToMinutes(booking.appointment_time);

      return {
        start,
        end: start + Number(booking.service_duration || 0),
      };
    });

    const today = input.date === getManilaDate();
    const now = today ? getManilaMinutes() : -1;
    const slots = new Set<string>();

    for (const range of workingHours) {
      const start = timeToMinutes(range.start_time);
      const end = timeToMinutes(range.end_time);

      for (
        let slotStart = start;
        slotStart + duration <= end;
        slotStart += 15
      ) {
        if (today && slotStart <= now) continue;

        const slotEnd = slotStart + duration;

        const overlaps = busy.some(
          (booking) =>
            slotStart < booking.end &&
            booking.start < slotEnd,
        );
        const overlapsUnavailableTime = unavailableTimes.some(
          (range) =>
            slotStart < timeToMinutes(range.endTime) &&
            timeToMinutes(range.startTime) < slotEnd,
        );

        if (!overlaps && !overlapsUnavailableTime) {
          slots.add(minutesToLabel(slotStart));
        }
      }
    }

    return [...slots].sort((a, b) => {
      const toMinutes = (label: string) => {
        const match = label.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/)!;
        let hour = Number(match[1]);
        const minute = Number(match[2]);

        hour = (hour % 12) + (match[3] === "PM" ? 12 : 0);

        return hour * 60 + minute;
      };

      return toMinutes(a) - toMinutes(b);
    });
  });
}

// -----------------------------------------------------------------------------
// Multi-service booking input types
// -----------------------------------------------------------------------------

export type BookingServiceInput = {
  serviceId: string;
  doctorId: string;
  time: string;
};

type BookingFormInput = {
  branchId: string;
  date: string;
  clinicEditReason?: string;
  services: BookingServiceInput[];
  patient: {
    fullName: string;
    email: string;
    phone: string;
    notes: string;
  };
};

export type UpdatePendingBookingInput = BookingFormInput & {
  bookingId: string;
  clinicEditReason: string;
};

export type CreateBookingInput = BookingFormInput;

type NormalizedPatient = {
  fullName: string;
  email: string;
  phone: string;
  notes: string;
};

type PreparedBookingService = {
  serviceId: string;
  doctorId: string;
  appointmentTime: string;
  serviceName: string;
  duration: number;
  price: number;
  doctorBranchId: string;
  start: number;
  end: number;
};

type PreparedBooking = {
  clinicId: string;
  supabase: Awaited<ReturnType<typeof getClinicContext>>["supabase"];
  patient: NormalizedPatient;
  clinicEditReason: string;
  services: PreparedBookingService[];
};

// -----------------------------------------------------------------------------
// Validation helpers
// -----------------------------------------------------------------------------

function validatePatientDetails(
  patient: BookingFormInput["patient"],
): NormalizedPatient {
  const fullName = patient?.fullName?.trim() ?? "";
  const email = patient?.email?.trim().toLowerCase() ?? "";
  const phone = patient?.phone?.trim() ?? "";
  const notes = patient?.notes?.trim() ?? "";

  if (!fullName || fullName.length > 150) {
    fail("Please enter a valid patient name.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail("Please enter a valid email address.");
  }

  if (!phone || phone.length > 40) {
    fail("Please enter a valid phone number.");
  }

  if (notes.length > 1000) {
    fail("Notes cannot exceed 1,000 characters.");
  }

  return { fullName, email, phone, notes };
}

/**
 * Resolves a service's actual price and duration for the selected
 * doctor and branch.
 */
async function getBookingServiceDetails(
  clinicId: string,
  supabase: PreparedBooking["supabase"],
  input: {
    branchId: string;
    serviceId: string;
    doctorId: string;
  },
) {
  const options = await fetchBookingEditOptions(supabase, clinicId);

  const branch = options.branches.find(
    (item) => item.id === input.branchId,
  );

  const service = options.services.find(
    (item) => item.id === input.serviceId,
  );

  const doctor = options.doctors.find(
    (item) => item.id === input.doctorId,
  );

  if (!branch || !service || !doctor) {
    fail("One of your selections is no longer available.");
  }

  const doctorService = doctor.branchServices.find(
    (item) =>
      item.branchId === input.branchId &&
      item.serviceId === input.serviceId,
  );

  if (!doctorService) {
    fail("This doctor does not offer the selected service at this branch.");
  }

  const { data: assignment, error: assignmentError } = await supabase
    .from("doctor_branches")
    .select("id")
    .eq("clinic_id", clinicId)
    .eq("doctor_id", input.doctorId)
    .eq("branch_id", input.branchId)
    .maybeSingle();

  if (assignmentError || !assignment) {
    fail("The selected doctor is not assigned to this branch.");
  }

  return {
    serviceName: service.name,
    duration:
      doctorService.durationMinutes ?? service.durationMinutes,
    price: doctorService.price ?? service.price,
    doctorBranchId: assignment.id,
  };
}

/**
 * Validates that a service fits within the doctor's working hours
 * and does not overlap with another existing booking.
 */
async function validateBookingAvailability(
  clinicId: string,
  supabase: PreparedBooking["supabase"],
  input: {
    branchId: string;
    date: string;
    doctorId: string;
  },
  doctorBranchId: string,
  duration: number,
  appointmentTime: string,
  bookingId: string | null,
) {
  const weekday = parseBookingDate(input.date);

  const { data: workingHours, error: hoursError } = await supabase
    .from("doctor_working_hours")
    .select("start_time, end_time")
    .eq("doctor_branch_id", doctorBranchId)
    .eq("day_of_week", weekday);

  if (hoursError) {
    console.error("Failed to load schedule:", hoursError.message);
    fail("Unable to validate the doctor's schedule.");
  }

  const start = timeToMinutes(appointmentTime);

  const fitsSchedule = (workingHours ?? []).some((range) => {
    const rangeStart = timeToMinutes(range.start_time);
    const rangeEnd = timeToMinutes(range.end_time);

    return start >= rangeStart && start + duration <= rangeEnd;
  });

  if (!fitsSchedule) {
    fail("The selected time is outside the doctor's working hours.");
  }

  const { data: unavailableTimes, error: unavailableTimesError } =
    await supabase
      .from("doctor_unavailable_times")
      .select("start_time, end_time")
      .eq("clinic_id", clinicId)
      .eq("doctor_id", input.doctorId)
      .lte("start_date", input.date)
      .gte("end_date", input.date);

  if (unavailableTimesError) {
    console.error(
      "Failed to verify doctor unavailable times:",
      unavailableTimesError.message,
    );
    fail("Unable to validate the doctor's availability.");
  }

  const overlapsUnavailableTime = (unavailableTimes ?? []).some(
    (range) => {
      const unavailableStart = timeToMinutes(range.start_time);
      const unavailableEnd = timeToMinutes(range.end_time);

      return (
        start < unavailableEnd &&
        unavailableStart < start + duration
      );
    },
  );

  if (overlapsUnavailableTime) {
    fail("The selected time falls within the doctor's unavailable hours.");
  }

  if (
    input.date === getManilaDate() &&
    start <= getManilaMinutes()
  ) {
    fail("Please select a future appointment time.");
  }

  let conflictsQuery = supabase
    .from("booking_services")
    .select(`
      appointment_time,
      service_duration,
      bookings!inner (
        id,
        clinic_id,
        appointment_date,
        status
      )
    `)
    .eq("doctor_id", input.doctorId)
    .eq("bookings.clinic_id", clinicId)
    .eq("bookings.appointment_date", input.date)
    .not("bookings.status", "in", '("Rejected","Cancelled")');

  if (bookingId) {
    conflictsQuery = conflictsQuery.neq("booking_id", bookingId);
  }

  const { data: conflicts, error: conflictError } =
    await conflictsQuery;

  if (conflictError) {
    console.error(
      "Failed to check appointment conflicts:",
      conflictError.message,
    );
    fail("Unable to check appointment availability.");
  }

  const overlaps = (conflicts ?? []).some((booking) => {
    const existingStart = timeToMinutes(booking.appointment_time);
    const existingEnd =
      existingStart + Number(booking.service_duration || 0);

    return (
      start < existingEnd &&
      existingStart < start + duration
    );
  });

  if (overlaps) {
    fail("This appointment time is no longer available.");
  }

  return {
    start,
    end: start + duration,
  };
}

// -----------------------------------------------------------------------------
// Prepare and validate all services in a booking
// -----------------------------------------------------------------------------

async function prepareBooking(
  input: BookingFormInput,
  bookingId: string | null,
): Promise<PreparedBooking> {
  if (!input || !isUuid(input.branchId)) {
    fail("Please select a valid branch.");
  }

  if (!Array.isArray(input.services) || input.services.length === 0) {
    fail("Please add at least one service.");
  }

  if (input.services.length > 20) {
    fail("A booking cannot contain more than 20 services.");
  }

  parseBookingDate(input.date);

  const patient = validatePatientDetails(input.patient);
  if (
    input.clinicEditReason !== undefined &&
    typeof input.clinicEditReason !== "string"
  ) {
    fail("Please provide a valid clinic edit reason.");
  }

  const clinicEditReason = input.clinicEditReason?.trim() ?? "";

  if (clinicEditReason.length > 1000) {
    fail("Clinic edit reason cannot exceed 1,000 characters.");
  }

  const { clinicId, supabase } = bookingId
    ? await getEditBookingContext(bookingId, "booking.update")
    : await getClinicContext("booking.create");

  const serviceIds = input.services.map((item) => item.serviceId);

  if (
    input.services.some(
      (item) =>
        !isUuid(item.serviceId) ||
        !isUuid(item.doctorId) ||
        typeof item.time !== "string",
    )
  ) {
    fail("Please select valid details for every service.");
  }

  // This implementation allows each service only once per booking.
  if (new Set(serviceIds).size !== serviceIds.length) {
    fail("Please remove duplicate services from your booking.");
  }

  const preparedServices: PreparedBookingService[] = [];

  for (const selection of input.services) {
    const appointmentTime = toSqlTime(selection.time);

    const serviceDetails = await getBookingServiceDetails(
      clinicId,
      supabase,
      {
        branchId: input.branchId,
        serviceId: selection.serviceId,
        doctorId: selection.doctorId,
      },
    );

    const availability = await validateBookingAvailability(
      clinicId,
      supabase,
      {
        branchId: input.branchId,
        date: input.date,
        doctorId: selection.doctorId,
      },
      serviceDetails.doctorBranchId,
      serviceDetails.duration,
      appointmentTime,
      bookingId,
    );

    preparedServices.push({
      serviceId: selection.serviceId,
      doctorId: selection.doctorId,
      appointmentTime,
      serviceName: serviceDetails.serviceName,
      duration: serviceDetails.duration,
      price: serviceDetails.price,
      doctorBranchId: serviceDetails.doctorBranchId,
      start: availability.start,
      end: availability.end,
    });
  }

  // Check for overlaps between services inside this same booking.
  for (let i = 0; i < preparedServices.length; i++) {
    for (let j = i + 1; j < preparedServices.length; j++) {
      const first = preparedServices[i];
      const second = preparedServices[j];

      if (
        first.doctorId === second.doctorId &&
        first.start < second.end &&
        second.start < first.end
      ) {
        fail(
          "Two services assigned to the same doctor have overlapping appointment times.",
        );
      }
    }
  }

  return {
    clinicId,
    supabase,
    patient,
    clinicEditReason,
    services: preparedServices,
  };
}

// -----------------------------------------------------------------------------
// Database record helpers
// -----------------------------------------------------------------------------

function getBookingRecord(
  input: BookingFormInput,
  prepared: PreparedBooking,
) {
  return {
    branch_id: input.branchId,
    patient_full_name: prepared.patient.fullName,
    patient_email: prepared.patient.email,
    patient_phone: prepared.patient.phone,
    patient_notes: prepared.patient.notes,
    clinic_edit_reason: prepared.clinicEditReason || null,
    appointment_date: input.date,
  };
}

function getBookingServiceRecords(
  bookingId: string,
  services: PreparedBookingService[],
) {
  return services.map((service) => ({
    booking_id: bookingId,
    service_id: service.serviceId,
    doctor_id: service.doctorId,
    appointment_time: service.appointmentTime,
    service_name: service.serviceName,
    service_price: service.price,
    service_duration: service.duration,
  }));
}

// -----------------------------------------------------------------------------
// Update existing pending booking
// -----------------------------------------------------------------------------

/**
 * Updates the parent booking and replaces all its child booking_services.
 * Only pending bookings can be edited.
 */
export async function updatePendingBooking(
  input: UpdatePendingBookingInput,
) {
  return runAction(async () => {
    if (!input || !isUuid(input.bookingId)) {
      fail("Please select a valid booking.");
    }

    if (
      typeof input.clinicEditReason !== "string" ||
      !input.clinicEditReason.trim()
    ) {
      fail("Please provide a reason for editing this booking.");
    }

    const prepared = await prepareBooking(input, input.bookingId);

    const { data: booking, error: updateError } =
      await prepared.supabase
        .from("bookings")
        .update({
          ...getBookingRecord(input, prepared),
          is_updated: true,
        })
        .eq("id", input.bookingId)
        .eq("clinic_id", prepared.clinicId)
        .eq("status", "Pending")
        .select("id")
        .maybeSingle();

    if (updateError) {
      console.error("Failed to update booking:", updateError.message);
      fail("Unable to save booking changes.");
    }

    if (!booking) {
      fail("This booking is no longer pending or is unavailable.");
    }

    // Remove the previous service selections.
    const { error: deleteError } = await prepared.supabase
      .from("booking_services")
      .delete()
      .eq("booking_id", input.bookingId);

    if (deleteError) {
      console.error(
        "Failed to replace booking services:",
        deleteError.message,
      );
      fail("Unable to update the services for this booking.");
    }

    // Insert the newly selected services.
    const serviceRecords = getBookingServiceRecords(
      input.bookingId,
      prepared.services,
    );

    const { error: insertError } = await prepared.supabase
      .from("booking_services")
      .insert(serviceRecords);

    if (insertError) {
      console.error(
        "Failed to insert updated booking services:",
        insertError.message,
      );
      fail("Unable to save the updated booking services.");
    }

    return { success: true };
  });
}

// -----------------------------------------------------------------------------
// Create new pending booking
// -----------------------------------------------------------------------------

/**
 * Creates one parent booking and its child booking_services.
 */
export async function createBooking(input: CreateBookingInput) {
  return runAction(async () => {
    const prepared = await prepareBooking(input, null);

    const { data: booking, error: bookingError } =
      await prepared.supabase
        .from("bookings")
        .insert({
          clinic_id: prepared.clinicId,
          ...getBookingRecord(input, prepared),
          status: "Pending",
          is_updated: false,
        })
        .select("id")
        .single();

    if (bookingError || !booking) {
      console.error(
        "Failed to create booking:",
        bookingError?.message,
      );
      fail("Unable to create booking.");
    }

    const serviceRecords = getBookingServiceRecords(
      booking.id,
      prepared.services,
    );

    const { error: serviceError } = await prepared.supabase
      .from("booking_services")
      .insert(serviceRecords);

    if (serviceError) {
      console.error(
        "Failed to create booking services:",
        serviceError.message,
      );

      // Avoid leaving an empty parent booking if child insertion fails.
      await prepared.supabase
        .from("bookings")
        .delete()
        .eq("id", booking.id)
        .eq("clinic_id", prepared.clinicId);

      fail("Unable to save the booking services.");
    }

    return {
      success: true,
      bookingId: booking.id,
    };
  });
}
