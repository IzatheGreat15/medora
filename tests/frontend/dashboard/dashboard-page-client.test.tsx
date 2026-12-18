import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";
import type { ReactNode } from "react";

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  LineChart: ({ children }: { children: ReactNode }) => (
    <div data-testid="line-chart">{children}</div>
  ),
  Line: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  PieChart: ({ children }: { children: ReactNode }) => (
    <div data-testid="pie-chart">{children}</div>
  ),
  Pie: ({
    data,
    children,
  }: {
    data?: { name: string; value: number }[];
    children?: ReactNode;
  }) => (
    <div data-testid="pie-data" data-items={JSON.stringify(data ?? [])}>
      {children}
    </div>
  ),
  Cell: () => null,
  BarChart: ({
    data,
  }: {
    data?: Record<string, unknown>[];
  }) => (
    <ul data-testid="bar-chart">
      {(data ?? []).map((item, idx) => (
        <li key={idx} data-testid="bar-chart-item">
          {String(item.service ?? item.branch ?? "")}:{String(item.appointments ?? "")}
        </li>
      ))}
    </ul>
  ),
  Bar: () => null,
}));

import DashboardPageContent from "@/components/dashboard/DashboardPageClient";
import PopularServicesChart from "@/components/dashboard/charts/PopularServicesChart";
import type { DashboardStaff } from "@/components/dashboard/DashboardLayoutClient";
import type { DashboardData } from "@/lib/dashboard/get-dashboard-data";

const staffFixture: DashboardStaff = {
  id: "staff-uuid-1234",
  first_name: "Ana",
  last_name: "Reyes",
  role: "clinic_user",
  clinic_role: "owner",
  clinic_id: "clinic-uuid-5678",
  clinic_name: "Medora Demo Clinic",
};

