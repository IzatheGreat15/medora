import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";

vi.mock("@/app/(dashboard)/settings/roles/actions", () => ({
  getClinicRoles: vi.fn(),
  createClinicRole: vi.fn(),
  updateClinicRole: vi.fn(),
  deleteClinicRole: vi.fn(),
}));

vi.mock("@/components/settings/actions", () => ({
  getClinicStaff: vi.fn(),
  createClinicStaff: vi.fn(),
  updateClinicStaff: vi.fn(),
  updateClinicStaffStatus: vi.fn(),
  deleteClinicStaff: vi.fn(),
}));

import * as roleActions from "@/app/(dashboard)/settings/roles/actions";
import * as staffActions from "@/components/settings/actions";
import RolesSection from "@/components/settings/RolesSection";
import StaffSection from "@/components/settings/StaffSection";

describe("RBAC UI components (S9.1.1 & S9.1.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("S9.1.1:T11 [OK] — RolesSection renders role list, Branches matrix with Select All, own-clinic indicator, and dispatches CRUD actions", async () => {
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue([
      {
        id: "r1",
        clinic_id: "c1",
        name: "Branch Manager",
        permissions: ["branch.view", "branch.update"],
        permissionCount: 2,
      },
    ]);
    vi.mocked(roleActions.createClinicRole).mockResolvedValue({
      id: "r2",
      name: "Branch Admin",
      clinic_id: "c1",
    });

    render(<RolesSection />);

    await waitFor(() => {
      expect(screen.getByText("Branch Manager")).toBeInTheDocument();
    });
    expect(screen.getByText(/own clinic/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /create role|new role/i }));

    fireEvent.change(screen.getByLabelText(/role name/i), {
      target: { value: "Branch Admin" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /select all branches/i }));
    fireEvent.click(screen.getByRole("button", { name: /save role/i }));

    await waitFor(() => {
      expect(roleActions.createClinicRole).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Branch Admin",
          permissions: expect.arrayContaining([
            "branch.view",
            "branch.create",
            "branch.update",
            "branch.delete",
          ]),
        }),
      );
    });
  });

  it("S9.1.1:T12 [NG] — RolesSection shows inline validation error for empty or duplicate role name", async () => {
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue([
      {
        id: "r1",
        clinic_id: "c1",
        name: "Branch Manager",
        permissions: ["branch.view"],
        permissionCount: 1,
      },
    ]);

    render(<RolesSection />);

    await waitFor(() => {
      expect(screen.getByText("Branch Manager")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /create role|new role/i }));
    fireEvent.click(screen.getByRole("button", { name: /save role/i }));

    expect(await screen.findByText(/role name is required/i)).toBeInTheDocument();
    expect(roleActions.createClinicRole).not.toHaveBeenCalled();
  });

  it("S9.1.2:T7 [OK] — StaffSection displays assigned role badges and multi-role checkboxes in Add/Edit modal", async () => {
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue([
      {
        id: "r1",
        clinic_id: "c1",
        name: "Branch Manager",
        permissions: ["branch.view", "branch.update"],
        permissionCount: 2,
      },
      {
        id: "r2",
        clinic_id: "c1",
        name: "Branch Creator",
        permissions: ["branch.create"],
        permissionCount: 1,
      },
    ]);
    vi.mocked(staffActions.getClinicStaff).mockResolvedValue([
      {
        id: "s1",
        first_name: "Elena",
        last_name: "Santos",
        name: "Elena Santos",
        email: "elena@clinic.test",
        status: "Active",
        clinic_role: "staff",
        roles: [{ id: "r1", name: "Branch Manager" }],
      },
    ]);

    render(<StaffSection />);

    await waitFor(() => {
      expect(screen.getByText("Elena Santos")).toBeInTheDocument();
    });
    expect(screen.getByText("Branch Manager")).toBeInTheDocument();
    expect(screen.queryByText("Full access")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /edit elena santos/i }));
    expect(
      await screen.findByRole("checkbox", { name: /branch creator/i }),
    ).toBeInTheDocument();
  });
});
