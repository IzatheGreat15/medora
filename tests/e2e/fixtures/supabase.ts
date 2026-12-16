import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

type Table<Row, Insert> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Insert>;
  Relationships: [];
};

export type E2eDatabase = {
  public: {
    Tables: {
      clinics: Table<
        { id: string; name: string; contact_email: string; status: string },
        { id: string; name: string; contact_email: string; status: string }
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
        }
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

export async function removeClinicFixtures(
  clinicIds: string[],
  userIds: string[] = [],
) {
  if (clinicIds.length === 0 && userIds.length === 0) return;

  const supabase = getE2eAdminClient();

  if (clinicIds.length > 0) {
    const { error: emailsError } = await supabase
      .from("emails")
      .delete()
      .in("clinic_id", clinicIds);
    if (emailsError) {
      throw new Error(`Failed to clean up E2E emails: ${emailsError.message}`);
    }

    const { error: bookingsError } = await supabase
      .from("bookings")
      .delete()
      .in("clinic_id", clinicIds);
    if (bookingsError) {
      throw new Error(
        `Failed to clean up E2E bookings: ${bookingsError.message}`,
      );
    }

    const { error: clinicsError } = await supabase
      .from("clinics")
      .delete()
      .in("id", clinicIds);
    if (clinicsError) {
      throw new Error(
        `Failed to clean up E2E clinics: ${clinicsError.message}`,
      );
    }
  }

  for (const userId of userIds) {
    const { error: userError } = await supabase.auth.admin.deleteUser(userId);
    if (userError) {
      throw new Error(`Failed to clean up E2E auth user: ${userError.message}`);
    }
  }
}

export async function createPatientResponseBooking(
  status: "Approved" | "Cancelled" | "Pending",
  isUpdated: boolean,
) {
  const supabase = getE2eAdminClient();
  const clinicId = randomUUID();
  const branchId = randomUUID();
  const doctorId = randomUUID();
  const serviceId = randomUUID();
  const bookingId = randomUUID();
  const suffix = randomUUID();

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

    const { error: serviceError } = await supabase.from("services").insert({
      id: serviceId,
      clinic_id: clinicId,
      name: "E2E Test Consultation",
      duration: 30,
      rate: 500,
    });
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
      appointment_date: "2030-01-03",
      status,
      is_updated: isUpdated,
    });
    if (bookingError) {
      throw new Error(`Failed to create E2E booking: ${bookingError.message}`);
    }

    const { error: serviceRowError } = await supabase
      .from("booking_services")
      .insert({
        booking_id: bookingId,
        service_id: serviceId,
        doctor_id: doctorId,
        appointment_time: "09:30:00",
        service_name: "E2E Consultation",
        service_price: 500,
        service_duration: 30,
      });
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
    cleanup: () => removeClinicFixtures([clinicId]),
  };
}