function makeDashboardData(
  overrides: Partial<DashboardData> = {},
): DashboardData {
  return {
    today: "2026-12-10",
    stats: {
      appointmentsForMonth: 24,
      awaitingApproval: 7,
      doctors: 4,
      completedThisMonth: 12,
    },
    branches: ["Main Branch", "North Branch"],
    todayAppointments: [
      {
        id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        bookingId: "f0e9d8c7-b6a5-4321-9876-543210fedcba",
        patient: "Juan Dela Cruz",
        service: "General Consultation",
        doctor: "Dr. Maria Santos",
        branch: "Main Branch",
        time: "09:00",
        status: "Rejected",
      },
      {
        id: "b2c3d4e5-f6a7-8901-bcde-f12345678901",
        bookingId: "e1d2c3b4-a5f6-7890-1234-567890abcdef",
        patient: "Maria Clara",
        service: "Dental Cleaning",
        doctor: "Dr. Jose Rizal",
        branch: "North Branch",
        time: "10:30",
        status: "Cancelled",
      },
    ],
    doctorsOnDuty: [
      {
        id: "doc-duty-1",
        name: "Dr. Maria Santos",
        specialty: "General Medicine",
        branch: "Main Branch",
        start: "08:00",
        end: "17:00",
        status: "On duty",
      },
    ],
    analyticsBookings: [
      {
        date: "2026-12-10",
        status: "Rejected",
        service: "General Consultation",
        branch: "Main Branch",
      },
      {
        date: "2026-12-10",
        status: "Cancelled",
        service: "Dental Cleaning",
        branch: "North Branch",
      },
      {
        date: "2026-12-09",
        status: "Approved",
        service: "General Consultation",
        branch: "Main Branch",
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe("DashboardPageContent", () => {
  it("displays 'Appointments for the Month' and 'Awaiting approval' summary cards instead of 'Appointments today'", () => {
    render(
      <DashboardPageContent staff={staffFixture} data={makeDashboardData()} />,
    );

    expect(screen.queryByText(/Appointments today/i)).not.toBeInTheDocument();

    const monthlyCard = screen
      .getByText("Appointments for the Month")
      .closest("article");
    expect(monthlyCard).not.toBeNull();
    expect(within(monthlyCard!).getByText("24")).toBeInTheDocument();

    const pendingCard = screen
      .getByText("Awaiting approval")
      .closest("article");
    expect(pendingCard).not.toBeNull();
    expect(within(pendingCard!).getByText("7")).toBeInTheDocument();
  });

  it("does not display raw appointment UUID clutter on the dashboard", () => {
    const data = makeDashboardData();
    render(<DashboardPageContent staff={staffFixture} data={data} />);

    for (const appt of data.todayAppointments) {
      expect(screen.queryByText(appt.id)).not.toBeInTheDocument();
      expect(screen.queryByText(appt.bookingId)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(staffFixture.id)).not.toBeInTheDocument();
    expect(screen.queryByText(staffFixture.clinic_id)).not.toBeInTheDocument();
  });

  it("renders Doctors on Duty below Today's Appointments as equally spaced full-width sections", () => {
    render(
      <DashboardPageContent staff={staffFixture} data={makeDashboardData()} />,
    );

    const todayHeading = screen.getByRole("heading", {
      name: "Today's appointments",
    });
    const doctorsHeading = screen.getByRole("heading", {
      name: "Doctors on duty today",
    });

    const todaySection = todayHeading.closest("section");
    const doctorsSection = doctorsHeading.closest("section");

    expect(todaySection).not.toBeNull();
    expect(doctorsSection).not.toBeNull();

    // Doctors on Duty follows Today's Appointments in the DOM
    expect(
      todaySection!.compareDocumentPosition(doctorsSection!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Both are direct sibling sections inside the same container
    expect(todaySection!.parentElement).toBe(doctorsSection!.parentElement);
    expect(todaySection).toBeVisible();
    expect(doctorsSection).toBeVisible();
  });

  it("uses 'Rejected (by the clinic)' and 'Cancelled (by the patient)' labels across Today's Appointments and Booking Status", () => {
    render(
      <DashboardPageContent staff={staffFixture} data={makeDashboardData()} />,
    );

    const todaySection = screen
      .getByRole("heading", { name: "Today's appointments" })
      .closest("section")!;

    // Badges in Today's Appointments
    expect(
      within(todaySection).getAllByText("Rejected (by the clinic)").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(todaySection).getAllByText("Cancelled (by the patient)").length,
    ).toBeGreaterThanOrEqual(1);

    // Status filter works with updated labels (CustomSelect combobox)
    const statusSelect = screen.getByRole("combobox", {
      name: "Filter appointments by status",
    });
    const statusListbox = document.getElementById(
      statusSelect.getAttribute("aria-controls")!,
    )!;
    fireEvent.click(statusSelect);
    fireEvent.click(
      within(statusListbox).getByRole("option", {
        name: "Rejected (by the clinic)",
      }),
    );
    expect(within(todaySection).getByText("Juan Dela Cruz")).toBeInTheDocument();
    expect(
      within(todaySection).queryByText("Maria Clara"),
    ).not.toBeInTheDocument();

    fireEvent.click(statusSelect);
    fireEvent.click(
      within(statusListbox).getByRole("option", {
        name: "Cancelled (by the patient)",
      }),
    );
    expect(within(todaySection).getByText("Maria Clara")).toBeInTheDocument();
    expect(
      within(todaySection).queryByText("Juan Dela Cruz"),
    ).not.toBeInTheDocument();

    // Booking Status chart legend displays the updated labels
    const bookingStatusSection = screen
      .getByRole("heading", { name: "Booking status" })
      .closest("section")!;
    expect(
      within(bookingStatusSection).getByText("Rejected (by the clinic)"),
    ).toBeInTheDocument();
    expect(
      within(bookingStatusSection).getByText("Cancelled (by the patient)"),
    ).toBeInTheDocument();
  });

  it("titles Popular Services as 'Popular Services (Top 5)' and displays only the top 5 services out of 15", () => {
    // 15 services where Service 01 has 15 bookings, ..., Service 15 has 1 booking
    const analyticsBookings: DashboardData["analyticsBookings"] = [];
    for (let i = 1; i <= 15; i++) {
      const count = 16 - i;
      const serviceName = `Service ${String(i).padStart(2, "0")}`;
      for (let j = 0; j < count; j++) {
        analyticsBookings.push({
          date: "2026-12-10",
          status: "Approved",
          service: serviceName,
          branch: "Main Branch",
        });
      }
    }

    render(
      <DashboardPageContent
        staff={staffFixture}
        data={makeDashboardData({ analyticsBookings })}
      />,
    );

    const popularHeading = screen.getByRole("heading", {
      name: "Popular Services (Top 5)",
    });
    const popularSection = popularHeading.closest("section")!;
    const renderedBars = within(popularSection).getAllByTestId("bar-chart-item");

    expect(renderedBars).toHaveLength(5);
    expect(renderedBars.map((node) => node.textContent)).toEqual([
      "Service 01:15",
      "Service 02:14",
      "Service 03:13",
      "Service 04:12",
      "Service 05:11",
    ]);
  });
});

describe("PopularServicesChart", () => {
  it("caps directly provided service lists to the top 5 services and shows the updated title", () => {
    const fifteenServices = Array.from({ length: 15 }, (_, idx) => ({
      service: `Procedure ${idx + 1}`,
      appointments: idx + 1,
    }));

    render(<PopularServicesChart data={fifteenServices} />);

    expect(
      screen.getByRole("heading", { name: "Popular Services (Top 5)" }),
    ).toBeInTheDocument();

    const items = screen.getAllByTestId("bar-chart-item");
    expect(items).toHaveLength(5);
    expect(items.map((node) => node.textContent)).toEqual([
      "Procedure 15:15",
      "Procedure 14:14",
      "Procedure 13:13",
      "Procedure 12:12",
      "Procedure 11:11",
    ]);
  });
});
