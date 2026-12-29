// @vitest-environment node
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/email/render-email-template", () => ({ getEmailTemplate: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));

import {
  createBooking,
  getBookingEditOptions,
  getClinicBookings,
  updateBookingStatus,
  updatePendingBooking,
  type CreateBookingInput,
} from "@/app/(dashboard)/bookings/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { CurrentStaff } from "@/lib/auth/types";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getEmailTemplate } from "@/lib/email/render-email-template";
import { sendEmail } from "@/lib/email";
import { installInMemorySupabase, type Row } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const id = "123e4567-e89b-12d3-a456-426614174000";
const branch = "123e4567-e89b-12d3-a456-426614174001";
const service = "123e4567-e89b-12d3-a456-426614174002";
const doctor = "123e4567-e89b-12d3-a456-426614174003";
const otherClinicBranch = "123e4567-e89b-12d3-a456-426614174011";
const otherClinicService = "123e4567-e89b-12d3-a456-426614174012";
const otherClinicDoctor = "123e4567-e89b-12d3-a456-426614174013";
const unassignedDoctor = "123e4567-e89b-12d3-a456-426614174023";
const unassignedService = "123e4567-e89b-12d3-a456-426614174022";
const clinic = "clinic-1";
const staffId = "staff-1";
const roleId = "role-1";

type ClinicUserStaff = Extract<CurrentStaff, { role: "clinic_user" }>;
type EmailTemplateResult = NonNullable<Awaited<ReturnType<typeof getEmailTemplate>>>;

function makeUser(userId: string): User {
  return {
    id: userId,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00Z",
  };
}

function makeStaffContext(
  overrides: Partial<ClinicUserStaff> = {},
  userId = overrides.id ?? staffId,
) {
  const staff: ClinicUserStaff = {
    id: staffId,
    first_name: "Staff",
    last_name: "User",
    role: "clinic_user",
    clinic_role: "owner",
    clinic_id: clinic,
    clinic_name: "Test Clinic",
    ...overrides,
  };
  return { user: makeUser(userId), staff };
}

function makePlatformAdminContext() {
  return {
    user: makeUser("admin-1"),
    staff: {
      id: "admin-1",
      first_name: "Platform",
      last_name: "Admin",
      role: "platform_admin" as const,
      clinic_role: null,
      clinic_id: null,
      clinic_name: "",
    },
  };
}

function makePermissionTables(permissions: string[]) {
  return {
    roles: [{ id: roleId, clinic_id: clinic, name: "Booking Role" }],
    role_permissions: permissions.map((permission_key) => ({
      role_id: roleId,
      permission_key,
    })),
    staff_roles: [{ staff_id: staffId, role_id: roleId }],
  };
}

function makeEmailTemplate(
  templateId: string,
  code: EmailTemplateResult["code"] = "booking_approved",
): EmailTemplateResult {
  return {
    id: templateId,
    clinic_id: clinic,
    code,
    name: code,
    subject: "Subject",
    body: "<p>Body</p>",
    is_active: true,
  };
}

const validInput = (
  overrides: Partial<CreateBookingInput> = {},
): CreateBookingInput => ({
  branchId: branch,
  date: "2030-01-03",
  services: overrides.services ?? [
    { serviceId: service, doctorId: doctor, time: "9:00 AM" },
  ],
  patient: {
    fullName: "  Alice  ",
    email: " ALICE@EXAMPLE.COM ",
    phone: " 123 ",
    notes: " note ",
    ...overrides.patient,
  },
  ...(overrides.branchId !== undefined ? { branchId: overrides.branchId } : {}),
  ...(overrides.date !== undefined ? { date: overrides.date } : {}),
});

const validEditInput = (
  overrides: Partial<CreateBookingInput> & { clinicEditReason?: string } = {},
) => ({
  ...validInput(overrides),
  clinicEditReason: overrides.clinicEditReason ?? "Rescheduled by clinic",
});

const bookingRow = (extra: Record<string, unknown> = {}): Row => ({
  id,
  clinic_id: clinic,
  branch_id: branch,
  patient_full_name: "Alice",
  patient_email: "alice@example.com",
  patient_phone: "123",
  patient_notes: "note",
  appointment_date: "2030-01-03",
  status: "Pending",
  is_updated: false,
  ...extra,
});

const serviceRow = (extra: Record<string, unknown> = {}): Row => ({
  id: "bs-1",
  booking_id: id,
  service_id: service,
  doctor_id: doctor,
  appointment_time: "09:00:00",
  service_name: "Consult",
  service_price: 120,
  service_duration: 30,
  ...extra,
});

