import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));

import { getDashboardData } from "@/lib/dashboard/get-dashboard-data";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type Filter = [string, string, unknown];
type SelectOptions = { count?: "exact"; head?: boolean };
type Call = {
  table: string;
  selected?: string;
  selectOptions?: SelectOptions;
  filters: Filter[];
};

type QueryResult = {
  data: Row[] | null;
  count?: number | null;
  error: { message: string } | null;
};

function createDashboardSupabaseDouble(
  tables: Record<string, Row[]>,
  options: {
    failOnCall?: (call: Call) => string | null;
  } = {},
) {
  const calls: Call[] = [];

  const client = {
    from(table: string) {
      const call: Call = { table, filters: [] };
      calls.push(call);

      const query = {
        select(value: string, selectOptions?: SelectOptions) {
          call.selected = value;
          call.selectOptions = selectOptions;
          return query;
        },
        eq(key: string, value: unknown) {
          call.filters.push(["eq", key, value]);
          return query;
        },
        gte(key: string, value: unknown) {
          call.filters.push(["gte", key, value]);
          return query;
        },
        lte(key: string, value: unknown) {
          call.filters.push(["lte", key, value]);
          return query;
        },
        in(key: string, value: unknown[]) {
          call.filters.push(["in", key, value]);
          return query;
        },
        execute(): QueryResult {
          const errorMessage = options.failOnCall?.(call);
          if (errorMessage) {
            return { data: null, count: null, error: { message: errorMessage } };
          }

          const rows = (tables[table] ?? []).filter((row) =>
            call.filters.every(([op, key, value]) => {
              if (op === "eq") return row[key] === value;
              if (op === "gte") return String(row[key]) >= String(value);
              if (op === "lte") return String(row[key]) <= String(value);
              if (op === "in") {
                return Array.isArray(value) && value.includes(row[key]);
              }
              return true;
            }),
          );

          if (call.selectOptions?.head) {
            return { data: null, count: rows.length, error: null };
          }

          return { data: rows, count: rows.length, error: null };
        },
        then(
          resolve: (value: QueryResult) => unknown,
          reject: (reason: unknown) => unknown,
        ) {
          return Promise.resolve(query.execute()).then(resolve, reject);
        },
      };

      return query;
    },
  };

  vi.mocked(createSupabaseAdmin).mockReturnValue(client as never);
  return { calls };
}

