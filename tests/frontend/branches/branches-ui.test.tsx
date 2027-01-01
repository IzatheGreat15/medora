import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";
import userEvent from "@testing-library/user-event";

const pushMock = vi.fn();
let mockedBranchId = "branch-1";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  useParams: () => ({ id: mockedBranchId }),
}));

vi.mock("@/app/(dashboard)/branches/actions", () => ({
  getBranches: vi.fn(),
  getBranchLimit: vi.fn(),
  createBranch: vi.fn(),
  getBranchById: vi.fn(),
  updateBranch: vi.fn(),
  deleteBranch: vi.fn(),
}));

import * as actions from "@/app/(dashboard)/branches/actions";
import BranchesPage from "@/app/(dashboard)/branches/BranchesPageClient";
import EditBranchPage from "@/app/(dashboard)/branches/[id]/edit/EditBranchPageClient";
import { actionOk } from "@/tests/helpers/action-result";

function makeBranch(overrides: Partial<actions.Branch> = {}): actions.Branch {
  return {
    id: "branch-1",
    clinic_id: "clinic-1",
    name: "Makati Main",
    code: "MKT-01",
    address: "120 Ayala Ave",
    phone: "09171234567",
    email: "makati@example.invalid",
    status: "Active",
    opening_hours: {},
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    created_by: "staff-1",
    updated_by: "staff-1",
    doctors: 2,
    ...overrides,
  };
}

