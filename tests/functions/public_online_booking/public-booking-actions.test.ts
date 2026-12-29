// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/render-email-template", () => ({
  getEmailTemplate: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-forwarded-for": "203.0.113.7" })),
}));

import {
  checkExistingPublicBooking,
  createPublicBooking,
  getAvailableBookingSlots,
  getPublicBookingOptions,
  type CreateBookingInput,
} from "@/app/book-an-appointment/actions";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getEmailTemplate } from "@/lib/email/render-email-template";
import { resetRateLimits } from "@/lib/booking/rate-limit";
import { createInMemorySupabase, installInMemorySupabase } from "./supabase-double";
import { callAction } from "@/tests/helpers/action-result";

type EmailTemplateResult = NonNullable<Awaited<ReturnType<typeof getEmailTemplate>>>;

function makeEmailTemplate(id: string): EmailTemplateResult {
  return {
    id,
    clinic_id: null,
    code: "booking_received",
    name: "Booking Received",
    subject: "Booking Received",
    body: "<p>Booking received</p>",
    is_active: true,
  };
}

const clinicId = "123e4567-e89b-12d3-a456-426614174000";
const branchId = "123e4567-e89b-12d3-a456-426614174001";
const serviceId = "123e4567-e89b-12d3-a456-426614174002";
const doctorId = "123e4567-e89b-12d3-a456-426614174003";
const assignmentId = "123e4567-e89b-12d3-a456-426614174004";
const otherBranchId = "123e4567-e89b-12d3-a456-426614174005";
const otherServiceId = "123e4567-e89b-12d3-a456-426614174006";
const otherDoctorId = "123e4567-e89b-12d3-a456-426614174007";
const futureDate = "2026-02-03"; // Tuesday (day_of_week = 2)

const openingHours = {
  Monday: { open: true, start: "09:00", end: "17:00" },
  Tuesday: { open: true, start: "09:00", end: "17:00" },
  Wednesday: { open: true, start: "09:00", end: "17:00" },
  Thursday: { open: true, start: "09:00", end: "17:00" },
  Friday: { open: true, start: "09:00", end: "17:00" },
};

function baseTables(overrides: {
  clinicStatus?: string;
  clinicTrialEndsAt?: string | null;
  branches?: Record<string, unknown>[];
  services?: Record<string, unknown>[];
  doctors?: Record<string, unknown>[];
  doctor_branches?: Record<string, unknown>[];
  doctor_branch_services?: Record<string, unknown>[];
  doctor_working_hours?: Record<string, unknown>[];
  bookings?: Record<string, unknown>[];
  booking_services?: Record<string, unknown>[];
} = {}) {
  return {
    clinics: [
      {
        id: clinicId,
        name: "Harbor Clinic",
        status: overrides.clinicStatus ?? "active",
        trial_ends_at: overrides.clinicTrialEndsAt ?? null,
        logo_url: "",
      },
    ],
    branches: overrides.branches ?? [
      {
        id: branchId,
        clinic_id: clinicId,
        name: "Central",
        address: "10 Main Street",
        opening_hours: openingHours,
        status: "Active",
      },
    ],
    services: overrides.services ?? [
      {
        id: serviceId,
        clinic_id: clinicId,
        name: "Consultation",
        duration: 30,
        rate: 850,
        status: "Active",
      },
    ],
    doctors: overrides.doctors ?? [
      {
        id: doctorId,
        clinic_id: clinicId,
        name: "Mira Santos",
        specialty: "Cardiology",
        status: "Active",
      },
      {
        id: otherDoctorId,
        clinic_id: clinicId,
        name: "Kai Lee",
        specialty: null,
        status: "Active",
      },
    ],
    doctor_branches: overrides.doctor_branches ?? [
      { id: assignmentId, clinic_id: clinicId, doctor_id: doctorId, branch_id: branchId },
      { id: "second-assignment", clinic_id: clinicId, doctor_id: otherDoctorId, branch_id: branchId },
    ],
    doctor_branch_services: overrides.doctor_branch_services ?? [
      {
        doctor_branch_id: assignmentId,
        service_id: serviceId,
        price_override: null,
        duration_override: null,
      },
      {
        doctor_branch_id: "second-assignment",
        service_id: serviceId,
        price_override: null,
        duration_override: null,
      },
    ],
    doctor_working_hours: overrides.doctor_working_hours ?? [
      {
        doctor_branch_id: assignmentId,
        day_of_week: 2, // Tuesday 2026-02-03
        start_time: "09:00",
        end_time: "17:00",
      },
      {
        doctor_branch_id: assignmentId,
        day_of_week: 1, // Monday 2026-02-02
        start_time: "10:00",
        end_time: "13:00",
      },
    ],
    bookings: overrides.bookings ?? [],
    booking_services: overrides.booking_services ?? [],
  };
}

