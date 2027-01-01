// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/email/render-email-template", () => ({
  getEmailTemplate: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn().mockResolvedValue({ id: "email-1" }),
}));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import {
  createBooking,
  getClinicBookings,
  updateBookingStatus,
  updatePendingBooking,
} from "@/app/(dashboard)/bookings/actions";
import { getPublicBookingOptions } from "@/app/book-an-appointment/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROLE_BOOKINGS = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const BOOKING_1 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const BRANCH_1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const SERVICE_1 = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const DOCTOR_1 = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const DOCTOR_BRANCH_1 = "99999999-9999-9999-9999-999999999999";

function createBookingSeedTables() {
  return {
    branches: [
      {
        id: BRANCH_1,
        clinic_id: CLINIC_A,
        name: "Makati Main",
        status: "Active",
      },
    ],
    services: [
      {
        id: SERVICE_1,
        clinic_id: CLINIC_A,
        name: "Consultation",
        duration: 30,
        rate: 800,
        status: "Active",
      },
    ],
    doctors: [
      {
        id: DOCTOR_1,
        clinic_id: CLINIC_A,
        name: "Dr. Ana Lim",
        status: "Active",
      },
    ],
    doctor_branches: [
      {
        id: DOCTOR_BRANCH_1,
        clinic_id: CLINIC_A,
        doctor_id: DOCTOR_1,
        branch_id: BRANCH_1,
      },
    ],
    doctor_branch_services: [
      {
        doctor_branch_id: DOCTOR_BRANCH_1,
        service_id: SERVICE_1,
        price_override: null,
        duration_override: null,
      },
    ],
    doctor_working_hours: [
      {
        doctor_branch_id: DOCTOR_BRANCH_1,
        day_of_week: 4, // 2030-01-03 is Thursday
        start_time: "08:00:00",
        end_time: "17:00:00",
      },
    ],
    doctor_unavailable_times: [],
    bookings: [
      {
        id: BOOKING_1,
        clinic_id: CLINIC_A,
        branch_id: BRANCH_1,
        patient_full_name: "Maria Santos",
        patient_email: "maria@example.invalid",
        patient_phone: "09171234567",
        appointment_date: "2030-01-03",
        status: "Pending",
        patient_notes: "",
        clinic_edit_reason: "",
        branches: { name: "Makati Main" },
        booking_services: [],
      },
    ],
    booking_services: [],
    emails: [],
  };
}

