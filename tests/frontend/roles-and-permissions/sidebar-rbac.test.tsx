import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

let mockedPathname = "/dashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => mockedPathname,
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

vi.mock("@/app/actions/auth", () => ({
  logout: vi.fn(),
}));

import DashboardSidebar from "@/components/dashboard/Sidebar";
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

function renderSidebar(
  permissions: PermissionKey[],
  options: { collapsed?: boolean; onToggle?: () => void } = {},
) {
  return render(
    <DashboardSidebar
      staff={staffFixture}
      permissions={permissions}
      collapsed={options.collapsed ?? false}
      onToggle={options.onToggle ?? vi.fn()}
    />,
  );
}

describe("DashboardSidebar RBAC visibility", () => {
  beforeEach(() => {
    mockedPathname = "/dashboard";
  });

  afterEach(() => {
    cleanup();
  });

  it("[NG] — hides Bookings, Branches, Doctors, Services, and Settings when user has no permissions", () => {
    renderSidebar([]);

    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Help & support$/i })).toBeInTheDocument();

    expect(screen.queryByRole("link", { name: /^Bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Branches$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Doctors$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Services$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Settings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Settings/i })).not.toBeInTheDocument();
  });

  it("[OK] — shows only permitted module links when user holds branch.view", () => {
    renderSidebar(["branch.view"]);

    expect(screen.getByRole("link", { name: /^Branches$/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Doctors$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Services$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Settings$/i })).not.toBeInTheDocument();
  });

  it("[OK] — renders Settings as a single non-link toggle when user has staff.view without clinic_settings.view", () => {
    renderSidebar(["staff.view"]);

    expect(screen.queryByRole("link", { name: /^Settings$/i })).not.toBeInTheDocument();
    const toggleButtons = screen.getAllByRole("button", {
      name: /(Expand|Collapse) Settings/i,
    });
    expect(toggleButtons).toHaveLength(1);
    expect(toggleButtons[0]).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggleButtons[0]);

    expect(
      screen.getByRole("button", { name: /^Collapse Settings$/i }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /^Staff$/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Roles$/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^Email Templates$/i }),
    ).not.toBeInTheDocument();
  });

  it("[OK] — renders Settings with its Clinic Settings child when user only has clinic_settings.view", () => {
    renderSidebar(["clinic_settings.view"]);

    expect(screen.getByRole("link", { name: /^Settings$/i })).toHaveAttribute(
      "href",
      "/settings",
    );
    fireEvent.click(screen.getByRole("button", { name: /Expand Settings/i }));
    expect(
      screen.getByRole("link", { name: /^Clinic Settings$/i }),
    ).toHaveAttribute("href", "/settings");
  });

  it("[OK] — sets aria-current only on the active submenu link when visiting a child settings route", () => {
    mockedPathname = "/settings/staff";
    renderSidebar(["clinic_settings.view", "staff.view"]);

    const settingsLink = screen.getByRole("link", { name: /^Settings$/i });
    const staffLink = screen.getByRole("link", { name: /^Staff$/i });
    const clinicSettingsLink = screen.getByRole("link", {
      name: /^Clinic Settings$/i,
    });

    expect(settingsLink).not.toHaveAttribute("aria-current", "page");
    expect(staffLink).toHaveAttribute("aria-current", "page");
    expect(clinicSettingsLink).not.toHaveAttribute("aria-current", "page");
  });

  it("[OK] — provides accessible icon labels in collapsed mode and expands sidebar when clicking a parent with children", () => {
    const onToggle = vi.fn();
    renderSidebar(Array.from(ALL_PERMISSION_KEYS), { collapsed: true, onToggle });

    const collapsedSettingsLink = screen.getByRole("link", { name: /^Settings$/i });
    expect(collapsedSettingsLink).toBeInTheDocument();

    fireEvent.click(collapsedSettingsLink);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("[OK] — shows all navigation and Settings submenu links when all permissions are present", () => {
    renderSidebar(Array.from(ALL_PERMISSION_KEYS));

    expect(screen.getByRole("link", { name: /^Bookings$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Branches$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Doctors$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Services$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Settings$/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Expand Settings$/i }));
    expect(
      screen.getByRole("link", { name: /^Clinic Settings$/i }),
    ).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("link", { name: /^Staff$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Roles$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^Email Templates$/i }),
    ).toBeInTheDocument();
  });
});
