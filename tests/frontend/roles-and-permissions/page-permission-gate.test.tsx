import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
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

vi.mock("@/lib/auth/require-clinic-user", () => ({
  requireClinicUser: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));

import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import { PermissionGate } from "@/components/auth/RequirePagePermission";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROLE_A = "cccccccc-cccc-cccc-cccc-cccccccccccc";

function PermissionsProbe() {
  const { hasPermission } = usePermissions();
  return (
    <div data-testid="probe">
      booking.view={String(hasPermission("booking.view"))};booking.update=
      {String(hasPermission("booking.update"))}
    </div>
  );
}

describe("Server-side PermissionGate & fail-closed PermissionsProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireClinicUser).mockResolvedValue({
      user: { id: STAFF_A } as never,
      staff: {
        id: STAFF_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Elena",
        last_name: "Santos",
        role: "clinic_user",
        clinic_role: "staff",
      },
      clinicId: CLINIC_A,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("[NG] — PermissionGate renders Access Restricted with human-readable label and omits protected children when permission is missing", async () => {
    installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
    });

    const element = await PermissionGate({
      permission: "booking.view",
      children: <div data-testid="protected-bookings">Sensitive Bookings</div>,
    });
    render(element);

    expect(
      screen.getByRole("heading", { name: "Access Restricted" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/View Booking/i);
    expect(screen.getByRole("alert")).toHaveTextContent(/booking\.view/i);
    expect(
      screen.getByRole("link", { name: /Back to Dashboard/i }),
    ).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByTestId("protected-bookings")).not.toBeInTheDocument();
  });

  it("[OK] — PermissionGate renders protected children and hydrates PermissionsProvider when permission is granted", async () => {
    installInMemorySupabase({
      roles: [{ id: ROLE_A, clinic_id: CLINIC_A, name: "Booking Viewer" }],
      role_permissions: [{ role_id: ROLE_A, permission_key: "booking.view" }],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_A }],
    });

    const element = await PermissionGate({
      permission: "booking.view",
      children: <PermissionsProbe />,
    });
    render(element);

    expect(screen.getByTestId("probe")).toHaveTextContent(
      "booking.view=true;booking.update=false",
    );
    expect(
      screen.queryByRole("heading", { name: "Access Restricted" }),
    ).not.toBeInTheDocument();
  });

  it("[NG] — usePermissions fails closed when rendered outside PermissionsProvider", () => {
    render(<PermissionsProbe />);

    expect(screen.getByTestId("probe")).toHaveTextContent(
      "booking.view=false;booking.update=false",
    );
  });
});
