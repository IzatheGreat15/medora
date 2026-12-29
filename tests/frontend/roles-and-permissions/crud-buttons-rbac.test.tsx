import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  useParams: () => ({ code: "booking_received" }),
  usePathname: () => "/dashboard",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/calendar/Calendar", () => ({
  default: () => <div data-testid="mock-calendar" />,
}));

vi.mock("@/app/(dashboard)/branches/actions", () => ({
  getBranches: vi.fn(),
  getBranchLimit: vi.fn(),
  createBranch: vi.fn(),
  deleteBranch: vi.fn(),
}));

vi.mock("@/app/(dashboard)/doctors/actions", () => ({
  getDoctors: vi.fn(),
  getDoctorLimit: vi.fn(),
  getDoctorBranchOptions: vi.fn(),
  getDoctorSchedules: vi.fn(),
  createDoctor: vi.fn(),
  deleteDoctor: vi.fn(),
}));

vi.mock("@/app/(dashboard)/services/actions", () => ({
  getServices: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  setServiceStatus: vi.fn(),
  deleteService: vi.fn(),
}));

vi.mock("@/app/(dashboard)/bookings/actions", () => ({
  getClinicBookings: vi.fn(),
  updateBookingStatus: vi.fn(),
}));

vi.mock("@/components/bookings/EditBookingModal", () => ({
  default: () => null,
}));

vi.mock("@/components/settings/actions", () => ({
  getClinicStaff: vi.fn(),
  createClinicStaff: vi.fn(),
  updateClinicStaff: vi.fn(),
  updateClinicStaffStatus: vi.fn(),
  deleteClinicStaff: vi.fn(),
  getClinicSubscription: vi.fn(),
}));

vi.mock("@/app/(dashboard)/settings/roles/actions", () => ({
  getClinicRoles: vi.fn(),
  createClinicRole: vi.fn(),
  updateClinicRole: vi.fn(),
  deleteClinicRole: vi.fn(),
}));

vi.mock("@/components/settings/settings-data-actions", () => ({
  getClinicEmailTemplates: vi.fn(),
  resetClinicEmailTemplate: vi.fn(),
  getClinicSettings: vi.fn(),
  saveClinicSettings: vi.fn(),
}));

import BranchesPageClient from "@/app/(dashboard)/branches/BranchesPageClient";
import DoctorsPageClient from "@/app/(dashboard)/doctors/DoctorsPageClient";
import ServicesPageClient from "@/app/(dashboard)/services/ServicesPageClient";
import BookingsPageClient from "@/app/(dashboard)/bookings/BookingsPageClient";
import StaffSection from "@/components/settings/StaffSection";
import RolesSection from "@/components/settings/RolesSection";
import EmailTemplatesSection from "@/components/settings/email-templates/EmailTemplatesSection";
import SettingsPageClient from "@/app/(dashboard)/settings/SettingsPageClient";
import DashboardPageContent from "@/components/dashboard/DashboardPageClient";

import { getBranches, getBranchLimit } from "@/app/(dashboard)/branches/actions";
import {
  getDoctorBranchOptions,
  getDoctorLimit,
  getDoctors,
  getDoctorSchedules,
} from "@/app/(dashboard)/doctors/actions";
import { getServices } from "@/app/(dashboard)/services/actions";
import { getClinicBookings } from "@/app/(dashboard)/bookings/actions";
import {
  getClinicStaff,
  getClinicSubscription,
} from "@/components/settings/actions";
import { getClinicRoles } from "@/app/(dashboard)/settings/roles/actions";
import {
  getClinicEmailTemplates,
  getClinicSettings,
} from "@/components/settings/settings-data-actions";
import { renderWithPermissions } from "@/tests/helpers/render-with-permissions";
import type { DashboardData } from "@/lib/dashboard/get-dashboard-data";
import type { DashboardStaff } from "@/lib/auth/types";

