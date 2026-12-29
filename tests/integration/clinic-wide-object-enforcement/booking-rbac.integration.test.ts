// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createBooking,
  getClinicBookings,
  updateBookingStatus,
} from "@/app/(dashboard)/bookings/actions";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("Booking RBAC integration enforcement (S9.2.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S9.2.2:T5 [OK] — booking.view enabled returns clinic bookings from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["booking.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const bookings = await callAction(getClinicBookings());
      expect(
        bookings.some(
          (b) => b.id === world.bookingId && b.patient === world.patientName,
        ),
      ).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.2:T6 [OK] — booking.create enabled inserts Pending booking and booking_services in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["booking.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const res = await callAction(createBooking({
        branchId: world.branchId,
        date: world.availableDate,
        services: [
          {
            serviceId: world.serviceId,
            doctorId: world.doctorId,
            time: "10:00 AM",
          },
        ],
        patient: {
          fullName: `Int Created Patient ${world.tag}`,
          email: `int-created-${world.tag}@example.invalid`,
          phone: "09178880001",
          notes: "Manual int test",
        },
      }));
      expect(res.success).toBe(true);

      const admin = createSupabaseAdmin();
      const { data: persisted } = await admin
        .from("bookings")
        .select("status, patient_full_name, booking_services(service_id, appointment_time)")
        .eq("id", res.bookingId)
        .single();
      expect(persisted).toMatchObject({
        status: "Pending",
        patient_full_name: `Int Created Patient ${world.tag}`,
        booking_services: [
          {
            service_id: world.serviceId,
            appointment_time: "10:00:00",
          },
        ],
      });
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.2:T7 [NG] — booking.create disabled rejects and inserts no booking row", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["booking.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const blockedName = `Int Blocked Patient ${world.tag}`;
      await expect(
        callAction(createBooking({
          branchId: world.branchId,
          date: world.availableDate,
          services: [
            {
              serviceId: world.serviceId,
              doctorId: world.doctorId,
              time: "10:00 AM",
            },
          ],
          patient: {
            fullName: blockedName,
            email: `int-blocked-${world.tag}@example.invalid`,
            phone: "09178880002",
            notes: "",
          },
        })),
      ).rejects.toThrow(/booking\.create/);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("bookings")
        .select("id")
        .eq("clinic_id", world.clinicId)
        .eq("patient_full_name", blockedName);
      expect(rows ?? []).toHaveLength(0);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.2:T10 [NG] — booking.view only rejects updateBookingStatus and leaves booking status unchanged in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["booking.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(updateBookingStatus(world.bookingId, "Approved")),
      ).rejects.toThrow(/booking\.update/);

      const admin = createSupabaseAdmin();
      const { data: persisted } = await admin
        .from("bookings")
        .select("status")
        .eq("id", world.bookingId)
        .single();
      expect(persisted?.status).toBe("Pending");
    } finally {
      await world.cleanup();
    }
  });
});
