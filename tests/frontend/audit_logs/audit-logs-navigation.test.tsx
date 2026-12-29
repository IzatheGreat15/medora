import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { renderWithPermissions } from "@/tests/helpers/render-with-permissions";
import { actionOk } from "@/tests/helpers/action-result";

vi.mock("next/navigation", () => ({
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

vi.mock("@/app/actions/auth", () => ({ logout: vi.fn() }));

vi.mock("@/app/(dashboard)/settings/roles/actions", () => ({
  getClinicRoles: vi.fn(),
  createClinicRole: vi.fn(),
  updateClinicRole: vi.fn(),
  deleteClinicRole: vi.fn(),
}));

import * as roleActions from "@/app/(dashboard)/settings/roles/actions";
import DashboardSidebar from "@/components/dashboard/Sidebar";
import RolesSection from "@/components/settings/RolesSection";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "@/lib/auth/permissions";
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

function renderSidebar(permissions: PermissionKey[]) {
  return render(
    <DashboardSidebar
      staff={staffFixture}
      permissions={permissions}
      collapsed={false}
      onToggle={vi.fn()}
    />,
  );
}

describe("Audit Logs navigation and role preset (S3.4.1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("S3.4.1:T16 [OK] — audit_log.view shows an Audit Logs link under Settings", () => {
    renderSidebar(["audit_log.view"]);

    fireEvent.click(screen.getByRole("button", { name: /Expand Settings/i }));
    expect(screen.getByRole("link", { name: /^Audit Logs$/i })).toHaveAttribute(
      "href",
      "/settings/audit-logs",
    );
  });

  it("S3.4.1:T17 [NG] — without audit_log.view there is no Audit Logs link", () => {
    renderSidebar(
      [...ALL_PERMISSION_KEYS].filter((key) => key !== "audit_log.view"),
    );

    fireEvent.click(screen.getByRole("button", { name: /Expand Settings/i }));
    expect(screen.queryByRole("link", { name: /^Audit Logs$/i })).not.toBeInTheDocument();
  });

  it("S3.4.1:T18 [OK] — the Clinic Manager preset pre-selects View Audit Logs but not Export Audit Logs", async () => {
    const user = userEvent.setup();
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue(actionOk([]));
    renderWithPermissions(<RolesSection />);

    await user.click(await screen.findByRole("button", { name: /create role|new role/i }));
    await user.selectOptions(
      screen.getByLabelText(/starter preset/i),
      "Clinic Manager",
    );

    expect(screen.getByRole("checkbox", { name: /view audit logs/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /export audit logs/i })).not.toBeChecked();
  });
});
