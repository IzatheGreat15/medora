// @vitest-environment node
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/get-current-staff", () => ({
  getCurrentStaff: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));
vi.mock("@/lib/email/render-email-template", () => ({
  getEmailTemplate: vi.fn(),
}));
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(),
}));

import { updateBookingStatus } from "@/app/(dashboard)/bookings/actions";
import { cancelUpdatedBooking } from "@/app/bookings/[id]/decline-changes/actions";
import { resolveBookingVariables } from "@/lib/email/resolvers/booking";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getEmailTemplate } from "@/lib/email/render-email-template";
import { sendEmail } from "@/lib/email";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

const bookingId = "123e4567-e89b-12d3-a456-426614174000";
const clinicId = "clinic-test";

type EmailTemplateResult = NonNullable<Awaited<ReturnType<typeof getEmailTemplate>>>;

function makeUser(id: string): User {
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00Z",
  };
}

function makeEmailTemplate(id: string): EmailTemplateResult {
  return {
    id,
    clinic_id: clinicId,
    code: "booking_updated",
    name: "Booking Updated",
    subject: "Booking Updated",
    body: "<p>Booking updated</p>",
    is_active: true,
  };
}

function booking(overrides: Record<string, unknown> = {}) {
  return {
    id: bookingId,
    clinic_id: clinicId,
    branch_id: "branch-test",
    patient_full_name: "Alice Patient",
    patient_email: "alice@example.test",
    patient_phone: "555-0100",
    patient_notes: "Follow-up",
    appointment_date: "2030-01-03",
    status: "Pending",
    is_updated: true,
    ...overrides,
  };
}

function bookingService(overrides: Record<string, unknown> = {}) {
  return {
    id: "booking-service-1",
    booking_id: bookingId,
    doctor_id: "doctor-test",
    service_id: "service-test",
    service_name: "Consultation",
    service_price: 80,
    service_duration: 30,
    appointment_time: "09:30:00",
    ...overrides,
  };
}

function resolverTables(row = booking()) {
  return {
    bookings: [row],
    booking_services: [bookingService({ booking_id: row.id })],
    clinics: [
      {
        id: clinicId,
        name: "Test Clinic",
        contact_email: "clinic@example.test",
        phone: "555-0101",
        logo_url: null,
        website_url: null,
        contact_url: null,
        email_header_image_url: null,
      },
    ],
    branches: [
      {
        id: "branch-test",
        name: "Main Branch",
        address: "1 Test Road",
        phone: "555-0102",
        email: "branch@example.test",
        clinic_id: clinicId,
      },
    ],
    doctors: [
      {
        id: "doctor-test",
        name: "Dr Test",
        specialty: "General",
        email: "doctor@example.test",
        phone: "555-0103",
        clinic_id: clinicId,
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: makeUser("staff-test"),
    staff: {
      id: "staff-test",
      first_name: "Staff",
      last_name: "User",
      role: "clinic_user",
      clinic_role: "owner",
      clinic_id: clinicId,
      clinic_name: "Test Clinic",
    },
  });
  vi.mocked(getEmailTemplate).mockResolvedValue(
    makeEmailTemplate("updated-template"),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("updated booking patient response functions", () => {
  it("S1.3.1:T1 [OK] selects the updated template and sends the booking resolver ID after approval", async () => {
    installInMemorySupabase(resolverTables());

    await expect(updateBookingStatus(bookingId, "Approved")).resolves.toEqual({
      success: true,
    });

    expect(getEmailTemplate).toHaveBeenCalledWith("booking_updated", clinicId);
    expect(sendEmail).toHaveBeenCalledWith({
      templateId: "updated-template",
      clinicId,
      to: "alice@example.test",
      recipientName: "Alice Patient",
      resolverIds: { id_booking: bookingId },
    });
  });

  it("S1.3.1:T2 [OK] builds the decline-changes URL from the configured app URL and booking ID", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://medora.test");
    installInMemorySupabase(resolverTables());

    const variables = await resolveBookingVariables(bookingId);

    expect(variables.decline_url).toBe(
      `https://medora.test/bookings/${bookingId}/decline-changes`,
    );
  });

  it("S1.3.2:T1 [NG] rejects a malformed ID before creating the admin client", async () => {
    await expect(cancelUpdatedBooking("not-a-uuid")).resolves.toEqual({
      success: false,
      message: "Invalid booking.",
    });
    expect(createSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("S1.3.2:T2 [NG] reports both an absent booking and a fetch error without updating", async () => {
    const absent = installInMemorySupabase({ bookings: [] });
    await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
      success: false,
      message: "We couldn't find this appointment.",
    });
    expect(absent.calls).toHaveLength(1);
    expect(absent.calls[0].update).toBeUndefined();

    const fetchError = installInMemorySupabase(
      { bookings: [booking()] },
      {
        errorForCall: (call) =>
          call.table === "bookings" ? "fetch failed" : undefined,
      },
    );
    await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
      success: false,
      message: "We couldn't find this appointment.",
    });
    expect(fetchError.calls).toHaveLength(1);
    expect(fetchError.calls[0].update).toBeUndefined();
  });

  it("S1.3.2:T3 [OK] treats an already-cancelled booking as success without another update", async () => {
    const database = installInMemorySupabase({
      bookings: [booking({ status: "Cancelled" })],
    });

    await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
      success: true,
      alreadyCancelled: true,
    });
    expect(database.calls).toHaveLength(1);
    expect(database.calls[0].update).toBeUndefined();
  });

  it("S1.3.2:T4 [NG] rejects bookings that are not approved and updated", async () => {
    for (const row of [
      booking({ status: "Pending", is_updated: true }),
      booking({ status: "Approved", is_updated: false }),
    ]) {
      const database = installInMemorySupabase({ bookings: [row] });
      await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
        success: false,
        message: "This appointment cannot be cancelled through this link.",
      });
      expect(database.calls).toHaveLength(1);
      expect(database.calls[0].update).toBeUndefined();
    }
  });

  it("S1.3.2:T5 [OK] conditionally cancels an eligible booking without patient identity or email delivery", async () => {
    const database = installInMemorySupabase({
      bookings: [booking({ status: "Approved", is_updated: true })],
    });

    await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
      success: true,
      alreadyCancelled: false,
    });

    expect(database.tables.bookings[0].status).toBe("Cancelled");
    expect(database.calls[1].update).toEqual({ status: "Cancelled" });
    expect(database.calls[1].filters).toEqual([
      ["eq", "id", bookingId],
      ["eq", "status", "Approved"],
      ["eq", "is_updated", true],
    ]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("S1.3.2:T6 [NG] reports a database error from the conditional cancellation update", async () => {
    const database = installInMemorySupabase(
      { bookings: [booking({ status: "Approved", is_updated: true })] },
      {
        errorForCall: (call) => (call.update ? "write failed" : undefined),
      },
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
      success: false,
      message: "Unable to cancel your appointment. Please try again.",
    });
    expect(database.calls).toHaveLength(2);
  });

  it("S1.3.2:T7 [NG] reports a conditional update that returns no updated row", async () => {
    const database = installInMemorySupabase(
      { bookings: [booking({ status: "Approved", is_updated: true })] },
      { returnNoUpdatedRow: true },
    );

    await expect(cancelUpdatedBooking(bookingId)).resolves.toEqual({
      success: false,
      message:
        "This appointment could not be cancelled. Please refresh the page.",
    });
    expect(database.calls).toHaveLength(2);
  });
});