const staffFixture: DashboardStaff = {
  id: "staff-1",
  first_name: "Elena",
  last_name: "Santos",
  role: "clinic_user",
  clinic_role: "staff",
  clinic_id: "clinic-1",
  clinic_name: "Medora Clinic",
};

describe("RBAC conditional CRUD button visibility across all clinic modules", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(getBranches).mockResolvedValue({ ok: true, data: [
      {
        id: "branch-1",
        clinic_id: "clinic-1",
        name: "Main Clinic",
        code: "MAIN",
        address: "123 Ayala Ave",
        phone: "09171112222",
        email: "main@medora.test",
        status: "Active",
        opening_hours: {},
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
        created_by: null,
        updated_by: null,
        doctors: 2,
      },
    ] });
    vi.mocked(getBranchLimit).mockResolvedValue({ ok: true, data: -1 });

    vi.mocked(getDoctors).mockResolvedValue({ ok: true, data: [
      {
        id: "doc-1",
        name: "Dr. Ana Reyes",
        specialty: "Cardiology",
        email: "ana@medora.test",
        phone: "09172223333",
        status: "Active",
        branches: ["Main Clinic"],
      },
    ] });
    vi.mocked(getDoctorLimit).mockResolvedValue({ ok: true, data: -1 });
    vi.mocked(getDoctorBranchOptions).mockResolvedValue({ ok: true, data: [] });
    vi.mocked(getDoctorSchedules).mockResolvedValue({ ok: true, data: [] });

    vi.mocked(getServices).mockResolvedValue({ ok: true, data: [
      {
        id: "srv-1",
        clinic_id: "clinic-1",
        name: "General Consultation",
        duration: 30,
        rate: 800,
        status: "Active",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
        created_by: null,
        updated_by: null,
      },
    ] });

    vi.mocked(getClinicBookings).mockResolvedValue({ ok: true, data: [
      {
        id: "bk-1",
        patient: "Juan Dela Cruz",
        email: "juan@example.test",
        phone: "09173334444",
        branch: "Main Clinic",
        date: "2026-12-20",
        status: "Pending",
        notes: "",
        clinicEditReason: "",
        services: [
          {
            id: "bs-1",
            serviceId: "srv-1",
            service: "General Consultation",
            doctorId: "doc-1",
            doctor: "Dr. Ana Reyes",
            time: "09:00 AM",
            duration: 30,
            price: 800,
          },
        ],
      },
    ] });

    vi.mocked(getClinicStaff).mockResolvedValue({ ok: true, data: [
      {
        id: "staff-2",
        first_name: "Carlos",
        last_name: "Reyes",
        name: "Carlos Reyes",
        email: "carlos@medora.test",
        status: "Active",
        clinic_role: "staff",
        roles: [{ id: "role-1", name: "Front Desk" }],
      },
    ] });

    vi.mocked(getClinicRoles).mockResolvedValue({ ok: true, data: [
      {
        id: "role-1",
        clinic_id: "clinic-1",
        name: "Front Desk",
        permissions: ["booking.view"],
        permissionCount: 1,
      },
    ] });

    vi.mocked(getClinicEmailTemplates).mockResolvedValue({ ok: true, data: [
      {
        id: "tpl-1",
        clinic_id: "clinic-1",
        code: "booking_approved",
        name: "Booking Approved",
        description: "Sent when booking is approved",
        is_active: true,
        is_customized: true,
      },
    ] });

    vi.mocked(getClinicSettings).mockResolvedValue({ ok: true, data: {
      clinicName: "Medora Clinic",
      clinicEmail: "hello@medora.test",
      clinicPhone: "09170000000",
      clinicWebsiteUrl: "https://medora.test",
      clinicContactUrl: "https://medora.test/contact",
      logo: "",
      emailHeaderImage: "",
      notifications: { appointment_reminder: true },
      reminderDays: 1,
    } });
    vi.mocked(getClinicSubscription).mockResolvedValue({ ok: true, data: {
      plan: null,
      status: "active",
    } as never });
  });

  afterEach(() => {
    cleanup();
  });

  it("[NG] — Branches hides Add branch, Edit, Delete, and Actions column when only branch.view is granted", async () => {
    renderWithPermissions(<BranchesPageClient />, ["branch.view"]);

    expect(await screen.findByText("Main Clinic")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Add branch$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: /^Actions$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Edit Main Clinic$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Delete Main Clinic$/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — Branches renders Add branch, Edit, and Delete buttons when full branch CRUD permissions are granted", async () => {
    renderWithPermissions(<BranchesPageClient />, [
      "branch.view",
      "branch.create",
      "branch.update",
      "branch.delete",
    ]);

    expect(await screen.findByText("Main Clinic")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Add branch$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /^Actions$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Edit Main Clinic$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Delete Main Clinic$/i }),
    ).toBeInTheDocument();
  });

  it("[NG] — Doctors hides Add doctor, Edit, Delete, and Actions column when only doctor.view is granted", async () => {
    renderWithPermissions(<DoctorsPageClient />, ["doctor.view"]);

    expect(await screen.findByText("Dr. Ana Reyes")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Add doctor/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: /^Actions$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Edit Dr\. Ana Reyes/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Delete Dr\. Ana Reyes/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — Doctors renders Add doctor, Edit, and Delete buttons when full doctor CRUD permissions are granted", async () => {
    renderWithPermissions(<DoctorsPageClient />, [
      "doctor.view",
      "doctor.create",
      "doctor.update",
      "doctor.delete",
    ]);

    expect(await screen.findByText("Dr. Ana Reyes")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add doctor/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /^Actions$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Edit Dr\. Ana Reyes/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Delete Dr\. Ana Reyes/i }),
    ).toBeInTheDocument();
  });

  it("[NG] — Services hides Add service, Edit, status toggle, Delete, and Actions column when only service.view is granted", async () => {
    renderWithPermissions(<ServicesPageClient />, ["service.view"]);

    expect(await screen.findByText("General Consultation")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Add service/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: /^Actions$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Edit General Consultation$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Delete General Consultation$/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — Services renders Add service, Edit, and Delete buttons when full service CRUD permissions are granted", async () => {
    renderWithPermissions(<ServicesPageClient />, [
      "service.view",
      "service.create",
      "service.update",
      "service.delete",
    ]);

    expect(await screen.findByText("General Consultation")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add service/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /^Actions$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Edit General Consultation$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Delete General Consultation$/i }),
    ).toBeInTheDocument();
  });

  it("[NG] — Bookings hides Add booking and drawer Approve/Reject buttons when only booking.view is granted", async () => {
    renderWithPermissions(<BookingsPageClient />, ["booking.view"]);

    expect(await screen.findByText("Juan Dela Cruz")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Add booking$/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /View Juan Dela Cruz's booking/i }),
    );

    expect(
      await screen.findByRole("button", { name: /Close details/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Approve$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Reject$/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — Bookings shows Add booking and drawer Approve/Reject buttons when booking.create and booking.update are granted", async () => {
    renderWithPermissions(<BookingsPageClient />, [
      "booking.view",
      "booking.create",
      "booking.update",
    ]);

    expect(await screen.findByText("Juan Dela Cruz")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Add booking$/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /View Juan Dela Cruz's booking/i }),
    );

    expect(
      await screen.findByRole("button", { name: /^Approve$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Reject$/i }),
    ).toBeInTheDocument();
  });

  it("[NG] — StaffSection hides Add staff, row Edit/Deactivate/Delete, Actions column, and skips getClinicRoles without role.view", async () => {
    renderWithPermissions(<StaffSection />, ["staff.view"]);

    expect(await screen.findByText("Carlos Reyes")).toBeInTheDocument();
    expect(getClinicRoles).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: /^Add staff$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: /^Actions$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Edit Carlos Reyes$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Deactivate Carlos Reyes$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Delete Carlos Reyes$/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — StaffSection reveals Add staff and row action buttons when staff CRUD and role.view are granted", async () => {
    renderWithPermissions(<StaffSection />, [
      "staff.view",
      "staff.create",
      "staff.update",
      "staff.delete",
      "role.view",
    ]);

    expect(await screen.findByText("Carlos Reyes")).toBeInTheDocument();
    await waitFor(() => {
      expect(getClinicRoles).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByRole("button", { name: /^Add staff$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /^Actions$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Edit Carlos Reyes$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Deactivate Carlos Reyes$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Delete Carlos Reyes$/i }),
    ).toBeInTheDocument();
  });

  it("[NG] — RolesSection hides Create Role, Edit, Delete, and Actions column when only role.view is granted", async () => {
    renderWithPermissions(<RolesSection />, ["role.view"]);

    expect(await screen.findByText("Front Desk")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Create Role$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: /^Actions$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Edit Front Desk$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Delete Front Desk$/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — RolesSection renders Create Role, Edit, and Delete buttons when full role CRUD permissions are granted", async () => {
    renderWithPermissions(<RolesSection />, [
      "role.view",
      "role.create",
      "role.update",
      "role.delete",
    ]);

    expect(await screen.findByText("Front Desk")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Create Role$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /^Actions$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Edit Front Desk$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Delete Front Desk$/i }),
    ).toBeInTheDocument();
  });

  it("[NG] — EmailTemplatesSection hides Edit, Reset, and Actions column when only email_template.view is granted", async () => {
    renderWithPermissions(<EmailTemplatesSection />, ["email_template.view"]);

    expect(await screen.findByText("Booking Approved")).toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: /^Actions$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Edit Booking Approved$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: /^Reset Booking Approved to default$/i,
      }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — EmailTemplatesSection shows Edit and Reset buttons when email_template.update is granted", async () => {
    renderWithPermissions(<EmailTemplatesSection />, [
      "email_template.view",
      "email_template.update",
    ]);

    expect(await screen.findByText("Booking Approved")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: /^Actions$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Edit Booking Approved$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /^Reset Booking Approved to default$/i,
      }),
    ).toBeInTheDocument();
  });

  it("[NG] — SettingsPage renders read-only notice, disables inputs and switches, and hides Save changes without clinic_settings.update", async () => {
    renderWithPermissions(<SettingsPageClient />, ["clinic_settings.view"]);

    expect(await screen.findByDisplayValue("Medora Clinic")).toBeDisabled();
    expect(
      screen.getByText(/You have read-only access to clinic settings/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Save changes$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Upload logo$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("switch", {
        name: /Appointment reminder: email notifications/i,
      }),
    ).toBeDisabled();
    expect(screen.getByRole("combobox", { name: /Send reminder/i })).toBeDisabled();
  });

  it("[OK] — SettingsPage enables inputs, upload controls, and Save changes when clinic_settings.update is granted", async () => {
    renderWithPermissions(<SettingsPageClient />, [
      "clinic_settings.view",
      "clinic_settings.update",
    ]);

    expect(await screen.findByDisplayValue("Medora Clinic")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: /^Save changes$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Upload logo$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", {
        name: /Appointment reminder: email notifications/i,
      }),
    ).toBeEnabled();
  });

  it("[NG] — DashboardPageContent hides booking/doctor widgets and renders empty workspace message when unpermitted", () => {
    const emptyData: DashboardData = {
      today: "2026-12-20",
      stats: {
        appointmentsForMonth: 0,
        awaitingApproval: 0,
        doctors: 0,
        completedThisMonth: 0,
      },
      branches: [],
      todayAppointments: [],
      doctorsOnDuty: [],
      analyticsBookings: [],
    };

    renderWithPermissions(
      <DashboardPageContent
        staff={staffFixture}
        data={emptyData}
        canViewBookings={false}
        canViewDoctors={false}
      />,
      [],
    );

    expect(
      screen.queryByRole("heading", { name: /Today's appointments/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Doctors on duty today/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Clinic workspace ready/i),
    ).toBeInTheDocument();
  });
});