describe("getDashboardData", () => {
  const clinicId = "11111111-1111-1111-1111-111111111111";
  const otherClinicId = "22222222-2222-2222-2222-222222222222";
  const branchId = "33333333-3333-3333-3333-333333333333";
  const doctorId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // 2026-12-10 10:00 Asia/Manila (UTC+8)
    vi.setSystemTime(new Date("2026-12-10T02:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("S7.1.6:T3 [OK] — queries only permitted booking tables with clinic scope and omits unpermitted doctors/branches", async () => {
    const db = createDashboardSupabaseDouble({
      bookings: [
        {
          id: "booking-nov",
          clinic_id: clinicId,
          patient_full_name: "Past Month Patient",
          branch_id: branchId,
          appointment_date: "2026-11-30",
          status: "Completed",
          booking_services: [
            {
              id: "svc-nov",
              service_name: "Consultation",
              doctor_id: doctorId,
              appointment_time: "09:00:00",
            },
          ],
        },
        {
          id: "booking-earlier-dec",
          clinic_id: clinicId,
          patient_full_name: "Earlier Month Patient",
          branch_id: branchId,
          appointment_date: "2026-12-03",
          status: "Completed",
          booking_services: [
            {
              id: "svc-dec-1",
              service_name: "Consultation",
              doctor_id: doctorId,
              appointment_time: "09:00:00",
            },
          ],
        },
        {
          id: "booking-today-pending",
          clinic_id: clinicId,
          patient_full_name: "Today Pending",
          branch_id: branchId,
          appointment_date: "2026-12-10",
          status: "Pending",
          booking_services: [
            {
              id: "svc-today-1",
              service_name: "Dental Cleaning",
              doctor_id: doctorId,
              appointment_time: "11:00:00",
            },
            {
              id: "svc-today-2",
              service_name: "X-Ray",
              doctor_id: doctorId,
              appointment_time: "09:30:00",
            },
          ],
        },
        {
          id: "booking-future-dec-pending",
          clinic_id: clinicId,
          patient_full_name: "Future Dec Pending",
          branch_id: branchId,
          appointment_date: "2026-12-18",
          status: "Pending",
          booking_services: [
            {
              id: "svc-dec-18",
              service_name: "Checkup",
              doctor_id: doctorId,
              appointment_time: "14:00:00",
            },
          ],
        },
        {
          id: "booking-future-dec-approved",
          clinic_id: clinicId,
          patient_full_name: "Future Dec Approved",
          branch_id: branchId,
          appointment_date: "2026-12-28",
          status: "Approved",
          booking_services: [
            {
              id: "svc-dec-28",
              service_name: "Checkup",
              doctor_id: doctorId,
              appointment_time: "15:00:00",
            },
          ],
        },
        {
          id: "booking-next-year-pending",
          clinic_id: clinicId,
          patient_full_name: "Next Year Pending",
          branch_id: branchId,
          appointment_date: "2027-01-05",
          status: "Pending",
          booking_services: [
            {
              id: "svc-jan-5",
              service_name: "Checkup",
              doctor_id: doctorId,
              appointment_time: "10:00:00",
            },
          ],
        },
        {
          id: "booking-other-clinic-pending",
          clinic_id: otherClinicId,
          patient_full_name: "Other Clinic Patient",
          branch_id: branchId,
          appointment_date: "2026-12-18",
          status: "Pending",
          booking_services: [],
        },
      ],
      doctors: [
        {
          id: doctorId,
          clinic_id: clinicId,
          name: "Dr. Maria Santos",
          specialty: "General Medicine",
          status: "Active",
        },
      ],
      branches: [
        {
          id: branchId,
          clinic_id: clinicId,
          name: "Main Branch",
        },
      ],
      doctor_branches: [
        {
          id: "db-1",
          clinic_id: clinicId,
          doctor_id: doctorId,
          branch_id: branchId,
        },
      ],
      doctor_working_hours: [
        {
          doctor_branch_id: "db-1",
          day_of_week: 4, // Thursday 2026-12-10
          start_time: "08:00:00",
          end_time: "17:00:00",
        },
      ],
    });

    const data = await getDashboardData(clinicId, {
      canViewBookings: true,
      canViewDoctors: false,
      canViewBranches: false,
    });

    // 3 pending parent bookings for this clinic: Dec 10, Dec 18, Jan 5
    expect(data.stats.awaitingApproval).toBe(3);

    // 4 bookings in Dec 2026 (Dec 3, Dec 10, Dec 18, Dec 28); excludes Nov 30, Jan 5, and other clinic
    expect(data.stats.appointmentsForMonth).toBe(4);

    // 1 completed booking in Dec 2026 up to today (Dec 3)
    expect(data.stats.completedThisMonth).toBe(1);
    expect(data.stats.doctors).toBe(0);
    expect(data.branches).toEqual([]);
    expect(data.doctorsOnDuty).toEqual([]);

    // Today's appointments still lists only Dec 10 services sorted by time
    expect(data.todayAppointments.map((a) => `${a.time} ${a.service}`)).toEqual([
      "09:30 X-Ray",
      "11:00 Dental Cleaning",
    ]);

    // Unpermitted tables must not be queried at all
    const queriedTables = new Set(db.calls.map((call) => call.table));
    expect(queriedTables.has("doctors")).toBe(false);
    expect(queriedTables.has("doctor_branches")).toBe(false);
    expect(queriedTables.has("doctor_working_hours")).toBe(false);
    expect(queriedTables.has("branches")).toBe(false);

    // Every executed query must include .eq("clinic_id", clinicId)
    expect(db.calls.length).toBeGreaterThan(0);
    for (const call of db.calls) {
      expect(
        call.filters.some(
          ([op, key, val]) => op === "eq" && key === "clinic_id" && val === clinicId,
        ),
      ).toBe(true);
    }

    // Verify the pending bookings query has no date filter
    const pendingQuery = db.calls.find(
      (call) =>
        call.table === "bookings" &&
        call.selectOptions?.head === true &&
        call.filters.some(([op, key, val]) => op === "eq" && key === "status" && val === "Pending"),
    );
    expect(pendingQuery).toBeDefined();
    expect(
      pendingQuery?.filters.some(([, key]) => key === "appointment_date"),
    ).toBe(false);

    // Verify the monthly appointments query covers the entire current month
    const monthlyQuery = db.calls.find(
      (call) =>
        call.table === "bookings" &&
        call.selectOptions?.head === true &&
        call.filters.some(
          ([op, key, val]) =>
            op === "gte" && key === "appointment_date" && val === "2026-12-01",
        ) &&
        call.filters.some(
          ([op, key, val]) =>
            op === "lte" && key === "appointment_date" && val === "2026-12-31",
        ),
    );
    expect(monthlyQuery).toBeDefined();
  });

  it("S7.1.6:T4 [NG] — fails closed with empty/omitted access flags and executes no cross-clinic reads", async () => {
    const db = createDashboardSupabaseDouble({
      bookings: [
        {
          id: "booking-other-clinic",
          clinic_id: otherClinicId,
          patient_full_name: "Other Clinic Patient",
          branch_id: branchId,
          appointment_date: "2026-12-10",
          status: "Pending",
          booking_services: [],
        },
        {
          id: "booking-own-clinic",
          clinic_id: clinicId,
          patient_full_name: "Own Clinic Patient",
          branch_id: branchId,
          appointment_date: "2026-12-10",
          status: "Pending",
          booking_services: [],
        },
      ],
      doctors: [
        {
          id: doctorId,
          clinic_id: clinicId,
          name: "Dr. Maria Santos",
          specialty: "General Medicine",
          status: "Active",
        },
      ],
      branches: [
        {
          id: branchId,
          clinic_id: clinicId,
          name: "Main Branch",
        },
      ],
    });

    const data = await getDashboardData(clinicId);

    expect(db.calls).toHaveLength(0);
    expect(data.stats).toEqual({
      appointmentsForMonth: 0,
      awaitingApproval: 0,
      doctors: 0,
      completedThisMonth: 0,
    });
    expect(data.branches).toEqual([]);
    expect(data.todayAppointments).toEqual([]);
    expect(data.doctorsOnDuty).toEqual([]);
    expect(data.analyticsBookings).toEqual([]);
  });

  it("[NG] throws a descriptive error when pending bookings query fails", async () => {
    createDashboardSupabaseDouble(
      { bookings: [], doctors: [], branches: [], doctor_branches: [] },
      {
        failOnCall: (call) =>
          call.table === "bookings" &&
          call.filters.some(
            ([op, key, val]) => op === "eq" && key === "status" && val === "Pending",
          )
            ? "pending query boom"
            : null,
      },
    );

    await expect(
      getDashboardData(clinicId, { canViewBookings: true }),
    ).rejects.toThrow("Dashboard pending bookings failed: pending query boom");
  });

  it("[NG] throws a descriptive error when monthly appointments query fails", async () => {
    createDashboardSupabaseDouble(
      { bookings: [], doctors: [], branches: [], doctor_branches: [] },
      {
        failOnCall: (call) =>
          call.table === "bookings" &&
          call.filters.some(
            ([op, key, val]) =>
              op === "lte" && key === "appointment_date" && val === "2026-12-31",
          )
            ? "monthly query boom"
            : null,
      },
    );

    await expect(
      getDashboardData(clinicId, { canViewBookings: true }),
    ).rejects.toThrow("Dashboard monthly appointments failed: monthly query boom");
  });
});
