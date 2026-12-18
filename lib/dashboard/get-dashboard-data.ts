import "server-only";

import { createSupabaseAdmin } from "@/lib/supabase/admin";

const TIME_ZONE = "Asia/Manila";

export type DashboardAppointmentStatus =
  | "Pending"
  | "Approved"
  | "Rejected"
  | "Cancelled"
  | "Completed";

export type DashboardData = {
  today: string;
  stats: {
    appointmentsForMonth: number;
    awaitingApproval: number;
    doctors: number;
    completedThisMonth: number;
  };
  branches: string[];
  todayAppointments: {
    id: string;
    bookingId: string;
    patient: string;
    service: string;
    doctor: string;
    branch: string;
    time: string;
    status: DashboardAppointmentStatus;
  }[];
  doctorsOnDuty: {
    id: string;
    name: string;
    specialty: string;
    branch: string;
    start: string;
    end: string;
    status: "On duty" | "Off duty";
  }[];
  analyticsBookings: {
    date: string;
    status: DashboardAppointmentStatus;
    service: string;
    branch: string;
  }[];
};

type BookingServiceRecord = {
  id: string;
  service_name: string | null;
  doctor_id: string | null;
  appointment_time: string;
};

function getManilaDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getManilaTime(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function getManilaDayOfWeek(dateString: string) {
  const date = new Date(`${dateString}T12:00:00+08:00`);
  return date.getDay();
}

function getMonthStart(dateString: string) {
  return `${dateString.slice(0, 7)}-01`;
}

function getMonthEnd(dateString: string) {
  const [year, month] = dateString.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${dateString.slice(0, 7)}-${String(lastDay).padStart(2, "0")}`;
}

function normalizeTime(time: string) {
  return time.slice(0, 5);
}

function isWithinWorkingHours(
  currentTime: string,
  startTime: string,
  endTime: string,
) {
  const current = currentTime.slice(0, 5);
  const start = normalizeTime(startTime);
  const end = normalizeTime(endTime);

  return current >= start && current < end;
}

function formatDatabaseError(message: string, operation: string): Error {
  return new Error(`Dashboard ${operation} failed: ${message}`);
}

export type DashboardAccess = {
  canViewBookings?: boolean;
  canViewDoctors?: boolean;
  canViewBranches?: boolean;
};

export async function getDashboardData(
  clinicId: string,
  access: DashboardAccess = {},
): Promise<DashboardData> {
  const {
    canViewBookings = false,
    canViewDoctors = false,
    canViewBranches = false,
  } = access;
  const supabase = createSupabaseAdmin();

  const now = new Date();
  const today = getManilaDate(now);
  const currentTime = getManilaTime(now);
  const monthStart = getMonthStart(today);
  const monthEnd = getMonthEnd(today);

  const analyticsStart = new Date(
    new Date(`${today}T12:00:00+08:00`).getTime() -
      89 * 24 * 60 * 60 * 1000,
  );
  const analyticsStartDate = getManilaDate(analyticsStart);

  const emptyListResult = { data: [], error: null };
  const emptyCountResult = { count: 0, error: null };

  const [
    todayBookingsResult,
    monthAppointmentsResult,
    pendingBookingsResult,
    monthCompletedResult,
    analyticsBookingsResult,
    doctorsResult,
    branchesResult,
    doctorBranchesResult,
  ] = await Promise.all([
    canViewBookings
      ? supabase
          .from("bookings")
          .select(
            `
              id,
              patient_full_name,
              branch_id,
              appointment_date,
              status,
              booking_services (
                id,
                service_name,
                doctor_id,
                appointment_time
              )
            `,
          )
          .eq("clinic_id", clinicId)
          .eq("appointment_date", today)
      : Promise.resolve(emptyListResult),

    canViewBookings
      ? supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .eq("clinic_id", clinicId)
          .gte("appointment_date", monthStart)
          .lte("appointment_date", monthEnd)
      : Promise.resolve(emptyCountResult),

    canViewBookings
      ? supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .eq("clinic_id", clinicId)
          .eq("status", "Pending")
      : Promise.resolve(emptyCountResult),

    canViewBookings
      ? supabase
          .from("bookings")
          .select("id", { count: "exact", head: true })
          .eq("clinic_id", clinicId)
          .eq("status", "Completed")
          .gte("appointment_date", monthStart)
          .lte("appointment_date", today)
      : Promise.resolve(emptyCountResult),

    canViewBookings
      ? supabase
          .from("bookings")
          .select(
            `
              id,
              appointment_date,
              status,
              branch_id,
              booking_services (
                id,
                service_name
              )
            `,
          )
          .eq("clinic_id", clinicId)
          .gte("appointment_date", analyticsStartDate)
          .lte("appointment_date", today)
      : Promise.resolve(emptyListResult),

    canViewDoctors
      ? supabase
          .from("doctors")
          .select("id, name, specialty, status")
          .eq("clinic_id", clinicId)
          .eq("status", "Active")
      : Promise.resolve(emptyListResult),

    canViewBranches
      ? supabase
          .from("branches")
          .select("id, name")
          .eq("clinic_id", clinicId)
      : Promise.resolve(emptyListResult),

    canViewDoctors
      ? supabase
          .from("doctor_branches")
          .select("id, doctor_id, branch_id")
          .eq("clinic_id", clinicId)
      : Promise.resolve(emptyListResult),
  ]);

  if (todayBookingsResult.error) {
    throw formatDatabaseError(
      todayBookingsResult.error.message,
      "today's bookings",
    );
  }

  if (monthAppointmentsResult.error) {
    throw formatDatabaseError(
      monthAppointmentsResult.error.message,
      "monthly appointments",
    );
  }

  if (pendingBookingsResult.error) {
    throw formatDatabaseError(
      pendingBookingsResult.error.message,
      "pending bookings",
    );
  }

  if (monthCompletedResult.error) {
    throw formatDatabaseError(
      monthCompletedResult.error.message,
      "monthly completed bookings",
    );
  }

  if (analyticsBookingsResult.error) {
    throw formatDatabaseError(
      analyticsBookingsResult.error.message,
      "analytics bookings",
    );
  }

  if (doctorsResult.error) {
    throw formatDatabaseError(doctorsResult.error.message, "doctors");
  }

  if (branchesResult.error) {
    throw formatDatabaseError(branchesResult.error.message, "branches");
  }

  if (doctorBranchesResult.error) {
    throw formatDatabaseError(
      doctorBranchesResult.error.message,
      "doctor branch assignments",
    );
  }

  const bookings = (todayBookingsResult.data ?? []) as Array<{
    id: string;
    patient_full_name: string;
    branch_id: string;
    appointment_date: string;
    status: string;
    booking_services: BookingServiceRecord[];
  }>;

  const doctors = doctorsResult.data ?? [];
  const branches = branchesResult.data ?? [];
  const doctorBranches = doctorBranchesResult.data ?? [];
  const analyticsBookings = (analyticsBookingsResult.data ?? []) as Array<{
    id: string;
    appointment_date: string;
    status: string;
    branch_id: string;
    booking_services: Pick<BookingServiceRecord, "id" | "service_name">[];
  }>;

  const branchMap = new Map(
    branches.map((branch) => [branch.id, branch.name]),
  );
  const doctorMap = new Map(
    doctors.map((doctor) => [doctor.id, doctor]),
  );

  const doctorBranchIds = doctorBranches.map((assignment) => assignment.id);

  let workingHours: {
    doctor_branch_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
  }[] = [];

  if (canViewDoctors && doctorBranchIds.length > 0) {
    const workingHoursResult = await supabase
      .from("doctor_working_hours")
      .select("doctor_branch_id, day_of_week, start_time, end_time")
      .in("doctor_branch_id", doctorBranchIds);

    if (workingHoursResult.error) {
      throw formatDatabaseError(
        workingHoursResult.error.message,
        "doctor working hours",
      );
    }

    workingHours = workingHoursResult.data ?? [];
  }

  const currentDay = getManilaDayOfWeek(today);

  const doctorsOnDuty = doctorBranches.flatMap((assignment) => {
    const doctor = doctorMap.get(assignment.doctor_id);
    const branch = branchMap.get(assignment.branch_id);

    if (!doctor || (canViewBranches && !branch)) return [];

    const branchName = branch ?? "Unknown branch";

    const schedules = workingHours.filter(
      (schedule) =>
        schedule.doctor_branch_id === assignment.id &&
        schedule.day_of_week === currentDay,
    );

    return schedules.map((schedule) => ({
      id: `${assignment.id}-${schedule.start_time}`,
      name: doctor.name,
      specialty: doctor.specialty ?? "",
      branch: branchName,
      start: normalizeTime(schedule.start_time),
      end: normalizeTime(schedule.end_time),
      status: isWithinWorkingHours(
        currentTime,
        schedule.start_time,
        schedule.end_time,
      )
        ? ("On duty" as const)
        : ("Off duty" as const),
    }));
  });

  // A parent booking can contain several service appointments.
  // Flatten them so the dashboard can display each service's own doctor and time.
  const todayAppointments = bookings.flatMap((booking) =>
    (booking.booking_services ?? []).map((service) => ({
      id: service.id,
      bookingId: booking.id,
      patient: booking.patient_full_name,
      service: service.service_name ?? "Unspecified service",
      doctor: service.doctor_id
        ? (doctorMap.get(service.doctor_id)?.name ?? "Unassigned")
        : "Unassigned",
      branch: branchMap.get(booking.branch_id) ?? "Unknown branch",
      time: normalizeTime(service.appointment_time),
      status: booking.status as DashboardAppointmentStatus,
    })),
  );

  todayAppointments.sort((a, b) => a.time.localeCompare(b.time));

  const analytics = analyticsBookings.flatMap((booking) =>
    (booking.booking_services ?? []).map((service) => ({
      date: booking.appointment_date,
      status: booking.status as DashboardAppointmentStatus,
      service: service.service_name ?? "Unspecified service",
      branch: branchMap.get(booking.branch_id) ?? "Unknown branch",
    })),
  );

  return {
    today,
    stats: {
      // These counts represent parent bookings, not individual service rows.
      appointmentsForMonth: monthAppointmentsResult.count ?? 0,
      awaitingApproval: pendingBookingsResult.count ?? 0,
      doctors: canViewDoctors ? doctors.length : 0,
      completedThisMonth: monthCompletedResult.count ?? 0,
    },
    branches: canViewBranches ? branches.map((branch) => branch.name) : [],
    todayAppointments: canViewBookings ? todayAppointments : [],
    doctorsOnDuty: canViewDoctors ? doctorsOnDuty : [],
    analyticsBookings: canViewBookings ? analytics : [],
  };
}