function makeBranchDetail(
  overrides: Partial<actions.Branch & { doctorList: Array<{
    id: string;
    name: string;
    specialty: string;
    email: string;
    phone: string;
    status: "Active" | "Inactive";
    branches: string[];
  }> }> = {},
) {
  return {
    ...makeBranch(),
    opening_hours: {
      Monday: { open: true, start: "08:30", end: "16:30" },
    },
    doctors: 2,
    doctorList: [
      {
        id: "doc-1",
        name: "Dr. Ana Reyes",
        specialty: "Cardiology",
        email: "ana@example.invalid",
        phone: "09171110001",
        status: "Active" as const,
        branches: [],
      },
      {
        id: "doc-2",
        name: "Dr. Ben Cruz",
        specialty: "Dermatology",
        email: "ben@example.invalid",
        phone: "09171110002",
        status: "Inactive" as const,
        branches: [],
      },
    ],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("F2.1 Branches frontend characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedBranchId = "branch-1";
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  // ---------------------------------------------------------------------------
  // S2.1.1 — Create a branch
  // ---------------------------------------------------------------------------

  it("S2.1.1:T7 [OK] — Add branch modal submits fields + Inactive status, disables & blocks close while saving, resets on reopen, reloads, and dismisses banner", async () => {
    const user = userEvent.setup();
    const pendingCreate = deferred<{ success: true; branch: actions.Branch }>();

    vi.mocked(actions.getBranches)
      .mockResolvedValueOnce({ ok: true, data: [] })
      .mockResolvedValueOnce({ ok: true, data: [
        makeBranch({
          id: "branch-new",
          name: "Cebu Branch",
          code: "CEB-01",
          status: "Inactive",
        }),
      ] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });
    vi.mocked(actions.createBranch).mockReturnValueOnce(
      pendingCreate.promise.then(actionOk),
    );

    render(<BranchesPage />);

    const emptyAddBtn = await screen.findByRole("button", {
      name: /Add your first branch/i,
    });
    await user.click(emptyAddBtn);

    const dialog = screen.getByRole("dialog", { name: /Add branch/i });
    await user.type(within(dialog).getByLabelText(/Branch name/i), "Cebu Branch");
    await user.type(within(dialog).getByLabelText(/Branch code/i), "CEB-01");
    await user.type(within(dialog).getByLabelText(/^Address/i), "Osmena Blvd");
    await user.type(within(dialog).getByLabelText(/Phone number/i), "09175550100");
    await user.type(within(dialog).getByLabelText(/Email address/i), "cebu@example.invalid");

    // Select Inactive via the unnamed Status CustomSelect inside dialog
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(within(dialog).getByRole("option", { name: "Inactive" }));

    await user.click(within(dialog).getByRole("button", { name: /^Create branch$/i }));

    // While pending: buttons disabled and backdrop / Close modal blocked
    expect(within(dialog).getByRole("button", { name: /^Cancel$/i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: /Creating/i })).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: /Close modal/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const backdrop = dialog.parentElement;
    if (backdrop) {
      fireEvent.mouseDown(backdrop);
    }
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    pendingCreate.resolve({
      success: true,
      branch: makeBranch({ id: "branch-new", name: "Cebu Branch", code: "CEB-01", status: "Inactive" }),
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(actions.createBranch).toHaveBeenCalledWith({
      name: "Cebu Branch",
      code: "CEB-01",
      address: "Osmena Blvd",
      phone: "09175550100",
      email: "cebu@example.invalid",
      status: "Inactive",
    });
    expect(actions.getBranches).toHaveBeenCalledTimes(2);

    const statusBanner = screen
      .getAllByRole("status")
      .find((el) => el.textContent?.includes("Branch created successfully."));
    expect(statusBanner).toBeDefined();

    await user.click(screen.getByRole("button", { name: /Dismiss message/i }));
    expect(screen.queryByText("Branch created successfully.")).not.toBeInTheDocument();

    // Reopening modal confirms form fields reset to defaults
    await user.click(screen.getByRole("button", { name: /^Add branch$/i }));
    const reopened = screen.getByRole("dialog", { name: /Add branch/i });
    expect(within(reopened).getByLabelText(/Branch name/i)).toHaveValue("");
    expect(within(reopened).getByLabelText(/Branch code/i)).toHaveValue("");
    expect(within(reopened).getByRole("combobox")).toHaveTextContent("Active");
  }, 15_000);

  it("S2.1.1:T8 [OK] — Add branch modal dismisses via Cancel, Close modal, and backdrop onMouseDown without calling createBranch", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [makeBranch()] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });

    render(<BranchesPage />);

    const addButton = await screen.findByRole("button", { name: /^Add branch$/i });

    // Cancel
    await user.click(addButton);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Cancel$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Close modal button
    await user.click(addButton);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Close modal/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Backdrop mouseDown
    await user.click(addButton);
    const backdrop = screen.getByRole("dialog").parentElement;
    expect(backdrop).not.toBeNull();
    fireEvent.mouseDown(backdrop!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    expect(actions.createBranch).not.toHaveBeenCalled();
  });

  it("S2.1.1:T9 [NG] — whitespace-only required fields trigger inline formError without calling createBranch", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [makeBranch()] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });

    render(<BranchesPage />);

    await user.click(await screen.findByRole("button", { name: /^Add branch$/i }));
    const dialog = screen.getByRole("dialog");

    await user.type(within(dialog).getByLabelText(/Branch name/i), "   ");
    await user.type(within(dialog).getByLabelText(/Branch code/i), "   ");
    await user.type(within(dialog).getByLabelText(/^Address/i), "   ");
    await user.type(within(dialog).getByLabelText(/Phone number/i), "   ");

    await user.click(within(dialog).getByRole("button", { name: /^Create branch$/i }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Please complete all required fields.",
    );
    expect(actions.createBranch).not.toHaveBeenCalled();
  });

  it("S2.1.1:T10 [NG] — createBranch rejection keeps Add modal open with role='alert' and re-enables controls", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [makeBranch()] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });
    vi.mocked(actions.createBranch)
      .mockResolvedValueOnce({ ok: false, error: "This branch code is already in use." })
      .mockRejectedValueOnce("raw non-error rejection");

    render(<BranchesPage />);

    await user.click(await screen.findByRole("button", { name: /^Add branch$/i }));
    const dialog = screen.getByRole("dialog");

    await user.type(within(dialog).getByLabelText(/Branch name/i), "North");
    await user.type(within(dialog).getByLabelText(/Branch code/i), "MKT-01");
    await user.type(within(dialog).getByLabelText(/^Address/i), "123 St");
    await user.type(within(dialog).getByLabelText(/Phone number/i), "09170000000");

    await user.click(within(dialog).getByRole("button", { name: /^Create branch$/i }));
    expect(
      await within(dialog).findByRole("alert", {}, { timeout: 3000 }),
    ).toHaveTextContent("This branch code is already in use.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Create branch$/i })).toBeEnabled();

    // Non-Error rejection fallback
    await user.click(within(dialog).getByRole("button", { name: /^Create branch$/i }));
    expect(
      await within(dialog).findByRole("alert", {}, { timeout: 3000 }),
    ).toHaveTextContent("Unable to create branch. Please try again.");
  }, 15_000);

  // ---------------------------------------------------------------------------
  // S2.1.2 — List and view branches
  // ---------------------------------------------------------------------------

  it("S2.1.2:T5 [OK] — /branches shows loading spinner, summary cards, fallbacks, search/status filtering, no-match state, and Edit navigation", async () => {
    const user = userEvent.setup();
    const pendingBranches = deferred<actions.Branch[]>();
    vi.mocked(actions.getBranches).mockReturnValueOnce(pendingBranches.promise.then(actionOk));
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });

    render(<BranchesPage />);

    expect(screen.getByText("Loading branches...")).toBeInTheDocument();

    pendingBranches.resolve([
      makeBranch({
        id: "b-1",
        name: "Makati Hub",
        code: "MKT-01",
        address: "Ayala Ave",
        phone: "09170000001",
        email: "mkt@example.invalid",
        status: "Active",
        doctors: 3,
      }),
      makeBranch({
        id: "b-2",
        name: "Davao Hub",
        code: "DVO-02",
        address: "JP Laurel",
        phone: "",
        email: null,
        status: "Inactive",
        doctors: 1,
      }),
    ]);

    expect(await screen.findByText("Makati Hub")).toBeInTheDocument();
    expect(screen.getByText("No phone provided")).toBeInTheDocument();
    expect(screen.getByText("No email provided")).toBeInTheDocument();
    expect(screen.getByText("1 inactive branch")).toBeInTheDocument();
    expect(screen.getByText("Showing 2 branches")).toBeInTheDocument();

    // Search by code / email / address
    const searchInput = screen.getByLabelText(/Search branches/i);
    await user.type(searchInput, "DVO-02");
    expect(screen.queryByText("Makati Hub")).not.toBeInTheDocument();
    expect(screen.getByText("Davao Hub")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 branch")).toBeInTheDocument();

    // Status filter + search -> no match state
    await user.click(screen.getByRole("combobox", { name: /Filter branches by status/i }));
    await user.click(screen.getByRole("option", { name: "Active" }));
    expect(screen.getByText("No branches found")).toBeInTheDocument();
    expect(
      screen.getByText("Try changing your search or status filter."),
    ).toBeInTheDocument();

    // Reset filter & search -> click Edit
    await user.clear(searchInput);
    await user.click(screen.getByRole("combobox", { name: /Filter branches by status/i }));
    await user.click(screen.getByRole("option", { name: "All statuses" }));
    await user.click(screen.getByRole("button", { name: "Edit Makati Hub" }));

    expect(pushMock).toHaveBeenCalledWith("/branches/b-1/edit");
  }, 15_000);

  it("S2.1.2:T6 [OK] — /branches initial empty mount renders 'No branches yet' copy", async () => {
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 2 });

    render(<BranchesPage />);

    expect(await screen.findByText("No branches yet")).toBeInTheDocument();
    expect(
      screen.getByText("Add your first clinic location to get started."),
    ).toBeInTheDocument();
  });

  it("S2.1.2:T7 [NG] — /branches renders dismissible role='alert' banner when getBranches or getBranchLimit rejects", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [] });
    vi.mocked(actions.getBranchLimit).mockResolvedValueOnce(
      { ok: false, error: "Unable to load plan limit." },
    );

    render(<BranchesPage />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to load plan limit.");

    await user.click(screen.getByRole("button", { name: /Dismiss error/i }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("S2.1.2:T8 [OK] — /branches/[id]/edit shows loading state, merges defaultHours, renders duplicate headings and DoctorsTable search/navigation", async () => {
    const user = userEvent.setup();
    const pendingDetail = deferred<ReturnType<typeof makeBranchDetail>>();
    vi.mocked(actions.getBranchById).mockReturnValueOnce(pendingDetail.promise.then(actionOk));

    render(<EditBranchPage />);
    expect(screen.getByText("Loading branch details...")).toBeInTheDocument();

    pendingDetail.resolve(makeBranchDetail());

    expect(
      await screen.findByRole("heading", { level: 2, name: "Doctors at this branch" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Doctors at this branch" }),
    ).toBeInTheDocument();

    // Merged defaultHours: Monday overridden to 08:30, Sunday defaults to Closed
    expect(screen.getByLabelText("Monday opening time")).toHaveValue("08:30");
    expect(screen.getByText("Closed")).toBeInTheDocument();

    // DoctorsTable search & Clear search
    const docSearch = screen.getByLabelText(/Search doctors/i);
    await user.type(docSearch, "Dr. Ana");
    expect(screen.getByText("Dr. Ana Reyes")).toBeInTheDocument();
    expect(screen.queryByText("Dr. Ben Cruz")).not.toBeInTheDocument();

    await user.clear(docSearch);
    await user.type(docSearch, "Nobody");
    expect(screen.getByText("No matching doctors")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Clear search/i }));
    expect(screen.getByText("Dr. Ben Cruz")).toBeInTheDocument();

    // Navigation callbacks
    await user.click(screen.getByRole("button", { name: "Edit Dr. Ana Reyes" }));
    expect(pushMock).toHaveBeenCalledWith("/doctors/doc-1/edit");

    await user.click(screen.getByRole("button", { name: "Delete Dr. Ben Cruz" }));
    expect(pushMock).toHaveBeenCalledWith("/doctors/doc-2/edit");

    await user.click(screen.getByRole("button", { name: /Manage doctors/i }));
    expect(pushMock).toHaveBeenCalledWith("/doctors");
  });

  it("S2.1.2:T9 [OK] — /branches/[id]/edit with zero assigned doctors renders DoctorsTable empty state without Clear search", async () => {
    vi.mocked(actions.getBranchById).mockResolvedValue(
      { ok: true, data: makeBranchDetail({ doctors: 0, doctorList: [] }) },
    );

    render(<EditBranchPage />);

    expect(
      await screen.findByText(/0 doctors assigned to this location\./i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "DIV" &&
          el.children.length === 1 &&
          el.children[0].tagName === "SPAN" &&
          el.textContent?.trim() === "0 doctors",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("No doctors assigned")).toBeInTheDocument();
    expect(
      screen.getByText("No doctors are currently assigned to this branch."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Clear search/i })).not.toBeInTheDocument();
  });

  it("S2.1.2:T10 [NG] — /branches/[id]/edit renders Branch not found fallback and navigates back to /branches", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranchById).mockResolvedValueOnce(
      { ok: false, error: "Branch not found or you are not authorized to access it." },
    );

    render(<EditBranchPage />);

    expect(
      await screen.findByRole("heading", { name: /Branch not found/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Branch not found or you are not authorized to access it."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Back to branches/i }));
    expect(pushMock).toHaveBeenCalledWith("/branches");
  });

  // ---------------------------------------------------------------------------
  // S2.1.3 — Update a branch
  // ---------------------------------------------------------------------------

  it("S2.1.3:T6 [OK] — /branches/[id]/edit shows readOnly code, toggles Monday Closed, disables while saving, and dismisses/clears Toast on field & hours edits", async () => {
    const user = userEvent.setup();
    const pendingSave = deferred<{ success: true }>();
    vi.mocked(actions.getBranchById).mockResolvedValue({ ok: true, data: makeBranchDetail() });
    vi.mocked(actions.updateBranch)
      .mockReturnValueOnce(pendingSave.promise.then(actionOk))
      .mockResolvedValue({ ok: true, data: { success: true } });

    render(<EditBranchPage />);

    const codeInput = await screen.findByDisplayValue("MKT-01");
    expect(codeInput).toHaveAttribute("readOnly");

    // Uncheck Monday Open (index 0) -> Closed label count increases from 1 (Sunday) to 2
    const openCheckboxes = screen.getAllByRole("checkbox", { name: "Open" });
    await user.click(openCheckboxes[0]);
    expect(screen.getAllByText("Closed")).toHaveLength(2);

    const nameInput = screen.getByPlaceholderText("e.g. Cebu Branch");
    await user.clear(nameInput);
    await user.type(nameInput, "Makati Updated");

    fireEvent.change(screen.getByLabelText("Tuesday opening time"), {
      target: { value: "09:30" },
    });
    fireEvent.change(screen.getByLabelText("Tuesday closing time"), {
      target: { value: "18:30" },
    });

    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    expect(screen.getByRole("button", { name: /Saving/i })).toBeDisabled();

    pendingSave.resolve({ success: true });

    const toast = await waitFor(() => {
      const match = screen
        .getAllByRole("status")
        .find((el) => el.textContent?.includes("Branch details saved successfully."));
      if (!match) throw new Error("Toast not rendered yet");
      return match;
    });
    expect(within(toast).getByText("Success")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save changes/i })).toBeEnabled();
    expect(actions.updateBranch).toHaveBeenCalledWith(
      "branch-1",
      expect.objectContaining({
        name: "Makati Updated",
        openingHours: expect.objectContaining({
          Monday: expect.objectContaining({ open: false }),
          Tuesday: { open: true, start: "09:30", end: "18:30" },
        }),
      }),
    );

    // Manual dismiss
    await user.click(screen.getByRole("button", { name: /Dismiss notification/i }));
    expect(screen.queryByText("Branch details saved successfully.")).not.toBeInTheDocument();

    // Save again -> clear via updateField
    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    expect(await screen.findByText("Branch details saved successfully.")).toBeInTheDocument();
    await user.type(nameInput, "!");
    expect(screen.queryByText("Branch details saved successfully.")).not.toBeInTheDocument();

    // Save again -> clear via handleHoursChange
    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    expect(await screen.findByText("Branch details saved successfully.")).toBeInTheDocument();
    await user.click(screen.getAllByRole("checkbox", { name: "Open" })[0]);
    expect(screen.queryByText("Branch details saved successfully.")).not.toBeInTheDocument();
  }, 15_000);

  it("S2.1.3:T7 [OK] — success Toast auto-dismisses after 5000ms", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.mocked(actions.getBranchById).mockResolvedValue({ ok: true, data: makeBranchDetail() });
    vi.mocked(actions.updateBranch).mockResolvedValue({ ok: true, data: { success: true } });

    render(<EditBranchPage />);

    await screen.findByDisplayValue("MKT-01");
    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    expect(await screen.findByText("Branch details saved successfully.")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText("Branch details saved successfully.")).not.toBeInTheDocument();
  });

  it("S2.1.3:T8 [NG] — /branches/[id]/edit renders error Toast on updateBranch rejection and re-enables Save changes", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranchById).mockResolvedValue({ ok: true, data: makeBranchDetail() });
    vi.mocked(actions.updateBranch).mockResolvedValueOnce(
      { ok: false, error: "Unable to save branch changes." },
    );

    render(<EditBranchPage />);

    await screen.findByDisplayValue("MKT-01");
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Something went wrong")).toBeInTheDocument();
    expect(within(alert).getByText("Unable to save branch changes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save changes/i })).toBeEnabled();
  });

  // ---------------------------------------------------------------------------
  // S2.1.4 — Activate or deactivate a branch
  // ---------------------------------------------------------------------------

  it("S2.1.4:T4 [OK] — /branches renders Active/Inactive status badges, counts, no inline status toggle, and filters via CustomSelect", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [
      makeBranch({ id: "b-1", name: "Active Clinic", status: "Active" }),
      makeBranch({ id: "b-2", name: "Paused Clinic", status: "Inactive" }),
    ] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });

    render(<BranchesPage />);

    expect(await screen.findByText("Active Clinic")).toBeInTheDocument();
    expect(screen.getByText("1 inactive branch")).toBeInTheDocument();

    const table = screen.getByRole("table");
    expect(within(table).getByText("Active")).toBeInTheDocument();
    expect(within(table).getByText("Inactive")).toBeInTheDocument();
    expect(
      within(table).queryByRole("button", { name: /activate|deactivate/i }),
    ).not.toBeInTheDocument();

    const filterBox = screen.getByRole("combobox", { name: /Filter branches by status/i });
    await user.click(filterBox);
    await user.click(screen.getByRole("option", { name: "Active" }));
    expect(screen.getByText("Active Clinic")).toBeInTheDocument();
    expect(screen.queryByText("Paused Clinic")).not.toBeInTheDocument();

    await user.click(filterBox);
    await user.click(screen.getByRole("option", { name: "Inactive" }));
    expect(screen.queryByText("Active Clinic")).not.toBeInTheDocument();
    expect(screen.getByText("Paused Clinic")).toBeInTheDocument();

    await user.click(filterBox);
    await user.click(screen.getByRole("option", { name: "All statuses" }));
    expect(screen.getByText("Active Clinic")).toBeInTheDocument();
    expect(screen.getByText("Paused Clinic")).toBeInTheDocument();
  });

  it("S2.1.4:T5 [OK] — /branches/[id]/edit submits Inactive selected from Branch status CustomSelect", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranchById).mockResolvedValue({ ok: true, data: makeBranchDetail({ status: "Active" }) });
    vi.mocked(actions.updateBranch).mockResolvedValue({ ok: true, data: { success: true } });

    render(<EditBranchPage />);

    await screen.findByDisplayValue("MKT-01");
    await user.click(screen.getByRole("combobox", { name: /Branch status/i }));
    await user.click(screen.getByRole("option", { name: "Inactive" }));
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    await waitFor(() => {
      expect(actions.updateBranch).toHaveBeenCalledWith(
        "branch-1",
        expect.objectContaining({ status: "Inactive" }),
      );
    });
    expect(await screen.findByText("Branch details saved successfully.")).toBeInTheDocument();
  });

  // ---------------------------------------------------------------------------
  // S2.1.5 — Delete a branch
  // ---------------------------------------------------------------------------

  it("S2.1.5:T5 [OK] — Delete modal disables row/modal controls while pending, removes row locally without re-fetch, and dismisses banner", async () => {
    const user = userEvent.setup();
    const pendingDelete = deferred<{ success: true }>();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [
      makeBranch({ id: "b-del", name: "North Branch", code: "NTH-01" }),
    ] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });
    vi.mocked(actions.deleteBranch).mockReturnValueOnce(pendingDelete.promise.then(actionOk));

    render(<BranchesPage />);

    const deleteRowBtn = await screen.findByRole("button", { name: "Delete North Branch" });
    await user.click(deleteRowBtn);

    const dialog = screen.getByRole("dialog", { name: /Delete branch/i });
    expect(within(dialog).getByText("North Branch")).toBeInTheDocument();
    expect(within(dialog).getByText("Branch code: NTH-01")).toBeInTheDocument();
    expect(within(dialog).getByText("This action cannot be undone.")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^Delete branch$/i }));

    expect(deleteRowBtn).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: /^Cancel$/i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: /Deleting/i })).toBeDisabled();

    // Backdrop & Close modal blocked while deleting
    await user.click(within(dialog).getByRole("button", { name: /Close modal/i }));
    const backdrop = dialog.parentElement;
    if (backdrop) fireEvent.mouseDown(backdrop);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    pendingDelete.resolve({ success: true });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(actions.getBranches).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("North Branch")).not.toBeInTheDocument();

    const statusBanner = screen
      .getAllByRole("status")
      .find((el) => el.textContent?.includes("North Branch was deleted successfully."));
    expect(statusBanner).toBeDefined();

    await user.click(screen.getByRole("button", { name: /Dismiss message/i }));
    expect(screen.queryByText("North Branch was deleted successfully.")).not.toBeInTheDocument();
  });

  it("S2.1.5:T6 [OK] — Delete confirmation modal dismisses via Cancel, Close modal, and backdrop onMouseDown without calling deleteBranch", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [
      makeBranch({ id: "b-del", name: "North Branch", code: "NTH-01" }),
    ] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });

    render(<BranchesPage />);

    const deleteBtn = await screen.findByRole("button", { name: "Delete North Branch" });

    await user.click(deleteBtn);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Cancel$/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(deleteBtn);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Close modal/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(deleteBtn);
    const backdrop = screen.getByRole("dialog").parentElement;
    fireEvent.mouseDown(backdrop!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    expect(actions.deleteBranch).not.toHaveBeenCalled();
  });

  it("S2.1.5:T7 [NG] — deleteBranch rejection closes modal, re-enables row delete button, keeps row, and renders dismissible error alert", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: [
      makeBranch({ id: "b-del", name: "Busy Branch", code: "BSY-01" }),
    ] });
    vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: 5 });
    vi.mocked(actions.deleteBranch).mockResolvedValueOnce(
      { ok: false, error: "Unable to delete this branch. Check whether it has related records." },
    );

    render(<BranchesPage />);

    const deleteBtn = await screen.findByRole("button", { name: "Delete Busy Branch" });
    await user.click(deleteBtn);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Delete branch$/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(screen.getByText("Busy Branch")).toBeInTheDocument();
    expect(deleteBtn).toBeEnabled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to delete this branch. Check whether it has related records.",
    );

    await user.click(screen.getByRole("button", { name: /Dismiss error/i }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // ---------------------------------------------------------------------------
  // S2.1.6 — View branch plan allowance
  // ---------------------------------------------------------------------------

  it.each([
    {
      label: "1 branch under limit 3",
      branches: [makeBranch()],
      limit: 3,
      expectedCounter: "(1 / 3 plan limit)",
      expectEmptyAdd: false,
    },
    {
      label: "0 branches under limit 1",
      branches: [],
      limit: 1,
      expectedCounter: "(0 / 1 plan limit)",
      expectEmptyAdd: true,
    },
    {
      label: "1 branch with unlimited (-1) plan",
      branches: [makeBranch()],
      limit: -1,
      expectedCounter: "(1 / Unlimited plan limit)",
      expectEmptyAdd: false,
    },
  ])(
    "S2.1.6:T5 [OK] — /branches displays allowance counter and Add buttons when under limit ($label)",
    async ({ branches, limit, expectedCounter, expectEmptyAdd }) => {
      vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: branches });
      vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: limit });

      render(<BranchesPage />);

      expect(await screen.findByText(expectedCounter)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Add branch$/i })).toBeInTheDocument();

      if (expectEmptyAdd) {
        expect(
          screen.getByRole("button", { name: /Add your first branch/i }),
        ).toBeInTheDocument();
      }
    },
  );

  it.each([
    {
      label: "at finite cap (2 / 2)",
      branches: [makeBranch({ id: "b-1", name: "B1" }), makeBranch({ id: "b-2", name: "B2" })],
      limit: 2,
      expectedCounter: "(2 / 2 plan limit)",
      isEmpty: false,
    },
    {
      label: "zero-limit empty state (0 / 0)",
      branches: [],
      limit: 0,
      expectedCounter: "(0 / 0 plan limit)",
      isEmpty: true,
    },
  ])(
    "S2.1.6:T6 [OK] — /branches hides Add buttons without upgrade prompt when at or above limit ($label)",
    async ({ branches, limit, expectedCounter, isEmpty }) => {
      vi.mocked(actions.getBranches).mockResolvedValue({ ok: true, data: branches });
      vi.mocked(actions.getBranchLimit).mockResolvedValue({ ok: true, data: limit });

      render(<BranchesPage />);

      expect(await screen.findByText(expectedCounter)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Add branch$/i })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Add your first branch/i }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/upgrade/i)).not.toBeInTheDocument();

      if (isEmpty) {
        expect(screen.getByText("No branches yet")).toBeInTheDocument();
        expect(
          screen.getByText("Add your first clinic location to get started."),
        ).toBeInTheDocument();
      }
    },
  );
});
