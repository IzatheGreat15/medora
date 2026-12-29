
"use server";


import { ActionError, type ActionResult } from "@/lib/actions/result";
import { runAction } from "@/lib/actions/run-action";
import "server-only";
import { headers } from "next/headers";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getEmailTemplate } from "@/lib/email/render-email-template";
import {
  isUuid,
  validateEmail,
  validatePatientDetails,
  type PatientField,
} from "@/lib/booking/validation";
import { consumeRateLimit } from "@/lib/booking/rate-limit";

export type BookingBranchOption = {
  id: string;
  name: string;
  address: string;
  hours: string;
  amenities: string[];
};

export type BookingServiceOption = {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: number;
  category: string;
};

export type DoctorBranchServiceOption = {
  branchId: string;
  serviceId: string;
  price: number | null;
  durationMinutes: number | null;
};

export type DoctorUnavailableTimeOption = {
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
};

export type DoctorWorkingHourOption = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

export type BookingDoctorOption = {
  id: string;
  name: string;
  title: string;
  branchIds: string[];
  serviceIds: string[];
  branchServices: DoctorBranchServiceOption[];
  workingHoursByBranch: Record<string, DoctorWorkingHourOption[]>;
  unavailableTimes: DoctorUnavailableTimeOption[];
  availability: string;
  initials: string;
};

export type BookingOptions = {
  clinicId: string;
  clinicName: string;
  clinicLogoUrl: string;
  branches: BookingBranchOption[];
  services: BookingServiceOption[];
  doctors: BookingDoctorOption[];
};

export type CreateBookingInput = {
  clinicId: string;
  branchId: string;
  date: string;
  services: {
    serviceId: string;
    doctorId: string;
    time: string;
  }[];
  patient: {
    fullName: string;
    email: string;
    phone: string;
    notes: string;
  };
};

export type AvailableBookingSlotsInput = {
  clinicId: string;
  branchId: string;
  serviceId: string;
  doctorId: string;
  date: string;
};

function fail(message: string): never {
  throw new ActionError(message);
}

export type ExistingPublicBookingResult = { exists: boolean };

const PATIENT_FIELD_ORDER: PatientField[] = ["fullName", "email", "phone", "notes"];

// Only a still-Pending request may be replaced by an unauthenticated resubmission.
const REPLACEABLE_BOOKING_STATUS = "Pending";

const EXISTING_LOOKUP_RATE_LIMIT = { limit: 10, windowMs: 10 * 60 * 1000 };

type ClinicStatusRow = {
  status: unknown;
  trial_ends_at?: unknown;
};

function clinicAcceptsBookings(
  clinic: ClinicStatusRow | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!clinic) return false;

  const status = String(clinic.status).toLowerCase();

  if (status === "active") return true;
  if (status !== "trial") return false;

  // A trial without an end date is treated as open; an elapsed end date closes it.
  if (clinic.trial_ends_at == null || clinic.trial_ends_at === "") return true;

  const endsAt = new Date(String(clinic.trial_ends_at)).getTime();

  return Number.isFinite(endsAt) && endsAt > now.getTime();
}

async function getRequesterKey(): Promise<string> {
  try {
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();

    return forwarded || requestHeaders.get("x-real-ip")?.trim() || "unknown";
  } catch {
    return "unknown";
  }
}

function getManilaDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
  };
}

