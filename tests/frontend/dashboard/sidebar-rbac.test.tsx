import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import DashboardSidebar from "@/components/dashboard/Sidebar";
import type { DashboardStaff } from "@/lib/auth/types";

let mockedPathname = "/dashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => mockedPathname,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => <a href={href} {...props}>{children}</a>,
}));

vi.mock("@/app/actions/auth", () => ({
  logout: vi.fn(),
}));

const staff: DashboardStaff = {
  id: "staff-1",
  first_name: "Elena",
  last_name: "Santos",
  role: "clinic_user",
  clinic_role: "staff",
  clinic_id: "clinic-1",
  clinic_name: "Medora Clinic",
};

describe("S7.1.6 dashboard RBAC", () => {
  beforeEach(() => {
    mockedPathname = "/dashboard";
  });

  afterEach(() => cleanup());

  it("S7.1.6:T1 [NG] — hides restricted sidebar modules with no effective permissions", () => {
    render(
      <DashboardSidebar
        staff={staff}
        permissions={[]}
        collapsed={false}
        onToggle={vi.fn()}
      />,
    );

    expect(screen.getByRole("link", { name: /^Dashboard$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Help & support$/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Branches$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Doctors$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Services$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Settings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Settings/i })).not.toBeInTheDocument();
  });

  it("S7.1.6:T2 [OK] — shows only the permitted branch module", () => {
    render(
      <DashboardSidebar
        staff={staff}
        permissions={["branch.view"]}
        collapsed={false}
        onToggle={vi.fn()}
      />,
    );

    expect(screen.getByRole("link", { name: /^Branches$/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Bookings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Doctors$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Services$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Settings$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Settings/i })).not.toBeInTheDocument();
  });
});
