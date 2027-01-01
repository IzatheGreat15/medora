import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

  it("S9.1.1:T11 [OK] — RolesSection renders role list, Branches matrix with Select All, own-clinic indicator, and dispatches create, edit, and delete actions", async () => {
    const user = userEvent.setup();
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue({ ok: true, data: [
      {
        id: "r1",
        clinic_id: "c1",
        name: "Branch Manager",
        permissions: ["branch.view", "branch.update"],
        permissionCount: 2,
      },
    ] });
    vi.mocked(roleActions.createClinicRole).mockResolvedValue({ ok: true, data: {
      id: "r2",
      name: "Branch Admin",
      clinic_id: "c1",
    } });
    vi.mocked(roleActions.updateClinicRole).mockResolvedValue({ ok: true, data: { success: true } });
    vi.mocked(roleActions.deleteClinicRole).mockResolvedValue({ ok: true, data: { success: true } });

    render(<RolesSection />);

    await waitFor(() => {
      expect(screen.getByText("Branch Manager")).toBeInTheDocument();
    });
    expect(screen.getByText(/own clinic/i)).toBeInTheDocument();

    // Create flow
    await user.click(screen.getByRole("button", { name: /create role|new role/i }));
    await user.type(screen.getByLabelText(/role name/i), "Branch Admin");
    await user.click(screen.getByRole("checkbox", { name: /select all branches/i }));
    await user.click(screen.getByRole("button", { name: /save role/i }));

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

    // Edit flow
    await user.click(screen.getByRole("button", { name: /edit branch manager/i }));
    const editDialog = screen.getByRole("dialog");
    const roleNameInput = within(editDialog).getByLabelText(/role name/i);
    await user.clear(roleNameInput);
    await user.type(roleNameInput, "Branch Lead");
    await user.click(within(editDialog).getByRole("checkbox", { name: /add branch/i }));
    await user.click(within(editDialog).getByRole("button", { name: /save role/i }));

    await waitFor(() => {
      expect(roleActions.updateClinicRole).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "r1",
          name: "Branch Lead",
          permissions: expect.arrayContaining([
            "branch.view",
            "branch.update",
            "branch.create",
          ]),
        }),
      );
    });

    // Delete flow
    await user.click(screen.getByRole("button", { name: /delete branch manager/i }));
    const deleteDialog = screen.getByRole("alertdialog");
    await user.click(within(deleteDialog).getByRole("button", { name: /delete role/i }));

    await waitFor(() => {
      expect(roleActions.deleteClinicRole).toHaveBeenCalledWith("r1");
    });
  });

  it("S9.1.1:T12 [NG] — RolesSection shows inline validation error for empty role name and server duplicate-name rejection", async () => {
    const user = userEvent.setup();
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue({ ok: true, data: [
      {
        id: "r1",
        clinic_id: "c1",
        name: "Branch Manager",
        permissions: ["branch.view"],
        permissionCount: 1,
      },
    ] });
    vi.mocked(roleActions.createClinicRole).mockResolvedValue(
      { ok: false, error: 'A role named "Server Dup" already exists in this clinic.' },
    );

    render(<RolesSection />);

    await waitFor(() => {
      expect(screen.getByText("Branch Manager")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /create role|new role/i }));
    await user.click(screen.getByRole("button", { name: /save role/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/role name is required/i);
    expect(roleActions.createClinicRole).not.toHaveBeenCalled();

    // Server duplicate-name error keeps dialog open and surfaces error in alert
    await user.type(screen.getByLabelText(/role name/i), "Server Dup");
    await user.click(screen.getByRole("button", { name: /save role/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /already exists in this clinic/i,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("S9.1.2:T7 [OK] — StaffSection displays assigned role badges and multi-role checkboxes in Add/Edit modal", async () => {
    const user = userEvent.setup();
    vi.mocked(roleActions.getClinicRoles).mockResolvedValue({ ok: true, data: [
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
    ] });
    vi.mocked(staffActions.getClinicStaff).mockResolvedValue({ ok: true, data: [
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
    ] });

    render(<StaffSection />);

    await waitFor(() => {
      expect(screen.getByText("Elena Santos")).toBeInTheDocument();
    });
    expect(screen.getByText("Branch Manager")).toBeInTheDocument();
    expect(screen.queryByText("Full access")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /edit elena santos/i }));
    expect(
      await screen.findByRole("checkbox", { name: /branch creator/i }),
    ).toBeInTheDocument();
  });
});