function fixtures(): Record<string, Row[]> {
  return {
    bookings: [bookingRow()],
    booking_services: [serviceRow()],
    branches: [
      { id: branch, clinic_id: clinic, status: "Active", name: "Main" },
      { id: "inactive-b", clinic_id: clinic, status: "Inactive", name: "Closed" },
      { id: otherClinicBranch, clinic_id: "other-clinic", status: "Active", name: "Other Main" },
    ],
    services: [
      { id: service, clinic_id: clinic, status: "Active", name: "Consult", duration: 30, rate: 100 },
      { id: unassignedService, clinic_id: clinic, status: "Active", name: "Unassigned Svc", duration: 30, rate: 100 },
      { id: "inactive-s", clinic_id: clinic, status: "Inactive", name: "Old", duration: 30, rate: 50 },
      { id: otherClinicService, clinic_id: "other-clinic", status: "Active", name: "Other Consult", duration: 30, rate: 100 },
    ],
    doctors: [
      { id: doctor, clinic_id: clinic, status: "Active", name: "Dr A" },
      { id: unassignedDoctor, clinic_id: clinic, status: "Active", name: "Dr Unassigned" },
      { id: "inactive-d", clinic_id: clinic, status: "Inactive", name: "Old" },
      { id: otherClinicDoctor, clinic_id: "other-clinic", status: "Active", name: "Dr Other" },
    ],
    doctor_branches: [
      { id: "assignment", doctor_id: doctor, branch_id: branch, clinic_id: clinic },
      { id: "other-assignment", doctor_id: otherClinicDoctor, branch_id: otherClinicBranch, clinic_id: "other-clinic" },
    ],
    doctor_branch_services: [
      { doctor_branch_id: "assignment", service_id: service, price_override: 120, duration_override: 30 },
      { doctor_branch_id: "other-assignment", service_id: otherClinicService, price_override: null, duration_override: null },
    ],
    doctor_working_hours: [
      { doctor_branch_id: "assignment", day_of_week: 2, start_time: "09:00:00", end_time: "17:00:00" },
      { doctor_branch_id: "assignment", day_of_week: 4, start_time: "09:00:00", end_time: "17:00:00" },
    ],
    doctor_unavailable_times: [],
    roles: [],
    role_permissions: [],
    staff_roles: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext());
  vi.mocked(getEmailTemplate).mockResolvedValue(null);
  vi.mocked(sendEmail).mockResolvedValue({
    success: true,
    emailId: "email-1",
    status: "sent",
  });
  vi.useFakeTimers();
  // 2030-01-01 10:00 AM Asia/Manila (Tuesday, day_of_week = 2)
  vi.setSystemTime(new Date("2030-01-01T02:00:00Z"));
});

afterEach(() => vi.useRealTimers());