function validBooking(overrides: Partial<CreateBookingInput> = {}): CreateBookingInput {
  return {
    clinicId,
    branchId,
    date: futureDate,
    services: overrides.services ?? [
      { serviceId, doctorId, time: "10:00 AM" },
    ],
    patient: {
      fullName: "  Alex Patient  ",
      email: "  Alex.Patient@Example.com ",
      phone: "  0917 123 4567  ",
      notes: "  Follow-up  ",
      ...overrides.patient,
    },
    ...(overrides.clinicId !== undefined ? { clinicId: overrides.clinicId } : {}),
    ...(overrides.branchId !== undefined ? { branchId: overrides.branchId } : {}),
    ...(overrides.date !== undefined ? { date: overrides.date } : {}),
  };
}

describe("public booking server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
    vi.mocked(getEmailTemplate)
      .mockReset()
      .mockResolvedValue(makeEmailTemplate("tpl-booking-received"));
    vi.mocked(sendEmail).mockReset().mockResolvedValue({
      success: true,
      emailId: "email-1",
      status: "sent",
    });
    vi.useFakeTimers();
    // 2026-02-02 11:30 Asia/Manila (UTC+8)
    vi.setSystemTime(new Date("2026-02-02T03:30:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["active", "TRIAL"])(
    "S1.1.1:T2 [OK] serves %s clinics and scopes active options to the clinic",
    async (status) => {
      const { calls } = installInMemorySupabase(baseTables({ clinicStatus: status }));

      const result = await callAction(getPublicBookingOptions(clinicId));
      expect(result.clinicId).toBe(clinicId);

      for (const table of ["branches", "services", "doctors"]) {
        const query = calls.find((call) => call.table === table)!;
        expect(query.filters).toContainEqual(["eq", "clinic_id", clinicId]);
        expect(query.filters).toContainEqual(["eq", "status", "Active"]);
      }
    },
  );

  it("S1.1.1:T13 [NG] rejects suspended or inactive clinics", async () => {
    installInMemorySupabase(baseTables({ clinicStatus: "suspended" }));
    await expect(callAction(getPublicBookingOptions(clinicId))).rejects.toThrow(
      "currently unavailable",
    );
  });

  it("S1.1.1:T3 [NG] rejects a malformed clinic id before creating Supabase", async () => {
    await expect(callAction(getPublicBookingOptions("not-a-clinic-id"))).rejects.toThrow(
      "booking link",
    );
    expect(createSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("S1.1.1:T4 [OK] maps branch hours, services, and doctor display data", async () => {
    installInMemorySupabase(baseTables());
    const result = await callAction(getPublicBookingOptions(clinicId));

    expect(result.branches[0]).toEqual({
      id: branchId,
      name: "Central",
      address: "10 Main Street",
      hours: "Mon, Tue, Wed, Thu, Fri · 09:00 AM – 05:00 PM",
      amenities: [],
    });
    expect(result.services[0]).toMatchObject({
      name: "Consultation",
      description: "",
      durationMinutes: 30,
      price: 850,
      category: "Clinic service",
    });
    expect(result.doctors[0]).toMatchObject({
      name: "Kai Lee",
      title: "Doctor",
      initials: "KL",
    });
    expect(result.doctors[1]).toMatchObject({
      name: "Mira Santos",
      title: "Cardiology",
      initials: "MS",
      availability: "Availability depends on the selected schedule.",
    });
  });

  it("S1.1.1:T5 [OK] falls back for missing or unusable branch hours", async () => {
    for (const [hours, expected] of [
      [null, "Please contact the clinic for opening hours."],
      [{ Tuesday: { open: false, start: "09:00", end: "17:00" } }, "Contact clinic for hours"],
    ] as const) {
      installInMemorySupabase(
        baseTables({
          branches: [
            {
              id: branchId,
              clinic_id: clinicId,
              name: "Central",
              address: "",
              opening_hours: hours,
              status: "Active",
            },
          ],
        }),
      );
      const result = await callAction(getPublicBookingOptions(clinicId));
      expect(result.branches[0].hours).toBe(expected);
    }
  });

  it("S1.1.1:T6 [OK] retains assignment overrides and derives doctor branch/service ids", async () => {
    const secondAssignmentId = "123e4567-e89b-12d3-a456-426614174008";
    installInMemorySupabase(
      baseTables({
        branches: [
          {
            id: branchId,
            clinic_id: clinicId,
            name: "Central",
            address: "10 Main Street",
            opening_hours: openingHours,
            status: "Active",
          },
          {
            id: otherBranchId,
            clinic_id: clinicId,
            name: "North",
            address: "20 North Road",
            opening_hours: openingHours,
            status: "Active",
          },
        ],
        doctor_branches: [
          { id: assignmentId, clinic_id: clinicId, doctor_id: doctorId, branch_id: branchId },
          { id: secondAssignmentId, clinic_id: clinicId, doctor_id: doctorId, branch_id: otherBranchId },
        ],
        doctor_branch_services: [
          {
            doctor_branch_id: assignmentId,
            service_id: serviceId,
            price_override: "925",
            duration_override: "45",
          },
          {
            doctor_branch_id: assignmentId,
            service_id: otherServiceId,
            price_override: null,
            duration_override: null,
          },
          {
            doctor_branch_id: secondAssignmentId,
            service_id: serviceId,
            price_override: null,
            duration_override: null,
          },
        ],
      }),
    );

    const result = await callAction(getPublicBookingOptions(clinicId));

    expect(result.services[0]).toMatchObject({ price: 850, durationMinutes: 30 });
    const mira = result.doctors.find((d) => d.name === "Mira Santos");
    expect(mira).toMatchObject({
      branchIds: [branchId, otherBranchId],
      serviceIds: [serviceId, otherServiceId],
      branchServices: [
        { branchId, serviceId, price: 925, durationMinutes: 45 },
        { branchId, serviceId: otherServiceId, price: null, durationMinutes: null },
        { branchId: otherBranchId, serviceId, price: null, durationMinutes: null },
      ],
    });
  });

  it("S1.1.2:T1 [OK] validates dates against Manila today and accepts today or a future date", async () => {
    installInMemorySupabase(baseTables());
    await expect(
      callAction(getAvailableBookingSlots({
        clinicId,
        branchId,
        serviceId,
        doctorId,
        date: "2026-02-02",
      })),
    ).resolves.toContain("12:00 PM");

    await expect(
      callAction(getAvailableBookingSlots({
        clinicId,
        branchId,
        serviceId,
        doctorId,
        date: futureDate,
      })),
    ).resolves.toContain("10:00 AM");
  });

  it.each(["2026-02-01", "02/03/2026", "2026-02-30"])(
    "S1.1.2:T16 [NG] rejects invalid or past date %s",
    async (date) => {
      await expect(
        callAction(getAvailableBookingSlots({
          clinicId,
          branchId,
          serviceId,
          doctorId,
          date,
        })),
      ).rejects.toThrow(/valid appointment date|today or a future date/);
    },
  );

  it("S1.1.2:T3 [NG] rejects malformed or unavailable slot selections", async () => {
    const invalid = { clinicId, branchId, serviceId, doctorId, date: futureDate };
    installInMemorySupabase(baseTables());
    await expect(
      callAction(getAvailableBookingSlots({ ...invalid, branchId: "bad" })),
    ).rejects.toThrow("valid branch");
    expect(createSupabaseAdmin).not.toHaveBeenCalled();

    installInMemorySupabase({ ...baseTables(), clinics: [] });
    await expect(callAction(getAvailableBookingSlots(invalid))).rejects.toThrow("unavailable");

    for (const tables of [
      baseTables({ branches: [] }),
      baseTables({ doctors: [] }),
      baseTables({ services: [] }),
    ]) {
      installInMemorySupabase(tables);
      await expect(callAction(getAvailableBookingSlots(invalid))).rejects.toThrow(
        "no longer available",
      );
    }

    installInMemorySupabase(
      baseTables({
        doctor_branches: [
          { id: assignmentId, clinic_id: clinicId, doctor_id: doctorId, branch_id: otherBranchId },
        ],
      }),
    );
    await expect(callAction(getAvailableBookingSlots(invalid))).rejects.toThrow(
      "does not offer the selected service at this branch",
    );

    installInMemorySupabase(
      baseTables({
        doctor_branch_services: [
          {
            doctor_branch_id: assignmentId,
            service_id: otherServiceId,
            price_override: null,
            duration_override: null,
          },
        ],
      }),
    );
    await expect(callAction(getAvailableBookingSlots(invalid))).rejects.toThrow(
      "does not offer",
    );
  });

  it("S1.1.2:T4 [OK] generates fitting 15-minute increment slots in each working range", async () => {
    installInMemorySupabase(
      baseTables({
        doctor_working_hours: [
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "09:00", end_time: "12:00" },
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "14:00", end_time: "17:00" },
        ],
      }),
    );

    const slots = await callAction(getAvailableBookingSlots({
      clinicId,
      branchId,
      serviceId,
      doctorId,
      date: futureDate,
    }));

    expect(slots).toEqual([
      "9:00 AM", "9:15 AM", "9:30 AM", "9:45 AM",
      "10:00 AM", "10:15 AM", "10:30 AM", "10:45 AM",
      "11:00 AM", "11:15 AM", "11:30 AM",
      "2:00 PM", "2:15 PM", "2:30 PM", "2:45 PM",
      "3:00 PM", "3:15 PM", "3:30 PM", "3:45 PM",
      "4:00 PM", "4:15 PM", "4:30 PM",
    ]);
  });

  it("S1.1.2:T5 [OK] requires the entire 60-minute service to fit", async () => {
    installInMemorySupabase(
      baseTables({
        doctor_branch_services: [
          {
            doctor_branch_id: assignmentId,
            service_id: serviceId,
            price_override: null,
            duration_override: 60,
          },
        ],
        doctor_working_hours: [
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "10:00", end_time: "11:00" },
        ],
      }),
    );

    await expect(
      callAction(getAvailableBookingSlots({
        clinicId,
        branchId,
        serviceId,
        doctorId,
        date: futureDate,
      })),
    ).resolves.toEqual(["10:00 AM"]);
  });

  it("S1.1.2:T6 [OK] excludes elapsed same-day starts but retains future-day slots", async () => {
    installInMemorySupabase(
      baseTables({
        doctor_working_hours: [
          { doctor_branch_id: assignmentId, day_of_week: 1, start_time: "10:00", end_time: "13:00" },
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "10:00", end_time: "13:00" },
        ],
      }),
    );

    await expect(
      callAction(getAvailableBookingSlots({
        clinicId,
        branchId,
        serviceId,
        doctorId,
        date: "2026-02-02",
      })),
    ).resolves.toEqual(["11:45 AM", "12:00 PM", "12:15 PM", "12:30 PM"]);

    await expect(
      callAction(getAvailableBookingSlots({
        clinicId,
        branchId,
        serviceId,
        doctorId,
        date: futureDate,
      })),
    ).resolves.toContain("10:00 AM");
  });

  it("S1.1.2:T7 [OK] excludes overlaps and queries out rejected/cancelled bookings", async () => {
    const { calls } = installInMemorySupabase(
      baseTables({
        doctor_working_hours: [
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "10:00", end_time: "14:00" },
        ],
        bookings: [
          { id: "b-pending", clinic_id: clinicId, appointment_date: futureDate, status: "Pending" },
          { id: "b-approved", clinic_id: clinicId, appointment_date: futureDate, status: "Approved" },
          { id: "b-rejected", clinic_id: clinicId, appointment_date: futureDate, status: "Rejected" },
          { id: "b-cancelled", clinic_id: clinicId, appointment_date: futureDate, status: "Cancelled" },
          { id: "b-other", clinic_id: clinicId, appointment_date: futureDate, status: "Other" },
        ],
        booking_services: [
          { booking_id: "b-pending", doctor_id: doctorId, appointment_time: "10:00:00", service_duration: 30 },
          { booking_id: "b-approved", doctor_id: doctorId, appointment_time: "11:00:00", service_duration: 30 },
          { booking_id: "b-rejected", doctor_id: doctorId, appointment_time: "12:00:00", service_duration: 30 },
          { booking_id: "b-cancelled", doctor_id: doctorId, appointment_time: "12:30:00", service_duration: 30 },
          { booking_id: "b-other", doctor_id: doctorId, appointment_time: "13:00:00", service_duration: 30 },
        ],
      }),
    );

    const slots = await callAction(getAvailableBookingSlots({
      clinicId,
      branchId,
      serviceId,
      doctorId,
      date: futureDate,
    }));

    expect(slots).toContain("10:30 AM");
    expect(slots).toContain("12:00 PM");
    expect(slots).toContain("12:30 PM");
    expect(slots).not.toContain("10:00 AM");
    expect(slots).not.toContain("11:00 AM");
    expect(slots).not.toContain("1:00 PM");
    expect(
      calls.find((call) => call.table === "booking_services")?.filters,
    ).toContainEqual(["not", "bookings.status", "in", '("Rejected","Cancelled")']);
  });

  it("S1.1.2:T8 [OK] omits candidates overlapping even part of an existing booking", async () => {
    installInMemorySupabase(
      baseTables({
        doctor_branch_services: [
          {
            doctor_branch_id: assignmentId,
            service_id: serviceId,
            price_override: null,
            duration_override: 60,
          },
        ],
        doctor_working_hours: [
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "10:00", end_time: "17:00" },
        ],
        bookings: [
          { id: "b-1", clinic_id: clinicId, appointment_date: futureDate, status: "Approved" },
          { id: "b-2", clinic_id: clinicId, appointment_date: futureDate, status: "Pending" },
        ],
        booking_services: [
          { booking_id: "b-1", doctor_id: doctorId, appointment_time: "10:15:00", service_duration: 30 },
          { booking_id: "b-2", doctor_id: doctorId, appointment_time: "14:30:00", service_duration: 60 },
        ],
      }),
    );

    const slots = await callAction(getAvailableBookingSlots({
      clinicId,
      branchId,
      serviceId,
      doctorId,
      date: futureDate,
    }));

    expect(slots).not.toContain("10:00 AM");
    expect(slots).not.toContain("10:30 AM");
    expect(slots).not.toContain("2:00 PM");
    expect(slots).not.toContain("2:30 PM");
    expect(slots).not.toContain("3:00 PM");
    expect(slots).toContain("10:45 AM");
    expect(slots).toContain("11:00 AM");
    expect(slots).toContain("3:30 PM");
  });

  it("S1.1.3:T3 [OK] trims and normalizes patient fields while accepting maximum lengths", async () => {
    const { tables } = installInMemorySupabase(baseTables());
    const input = validBooking({
      patient: {
        fullName: `  ${"N".repeat(150)}  `,
        email: "  MAX@example.COM ",
        phone: "  +63 (917) 123-4567  ",
        notes: `  ${"x".repeat(1000)}  `,
      },
    });

    const result = await callAction(createPublicBooking(input));
    expect(result.success).toBe(true);
    expect(result.bookingId).toBeTruthy();
    expect(tables.bookings[0]).toMatchObject({
      patient_full_name: "N".repeat(150),
      patient_email: "max@example.com",
      patient_phone: "+63 (917) 123-4567",
      patient_notes: "x".repeat(1000),
    });
  });

  it.each([
    { patient: { fullName: "", email: "a@example.com", phone: "09171234567", notes: "" }, message: /enter your full name/ },
    { patient: { fullName: "  ", email: "a@example.com", phone: "09171234567", notes: "" }, message: /enter your full name/ },
    { patient: { fullName: "A", email: "a@example.com", phone: "09171234567", notes: "" }, message: /valid full name/ },
    { patient: { fullName: "N".repeat(151), email: "a@example.com", phone: "09171234567", notes: "" }, message: /valid full name/ },
    { patient: { fullName: "12345", email: "a@example.com", phone: "09171234567", notes: "" }, message: /valid full name/ },
    { patient: { fullName: "Alex", email: " ", phone: "09171234567", notes: "" }, message: /enter your email address/ },
    { patient: { fullName: "Alex", email: "bad-email", phone: "09171234567", notes: "" }, message: /valid email address/ },
    { patient: { fullName: "Alex", email: "a@example.com", phone: " ", notes: "" }, message: /enter your phone number/ },
    { patient: { fullName: "Alex", email: "a@example.com", phone: "abc", notes: "" }, message: /valid Philippine phone number/ },
    { patient: { fullName: "Alex", email: "a@example.com", phone: "0917 123 456", notes: "" }, message: /valid Philippine phone number/ },
    { patient: { fullName: "Alex", email: "a@example.com", phone: "+1 415 555 0100", notes: "" }, message: /valid Philippine phone number/ },
    { patient: { fullName: "Alex", email: "a@example.com", phone: "0917+1234567", notes: "" }, message: /valid Philippine phone number/ },
    { patient: { fullName: "Alex", email: "a@example.com", phone: "09171234567", notes: "x".repeat(1001) }, message: /Notes cannot exceed/ },
  ])(
    "S1.1.3:T4 [NG] rejects invalid patient boundary ($message) without inserting",
    async ({ patient, message }) => {
      const { tables } = installInMemorySupabase(baseTables());
      await expect(
        callAction(createPublicBooking(validBooking({ patient }))),
      ).rejects.toThrow(message);
      expect(tables.bookings).toHaveLength(0);
      expect(tables.booking_services).toHaveLength(0);
    },
  );

  it("S1.1.3:T5 [OK] stores empty notes as null and returns the inserted reference", async () => {
    for (const notes of ["", "   "]) {
      const { tables } = installInMemorySupabase(baseTables());
      const result = await callAction(createPublicBooking(
        validBooking({
          patient: {
            fullName: "Alex Patient",
            email: "alex@example.com",
            phone: "09171234567",
            notes,
          },
        }),
      ));
      expect(result).toMatchObject({ success: true });
      expect(tables.bookings[0]).toMatchObject({
        patient_full_name: "Alex Patient",
        patient_email: "alex@example.com",
        patient_phone: "09171234567",
        patient_notes: null,
      });
    }
  });

  it.each< { overrides: Partial<CreateBookingInput>; message: RegExp } >([
    { overrides: { services: [] }, message: /required booking details/ },
    {
      overrides: {
        patient: { fullName: "", email: "a@example.com", phone: "09171234567", notes: "" },
      },
      message: /full name/,
    },
    { overrides: { date: "2026-02-01" }, message: /today or a future date/ },
    { overrides: { date: "not-a-date" }, message: /valid appointment date/ },
    {
      overrides: {
        date: "2026-02-02",
        services: [{ serviceId, doctorId, time: "10:00 AM" }],
      },
      message: /already passed/,
    },
    {
      overrides: {
        services: [{ serviceId, doctorId, time: "25:00 PM" }],
      },
      message: /valid appointment time/,
    },
    { overrides: { branchId: otherBranchId }, message: /no longer available|not assigned/ },
    {
      overrides: {
        services: [{ serviceId: otherServiceId, doctorId, time: "10:00 AM" }],
      },
      message: /no longer available|does not offer/,
    },
    {
      overrides: {
        services: [
          {
            serviceId,
            doctorId: "123e4567-e89b-12d3-a456-426614174099",
            time: "10:00 AM",
          },
        ],
      },
      message: /no longer available|not assigned|does not offer/,
    },
  ])(
    "S1.1.4:T4 [NG] revalidates input ($message) before inserting",
    async ({ overrides, message }) => {
      const { tables } = installInMemorySupabase(baseTables());
      await expect(callAction(createPublicBooking(validBooking(overrides)))).rejects.toThrow(
        message,
      );
      expect(tables.bookings).toHaveLength(0);
      expect(tables.booking_services).toHaveLength(0);
    },
  );

  it("S1.1.4:T5 [NG] rejects a slot outside working hours or overlapping a booking", async () => {
    installInMemorySupabase(
      baseTables({
        doctor_working_hours: [
          { doctor_branch_id: assignmentId, day_of_week: 2, start_time: "11:00", end_time: "12:00" },
        ],
      }),
    );
    await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
      /outside the doctor's working hours/,
    );

    const { tables } = installInMemorySupabase(
      baseTables({
        bookings: [
          { id: "existing-b", clinic_id: clinicId, appointment_date: futureDate, status: "Approved" },
        ],
        booking_services: [
          {
            booking_id: "existing-b",
            doctor_id: doctorId,
            appointment_time: "09:45:00",
            service_duration: 30,
          },
        ],
      }),
    );
    await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
      /no longer available/,
    );
    expect(tables.bookings).toHaveLength(1);
  });

  it("S1.1.4:T6 [OK] inserts a pending booking and booking_services with normalized values and overrides", async () => {
    const { tables } = installInMemorySupabase(
      baseTables({
        doctor_branch_services: [
          {
            doctor_branch_id: assignmentId,
            service_id: serviceId,
            price_override: 925,
            duration_override: 45,
          },
        ],
      }),
    );

    const result = await callAction(createPublicBooking(validBooking()));

    expect(result).toMatchObject({
      success: true,
      replacedExistingBooking: false,
    });
    expect(tables.bookings[0]).toMatchObject({
      clinic_id: clinicId,
      branch_id: branchId,
      patient_full_name: "Alex Patient",
      patient_email: "alex.patient@example.com",
      patient_phone: "0917 123 4567",
      patient_notes: "Follow-up",
      appointment_date: futureDate,
      status: "Pending",
    });
    expect(tables.booking_services[0]).toMatchObject({
      booking_id: result.bookingId,
      service_id: serviceId,
      doctor_id: doctorId,
      appointment_time: "10:00:00",
      service_name: "Consultation",
      service_price: 925,
      service_duration: 45,
    });
  });

  it("S1.1.5:T1 [OK] inserts a Pending booking and sends the booking_received email", async () => {
    const { tables } = installInMemorySupabase(baseTables());

    const result = await callAction(createPublicBooking(validBooking()));

    expect(result.success).toBe(true);
    expect(tables.bookings[0].status).toBe("Pending");
    expect(tables.booking_services).toHaveLength(1);
    expect(getEmailTemplate).toHaveBeenCalledWith("booking_received", clinicId);
    expect(sendEmail).toHaveBeenCalledWith({
      templateId: "tpl-booking-received",
      clinicId,
      to: "alex.patient@example.com",
      recipientName: "Alex Patient",
      resolverIds: { id_booking: result.bookingId },
    });
  });

  it("S1.1.5:T6 [OK] persists a Pending booking without calling sendEmail when booking_received template is missing", async () => {
    vi.mocked(getEmailTemplate).mockResolvedValueOnce(null);
    const { tables } = installInMemorySupabase(baseTables());

    const result = await callAction(createPublicBooking(validBooking()));

    expect(result).toMatchObject({ success: true });
    expect(tables.bookings[0].status).toBe("Pending");
    expect(getEmailTemplate).toHaveBeenCalledWith("booking_received", clinicId);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("S1.1.5:T7 [OK] logs email failure without failing a persisted Pending booking", async () => {
    vi.mocked(sendEmail).mockRejectedValueOnce(new Error("smtp unavailable"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { tables } = installInMemorySupabase(baseTables());

    try {
      const result = await callAction(createPublicBooking(validBooking()));

      expect(result).toMatchObject({ success: true });
      expect(tables.bookings[0].status).toBe("Pending");
      expect(errorSpy).toHaveBeenCalledWith(
        "Failed to send booking received email:",
        expect.any(Error),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("S1.1.4:T7 [NG] rejects an insert error or null row on bookings without returning a reference", async () => {
    installInMemorySupabase(baseTables(), {
      errors: { "bookings:insert": "insert failed" },
    });

    await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
      "Unable to submit",
    );
    expect(sendEmail).not.toHaveBeenCalled();

    const db = createInMemorySupabase(baseTables());
    const wrappedClient = {
      from(table: string) {
        const builder = db.client.from(table);
        if (table !== "bookings") return builder;
        const originalInsert = builder.insert.bind(builder);
        builder.insert = (value) => {
          originalInsert(value);
          return {
            ...builder,
            select() {
              return {
                ...builder,
                single: () => Promise.resolve({ data: null, count: null, error: null }),
              };
            },
          };
        };
        return builder;
      },
    };
    vi.mocked(createSupabaseAdmin).mockReturnValue(
      wrappedClient as unknown as ReturnType<typeof createSupabaseAdmin>,
    );

    await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
      "Unable to submit",
    );
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("S1.1.4:T11 [OK] detects and replaces an active same-day booking for the same patient email", async () => {
    const existingId = "123e4567-e89b-12d3-a456-426614174888";
    const { tables } = installInMemorySupabase(
      baseTables({
        bookings: [
          {
            id: existingId,
            clinic_id: clinicId,
            branch_id: branchId,
            patient_full_name: "Alex Old",
            patient_email: "alex.patient@example.com",
            patient_phone: "09170000000",
            patient_notes: null,
            appointment_date: futureDate,
            status: "Pending",
            is_updated: false,
          },
          {
            id: "cancelled-same-day",
            clinic_id: clinicId,
            branch_id: branchId,
            patient_full_name: "Cancelled Patient",
            patient_email: "cancelled@example.com",
            patient_phone: "09170000001",
            patient_notes: null,
            appointment_date: futureDate,
            status: "Cancelled",
            is_updated: false,
          },
        ],
        booking_services: [
          {
            id: "old-bs",
            booking_id: existingId,
            service_id: serviceId,
            doctor_id: doctorId,
            appointment_time: "10:00:00",
            service_name: "Consultation",
            service_price: 850,
            service_duration: 30,
          },
        ],
      }),
    );

    await expect(
      callAction(checkExistingPublicBooking({
        clinicId,
        email: "  ALEX.PATIENT@EXAMPLE.COM ",
        date: futureDate,
      })),
    ).resolves.toEqual({ exists: true });

    await expect(
      callAction(checkExistingPublicBooking({
        clinicId,
        email: "cancelled@example.com",
        date: futureDate,
      })),
    ).resolves.toEqual({ exists: false });

    const result = await callAction(createPublicBooking(validBooking()));

    expect(result).toEqual({
      success: true,
      bookingId: existingId,
      replacedExistingBooking: true,
    });
    expect(tables.bookings.filter((b) => b.id === existingId)[0]).toMatchObject({
      patient_full_name: "Alex Patient",
      status: "Pending",
      is_updated: true,
    });
    expect(tables.booking_services).toHaveLength(1);
    expect(tables.booking_services[0]).toMatchObject({
      booking_id: existingId,
      appointment_time: "10:00:00",
    });
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        resolverIds: { id_booking: existingId },
      }),
    );
  });
  describe("S1.1.3 public booking hardening", () => {
    const otherClinicId = "123e4567-e89b-12d3-a456-426614174999";
    const existingId = "123e4567-e89b-12d3-a456-426614174888";
    const patientEmail = "alex.patient@example.com";

    function existingBookingRow(overrides: Record<string, unknown> = {}) {
      return {
        id: existingId,
        clinic_id: clinicId,
        branch_id: branchId,
        patient_full_name: "Alex Old",
        patient_email: patientEmail,
        patient_phone: "09170000000",
        patient_notes: null,
        appointment_date: futureDate,
        status: "Pending",
        is_updated: false,
        ...overrides,
      };
    }

    function existingServiceRow() {
      return {
        id: "old-bs",
        booking_id: existingId,
        service_id: serviceId,
        doctor_id: doctorId,
        appointment_time: "14:00:00",
        service_name: "Consultation",
        service_price: 850,
        service_duration: 30,
      };
    }

    it("S1.1.3:T19 [NG] rejects a non-UUID clinicId before creating Supabase", async () => {
      const { tables } = installInMemorySupabase(baseTables());
      vi.mocked(createSupabaseAdmin).mockClear();

      await expect(
        callAction(createPublicBooking(validBooking({ clinicId: "not-a-clinic" }))),
      ).rejects.toThrow("booking link");

      expect(createSupabaseAdmin).not.toHaveBeenCalled();
      expect(tables.bookings).toHaveLength(0);
      expect(tables.booking_services).toHaveLength(0);
    });

    it.each([
      { input: { clinicId: "not-a-uuid", email: patientEmail, date: futureDate }, message: /booking link/ },
      { input: { clinicId, email: "bad-email", date: futureDate }, message: /valid email address/ },
      { input: { clinicId, email: patientEmail, date: "2026/02/03" }, message: /valid appointment date/ },
      { input: { clinicId, email: patientEmail, date: "2026-02-01" }, message: /today or a future date/ },
    ])(
      "S1.1.3:T20 [NG] checkExistingPublicBooking rejects invalid input ($message) before Supabase access",
      async ({ input, message }) => {
        installInMemorySupabase(baseTables());
        vi.mocked(createSupabaseAdmin).mockClear();

        await expect(callAction(checkExistingPublicBooking(input))).rejects.toThrow(message);
        expect(createSupabaseAdmin).not.toHaveBeenCalled();
      },
    );

    it.each([
      { clinicStatus: "inactive", clinicTrialEndsAt: null },
      { clinicStatus: "trial", clinicTrialEndsAt: "2026-02-01T00:00:00.000Z" },
    ])(
      "S1.1.3:T21 [NG] checkExistingPublicBooking rejects a $clinicStatus clinic (trial end $clinicTrialEndsAt)",
      async ({ clinicStatus, clinicTrialEndsAt }) => {
        const { calls } = installInMemorySupabase(
          baseTables({
            clinicStatus,
            clinicTrialEndsAt,
            bookings: [existingBookingRow()],
          }),
        );

        await expect(
          callAction(checkExistingPublicBooking({ clinicId, email: patientEmail, date: futureDate })),
        ).rejects.toThrow("currently unavailable");
        expect(calls.some((call) => call.table === "bookings")).toBe(false);
      },
    );

    it.each([
      { clinicStatus: "active", clinicTrialEndsAt: null },
      { clinicStatus: "trial", clinicTrialEndsAt: "2026-03-01T00:00:00.000Z" },
    ])(
      "S1.1.3:T22 [OK] checkExistingPublicBooking returns only { exists: true } for a $clinicStatus clinic",
      async ({ clinicStatus, clinicTrialEndsAt }) => {
        const { calls } = installInMemorySupabase(
          baseTables({
            clinicStatus,
            clinicTrialEndsAt,
            bookings: [existingBookingRow()],
          }),
        );

        const result = await callAction(checkExistingPublicBooking({
          clinicId,
          email: " ALEX.PATIENT@EXAMPLE.COM ",
          date: futureDate,
        }));

        expect(result).toStrictEqual({ exists: true });
        const bookingQuery = calls.find((call) => call.table === "bookings")!;
        expect(bookingQuery.selected).toBe("id");
        expect(bookingQuery.filters).toContainEqual(["eq", "clinic_id", clinicId]);
      },
    );

    it("S1.1.3:T23 [NG] rate-limits repeated existing-booking lookups from the same requester", async () => {
      const { calls } = installInMemorySupabase(baseTables());
      const input = { clinicId, email: patientEmail, date: futureDate };

      for (let attempt = 0; attempt < 10; attempt++) {
        await expect(callAction(checkExistingPublicBooking(input))).resolves.toEqual({ exists: false });
      }
      const callsBefore = calls.length;

      await expect(callAction(checkExistingPublicBooking(input))).rejects.toThrow(
        "Too many booking checks",
      );
      expect(calls.length).toBe(callsBefore);
    });

    it("S1.1.3:T24 [NG] NG-Tenant: does not report another clinic's same-day booking", async () => {
      installInMemorySupabase(
        baseTables({
          bookings: [existingBookingRow({ clinic_id: otherClinicId })],
        }),
      );

      await expect(
        callAction(checkExistingPublicBooking({ clinicId, email: patientEmail, date: futureDate })),
      ).resolves.toEqual({ exists: false });
    });

    it("S1.1.3:T25 [NG] createPublicBooking rejects an expired-trial clinic without persisting", async () => {
      const { tables } = installInMemorySupabase(
        baseTables({
          clinicStatus: "trial",
          clinicTrialEndsAt: "2026-02-01T00:00:00.000Z",
        }),
      );

      await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
        "currently unavailable",
      );
      expect(tables.bookings).toHaveLength(0);
      expect(tables.booking_services).toHaveLength(0);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it.each(["Approved", "Completed"])(
      "S1.1.3:T26 [NG] refuses to overwrite an existing %s booking",
      async (status) => {
        const { tables, calls } = installInMemorySupabase(
          baseTables({
            bookings: [existingBookingRow({ status })],
            booking_services: [existingServiceRow()],
          }),
        );
        const before = structuredClone({
          bookings: tables.bookings,
          booking_services: tables.booking_services,
        });

        await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
          "confirmed appointment",
        );

        expect(tables.bookings).toEqual(before.bookings);
        expect(tables.booking_services).toEqual(before.booking_services);
        expect(
          calls.some(
            (call) =>
              ["bookings", "booking_services"].includes(call.table) &&
              call.operation !== "select",
          ),
        ).toBe(false);
        expect(sendEmail).not.toHaveBeenCalled();
      },
    );

    it("S1.1.3:T27 [NG] NG-Tenant: never replaces another clinic's same-day booking", async () => {
      const { tables, calls } = installInMemorySupabase(
        baseTables({
          bookings: [existingBookingRow({ clinic_id: otherClinicId })],
          booking_services: [existingServiceRow()],
        }),
      );
      const otherBefore = structuredClone(tables.bookings[0]);

      const result = await callAction(createPublicBooking(validBooking()));

      expect(result.replacedExistingBooking).toBe(false);
      expect(result.bookingId).not.toBe(existingId);
      expect(tables.bookings.find((row) => row.id === existingId)).toEqual(otherBefore);
      expect(tables.booking_services.filter((row) => row.booking_id === existingId)).toHaveLength(1);
      expect(
        calls.some(
          (call) =>
            call.table === "bookings" &&
            call.operation === "update",
        ),
      ).toBe(false);
      expect(tables.bookings.find((row) => row.id === result.bookingId)).toMatchObject({
        clinic_id: clinicId,
        status: "Pending",
      });
    });

    it("S1.1.3:T28 [OK] scopes a Pending replacement update by id, clinic_id, and Pending status", async () => {
      const { calls } = installInMemorySupabase(
        baseTables({
          bookings: [existingBookingRow()],
          booking_services: [existingServiceRow()],
        }),
      );

      const result = await callAction(createPublicBooking(validBooking()));

      expect(result).toMatchObject({ bookingId: existingId, replacedExistingBooking: true });
      const update = calls.find(
        (call) => call.table === "bookings" && call.operation === "update",
      )!;
      expect(update.filters).toEqual(
        expect.arrayContaining([
          ["eq", "id", existingId],
          ["eq", "clinic_id", clinicId],
          ["eq", "status", "Pending"],
        ]),
      );
    });

    it("S1.1.3:T29 [NG] fails closed when the guarded replacement update matches no row", async () => {
      const { tables } = installInMemorySupabase(
        baseTables({
          bookings: [existingBookingRow()],
          booking_services: [existingServiceRow()],
        }),
        { returnNoUpdatedRow: true },
      );

      await expect(callAction(createPublicBooking(validBooking()))).rejects.toThrow(
        "can no longer be replaced",
      );
      expect(tables.booking_services).toEqual([existingServiceRow()]);
      expect(sendEmail).not.toHaveBeenCalled();
    });
  });
});