describe("Booking RBAC enforcement (S9.2.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EMAIL_TRANSPORT = "sink";
    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: STAFF_A } as never,
      staff: {
        id: STAFF_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Elena",
        last_name: "Santos",
        role: "clinic_user",
        clinic_role: "staff",
      },
    });
  });

  it("S9.2.2:T1 [OK] — staff holding booking.* permissions can list, create, edit pending, and approve clinic bookings", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_BOOKINGS, clinic_id: CLINIC_A, name: "Receptionist" }],
      role_permissions: [
        { role_id: ROLE_BOOKINGS, permission_key: "booking.view" },
        { role_id: ROLE_BOOKINGS, permission_key: "booking.create" },
        { role_id: ROLE_BOOKINGS, permission_key: "booking.update" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_BOOKINGS }],
      ...createBookingSeedTables(),
    });

    const list = await callAction(getClinicBookings());
    expect(list).toHaveLength(1);

    const created = await callAction(createBooking({
      branchId: BRANCH_1,
      date: "2030-01-03",
      services: [{ serviceId: SERVICE_1, doctorId: DOCTOR_1, time: "10:00 AM" }],
      patient: {
        fullName: "Juan Dela Cruz",
        email: "juan@example.invalid",
        phone: "09170001111",
        notes: "",
      },
    }));
    expect(created.success).toBe(true);
    expect(db.tables.bookings).toHaveLength(2);

    const updated = await callAction(updatePendingBooking({
      bookingId: BOOKING_1,
      branchId: BRANCH_1,
      date: "2030-01-03",
      clinicEditReason: "Patient requested later slot",
      services: [{ serviceId: SERVICE_1, doctorId: DOCTOR_1, time: "02:00 PM" }],
      patient: {
        fullName: "Maria Santos",
        email: "maria@example.invalid",
        phone: "09171234567",
        notes: "",
      },
    }));
    expect(updated.success).toBe(true);

    await callAction(updateBookingStatus(BOOKING_1, "Approved"));
    expect(db.tables.bookings.find((b) => b.id === BOOKING_1)?.status).toBe("Approved");
  });

  it("S9.2.2:T2 [NG] — staff with 0 roles is denied across clinic booking actions with bookings and emails unchanged", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      ...createBookingSeedTables(),
    });

    await expect(callAction(getClinicBookings())).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(createBooking({
        branchId: BRANCH_1,
        date: "2030-01-03",
        services: [{ serviceId: SERVICE_1, doctorId: DOCTOR_1, time: "10:00 AM" }],
        patient: {
          fullName: "Blocked Patient",
          email: "blocked@example.invalid",
          phone: "09170001111",
          notes: "",
        },
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(updatePendingBooking({
        bookingId: BOOKING_1,
        branchId: BRANCH_1,
        date: "2030-01-03",
        clinicEditReason: "Blocked edit",
        services: [{ serviceId: SERVICE_1, doctorId: DOCTOR_1, time: "02:00 PM" }],
        patient: {
          fullName: "Maria Santos",
          email: "maria@example.invalid",
          phone: "09171234567",
          notes: "",
        },
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(updateBookingStatus(BOOKING_1, "Approved"))).rejects.toThrow(
      /authorized|permission/i,
    );
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.bookings[0].status).toBe("Pending");
    expect(db.tables.emails).toHaveLength(0);
  });

  it("S9.2.2:T11 [NG] — booking.view only staff is denied createBooking, updatePendingBooking, and updateBookingStatus", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_BOOKINGS, clinic_id: CLINIC_A, name: "Booking Viewer" }],
      role_permissions: [
        { role_id: ROLE_BOOKINGS, permission_key: "booking.view" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_BOOKINGS }],
      ...createBookingSeedTables(),
    });

    await expect(
      callAction(createBooking({
        branchId: BRANCH_1,
        date: "2030-01-03",
        services: [{ serviceId: SERVICE_1, doctorId: DOCTOR_1, time: "10:00 AM" }],
        patient: {
          fullName: "Blocked Patient",
          email: "blocked@example.invalid",
          phone: "09170001111",
          notes: "",
        },
      })),
    ).rejects.toThrow(/booking\.create/);

    await expect(
      callAction(updatePendingBooking({
        bookingId: BOOKING_1,
        branchId: BRANCH_1,
        date: "2030-01-03",
        clinicEditReason: "Blocked edit",
        services: [{ serviceId: SERVICE_1, doctorId: DOCTOR_1, time: "02:00 PM" }],
        patient: {
          fullName: "Maria Santos",
          email: "maria@example.invalid",
          phone: "09171234567",
          notes: "",
        },
      })),
    ).rejects.toThrow(/booking\.update/);

    await expect(callAction(updateBookingStatus(BOOKING_1, "Approved"))).rejects.toThrow(
      /booking\.update/,
    );
    expect(db.tables.bookings).toHaveLength(1);
    expect(db.tables.bookings[0].status).toBe("Pending");
    expect(db.tables.emails).toHaveLength(0);
  });

  it("S9.2.2:T3 [OK] — public patient booking flow remains accessible without clinic staff RBAC", async () => {
    vi.mocked(getCurrentStaff).mockRejectedValue(
      new Error("Should not call getCurrentStaff for public booking"),
    );

    installInMemorySupabase({
      clinics: [{ id: CLINIC_A, name: "Clinic A", status: "active" }],
      branches: [
        {
          id: BRANCH_1,
          clinic_id: CLINIC_A,
          name: "Makati Main",
          address: "120 Ayala Ave",
          status: "Active",
          opening_hours: null,
        },
      ],
      services: [],
      doctors: [],
      doctor_branches: [],
      doctor_branch_services: [],
    });

    // Public booking actions return data directly (not an ActionResult).
    const options = await getPublicBookingOptions(CLINIC_A);
    expect(options.clinicId).toBe(CLINIC_A);
    expect(options.branches).toHaveLength(1);
    expect(getCurrentStaff).not.toHaveBeenCalled();
  });
});
