import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Table<Row, Insert, Relationships = []> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Insert>;
  Relationships: Relationships;
};

export type E2eDatabase = {
  public: {
    Tables: {
      clinics: Table<
        {
          id: string;
          name: string;
          contact_email: string;
          status: string;
          subscription_plan_id?: string | null;
        },
        {
          id: string;
          name: string;
          contact_email: string;
          status: string;
          subscription_plan_id?: string | null;
        }
      >;
      subscription_plans: Table<
        {
          id: string;
          name: string;
          description: string | null;
          price: number;
          billing_interval: string;
          features: unknown[];
          max_doctors: number | null;
          max_branches: number | null;
          is_active: boolean;
        },
        {
          id?: string;
          name: string;
          description?: string | null;
          price: number;
          billing_interval: string;
          features: unknown[];
          max_doctors?: number | null;
          max_branches?: number | null;
          is_active?: boolean;
        }
      >;
      clinic_settings: Table<
        {
          clinic_id: string;
          notification_preferences: Record<string, boolean>;
          reminder_days: number;
        },
        {
          clinic_id: string;
          notification_preferences?: Record<string, boolean>;
          reminder_days?: number;
        }
      >;
      email_templates: Table<
        {
          id: string;
          clinic_id: string | null;
          code: string;
          name: string;
          description: string | null;
          subject: string;
          body: string;
          is_active: boolean;
        },
        {
          id?: string;
          clinic_id?: string | null;
          code: string;
          name: string;
          description?: string | null;
          subject: string;
          body: string;
          is_active?: boolean;
        }
      >;
      branches: Table<
        {
          id: string;
          clinic_id: string;
          name: string;
          code: string;
          address: string;
          phone: string;
          status: string;
        },
        {
          id: string;
          clinic_id: string;
          name: string;
          code: string;
          address: string;
          phone: string;
          status?: string;
        }
      >;
      doctors: Table<
        {
          id: string;
          clinic_id: string;
          name: string;
          specialty: string;
          email: string;
          status: string;
        },
        {
          id: string;
          clinic_id: string;
          name: string;
          specialty: string;
          email: string;
          status?: string;
        }
      >;
      services: Table<
        {
          id: string;
          clinic_id: string;
          name: string;
          duration: number;
          rate: number;
          status: string;
        },
        {
          id: string;
          clinic_id: string;
          name: string;
          duration: number;
          rate: number;
          status?: string;
        }
      >;
      doctor_branches: Table<
        {
          id: string;
          clinic_id: string;
          doctor_id: string;
          branch_id: string;
        },
        {
          id: string;
          clinic_id: string;
          doctor_id: string;
          branch_id: string;
        }
      >;
      doctor_branch_services: Table<
        {
          doctor_branch_id: string;
          service_id: string;
          price_override: number | null;
          duration_override: number | null;
        },
        {
          doctor_branch_id: string;
          service_id: string;
          price_override?: number | null;
          duration_override?: number | null;
        }
      >;
      doctor_working_hours: Table<
        {
          id: string;
          doctor_branch_id: string;
          day_of_week: number;
          start_time: string;
          end_time: string;
        },
        {
          id?: string;
          doctor_branch_id: string;
          day_of_week: number;
          start_time: string;
          end_time: string;
        }
      >;
      bookings: Table<
        {
          id: string;
          clinic_id: string;
          branch_id: string;
          patient_full_name: string;
          patient_email: string;
          patient_phone: string;
          patient_notes?: string | null;
          clinic_edit_reason?: string | null;
          appointment_date: string;
          status: string;
          is_updated: boolean;
        },
        {
          id: string;
          clinic_id: string;
          branch_id: string;
          patient_full_name: string;
          patient_email: string;
          patient_phone: string;
          patient_notes?: string | null;
          clinic_edit_reason?: string | null;
          appointment_date: string;
          status: string;
          is_updated: boolean;
        }
      >;
      booking_services: Table<
        {
          id: string;
          booking_id: string;
          service_id: string;
          doctor_id: string;
          appointment_time: string;
          service_name: string;
          service_price: number;
          service_duration: number;
        },
        {
          id?: string;
          booking_id: string;
          service_id: string;
          doctor_id: string;
          appointment_time: string;
          service_name: string;
          service_price: number;
          service_duration: number;
        },
        [
          {
            foreignKeyName: "booking_services_booking_id_fkey";
            columns: ["booking_id"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["id"];
          },
        ]
      >;
      emails: Table<
        {
          id: string;
          clinic_id: string;
          recipient_email: string;
          email_type: string | null;
          subject: string;
          status: string;
        },
        { id?: string; clinic_id: string }
      >;
      staff: Table<
        {
          id: string;
          clinic_id: string | null;
          first_name: string | null;
          last_name: string | null;
          role: string;
          clinic_role: string | null;
        },
        {
          id: string;
          clinic_id?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          role: string;
          clinic_role?: string | null;
        }
      >;
      roles: Table<
        { id: string; clinic_id: string; name: string },
        { id?: string; clinic_id: string; name: string }
      >;
      role_permissions: Table<
        { role_id: string; permission_key: string },
        { role_id: string; permission_key: string }
      >;
      staff_roles: Table<
        { staff_id: string; role_id: string },
        { staff_id: string; role_id: string }
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

const databaseEnabled = process.env.E2E_TEST_DATABASE === "1";

let adminClient: ReturnType<typeof createClient<E2eDatabase>> | undefined;

export function hasE2eDatabase() {
  return databaseEnabled;
}

export function getE2eAdminClient() {
  if (!databaseEnabled) {
    throw new Error("E2E database fixtures require E2E_TEST_DATABASE=1.");
  }

  const url = process.env.E2E_SUPABASE_URL;
  const serviceRoleKey = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error(
      "E2E database fixtures require E2E_SUPABASE_URL and E2E_SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  if (!adminClient) {
    adminClient = createClient<E2eDatabase>(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  return adminClient;
}

export function getFutureManilaDate(
  targetDayOfWeek: number,
  minDaysAhead = 7,
): string {
  const manilaToday = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Manila",
  });
  const [year, month, day] = manilaToday.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day + minDaysAhead));
  while (cursor.getUTCDay() !== targetDayOfWeek) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return cursor.toISOString().slice(0, 10);
}

export function formatManilaLongDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).toLocaleDateString(
    "en-PH",
    {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "Asia/Manila",
    },
  );
}

