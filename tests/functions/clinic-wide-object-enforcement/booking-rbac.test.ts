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
  getClinicBookings,
  updateBookingStatus,
} from "@/app/(dashboard)/bookings/actions";
import { getPublicBookingOptions } from "@/app/book-an-appointment/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROLE_BOOKINGS = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const BOOKING_1 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const BRANCH_1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";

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

  it("S9.2.2:T1 [OK] — staff holding booking.view and booking.update can list and approve clinic bookings", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_BOOKINGS, clinic_id: CLINIC_A, name: "Receptionist" }],
      role_permissions: [
        { role_id: ROLE_BOOKINGS, permission_key: "booking.view" },
        { role_id: ROLE_BOOKINGS, permission_key: "booking.update" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_BOOKINGS }],
      bookings: [
        {
          id: BOOKING_1,
          clinic_id: CLINIC_A,
          branch_id: BRANCH_1,
          patient_name: "Maria Santos",
          patient_email: "maria@example.invalid",
          patient_phone: "09171234567",
          booking_date: "2030-01-03",
          status: "Pending",
          notes: "",
          clinic_edit_reason: "",
          branches: { name: "Makati Main" },
          booking_services: [],
        },
      ],
      emails: [],
    });

    const list = await getClinicBookings();
    expect(list).toHaveLength(1);

    await updateBookingStatus(BOOKING_1, "Approved");
    expect(db.tables.bookings[0].status).toBe("Approved");
  });

  it("S9.2.2:T2 [NG] — staff with 0 roles is denied across clinic booking actions with bookings and emails unchanged", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      bookings: [
        {
          id: BOOKING_1,
          clinic_id: CLINIC_A,
          branch_id: BRANCH_1,
          patient_name: "Maria Santos",
          patient_email: "maria@example.invalid",
          patient_phone: "09171234567",
          booking_date: "2030-01-03",
          status: "Pending",
          notes: "",
          clinic_edit_reason: "",
        },
      ],
      emails: [],
    });

    await expect(getClinicBookings()).rejects.toThrow(/authorized|permission/i);
    await expect(updateBookingStatus(BOOKING_1, "Approved")).rejects.toThrow(
      /authorized|permission/i,
    );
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

    const options = await getPublicBookingOptions(CLINIC_A);
    expect(options.clinicId).toBe(CLINIC_A);
    expect(options.branches).toHaveLength(1);
    expect(getCurrentStaff).not.toHaveBeenCalled();
  });
});