describe("staff booking actions", () => {
  it("S1.2.1:T1 [NG] rejects unauthorized or missing-permission listing without querying bookings", async () => {
    for (const ctx of [
      { user: null, staff: null } as unknown as ReturnType<typeof makeStaffContext>,
      makePlatformAdminContext(),
      makeStaffContext({ clinic_id: "" }),
    ]) {
      vi.mocked(getCurrentStaff).mockResolvedValueOnce(ctx);
      await expect(callAction(getClinicBookings())).rejects.toThrow(
        "You are not authorized to access clinic bookings.",
      );
    }
    expect(createSupabaseAdmin).not.toHaveBeenCalled();

    const db = installInMemorySupabase({
      ...fixtures(),
      ...makePermissionTables(["branch.view"]),
    });
    vi.mocked(getCurrentStaff).mockResolvedValueOnce(
      makeStaffContext({ clinic_role: "staff" }),
    );
    await expect(callAction(getClinicBookings())).rejects.toThrow(
      'You do not have permission ("booking.view") to perform this action.',
    );
    expect(db.calls.some((c) => c.table === "bookings")).toBe(false);
  });

  it("S1.2.1:T2 [OK] scopes and orders listing and skips lookups for empty data", async () => {
    const data = fixtures();
    data.bookings = [
      bookingRow({ id: "first", appointment_date: "2030-01-04" }),
      bookingRow({ id: "second", appointment_date: "2030-01-02" }),
      bookingRow({ id: "other-clinic", clinic_id: "other", appointment_date: "2030-01-05" }),
    ];
    data.booking_services = [
      serviceRow({ id: "bs-first", booking_id: "first" }),
      serviceRow({ id: "bs-second", booking_id: "second" }),
    ];
    const db = installInMemorySupabase(data);

    expect((await callAction(getClinicBookings())).map((b) => b.id)).toEqual(["first", "second"]);
    expect(db.calls[0].filters).toEqual([["eq", "clinic_id", clinic]]);

    const empty = installInMemorySupabase({ bookings: [] });
    expect(await callAction(getClinicBookings())).toEqual([]);
    expect(empty.calls.map((c) => c.table)).toEqual(["bookings"]);
  });

  it("S1.2.1:T3 [OK] resolves scoped relationship names and fallbacks", async () => {
    const data = fixtures();
    data.bookings.push(bookingRow({ id: "missing", branch_id: "missing-b" }));
    data.booking_services.push(
      serviceRow({ id: "bs-missing", booking_id: "missing", doctor_id: "missing-d" }),
    );
    const db = installInMemorySupabase(data);

    const rows = await callAction(getClinicBookings());
    expect(rows.map((r) => [r.branch, r.services[0].doctor])).toEqual([
      ["Main", "Dr A"],
      ["Unknown branch", "Unknown doctor"],
    ]);
    for (const call of db.calls.slice(1)) {
      expect(call.filters).toContainEqual(["eq", "clinic_id", clinic]);
    }
  });

  it("S1.2.1:T4 [OK] maps every documented status", async () => {
    const data = fixtures();
    data.bookings = [
      "Pending",
      "Approved",
      "Rejected",
      "Completed",
      "Cancelled",
      "other",
    ].map((status, idx) => bookingRow({ id: `b-${idx}`, status }));
    data.booking_services = data.bookings.map((b, idx) =>
      serviceRow({ id: `bs-${idx}`, booking_id: b.id }),
    );
    installInMemorySupabase(data);

    expect((await callAction(getClinicBookings())).map((b) => b.status)).toEqual([
      "Pending",
      "Approved",
      "Rejected",
      "Completed",
      "Cancelled",
      "Pending",
    ]);
  });

  it("S1.2.2:T1 [NG] rejects invalid IDs before context", async () => {
    await expect(callAction(updateBookingStatus("bad", "Approved"))).rejects.toThrow(
      "Invalid booking.",
    );
    expect(getCurrentStaff).not.toHaveBeenCalled();
    expect(createSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("S1.2.2:T2 [NG] rejects invalid statuses before context", async () => {
    const invalidStatus = "Pending" as unknown as Parameters<typeof updateBookingStatus>[1];
    await expect(callAction(updateBookingStatus(id, invalidStatus))).rejects.toThrow(
      "Invalid booking status.",
    );
    expect(getCurrentStaff).not.toHaveBeenCalled();
    expect(createSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("S1.2.3:T2 [NG] rejects both malformed ID and invalid status before context", async () => {
    await expect(callAction(updateBookingStatus("bad", "Rejected"))).rejects.toThrow(
      "Invalid booking.",
    );
    const invalidStatus = "Other" as unknown as Parameters<typeof updateBookingStatus>[1];
    await expect(callAction(updateBookingStatus(id, invalidStatus))).rejects.toThrow(
      "Invalid booking status.",
    );
    expect(getCurrentStaff).not.toHaveBeenCalled();
    expect(createSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("S1.2.2:T3 [OK] approves a matching pending row scoped to clinic", async () => {
    const data = fixtures();
    const db = installInMemorySupabase(data);

    await expect(callAction(updateBookingStatus(id, "Approved"))).resolves.toEqual({
      success: true,
    });
    expect(db.calls[0].update).toEqual({ status: "Approved" });
    expect(db.calls[0].filters).toEqual([
      ["eq", "id", id],
      ["eq", "clinic_id", clinic],
      ["eq", "status", "Pending"],
    ]);
    expect(db.tables.bookings[0].status).toBe("Approved");
  });

  it.each([
    { variant: "other clinic", clinic_id: "other", status: "Pending", error: undefined, expected: "This booking is no longer pending or is unavailable." },
    { variant: "not pending", clinic_id: clinic, status: "Approved", error: undefined, expected: "This booking is no longer pending or is unavailable." },
    { variant: "db error", clinic_id: clinic, status: "Pending", error: "oops", expected: "Unable to update booking status." },
  ])(
    "S1.2.2:T8 [NG] rejects approval for $variant leaving DB unchanged without calling email",
    async ({ clinic_id, status, error, expected }) => {
      const data = fixtures();
      data.bookings[0].clinic_id = clinic_id;
      data.bookings[0].status = status;
      const before = { ...data.bookings[0] };
      const db = installInMemorySupabase(
        data,
        error ? { errors: { "bookings:update": error } } : {},
      );

      await expect(callAction(updateBookingStatus(id, "Approved"))).rejects.toThrow(expected);
      expect(db.tables.bookings[0]).toEqual(before);
      expect(getEmailTemplate).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    },
  );

  it("S1.2.2:T11 [NG] rejects unauthorized or missing-permission approval leaving DB unchanged", async () => {
    for (const ctx of [
      { user: null, staff: null } as unknown as ReturnType<typeof makeStaffContext>,
      makePlatformAdminContext(),
      makeStaffContext({ clinic_id: "" }),
    ]) {
      vi.mocked(getCurrentStaff).mockResolvedValueOnce(ctx);
      await expect(callAction(updateBookingStatus(id, "Approved"))).rejects.toThrow(
        "You are not authorized to access clinic bookings.",
      );
    }
    expect(createSupabaseAdmin).not.toHaveBeenCalled();

    const db = installInMemorySupabase({
      ...fixtures(),
      ...makePermissionTables(["booking.view"]),
    });
    const before = { ...db.tables.bookings[0] };
    vi.mocked(getCurrentStaff).mockResolvedValueOnce(
      makeStaffContext({ clinic_role: "staff" }),
    );
    await expect(callAction(updateBookingStatus(id, "Approved"))).rejects.toThrow(
      'You do not have permission ("booking.update") to perform this action.',
    );
    expect(db.tables.bookings[0]).toEqual(before);
    expect(getEmailTemplate).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("S1.2.3:T3 [OK] declines a matching pending row scoped to clinic", async () => {
    const db = installInMemorySupabase(fixtures());

    await expect(
      callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
    ).resolves.toEqual({
      success: true,
    });
    expect(db.calls[0].update).toEqual({
      status: "Rejected",
      clinic_reject_reason: "Doctor unavailable",
    });
    expect(db.calls[0].filters).toEqual([
      ["eq", "id", id],
      ["eq", "clinic_id", clinic],
      ["eq", "status", "Pending"],
    ]);
    expect(db.tables.bookings[0].status).toBe("Rejected");
  });

  it.each([
    { variant: "other clinic", clinic_id: "other", status: "Pending" },
    { variant: "not pending", clinic_id: clinic, status: "Approved" },
  ])(
    "S1.2.3:T7 [NG] rejects decline for $variant and leaves row unchanged",
    async ({ clinic_id, status }) => {
      const data = fixtures();
      data.bookings[0].clinic_id = clinic_id;
      data.bookings[0].status = status;
      const before = { ...data.bookings[0] };
      const db = installInMemorySupabase(data);

      await expect(
        callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
      ).rejects.toThrow(
        "This booking is no longer pending or is unavailable.",
      );
      expect(db.tables.bookings[0]).toEqual(before);
    },
  );

  it("S1.2.3:T12 [NG] rejects unauthorized or missing-permission decline leaving DB unchanged", async () => {
    for (const ctx of [
      { user: null, staff: null } as unknown as ReturnType<typeof makeStaffContext>,
      makePlatformAdminContext(),
      makeStaffContext({ clinic_id: "" }),
    ]) {
      vi.mocked(getCurrentStaff).mockResolvedValueOnce(ctx);
      await expect(
        callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
      ).rejects.toThrow("You are not authorized to access clinic bookings.");
    }
    expect(createSupabaseAdmin).not.toHaveBeenCalled();

    const db = installInMemorySupabase({
      ...fixtures(),
      ...makePermissionTables(["booking.view"]),
    });
    const before = { ...db.tables.bookings[0] };
    vi.mocked(getCurrentStaff).mockResolvedValueOnce(
      makeStaffContext({ clinic_role: "staff" }),
    );
    await expect(
      callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
    ).rejects.toThrow(
      'You do not have permission ("booking.update") to perform this action.',
    );
    expect(db.tables.bookings[0]).toEqual(before);
    expect(getEmailTemplate).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it.each([
    { label: "empty", reason: "", message: "Please provide a reason for rejecting this booking." },
    { label: "whitespace", reason: "   ", message: "Please provide a reason for rejecting this booking." },
    { label: "over 1000 chars", reason: "x".repeat(1001), message: "The rejection reason must be 1000 characters or fewer." },
  ])(
    "S1.2.3:T13 [NG] rejects $label clinicRejectReason before DB update",
    async ({ reason, message }) => {
      const db = installInMemorySupabase(fixtures());
      const before = { ...db.tables.bookings[0] };

      await expect(
        callAction(updateBookingStatus(id, "Rejected", reason)),
      ).rejects.toThrow(message);
      expect(db.tables.bookings[0]).toEqual(before);
      expect(getCurrentStaff).not.toHaveBeenCalled();
      expect(createSupabaseAdmin).not.toHaveBeenCalled();
    },
  );

  it("S1.2.2:T4 [OK] chooses approval template based on is_updated", async () => {
    vi.mocked(getEmailTemplate).mockResolvedValue(makeEmailTemplate("template"));
    for (const updated of [false, true]) {
      const data = fixtures();
      data.bookings[0].is_updated = updated;
      installInMemorySupabase(data);
      await callAction(updateBookingStatus(id, "Approved"));
      expect(getEmailTemplate).toHaveBeenLastCalledWith(
        updated ? "booking_updated" : "booking_approved",
        clinic,
      );
    }
  });

  it("S1.2.2:T5 [OK] sends email when template exists and skips lookup when missing", async () => {
    vi.mocked(getEmailTemplate).mockResolvedValueOnce(
      makeEmailTemplate("template"),
    );
    const withTpl = installInMemorySupabase(fixtures());
    await expect(callAction(updateBookingStatus(id, "Approved"))).resolves.toEqual({
      success: true,
    });
    expect(sendEmail).toHaveBeenCalledWith({
      templateId: "template",
      clinicId: clinic,
      to: "alice@example.com",
      recipientName: "Alice",
      resolverIds: { id_booking: id },
    });
    expect(withTpl.calls.filter((c) => c.table === "bookings")).toHaveLength(2);

    vi.clearAllMocks();
    vi.mocked(getCurrentStaff).mockResolvedValue(makeStaffContext());
    vi.mocked(getEmailTemplate).mockResolvedValueOnce(null);
    const noTpl = installInMemorySupabase(fixtures());
    await expect(callAction(updateBookingStatus(id, "Approved"))).resolves.toEqual({
      success: true,
    });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(noTpl.calls.filter((c) => c.table === "bookings")).toHaveLength(1);
  });

  it("S1.2.2:T9 [NG] keeps the approval and returns success when recipient lookup fails or sendEmail rejects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getEmailTemplate).mockResolvedValue(makeEmailTemplate("template"));
    const lookupFails = installInMemorySupabase(fixtures(), {
      errorForCall: (call) =>
        call.table === "bookings" && call.operation === "select"
          ? "oops"
          : null,
    });
    await expect(callAction(updateBookingStatus(id, "Approved"))).resolves.toEqual({
      success: true,
    });
    expect(lookupFails.tables.bookings[0].status).toBe("Approved");
    expect(sendEmail).not.toHaveBeenCalled();

    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("delivery failed"));
    const sendFails = installInMemorySupabase(fixtures());
    await expect(callAction(updateBookingStatus(id, "Approved"))).resolves.toEqual({
      success: true,
    });
    expect(sendFails.tables.bookings[0].status).toBe("Approved");
  });

  it("S1.2.3:T4 [OK] chooses booking_declined template and sends when present or skips when missing", async () => {
    for (const updated of [false, true]) {
      vi.mocked(sendEmail).mockClear();
      vi.mocked(getEmailTemplate).mockResolvedValueOnce(
        makeEmailTemplate("template", "booking_declined"),
      );
      const data = fixtures();
      data.bookings[0].is_updated = updated;
      installInMemorySupabase(data);

      await expect(
        callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
      ).resolves.toEqual({
        success: true,
      });
      expect(getEmailTemplate).toHaveBeenCalledWith("booking_declined", clinic);
      expect(sendEmail).toHaveBeenCalledWith({
        templateId: "template",
        clinicId: clinic,
        to: "alice@example.com",
        recipientName: "Alice",
        resolverIds: { id_booking: id },
      });
    }

    vi.mocked(sendEmail).mockClear();
    vi.mocked(getEmailTemplate).mockResolvedValueOnce(null);
    installInMemorySupabase(fixtures());

    await expect(
      callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
    ).resolves.toEqual({
      success: true,
    });
    expect(getEmailTemplate).toHaveBeenCalledWith("booking_declined", clinic);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("S1.2.3:T8 [NG] keeps the rejection and returns success when sendEmail fails after decline", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getEmailTemplate).mockResolvedValue(
      makeEmailTemplate("template", "booking_declined"),
    );
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("delivery failed"));
    const db = installInMemorySupabase(fixtures());

    await expect(
      callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
    ).resolves.toEqual({ success: true });
    expect(db.tables.bookings[0].status).toBe("Rejected");
  });

  it("S1.2.3:T5 [OK] persists Rejected status and returns success", async () => {
    vi.mocked(getEmailTemplate).mockResolvedValue(null);
    const db = installInMemorySupabase(fixtures());
    await expect(
      callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
    ).resolves.toEqual({
      success: true,
    });
    expect(db.tables.bookings[0].status).toBe("Rejected");
  });

  it("S1.2.3:T9 [NG] reports DB update error before template lookup or email", async () => {
    installInMemorySupabase(fixtures(), {
      errors: { "bookings:update": "oops" },
    });
    await expect(
      callAction(updateBookingStatus(id, "Rejected", "Doctor unavailable")),
    ).rejects.toThrow(
      "Unable to update booking status.",
    );
    expect(getEmailTemplate).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("S1.2.4:T2 [OK] updates a same-clinic pending booking and returns success", async () => {
    const db = installInMemorySupabase(fixtures());
    await expect(
      callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
    ).resolves.toEqual({ success: true });
    expect(db.tables.bookings[0].is_updated).toBe(true);
  });

  it.each([
    { variant: "other clinic", clinic_id: "other", status: "Pending", error: "Booking not found." },
    { variant: "not pending", clinic_id: clinic, status: "Approved", error: "Only pending bookings can be edited." },
  ])(
    "S1.2.4:T9 [NG] rejects edit for $variant without updating",
    async ({ clinic_id, status, error }) => {
      const data = fixtures();
      data.bookings[0].clinic_id = clinic_id;
      data.bookings[0].status = status;
      const beforeBooking = { ...data.bookings[0] };
      const beforeServices = data.booking_services.map((row) => ({ ...row }));
      const db = installInMemorySupabase(data);

      await expect(
        callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
      ).rejects.toThrow(error);
      expect(db.calls.some((c) => c.operation === "update")).toBe(false);
      expect(db.tables.bookings[0]).toEqual(beforeBooking);
      expect(db.tables.booking_services).toEqual(beforeServices);
    },
  );

  it("S1.2.4:T15 [NG] rejects unauthorized or missing-permission edit leaving DB unchanged", async () => {
    for (const ctx of [
      { user: null, staff: null } as unknown as ReturnType<typeof makeStaffContext>,
      makePlatformAdminContext(),
      makeStaffContext({ clinic_id: "" }),
    ]) {
      vi.mocked(getCurrentStaff).mockResolvedValueOnce(ctx);
      await expect(
        callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
      ).rejects.toThrow("You are not authorized to access clinic bookings.");
    }
    expect(createSupabaseAdmin).not.toHaveBeenCalled();

    const db = installInMemorySupabase({
      ...fixtures(),
      ...makePermissionTables(["booking.view"]),
    });
    const beforeBooking = { ...db.tables.bookings[0] };
    const beforeServices = db.tables.booking_services.map((row) => ({ ...row }));
    vi.mocked(getCurrentStaff).mockResolvedValueOnce(
      makeStaffContext({ clinic_role: "staff" }),
    );
    await expect(
      callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
    ).rejects.toThrow(
      'You do not have permission ("booking.update") to perform this action.',
    );
    expect(db.tables.bookings[0]).toEqual(beforeBooking);
    expect(db.tables.booking_services).toEqual(beforeServices);
  });

  it("S1.2.4:T3 [OK] returns active clinic edit options and assignment overrides", async () => {
    const data = fixtures();
    data.doctor_branch_services.push({
      doctor_branch_id: "assignment",
      service_id: "secondary",
      price_override: null,
      duration_override: null,
    });
    const db = installInMemorySupabase(data);

    expect(await callAction(getBookingEditOptions())).toEqual({
      branches: [{ id: branch, name: "Main" }],
      services: [
        { id: service, name: "Consult", durationMinutes: 30, price: 100 },
        { id: unassignedService, name: "Unassigned Svc", durationMinutes: 30, price: 100 },
      ],
      doctors: [
        {
          id: doctor,
          name: "Dr A",
          branchServices: [
            { branchId: branch, serviceId: service, price: 120, durationMinutes: 30 },
            { branchId: branch, serviceId: "secondary", price: null, durationMinutes: null },
          ],
          workingHoursByBranch: {
            [branch]: [
              { dayOfWeek: 2, startTime: "09:00", endTime: "17:00" },
              { dayOfWeek: 4, startTime: "09:00", endTime: "17:00" },
            ],
          },
          unavailableTimes: [],
        },
        {
          id: unassignedDoctor,
          name: "Dr Unassigned",
          branchServices: [],
          workingHoursByBranch: {},
          unavailableTimes: [],
        },
      ],
    });
    for (const table of ["branches", "services", "doctors"]) {
      expect(db.calls.find((c) => c.table === table)?.filters).toEqual(
        expect.arrayContaining([
          ["eq", "clinic_id", clinic],
          ["eq", "status", "Active"],
        ]),
      );
    }
  });

  it("S1.2.5:T2 [OK] loads active clinic options and assignment overrides for create mode", async () => {
    installInMemorySupabase(fixtures());
    const result = await callAction(getBookingEditOptions());
    expect(result.branches).toEqual([{ id: branch, name: "Main" }]);
    expect(result.doctors[0].branchServices[0]).toMatchObject({
      branchId: branch,
      serviceId: service,
      price: 120,
      durationMinutes: 30,
    });
  });

  it("S1.2.4:T5 [OK] trims and normalizes valid patient data on edit", async () => {
    const db = installInMemorySupabase(fixtures());
    await expect(
      callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
    ).resolves.toEqual({ success: true });
    expect(db.tables.bookings[0]).toMatchObject({
      patient_full_name: "Alice",
      patient_email: "alice@example.com",
      patient_phone: "123",
      patient_notes: "note",
    });
  });

  it.each<[Partial<CreateBookingInput> & { clinicEditReason?: string }, string]>([
    [{ clinicEditReason: "" }, "Please provide a reason for editing this booking."],
    [{ clinicEditReason: "   " }, "Please provide a reason for editing this booking."],
    [{ clinicEditReason: "x".repeat(1001) }, "Clinic edit reason cannot exceed 1,000 characters."],
    [{ services: [] }, "Please add at least one service."],
    [{ patient: { ...validInput().patient, fullName: "" } }, "Please enter a valid patient name."],
    [{ patient: { ...validInput().patient, fullName: "x".repeat(151) } }, "Please enter a valid patient name."],
    [{ patient: { ...validInput().patient, email: "bad" } }, "Please enter a valid email address."],
    [{ patient: { ...validInput().patient, phone: "" } }, "Please enter a valid phone number."],
    [{ patient: { ...validInput().patient, phone: "x".repeat(41) } }, "Please enter a valid phone number."],
    [{ patient: { ...validInput().patient, notes: "x".repeat(1001) } }, "Notes cannot exceed 1,000 characters."],
    [{ date: "bad" }, "Please select a valid appointment date."],
    [{ date: "2020-01-01" }, "Please select today or a future date."],
    [{ date: "2030-01-01", services: [{ serviceId: service, doctorId: doctor, time: "9:00 AM" }] }, "Please select a future appointment time."],
    [{ services: [{ serviceId: service, doctorId: doctor, time: "25:00" }] }, "Please select a valid appointment time."],
    [{ branchId: "123e4567-e89b-12d3-a456-426614174005" }, "One of your selections is no longer available."],
    [{ services: [{ serviceId: "123e4567-e89b-12d3-a456-426614174005", doctorId: doctor, time: "9:00 AM" }] }, "One of your selections is no longer available."],
    [{ services: [{ serviceId: service, doctorId: "123e4567-e89b-12d3-a456-426614174005", time: "9:00 AM" }] }, "One of your selections is no longer available."],
  ])(
    "S1.2.4:T10 [NG] rejects invalid edit payload ($1)",
    async (changes, error) => {
      const db = installInMemorySupabase(fixtures());
      const beforeBooking = { ...db.tables.bookings[0] };
      await expect(
        callAction(updatePendingBooking({ bookingId: id, ...validEditInput(changes) })),
      ).rejects.toThrow(error);
      expect(db.calls.some((c) => c.operation === "update")).toBe(false);
      expect(db.tables.bookings[0]).toEqual(beforeBooking);
    },
  );

  it("S1.2.4:T6 [OK] excludes self and cancelled/rejected bookings while accepting adjacent slots", async () => {
    const data = fixtures();
    data.bookings.push(
      bookingRow({ id: "rejected", status: "Rejected" }),
      bookingRow({ id: "cancelled", status: "Cancelled" }),
    );
    data.booking_services.push(
      serviceRow({ id: "bs-rej", booking_id: "rejected", appointment_time: "11:00:00" }),
      serviceRow({ id: "bs-can", booking_id: "cancelled", appointment_time: "11:00:00" }),
    );
    const db = installInMemorySupabase(data);

    for (const time of ["9:00 AM", "9:30 AM", "11:00 AM"]) {
      await expect(
        callAction(updatePendingBooking({
          bookingId: id,
          ...validEditInput({ services: [{ serviceId: service, doctorId: doctor, time }] }),
        })),
      ).resolves.toEqual({ success: true });
    }

    const query = db.calls.find(
      (c) =>
        c.table === "booking_services" &&
        c.filters.some((f) => f[0] === "neq"),
    );
    expect(query?.filters).toEqual(
      expect.arrayContaining([
        ["neq", "booking_id", id],
        ["not", "bookings.status", "in", '("Rejected","Cancelled")'],
      ]),
    );
  });

  it("S1.2.4:T11 [NG] rejects edit overlapping another active booking", async () => {
    const data = fixtures();
    data.bookings.push(bookingRow({ id: "busy", status: "Approved" }));
    data.booking_services.push(
      serviceRow({ id: "bs-busy", booking_id: "busy", appointment_time: "10:00:00" }),
    );
    const db = installInMemorySupabase(data);

    await expect(
      callAction(updatePendingBooking({
        bookingId: id,
        ...validEditInput({ services: [{ serviceId: service, doctorId: doctor, time: "10:00 AM" }] }),
      })),
    ).rejects.toThrow("This appointment time is no longer available.");
    expect(db.calls.some((c) => c.operation === "update")).toBe(false);
  });

  it("S1.2.4:T7 [OK] persists normalized details and replaces booking_services on edit", async () => {
    const data = fixtures();
    data.bookings[0] = bookingRow({
      patient_full_name: "Old",
      patient_email: "old@example.com",
      patient_phone: "999",
      patient_notes: "old",
      appointment_date: "2030-01-02",
    });
    const db = installInMemorySupabase(data);

    await expect(
      callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
    ).resolves.toEqual({ success: true });
    expect(db.tables.bookings[0]).toMatchObject({
      patient_full_name: "Alice",
      patient_email: "alice@example.com",
      patient_phone: "123",
      patient_notes: "note",
      appointment_date: "2030-01-03",
      clinic_edit_reason: "Rescheduled by clinic",
      is_updated: true,
    });
    expect(db.tables.booking_services).toHaveLength(1);
    expect(db.tables.booking_services[0]).toMatchObject({
      booking_id: id,
      service_id: service,
      doctor_id: doctor,
      appointment_time: "09:00:00",
      service_name: "Consult",
      service_price: 120,
      service_duration: 30,
    });
  });

  it("S1.2.4:T12 [NG] reports database error on booking update", async () => {
    installInMemorySupabase(fixtures(), {
      errors: { "bookings:update": "oops" },
    });
    await expect(
      callAction(updatePendingBooking({ bookingId: id, ...validEditInput() })),
    ).rejects.toThrow("Unable to save booking changes.");
  });

  it.each<[Partial<CreateBookingInput>, string]>([
    [{ branchId: "bad" }, "Please select a valid branch."],
    [{ services: [] }, "Please add at least one service."],
    [{ services: [{ serviceId: "bad", doctorId: doctor, time: "9:00 AM" }] }, "Please select valid details for every service."],
    [{ services: [{ serviceId: service, doctorId: "bad", time: "9:00 AM" }] }, "Please select valid details for every service."],
    [{ patient: { ...validInput().patient, fullName: "" } }, "Please enter a valid patient name."],
    [{ patient: { ...validInput().patient, fullName: "x".repeat(151) } }, "Please enter a valid patient name."],
    [{ patient: { ...validInput().patient, email: "bad" } }, "Please enter a valid email address."],
    [{ patient: { ...validInput().patient, phone: "" } }, "Please enter a valid phone number."],
    [{ patient: { ...validInput().patient, phone: "x".repeat(41) } }, "Please enter a valid phone number."],
    [{ patient: { ...validInput().patient, notes: "x".repeat(1001) } }, "Notes cannot exceed 1,000 characters."],
    [{ date: "bad" }, "Please select a valid appointment date."],
    [{ services: [{ serviceId: service, doctorId: doctor, time: "bad" }] }, "Please select a valid appointment time."],
    [{ branchId: "123e4567-e89b-12d3-a456-426614174005" }, "One of your selections is no longer available."],
    [{ branchId: "inactive-b" }, "Please select a valid branch."],
    [{ services: [{ serviceId: "inactive-s", doctorId: doctor, time: "9:00 AM" }] }, "Please select valid details for every service."],
    [{ services: [{ serviceId: service, doctorId: "inactive-d", time: "9:00 AM" }] }, "Please select valid details for every service."],
    [{ services: [{ serviceId: service, doctorId: unassignedDoctor, time: "9:00 AM" }] }, "This doctor does not offer the selected service at this branch."],
    [{ services: [{ serviceId: unassignedService, doctorId: doctor, time: "9:00 AM" }] }, "This doctor does not offer the selected service at this branch."],
  ])(
    "S1.2.5:T4 [NG] rejects invalid create input ($1) without inserting",
    async (changes, error) => {
      const db = installInMemorySupabase(fixtures());
      await expect(callAction(createBooking(validInput(changes)))).rejects.toThrow(error);
      expect(db.calls.some((c) => c.operation === "insert")).toBe(false);
    },
  );

  it("S1.2.5:T13 [NG] rejects unauthorized, missing-permission, or cross-clinic create without inserting", async () => {
    for (const ctx of [
      { user: null, staff: null } as unknown as ReturnType<typeof makeStaffContext>,
      makePlatformAdminContext(),
      makeStaffContext({ clinic_id: "" }),
    ]) {
      vi.mocked(getCurrentStaff).mockResolvedValueOnce(ctx);
      await expect(callAction(createBooking(validInput()))).rejects.toThrow(
        "You are not authorized to access clinic bookings.",
      );
    }
    expect(createSupabaseAdmin).not.toHaveBeenCalled();

    const data = fixtures();
    data.bookings = [];
    data.booking_services = [];
    const noPermDb = installInMemorySupabase({
      ...data,
      ...makePermissionTables(["booking.view"]),
    });
    vi.mocked(getCurrentStaff).mockResolvedValueOnce(
      makeStaffContext({ clinic_role: "staff" }),
    );
    await expect(callAction(createBooking(validInput()))).rejects.toThrow(
      'You do not have permission ("booking.create") to perform this action.',
    );
    expect(noPermDb.tables.bookings).toHaveLength(0);
    expect(noPermDb.tables.booking_services).toHaveLength(0);

    const tenantDb = installInMemorySupabase(data);
    await expect(
      callAction(createBooking(
        validInput({
          branchId: otherClinicBranch,
          services: [
            { serviceId: otherClinicService, doctorId: otherClinicDoctor, time: "9:00 AM" },
          ],
        }),
      )),
    ).rejects.toThrow("One of your selections is no longer available.");
    expect(tenantDb.tables.bookings).toHaveLength(0);
    expect(tenantDb.tables.booking_services).toHaveLength(0);
  });

  it("S1.2.5:T5 [NG] rejects out-of-hours and elapsed Manila times", async () => {
    const db = installInMemorySupabase(fixtures());

    await expect(
      callAction(createBooking(validInput({ services: [{ serviceId: service, doctorId: doctor, time: "8:00 AM" }] }))),
    ).rejects.toThrow("The selected time is outside the doctor's working hours.");
    await expect(
      callAction(createBooking(validInput({ date: "2030-01-01", services: [{ serviceId: service, doctorId: doctor, time: "9:00 AM" }] }))),
    ).rejects.toThrow("Please select a future appointment time.");
    expect(db.calls.some((c) => c.operation === "insert")).toBe(false);
  });

  it("S1.2.5:T6 [OK] permits adjacent slots and slots occupied only by Rejected/Cancelled bookings", async () => {
    const data = fixtures();
    data.bookings = [
      bookingRow({ id: "busy", status: "Approved" }),
      bookingRow({ id: "rejected", status: "Rejected" }),
      bookingRow({ id: "cancelled", status: "Cancelled" }),
    ];
    data.booking_services = [
      serviceRow({ id: "bs-busy", booking_id: "busy", appointment_time: "10:00:00" }),
      serviceRow({ id: "bs-rej", booking_id: "rejected", appointment_time: "11:00:00" }),
      serviceRow({ id: "bs-can", booking_id: "cancelled", appointment_time: "11:00:00" }),
    ];
    const db = installInMemorySupabase(data);

    for (const time of ["9:30 AM", "11:00 AM"]) {
      await expect(
        callAction(createBooking(validInput({ services: [{ serviceId: service, doctorId: doctor, time }] }))),
      ).resolves.toMatchObject({ success: true });
    }
    expect(
      db.calls.find((c) => c.table === "booking_services" && c.selected?.includes("bookings!inner"))?.filters,
    ).toContainEqual(["not", "bookings.status", "in", '("Rejected","Cancelled")']);
  });

  it("S1.2.5:T9 [NG] rejects create overlapping an active booking", async () => {
    const data = fixtures();
    data.bookings = [bookingRow({ id: "busy", status: "Approved" })];
    data.booking_services = [
      serviceRow({ id: "bs-busy", booking_id: "busy", appointment_time: "10:00:00" }),
    ];
    const db = installInMemorySupabase(data);

    await expect(
      callAction(createBooking(validInput({ services: [{ serviceId: service, doctorId: doctor, time: "10:00 AM" }] }))),
    ).rejects.toThrow("This appointment time is no longer available.");
    expect(db.calls.some((c) => c.operation === "insert")).toBe(false);
  });

  it("S1.2.5:T7 [OK] inserts normalized pending booking and booking_services", async () => {
    const data = fixtures();
    data.bookings = [];
    data.booking_services = [];
    const db = installInMemorySupabase(data);

    const result = await callAction(createBooking(validInput()));
    expect(result.success).toBe(true);
    expect(result.bookingId).toBeTruthy();
    expect(db.tables.bookings[0]).toMatchObject({
      clinic_id: clinic,
      branch_id: branch,
      patient_full_name: "Alice",
      patient_email: "alice@example.com",
      patient_phone: "123",
      patient_notes: "note",
      appointment_date: "2030-01-03",
      status: "Pending",
      is_updated: false,
    });
    expect(db.tables.booking_services[0]).toMatchObject({
      booking_id: result.bookingId,
      service_id: service,
      doctor_id: doctor,
      appointment_time: "09:00:00",
      service_name: "Consult",
      service_price: 120,
      service_duration: 30,
    });
  });

  it("S1.2.5:T10 [NG] reports database error on booking insert", async () => {
    installInMemorySupabase(fixtures(), {
      errors: { "bookings:insert": "oops" },
    });
    await expect(
      callAction(createBooking(validInput({ services: [{ serviceId: service, doctorId: doctor, time: "10:00 AM" }] }))),
    ).rejects.toThrow("Unable to create booking.");
  });
});