function manilaDateString() {
  const { year, month, day } = getManilaDateParts();

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function manilaMinutesNow() {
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

function parseDate(date: string) {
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

  if (date < manilaDateString()) {
    fail("Please select today or a future date.");
  }

  return {
    weekday: parsed.getUTCDay(),
    year,
    month,
    day,
  };
}

function timeToMinutes(value: string) {
  const match = value.slice(0, 5).match(/^(\d{2}):(\d{2})$/);

  if (!match) return 0;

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

function formatHours(openingHours: unknown): string {
  if (
    !openingHours ||
    typeof openingHours !== "object" ||
    Array.isArray(openingHours)
  ) {
    return "Please contact the clinic for opening hours.";
  }

  const hours = openingHours as Record<
    string,
    { open?: boolean; start?: string; end?: string }
  >;

  const dayNames = [
    { key: "Monday", label: "Mon" },
    { key: "Tuesday", label: "Tue" },
    { key: "Wednesday", label: "Wed" },
    { key: "Thursday", label: "Thu" },
    { key: "Friday", label: "Fri" },
    { key: "Saturday", label: "Sat" },
    { key: "Sunday", label: "Sun" },
  ];

  const to12Hour = (time: string) => {
    const match = time.match(/^(\d{1,2}):(\d{2})/);

    if (!match) return time;

    const hour = Number(match[1]);

    return `${String(hour % 12 || 12).padStart(2, "0")}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
  };

  const groups = new Map<
    string,
    { days: string[]; start: string; end: string }
  >();

  for (const day of dayNames) {
    const schedule = hours[day.key];

    if (!schedule?.open || !schedule.start || !schedule.end) {
      continue;
    }

    const key = `${schedule.start}|${schedule.end}`;
    const existing = groups.get(key);

    if (existing) {
      existing.days.push(day.label);
    } else {
      groups.set(key, {
        days: [day.label],
        start: schedule.start,
        end: schedule.end,
      });
    }
  }

  if (!groups.size) return "Contact clinic for hours";

  return Array.from(groups.values())
    .map(
      (group) =>
        `${group.days.join(", ")} · ${to12Hour(group.start)} – ${to12Hour(group.end)}`,
    )
    .join("\n");
}

export async function getPublicBookingOptions(
  clinicId: string,
): Promise<ActionResult<BookingOptions>> {
  return runAction(() => loadPublicBookingOptions(clinicId));
}

// Throwing loader shared by the public booking page action and by the slot and
// booking validators below, which need the plain options rather than a result.
async function loadPublicBookingOptions(
  clinicId: string,
): Promise<BookingOptions> {
  if (!isUuid(clinicId)) {
    fail("Please open the booking link provided by your clinic.");
  }

  const supabase = createSupabaseAdmin({ actorKind: "public" });

  const { data: clinic, error: clinicError } = await supabase
    .from("clinics")
    .select("id, name, status, trial_ends_at, logo_url")
    .eq("id", clinicId)
    .maybeSingle();

  if (clinicError) {
    console.error(
      "Failed to load booking clinic:",
      clinicError.message,
    );

    fail("Unable to load this clinic.");
  }

  if (!clinic || !clinicAcceptsBookings(clinic)) {
    fail("This clinic is currently unavailable for online bookings.");
  }

  const [
    branchResult,
    serviceResult,
    doctorResult,
    assignmentResult,
    unavailableTimeResult,
  ] = await Promise.all([
    supabase
      .from("branches")
      .select("id, name, address, opening_hours")
      .eq("clinic_id", clinicId)
      .eq("status", "Active")
      .order("name"),

    supabase
      .from("services")
      .select("id, name, duration, rate, status")
      .eq("clinic_id", clinicId)
      .eq("status", "Active")
      .order("name"),

    supabase
      .from("doctors")
      .select("id, name, specialty, status")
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
      .gte("end_date", manilaDateString()),
  ]);

  if (
    branchResult.error ||
    serviceResult.error ||
    doctorResult.error ||
    assignmentResult.error ||
    unavailableTimeResult.error
  ) {
    console.error(
      "Failed to load booking options",
      branchResult.error?.message,
      serviceResult.error?.message,
      doctorResult.error?.message,
      assignmentResult.error?.message,
      unavailableTimeResult.error?.message,
    );

    fail("Unable to load the clinic's booking options.");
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
      { data: services, error: servicesError },
      { data: hours, error: hoursError },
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

    if (servicesError || hoursError) {
      console.error("Failed to load doctor schedules:", {
        services: servicesError?.message,
        workingHours: hoursError?.message,
      });

      fail("Unable to load doctor schedules.");
    }

    serviceAssignments = services ?? [];
    workingHours = hours ?? [];
  }

  const branches: BookingBranchOption[] = (
    branchResult.data ?? []
  ).map((branch) => ({
    id: branch.id,
    name: branch.name,
    address: branch.address ?? "",
    hours: formatHours(branch.opening_hours),
    amenities: [],
  }));

  const services: BookingServiceOption[] = (
    serviceResult.data ?? []
  ).map((service) => ({
    id: service.id,
    name: service.name,
    description: "",
    durationMinutes: Number(service.duration),
    price: Number(service.rate),
    category: "Clinic service",
  }));

  const doctors: BookingDoctorOption[] = (
    doctorResult.data ?? []
  ).map((doctor) => {
    const doctorAssignments = assignments.filter(
      (assignment) => assignment.doctor_id === doctor.id,
    );

    const branchServices: DoctorBranchServiceOption[] =
      serviceAssignments.flatMap((serviceAssignment) => {
        const assignment = doctorAssignments.find(
          (item) =>
            item.id === serviceAssignment.doctor_branch_id,
        );

        return assignment
          ? [
              {
                branchId: assignment.branch_id,
                serviceId: serviceAssignment.service_id,
                price:
                  serviceAssignment.price_override == null
                    ? null
                    : Number(serviceAssignment.price_override),
                durationMinutes:
                  serviceAssignment.duration_override == null
                    ? null
                    : Number(serviceAssignment.duration_override),
              },
            ]
          : [];
      });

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
      title: doctor.specialty ?? "Doctor",
      branchIds: [
        ...new Set(
          doctorAssignments.map((assignment) => assignment.branch_id),
        ),
      ],
      serviceIds: [
        ...new Set(
          branchServices.map((assignment) => assignment.serviceId),
        ),
      ],
      branchServices,
      workingHoursByBranch,
      unavailableTimes: (unavailableTimeResult.data ?? [])
        .filter((row) => row.doctor_id === doctor.id)
        .map((row) => ({
          startDate: row.start_date,
          endDate: row.end_date,
          startTime: String(row.start_time).slice(0, 5),
          endTime: String(row.end_time).slice(0, 5),
        })),
      availability: "Availability depends on the selected schedule.",
      initials: String(doctor.name)
        .split(/\s+/)
        .filter(Boolean)
        .map((part: string) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    };
  });

  return {
    clinicId: clinic.id,
    clinicName: clinic.name,
    clinicLogoUrl: clinic.logo_url,
    branches,
    services,
    doctors,
  };
}

async function getAssignmentAndService(
  input: AvailableBookingSlotsInput,
) {
  if (
    ![
      input.clinicId,
      input.branchId,
      input.serviceId,
      input.doctorId,
    ].every(isUuid)
  ) {
    fail("Please select a valid branch, service, and doctor.");
  }

  const options = await loadPublicBookingOptions(input.clinicId);

  const service = options.services.find(
    (item) => item.id === input.serviceId,
  );

  const doctor = options.doctors.find(
    (item) => item.id === input.doctorId,
  );

  const branch = options.branches.find(
    (item) => item.id === input.branchId,
  );

  if (!service || !doctor || !branch) {
    fail("One of your selections is no longer available.");
  }

  const assignmentOption = doctor.branchServices.find(
    (item) =>
      item.branchId === input.branchId &&
      item.serviceId === input.serviceId,
  );

  if (!assignmentOption) {
    fail("This doctor does not offer the selected service at this branch.");
  }

  const supabase = createSupabaseAdmin({ actorKind: "public" });

  const { data: assignment, error } = await supabase
    .from("doctor_branches")
    .select("id")
    .eq("clinic_id", input.clinicId)
    .eq("doctor_id", input.doctorId)
    .eq("branch_id", input.branchId)
    .maybeSingle();

  if (error || !assignment) {
    fail("This doctor is not assigned to the selected branch.");
  }

  return {
    supabase,
    assignmentId: assignment.id,
    service,
    duration:
      assignmentOption.durationMinutes ?? service.durationMinutes,
    price: assignmentOption.price ?? service.price,
    unavailableTimes: doctor.unavailableTimes.filter(
      (range) => input.date >= range.startDate && input.date <= range.endDate,
    ),
  };
}

export async function getAvailableBookingSlots(
  input: AvailableBookingSlotsInput,
): Promise<ActionResult<string[]>> {
  return runAction(async () => {
    if (
      !input ||
      !isUuid(input.clinicId) ||
      !isUuid(input.branchId) ||
      !isUuid(input.serviceId) ||
      !isUuid(input.doctorId)
    ) {
      console.log("Invalid input for available booking slots:", input);
      fail("Please select a valid branch, service, and doctor.");
    }

    const { weekday } = parseDate(input.date);

    const { supabase, assignmentId, duration, unavailableTimes } =
      await getAssignmentAndService(input);

    const { data: workingHours, error: hoursError } = await supabase
      .from("doctor_working_hours")
      .select("start_time, end_time")
      .eq("doctor_branch_id", assignmentId)
      .eq("day_of_week", weekday);

    if (hoursError) {
      console.error("Failed to load doctor schedule:", hoursError.message);
      fail("Unable to load the doctor's schedule.");
    }

    if (!workingHours?.length) return [];

    // Load this doctor's existing service appointments for the selected date.
    // Do not filter by branch: doctors cannot have overlapping appointments
    // across different branches.
    const { data: bookings, error: bookingsError } = await supabase
      .from("booking_services")
      .select(`
      appointment_time,
      service_duration,
      bookings!inner (
        clinic_id,
        appointment_date,
        status
      )
    `)
      .eq("doctor_id", input.doctorId)
      .eq("bookings.clinic_id", input.clinicId)
      .eq("bookings.appointment_date", input.date)
      .not("bookings.status", "in", '("Rejected","Cancelled")');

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

    const today = input.date === manilaDateString();
    const nowMinutes = today ? manilaMinutesNow() : -1;
    const slots = new Set<string>();

    for (const range of workingHours) {
      const start = timeToMinutes(range.start_time);
      const end = timeToMinutes(range.end_time);

      // Generate slots every 15 minutes.
      // The entire service duration must fit within working hours.
      for (
        let slotStart = start;
        slotStart + duration <= end;
        slotStart += 15
      ) {
        if (today && slotStart <= nowMinutes) continue;

        const slotEnd = slotStart + duration;

        const overlaps = busy.some(
          (booking) =>
            slotStart < booking.end && booking.start < slotEnd,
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

        return (
          ((Number(match[1]) % 12) +
            (match[3] === "PM" ? 12 : 0)) *
            60 +
          Number(match[2])
        );
      };

      return toMinutes(a) - toMinutes(b);
    });
  });
}

export async function checkExistingPublicBooking(input: {
  clinicId: string;
  email: string;
  date: string;
}): Promise<ActionResult<ExistingPublicBookingResult>> {
  return runAction(async () => {
    if (!input || typeof input !== "object") {
      fail("Invalid booking details.");
    }

    if (!isUuid(input.clinicId)) {
      fail("Please open the booking link provided by your clinic.");
    }

    const emailError = validateEmail(input.email);

    if (emailError) {
      fail(emailError);
    }

    parseDate(input.date);

    const requester = await getRequesterKey();
    const rateLimit = consumeRateLimit(
      `existing-booking:${input.clinicId}:${requester}`,
      EXISTING_LOOKUP_RATE_LIMIT,
    );

    if (!rateLimit.allowed) {
      fail("Too many booking checks. Please wait a few minutes and try again.");
    }

    const supabase = createSupabaseAdmin({ actorKind: "public" });

    const { data: clinic, error: clinicError } = await supabase
      .from("clinics")
      .select("id, status, trial_ends_at")
      .eq("id", input.clinicId)
      .maybeSingle();

    if (clinicError) {
      console.error("Failed to load booking clinic:", clinicError.message);
      fail("Unable to check your existing appointments.");
    }

    if (!clinic || !clinicAcceptsBookings(clinic)) {
      fail("This clinic is currently unavailable for online bookings.");
    }

    const { data, error } = await supabase
      .from("bookings")
      .select("id")
      .eq("clinic_id", input.clinicId)
      .eq("patient_email", input.email.trim().toLowerCase())
      .eq("appointment_date", input.date)
      .not("status", "in", '("Cancelled","Rejected")')
      .limit(1);

    if (error) {
      console.error("Failed to check existing booking:", error.message);
      fail("Unable to check your existing appointments.");
    }

    // Minimal, non-PII existence state only: no booking id, status, or patient data.
    return { exists: (data ?? []).length > 0 };
  });
}

export async function createPublicBooking(
  input: CreateBookingInput,
) {
  return runAction(async () => {
    if (!input || typeof input !== "object") {
      fail("Invalid booking details.");
    }

    if (
      !input.clinicId ||
      !input.branchId ||
      !input.date ||
      !Array.isArray(input.services) ||
      input.services.length === 0
    ) {
      fail("Please complete all required booking details.");
    }

    if (!isUuid(input.clinicId)) {
      fail("Please open the booking link provided by your clinic.");
    }

    // Validate patient details with the same rules the wizard uses.
    const patientResult = validatePatientDetails(input.patient);

    if (!patientResult.ok) {
      const firstField = PATIENT_FIELD_ORDER.find(
        (field) => patientResult.errors[field],
      );

      fail(
        (firstField && patientResult.errors[firstField]) ||
          "Please check your patient details.",
      );
    }

    const { fullName, email, phone, notes } = patientResult.value;

    const { weekday } = parseDate(input.date);

    if (input.date < manilaDateString()) {
      fail("Please select a valid future appointment date.");
    }

    // Prevent duplicate service selections.
    const serviceIds = input.services.map(
      (item) => item.serviceId,
    );

    if (new Set(serviceIds).size !== serviceIds.length) {
      fail("A service can only be selected once per booking.");
    }

    // Resolve each service using its assigned doctor's
    // branch-specific price and duration.
    const scheduledServices = [];

    let supabase:
      | Awaited<ReturnType<typeof getAssignmentAndService>>["supabase"]
      | null = null;

    for (const selection of input.services) {
      if (
        !selection.serviceId ||
        !selection.doctorId ||
        !selection.time
      ) {
        fail("Please select a doctor and time for every service.");
      }

      const appointmentTime = toSqlTime(selection.time);
      const slotStart = timeToMinutes(appointmentTime);

      const assignment = await getAssignmentAndService({
        clinicId: input.clinicId,
        branchId: input.branchId,
        serviceId: selection.serviceId,
        doctorId: selection.doctorId,
        date: input.date,
      });

      supabase = assignment.supabase;

      const {
        assignmentId,
        service,
        duration,
        price,
        unavailableTimes,
      } = assignment;

      if (!duration || duration <= 0) {
        fail(`Invalid duration for ${service.name}.`);
      }

      const slotEnd = slotStart + duration;
      const overlapsUnavailableTime = unavailableTimes.some(
        (range) =>
          slotStart < timeToMinutes(range.endTime) &&
          timeToMinutes(range.startTime) < slotEnd,
      );

      if (overlapsUnavailableTime) {
        fail(
          `The selected time for ${service.name} is within the doctor's unavailable hours.`,
        );
      }

      // Verify the doctor's working hours.
      const { data: workingHours, error: hoursError } =
        await supabase
          .from("doctor_working_hours")
          .select("start_time, end_time")
          .eq("doctor_branch_id", assignmentId)
          .eq("day_of_week", weekday);

      if (hoursError) {
        console.error(
          "Failed to verify doctor schedule:",
          hoursError.message,
        );

        fail("Unable to verify the doctor's schedule.");
      }

      const withinWorkingHours = (workingHours ?? []).some(
        (range) =>
          slotStart >= timeToMinutes(range.start_time) &&
          slotEnd <= timeToMinutes(range.end_time),
      );

      if (!withinWorkingHours) {
        fail(
          `The selected time for ${service.name} is outside the doctor's working hours.`,
        );
      }

      // Prevent booking past appointment times.
      if (
        input.date === manilaDateString() &&
        slotStart <= manilaMinutesNow()
      ) {
        fail(
          `The selected time for ${service.name} has already passed.`,
        );
      }

      scheduledServices.push({
        serviceId: selection.serviceId,
        doctorId: selection.doctorId,
        appointmentTime,
        serviceName: service.name,
        servicePrice: price,
        serviceDuration: duration,
        slotStart,
        slotEnd,
      });
    }

    if (!supabase) {
      fail("Unable to process your booking.");
    }

    // Check whether this patient already has an active booking
    // for the same clinic, email, and appointment date.
    const { data: existingBooking, error: existingBookingError } =
      await supabase
        .from("bookings")
        .select("id, status")
        .eq("clinic_id", input.clinicId)
        .eq("patient_email", email)
        .eq("appointment_date", input.date)
        .not("status", "in", '("Rejected","Cancelled")')
        .limit(1)
        .maybeSingle();

    if (existingBookingError) {
      console.error(
        "Failed to check existing booking:",
        existingBookingError.message,
      );

      fail("Unable to check your existing appointments.");
    }

    // An unauthenticated resubmission may only replace a request that is still
    // Pending. Approved or Completed bookings require the clinic to make changes.
    if (existingBooking && existingBooking.status !== REPLACEABLE_BOOKING_STATUS) {
      fail(
        "You already have a confirmed appointment with this clinic on this date. Please contact the clinic to change it.",
      );
    }

    // Check for overlapping services within this booking.
    for (let i = 0; i < scheduledServices.length; i++) {
      for (let j = i + 1; j < scheduledServices.length; j++) {
        const first = scheduledServices[i];
        const second = scheduledServices[j];

        if (
          first.doctorId === second.doctorId &&
          first.slotStart < second.slotEnd &&
          second.slotStart < first.slotEnd
        ) {
          fail(
            "Two services assigned to the same doctor cannot have overlapping appointment times.",
          );
        }
      }
    }

    // Check existing appointments for every selected doctor.
    // Exclude the booking being replaced so its old services
    // do not conflict with the new selections.
    const doctorIds = [
      ...new Set(
        scheduledServices.map((item) => item.doctorId),
      ),
    ];

    let bookingsQuery = supabase
      .from("booking_services")
      .select(`
      booking_id,
      doctor_id,
      appointment_time,
      service_duration,
      bookings!inner (
        clinic_id,
        appointment_date,
        status
      )
    `)
      .in("doctor_id", doctorIds)
      .eq("bookings.clinic_id", input.clinicId)
      .eq("bookings.appointment_date", input.date)
      .not("bookings.status", "in", '("Rejected","Cancelled")');

    if (existingBooking) {
      bookingsQuery = bookingsQuery.neq(
        "booking_id",
        existingBooking.id,
      );
    }

    const { data: existingBookings, error: bookingsError } =
      await bookingsQuery;

    if (bookingsError) {
      console.error(
        "Failed to check existing bookings:",
        bookingsError.message,
      );

      fail("Unable to verify appointment availability.");
    }

    for (const scheduled of scheduledServices) {
      const overlaps = (existingBookings ?? []).some(
        (existing) => {
          if (existing.doctor_id !== scheduled.doctorId) {
            return false;
          }

          const existingStart = timeToMinutes(
            existing.appointment_time,
          );

          const existingEnd =
            existingStart + Number(existing.service_duration || 0);

          return (
            scheduled.slotStart < existingEnd &&
            existingStart < scheduled.slotEnd
          );
        },
      );

      if (overlaps) {
        fail(
          `The selected time for ${scheduled.serviceName} is no longer available. Please choose another time.`,
        );
      }
    }

    // Create or update the parent booking.
    let bookingId: string;

    if (existingBooking) {
      // Reuse the existing booking ID.
      bookingId = existingBooking.id;

      // Tenant-scoped and status-guarded: the service-role client bypasses RLS.
      const { data: updatedRows, error: updateError } = await supabase
        .from("bookings")
        .update({
          branch_id: input.branchId,
          patient_full_name: fullName,
          patient_email: email,
          patient_phone: phone,
          patient_notes: notes || null,
          status: "Pending",
          is_updated: true,
        })
        .eq("id", bookingId)
        .eq("clinic_id", input.clinicId)
        .eq("status", REPLACEABLE_BOOKING_STATUS)
        .select("id");

      if (updateError) {
        console.error(
          "Failed to update existing booking:",
          updateError.message,
        );

        fail("Unable to update your existing appointment.");
      }

      if (!updatedRows || updatedRows.length === 0) {
        fail(
          "Your existing appointment can no longer be replaced. Please contact the clinic.",
        );
      }

      // Delete the previous services.
      const { error: deleteError } = await supabase
        .from("booking_services")
        .delete()
        .eq("booking_id", bookingId);

      if (deleteError) {
        console.error(
          "Failed to delete previous booking services:",
          deleteError.message,
        );

        fail("Unable to replace your previous appointment.");
      }
    } else {
      // No existing booking. Create a new parent booking.
      const { data: booking, error: bookingError } =
        await supabase
          .from("bookings")
          .insert({
            clinic_id: input.clinicId,
            branch_id: input.branchId,
            patient_full_name: fullName,
            patient_email: email,
            patient_phone: phone,
            patient_notes: notes || null,
            appointment_date: input.date,
            status: "Pending",
          })
          .select("id")
          .single();

      if (bookingError || !booking) {
        console.error(
          "Failed to create booking:",
          bookingError?.message,
        );

        fail("Unable to submit your booking. Please try again.");
      }

      bookingId = booking.id;
    }

    // Create the new child records.
    const bookingServiceRecords = scheduledServices.map(
      (item) => ({
        booking_id: bookingId,
        service_id: item.serviceId,
        doctor_id: item.doctorId,
        appointment_time: item.appointmentTime,
        service_name: item.serviceName,
        service_price: item.servicePrice,
        service_duration: item.serviceDuration,
      }),
    );

    const { error: servicesError } = await supabase
      .from("booking_services")
      .insert(bookingServiceRecords);

    if (servicesError) {
      console.error(
        "Failed to create booking services:",
        servicesError.message,
      );

      // Clean up only newly created parent bookings.
      // Existing bookings should not be deleted.
      if (!existingBooking) {
        const { error: cleanupError } = await supabase
          .from("bookings")
          .delete()
          .eq("id", bookingId)
          .eq("clinic_id", input.clinicId);

        if (cleanupError) {
          console.error(
            "Failed to clean up incomplete booking:",
            cleanupError.message,
          );
        }
      }

      fail("Unable to save all selected services. Please try again.");
    }

    try {
      const emailTemplate = await getEmailTemplate(
        "booking_received",
        input.clinicId,
      );

      if (emailTemplate) {
        await sendEmail({
          templateId: emailTemplate.id,
          clinicId: input.clinicId,
          to: email,
          recipientName: fullName,
          resolverIds: {
            id_booking: bookingId,
          },
        });
      }
    } catch (emailError) {
      console.error("Failed to send booking received email:", emailError);
    }

    return {
      success: true,
      bookingId,
      replacedExistingBooking: !!existingBooking,
    };
  });
}