export async function removeClinicFixtures(
  clinicIds: string[],
  userIds: string[] = [],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client?: SupabaseClient<any, any, any>,
) {
  if (clinicIds.length === 0 && userIds.length === 0) return;

  const supabase = client ?? getE2eAdminClient();
  const errors: string[] = [];

  if (clinicIds.length > 0) {
    const { error: emailsError } = await supabase
      .from("emails")
      .delete()
      .in("clinic_id", clinicIds);
    if (emailsError) {
      errors.push(`Failed to clean up E2E emails: ${emailsError.message}`);
    }

    const { error: bookingsError } = await supabase
      .from("bookings")
      .delete()
      .in("clinic_id", clinicIds);
    if (bookingsError) {
      errors.push(`Failed to clean up E2E bookings: ${bookingsError.message}`);
    }

    const { error: templatesError } = await supabase
      .from("email_templates")
      .delete()
      .in("clinic_id", clinicIds);
    if (templatesError) {
      errors.push(
        `Failed to clean up E2E email_templates: ${templatesError.message}`,
      );
    }

    const { error: settingsError } = await supabase
      .from("clinic_settings")
      .delete()
      .in("clinic_id", clinicIds);
    if (settingsError) {
      errors.push(
        `Failed to clean up E2E clinic_settings: ${settingsError.message}`,
      );
    }

    const { error: rolesError } = await supabase
      .from("roles")
      .delete()
      .in("clinic_id", clinicIds);
    if (rolesError) {
      errors.push(`Failed to clean up E2E roles: ${rolesError.message}`);
    }
  }

  for (const userId of userIds) {
    const { error: userError } = await supabase.auth.admin.deleteUser(userId);
    if (userError && !/not found/i.test(userError.message)) {
      errors.push(`Failed to clean up E2E auth user ${userId}: ${userError.message}`);
    }
  }

  if (clinicIds.length > 0) {
    const { error: staffError } = await supabase
      .from("staff")
      .delete()
      .in("clinic_id", clinicIds);
    if (staffError) {
      errors.push(`Failed to clean up E2E staff: ${staffError.message}`);
    }

    const { error: clinicsError } = await supabase
      .from("clinics")
      .delete()
      .in("id", clinicIds);
    if (clinicsError) {
      errors.push(`Failed to clean up E2E clinics: ${clinicsError.message}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join("; "));
  }
}

export async function createPatientResponseBooking(
  status: "Approved" | "Cancelled" | "Pending",
  isUpdated: boolean,
  options?: { servicesCount?: 1 | 2 },
) {
  const supabase = getE2eAdminClient();
  const clinicId = randomUUID();
  const branchId = randomUUID();
  const doctorId = randomUUID();
  const serviceId = randomUUID();
  const secondServiceId = randomUUID();
  const bookingId = randomUUID();
  const suffix = randomUUID();
  const appointmentDate = getFutureManilaDate(4);
  const servicesCount = options?.servicesCount ?? 1;

  const seededServices = [
    {
      booking_id: bookingId,
      service_id: serviceId,
      doctor_id: doctorId,
      appointment_time: "09:30:00",
      service_name: "E2E Consultation",
      service_price: 500,
      service_duration: 30,
    },
    ...(servicesCount === 2
      ? [
          {
            booking_id: bookingId,
            service_id: secondServiceId,
            doctor_id: doctorId,
            appointment_time: "10:30:00",
            service_name: "E2E Follow-up",
            service_price: 750,
            service_duration: 45,
          },
        ]
      : []),
  ];

  try {
    const { error: clinicError } = await supabase.from("clinics").insert({
      id: clinicId,
      name: `E2E Patient Response Clinic ${suffix}`,
      contact_email: `e2e-response-${suffix}@example.invalid`,
      status: "active",
    });
    if (clinicError) {
      throw new Error(`Failed to create E2E clinic: ${clinicError.message}`);
    }

    const { error: branchError } = await supabase.from("branches").insert({
      id: branchId,
      clinic_id: clinicId,
      name: `E2E Response Branch ${suffix}`,
      code: `E2E-${suffix}`,
      address: "20 Test Street",
      phone: "0000000000",
    });
    if (branchError) {
      throw new Error(`Failed to create E2E branch: ${branchError.message}`);
    }

    const { error: doctorError } = await supabase.from("doctors").insert({
      id: doctorId,
      clinic_id: clinicId,
      name: "E2E Test Doctor",
      specialty: "General Practice",
      email: `e2e-doctor-${suffix}@example.invalid`,
    });
    if (doctorError) {
      throw new Error(`Failed to create E2E doctor: ${doctorError.message}`);
    }

    const { error: serviceError } = await supabase.from("services").insert([
      {
        id: serviceId,
        clinic_id: clinicId,
        name: "E2E Test Consultation",
        duration: 30,
        rate: 500,
      },
      ...(servicesCount === 2
        ? [
            {
              id: secondServiceId,
              clinic_id: clinicId,
              name: "E2E Test Follow-up",
              duration: 45,
              rate: 750,
            },
          ]
        : []),
    ]);
    if (serviceError) {
      throw new Error(`Failed to create E2E service: ${serviceError.message}`);
    }

    const { error: bookingError } = await supabase.from("bookings").insert({
      id: bookingId,
      clinic_id: clinicId,
      branch_id: branchId,
      patient_full_name: "Alice E2E Patient",
      patient_email: `alice-${suffix}@example.invalid`,
      patient_phone: "0000000000",
      appointment_date: appointmentDate,
      status,
      is_updated: isUpdated,
    });
    if (bookingError) {
      throw new Error(`Failed to create E2E booking: ${bookingError.message}`);
    }

    const { error: serviceRowError } = await supabase
      .from("booking_services")
      .insert(seededServices);
    if (serviceRowError) {
      throw new Error(
        `Failed to create E2E booking service: ${serviceRowError.message}`,
      );
    }
  } catch (error) {
    await removeClinicFixtures([clinicId]);
    throw error;
  }

  return {
    clinicId,
    bookingId,
    appointmentDate,
    formattedDate: formatManilaLongDate(appointmentDate),
    totalPrice: seededServices.reduce((sum, s) => sum + s.service_price, 0),
    services: seededServices,
    cleanup: () => removeClinicFixtures([clinicId]),
  };
}
