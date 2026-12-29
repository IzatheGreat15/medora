import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";
import userEvent from "@testing-library/user-event";

const pushMock = vi.fn();
const refreshMock = vi.fn();
let mockedDoctorId = "doc-1";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  useParams: () => ({ id: mockedDoctorId }),
}));

vi.mock("@/app/(dashboard)/doctors/actions", () => ({
  getDoctors: vi.fn(),
  getDoctorBranchOptions: vi.fn(),
  getDoctorLimit: vi.fn(),
  getDoctorSchedules: vi.fn(),
  createDoctor: vi.fn(),
  deleteDoctor: vi.fn(),
}));

vi.mock("@/app/(dashboard)/doctors/[id]/edit/actions", () => ({
  getDoctorEditData: vi.fn(),
  saveDoctorEdit: vi.fn(),
  saveDoctorUnavailableTime: vi.fn(),
  deleteDoctorUnavailableTime: vi.fn(),
}));

import * as listActions from "@/app/(dashboard)/doctors/actions";
import * as editActions from "@/app/(dashboard)/doctors/[id]/edit/actions";
import DoctorsPage from "@/app/(dashboard)/doctors/DoctorsPageClient";
import EditDoctorPage from "@/app/(dashboard)/doctors/[id]/edit/EditDoctorPageClient";
import { actionOk } from "@/tests/helpers/action-result";

function makeDoctor(overrides: Partial<listActions.DoctorTableItem> = {}): listActions.DoctorTableItem {
  return {
    id: "doc-1",
    name: "Dr. Maria Santos",
    specialty: "Cardiology",
    email: "maria@clinic.test",
    phone: "09171110001",
    status: "Active",
    branches: ["Makati Main"],
    ...overrides,
  };
}

type DoctorEditData = Extract<
  Awaited<ReturnType<typeof editActions.getDoctorEditData>>,
  { ok: true }
>["data"];

function makeEditData(
  overrides: Partial<DoctorEditData> = {},
): DoctorEditData {
  return {
    doctor: {
      id: "doc-1",
      name: "Dr. Maria Santos",
      specialty: "Cardiology",
      email: "maria@clinic.test",
      phone: "09171110001",
      licenseNumber: "PRC-101",
      status: "Active",
      bio: "Cardiologist",
    },
    branches: [
      { id: "branch-1", name: "Makati Main", address: "120 Ayala Ave" },
      { id: "branch-2", name: "BGC North", address: "5th Ave BGC" },
    ],
    services: [
      { id: "svc-1", name: "Consultation", defaultPrice: 850, defaultDuration: 30 },
      { id: "svc-2", name: "ECG Check", defaultPrice: 1200, defaultDuration: 20 },
    ],
    schedules: [
      {
        branchId: "branch-1",
        rules: [
          { id: "rule-1", selectedDays: ["monday"], startTime: "08:30", endTime: "12:00" },
        ],
      },
    ],
    assignments: [],
    unavailableTimes: [],
    ...overrides,
  };
}

function getLocalTodayOffset(dayOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

describe("F2.2 Doctors UI characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedDoctorId = "doc-1";

    vi.mocked(listActions.getDoctors).mockResolvedValue({ ok: true, data: [makeDoctor()] });
    vi.mocked(listActions.getDoctorBranchOptions).mockResolvedValue({ ok: true, data: [
      { id: "branch-1", name: "Makati Main" },
      { id: "branch-2", name: "BGC North" },
    ] });
    vi.mocked(listActions.getDoctorLimit).mockResolvedValue({ ok: true, data: -1 });
    vi.mocked(listActions.getDoctorSchedules).mockResolvedValue({ ok: true, data: [
      {
        id: "sched-1",
        doctorId: "doc-1",
        doctorName: "Dr. Maria Santos",
        specialty: "Cardiology",
        branchId: "branch-1",
        branchName: "Makati Main",
        dayOfWeek: 1,
        startTime: "08:30:00",
        endTime: "12:00:00",
      },
    ] });
    vi.mocked(listActions.createDoctor).mockResolvedValue({ ok: true, data: { success: true } });
    vi.mocked(listActions.deleteDoctor).mockResolvedValue({ ok: true, data: { success: true } });

    vi.mocked(editActions.getDoctorEditData).mockResolvedValue({ ok: true, data: makeEditData() });
    vi.mocked(editActions.saveDoctorEdit).mockResolvedValue({ ok: true, data: { success: true } });
    vi.mocked(editActions.saveDoctorUnavailableTime).mockResolvedValue({ ok: true, data: "unavail-new" });
    vi.mocked(editActions.deleteDoctorUnavailableTime).mockResolvedValue({ ok: true, data: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  // =========================================================================
  // S2.2.1 Create a doctor UI
  // =========================================================================

  it("S2.2.1:T7 [OK] — opening Add doctor modal displays active branch checkboxes, pending disabled state, reload, toast, and reset on reopen", async () => {
    const user = userEvent.setup();
    const pendingCreate = deferred<{ success: true }>();
    vi.mocked(listActions.createDoctor).mockReturnValueOnce(pendingCreate.promise.then(actionOk));
    vi.mocked(listActions.getDoctorBranchOptions).mockResolvedValueOnce({ ok: true, data: [] });

    render(<DoctorsPage />);
    const addBtn = await screen.findByRole("button", { name: "Add doctor" }, { timeout: 3000 });
    await user.click(addBtn);

    const dialogEmpty = screen.getByRole("dialog", { name: /Add doctor/i });
    expect(within(dialogEmpty).getByText("No active branches available.")).toBeInTheDocument();
    await user.click(within(dialogEmpty).getByRole("button", { name: "Close modal" }));
    cleanup();

    vi.mocked(listActions.getDoctorBranchOptions).mockResolvedValueOnce({ ok: true, data: [
      { id: "branch-1", name: "Makati Main" },
      { id: "branch-2", name: "BGC North" },
    ] });
    vi.mocked(listActions.getDoctors)
      .mockResolvedValueOnce({ ok: true, data: [makeDoctor()] })
      .mockResolvedValueOnce({ ok: true, data: [
        makeDoctor(),
        makeDoctor({ id: "doc-2", name: "Dr. Jose Reyes", branches: ["Makati Main"] }),
      ] });

    render(<DoctorsPage />);
    await user.click(await screen.findByRole("button", { name: "Add doctor" }, { timeout: 3000 }));

    const dialog = screen.getByRole("dialog", { name: /Add doctor/i });
    await user.type(within(dialog).getByLabelText(/Doctor's full name/i), "Dr. Jose Reyes");
    await user.type(within(dialog).getByLabelText(/Specialty/i), "Pediatrics");
    await user.type(within(dialog).getByLabelText(/Email address/i), "jose@clinic.test");
    await user.type(within(dialog).getByLabelText(/Phone number/i), "+63 917 555 0000");
    await user.click(within(dialog).getByLabelText("Makati Main"));
    await user.click(within(dialog).getByRole("button", { name: /^Save$/i }));

    expect(within(dialog).getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Close modal" })).toBeDisabled();

    await act(async () => {
      pendingCreate.resolve({ success: true });
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(
      screen.getAllByRole("status").find((el) => el.textContent?.includes("Doctor added successfully.")),
    ).toBeTruthy();
    expect(await screen.findByText("Dr. Jose Reyes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add doctor" }));
    const reopened = screen.getByRole("dialog", { name: /Add doctor/i });
    expect(within(reopened).getByLabelText(/Doctor's full name/i)).toHaveValue("");
    expect(within(reopened).getByLabelText("Makati Main")).not.toBeChecked();
  }, 15_000);

  it("S2.2.1:T8 [OK] — Add doctor modal dismisses via Cancel, Close modal, and backdrop without submitting", async () => {
    const user = userEvent.setup();
    render(<DoctorsPage />);

    await user.click(await screen.findByRole("button", { name: "Add doctor" }, { timeout: 3000 }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add doctor" }));
    await user.click(screen.getByRole("button", { name: "Close modal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add doctor" }));
    const backdrop = screen.getByRole("dialog").parentElement!;
    fireEvent.mouseDown(backdrop);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(listActions.createDoctor).not.toHaveBeenCalled();
  }, 15_000);

  it("S2.2.1:T9 [NG] — Add doctor modal validates whitespace required fields and displays action rejections in role='alert'", async () => {
    const user = userEvent.setup();
    render(<DoctorsPage />);

    await user.click(await screen.findByRole("button", { name: "Add doctor" }, { timeout: 3000 }));
    const dialog = screen.getByRole("dialog", { name: /Add doctor/i });

    await user.type(within(dialog).getByLabelText(/Doctor's full name/i), "   ");
    await user.type(within(dialog).getByLabelText(/Specialty/i), "   ");
    await user.type(within(dialog).getByLabelText(/Email address/i), "valid@clinic.test");
    await user.type(within(dialog).getByLabelText(/Phone number/i), "   ");
    await user.click(within(dialog).getByRole("button", { name: /^Save$/i }));

    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Please complete all required fields.",
    );
    expect(listActions.createDoctor).not.toHaveBeenCalled();

    vi.mocked(listActions.createDoctor).mockResolvedValueOnce({ ok: false, error: "Server unavailable" });
    await user.clear(within(dialog).getByLabelText(/Doctor's full name/i));
    await user.type(within(dialog).getByLabelText(/Doctor's full name/i), "Dr. Test");
    await user.clear(within(dialog).getByLabelText(/Specialty/i));
    await user.type(within(dialog).getByLabelText(/Specialty/i), "General");
    await user.clear(within(dialog).getByLabelText(/Phone number/i));
    await user.type(within(dialog).getByLabelText(/Phone number/i), "09170001111");
    await user.click(within(dialog).getByRole("button", { name: /^Save$/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Server unavailable");
    expect(within(dialog).getByRole("button", { name: /^Save$/i })).toBeEnabled();

    vi.mocked(listActions.createDoctor).mockRejectedValueOnce("unexpected");
    await user.click(within(dialog).getByRole("button", { name: /^Save$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Unable to save the doctor.",
    );
  }, 15_000);

  // =========================================================================
  // S2.2.2 List and view doctors UI
  // =========================================================================

  it("S2.2.2:T5 [OK] — /doctors renders loading state, KPI cards, table search/empty/clear, Unassigned badge, and Edit navigation", async () => {
    const user = userEvent.setup();
    const pendingDoctors = deferred<listActions.DoctorTableItem[]>();
    vi.mocked(listActions.getDoctors).mockReturnValueOnce(pendingDoctors.promise.then(actionOk));

    render(<DoctorsPage />);
    expect(screen.getByText("Loading doctors and schedules...")).toBeInTheDocument();

    await act(async () => {
      pendingDoctors.resolve([
        makeDoctor(),
        makeDoctor({
          id: "doc-2",
          name: "Dr. Inactive One",
          specialty: "Cardiology",
          email: "idle@clinic.test",
          phone: "09172220002",
          status: "Inactive",
          branches: [],
        }),
        makeDoctor({
          id: "doc-3",
          name: "Dr. Dermatology Two",
          specialty: "Dermatology",
          email: "derm@clinic.test",
          phone: "09173330003",
          status: "Active",
          branches: ["BGC North"],
        }),
      ]);
    });

    await screen.findByText("Dr. Maria Santos", {}, { timeout: 3000 });
    expect(screen.getByText("Total doctors").parentElement).toHaveTextContent("3");
    expect(screen.getByText("Active doctors").parentElement).toHaveTextContent("2");
    expect(screen.getByText("Inactive doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Specialties").parentElement).toHaveTextContent("2");
    expect(screen.getByText("Unassigned")).toBeInTheDocument();

    const search = screen.getByRole("searchbox", { name: "Search doctors" });
    await user.type(search, "BGC North");
    expect(screen.queryByText("Dr. Maria Santos")).not.toBeInTheDocument();
    expect(screen.getByText("Dr. Dermatology Two")).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "zzzzz-no-match");
    expect(screen.getByText("No matching doctors")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Dr. Maria Santos")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit Dr. Maria Santos" }));
    expect(pushMock).toHaveBeenCalledWith("/doctors/doc-1/edit");
  }, 15_000);

  it("S2.2.2:T6 [OK] — /doctors Calendar toggle filters recurring working hours by Doctor and Branch and shows empty state when zero match", async () => {
    const user = userEvent.setup();
    vi.mocked(listActions.getDoctorSchedules).mockResolvedValue({ ok: true, data: [
      {
        id: "sched-1",
        doctorId: "doc-1",
        doctorName: "Dr. Maria Santos",
        specialty: "Cardiology",
        branchId: "branch-1",
        branchName: "Makati Main",
        dayOfWeek: 1,
        startTime: "08:30:00",
        endTime: "12:00:00",
      },
      {
        id: "sched-2",
        doctorId: "doc-2",
        doctorName: "Dr. Ben Cruz",
        specialty: "Dermatology",
        branchId: "branch-2",
        branchName: "BGC North",
        dayOfWeek: 3,
        startTime: "13:00:00",
        endTime: "17:00:00",
      },
    ] });

    render(<DoctorsPage />);
    await screen.findByText("Dr. Maria Santos", {}, { timeout: 3000 });
    expect(screen.getByText("Total doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Active doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Specialties").parentElement).toHaveTextContent("1");

    const calToggle = screen.getByRole("button", { name: "Calendar" });
    await user.click(calToggle);
    expect(calToggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 working-hour entries")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recurring working hours" })).toBeInTheDocument();
    expect(screen.getByText("Monday")).toBeInTheDocument();
    expect(screen.getByText("8:30 AM")).toBeInTheDocument();

    const docFilter = screen.getByRole("combobox", { name: /Doctor/i });
    await user.click(docFilter);
    await user.click(screen.getByRole("option", { name: "Dr. Maria Santos" }));
    expect(screen.getByText("1 working-hour entry")).toBeInTheDocument();

    const branchFilter = screen.getByRole("combobox", { name: /Branch/i });
    await user.click(branchFilter);
    await user.click(screen.getByRole("option", { name: "BGC North" }));
    expect(screen.getByText("0 working-hour entries")).toBeInTheDocument();
    expect(screen.getByText("No working hours found")).toBeInTheDocument();
  }, 15_000);

  it("S2.2.2:T7 [NG] — /doctors renders dismissible error alert when initial getDoctors fails", async () => {
    const user = userEvent.setup();
    vi.mocked(listActions.getDoctors).mockResolvedValueOnce({ ok: false, error: "DB load outage" });

    render(<DoctorsPage />);
    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent("DB load outage");
    expect(screen.queryByText("Loading doctors and schedules...")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss error" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  }, 15_000);

  // =========================================================================
  // S2.2.3 Update a doctor UI
  // =========================================================================

  it("S2.2.3:T7 [OK] — /doctors/[id]/edit renders skeleton, hydrates profile & summary, submits updates with refresh, and supports Cancel", async () => {
    const user = userEvent.setup();
    const pendingLoad = deferred<DoctorEditData>();
    const pendingSave = deferred<{ success: true }>();
    vi.mocked(editActions.getDoctorEditData).mockReturnValueOnce(pendingLoad.promise.then(actionOk));
    vi.mocked(editActions.saveDoctorEdit).mockReturnValueOnce(pendingSave.promise.then(actionOk));

    render(<EditDoctorPage />);
    expect(screen.getByLabelText("Loading doctor details")).toBeInTheDocument();

    await act(async () => {
      pendingLoad.resolve(makeEditData());
    });

    await screen.findByRole("heading", { name: "Personal information" }, { timeout: 3000 });
    expect(screen.getByText("MS")).toBeInTheDocument();
    expect(screen.getByText("1 branches")).toBeInTheDocument();
    expect(screen.getByText("1 scheduled branch-days")).toBeInTheDocument();
    expect(screen.getByText("0 service assignments")).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Full name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Dr. Ana Lim");
    const statusCombo = screen.getByRole("combobox", { name: /Account status/i });
    await user.click(statusCombo);
    await user.click(screen.getByRole("option", { name: "Inactive" }));

    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    expect(screen.getByRole("button", { name: /\.\.\.Saving/i })).toBeInTheDocument();

    await act(async () => {
      pendingSave.resolve({ success: true });
    });

    await waitFor(() => {
      expect(editActions.saveDoctorEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          doctor: expect.objectContaining({
            id: "doc-1",
            name: "Dr. Ana Lim",
            status: "Inactive",
          }),
        }),
      );
    });
    expect(
      await screen.findByText("Doctor profile, branch hours, and service assignments saved successfully."),
    ).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(pushMock).toHaveBeenCalledWith("/doctors");
  }, 15_000);

  it("S2.2.3:T8 [NG] — /doctors/[id]/edit displays Doctor not found fallback and preserves edits on saveDoctorEdit failure", async () => {
    const user = userEvent.setup();
    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce({ ok: false, error: "Doctor not found." });

    render(<EditDoctorPage />);
    expect(await screen.findByRole("heading", { name: "Doctor not found" }, { timeout: 3000 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to doctors" }));
    expect(pushMock).toHaveBeenCalledWith("/doctors");
    cleanup();

    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce({ ok: true, data: makeEditData() });
    vi.mocked(editActions.saveDoctorEdit).mockResolvedValueOnce({ ok: false, error: "Save rejected" });

    render(<EditDoctorPage />);
    await screen.findByRole("heading", { name: "Personal information" }, { timeout: 3000 });
    const bioInput = screen.getByLabelText(/Short biography/i);
    await user.clear(bioInput);
    await user.type(bioInput, "Unsaved bio draft");
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    expect(await screen.findByText("Save rejected")).toBeInTheDocument();
    expect(bioInput).toHaveValue("Unsaved bio draft");
  }, 15_000);

  // =========================================================================
  // S2.2.4 Delete a doctor UI
  // =========================================================================

  it("S2.2.4:T5 [OK] — DeleteConfirmModal supports cancelling and shows Processing... before removing doctor on confirm", async () => {
    const user = userEvent.setup();
    const pendingDelete = deferred<{ success: true }>();
    vi.mocked(listActions.deleteDoctor).mockReturnValueOnce(pendingDelete.promise.then(actionOk));

    render(<DoctorsPage />);
    await screen.findByText("Dr. Maria Santos", {}, { timeout: 3000 });
    expect(screen.getByText("Total doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Active doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Specialties").parentElement).toHaveTextContent("1");

    await user.click(screen.getByRole("button", { name: "Delete Dr. Maria Santos" }));
    const cancelDialog = screen.getByRole("alertdialog", { name: "Delete doctor?" });
    await user.click(within(cancelDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(listActions.deleteDoctor).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete Dr. Maria Santos" }));
    const closeDialog = screen.getByRole("alertdialog");
    await user.click(within(closeDialog).getByRole("button", { name: "Close confirmation" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete Dr. Maria Santos" }));
    const confirmDialog = screen.getByRole("alertdialog");
    await user.click(within(confirmDialog).getByRole("button", { name: "Delete doctor" }));

    expect(within(confirmDialog).getByRole("button", { name: "Processing..." })).toBeDisabled();
    expect(within(confirmDialog).getByRole("button", { name: "Cancel" })).toBeDisabled();

    await act(async () => {
      pendingDelete.resolve({ success: true });
    });

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("Dr. Maria Santos")).not.toBeInTheDocument();
    expect(screen.getByText("Total doctors").parentElement).toHaveTextContent("0");
    expect(screen.getByText("Active doctors").parentElement).toHaveTextContent("0");
    expect(screen.getByText("Specialties").parentElement).toHaveTextContent("0");
    expect(
      screen.getAllByRole("status").find((el) => el.textContent?.includes("Doctor deleted successfully.")),
    ).toBeTruthy();
  }, 15_000);

  it("S2.2.4:T6 [NG] — failing deleteDoctor keeps confirmation modal open and shows pageError alert without removing row", async () => {
    const user = userEvent.setup();
    vi.mocked(listActions.deleteDoctor).mockResolvedValueOnce({ ok: false, error: "Cannot delete doctor" });

    render(<DoctorsPage />);
    await screen.findByText("Dr. Maria Santos", {}, { timeout: 3000 });
    expect(screen.getByText("Total doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Active doctors").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Specialties").parentElement).toHaveTextContent("1");

    await user.click(screen.getByRole("button", { name: "Delete Dr. Maria Santos" }));
    await user.click(screen.getByRole("button", { name: "Delete doctor" }));

    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent("Cannot delete doctor");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Dr. Maria Santos")).toBeInTheDocument();
  }, 15_000);

  // =========================================================================
  // S2.2.5 Assign doctors to branches UI
  // =========================================================================

  it("S2.2.5:T6 [OK] — toggling branch assignments expands/collapses details, allows saving with empty rules, and warns when zero branches", async () => {
    const user = userEvent.setup();
    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce(
      { ok: true, data: makeEditData({ schedules: [] }) },
    );

    render(<EditDoctorPage />);
    await screen.findByText("Assign at least one branch and set its working hours before enabling appointment booking.", {}, { timeout: 3000 });

    const expandDisabledBtn = screen.getByRole("button", { name: "Expand Makati Main details" });
    expect(expandDisabledBtn).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: /Makati Main/i }));
    expect(screen.getByText("1 branches")).toBeInTheDocument();
    const collapseBtn = screen.getByRole("button", { name: "Collapse Makati Main details" });
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true");

    await user.click(collapseBtn);
    expect(screen.getByRole("button", { name: "Expand Makati Main details" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await user.click(screen.getByRole("button", { name: "Expand Makati Main details" }));

    await user.click(screen.getByRole("button", { name: "Remove" }));
    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    await waitFor(() => {
      expect(editActions.saveDoctorEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          schedules: [{ branchId: "branch-1", rules: [] }],
        }),
      );
    });

    await user.click(screen.getByRole("checkbox", { name: /Makati Main/i }));
    expect(screen.getByText("0 branches")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Save changes/i }));
    await waitFor(() => {
      expect(editActions.saveDoctorEdit).toHaveBeenLastCalledWith(
        expect.objectContaining({
          schedules: [],
        }),
      );
    });
  }, 15_000);

  it("S2.2.5:T7 [NG] — checking an unassigned branch and saving without picking days or removing default rule shows day validation Toast", async () => {
    const user = userEvent.setup();
    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce(
      { ok: true, data: makeEditData({ schedules: [] }) },
    );

    render(<EditDoctorPage />);
    await screen.findByRole("checkbox", { name: /Makati Main/i }, { timeout: 3000 });
    await user.click(screen.getByRole("checkbox", { name: /Makati Main/i }));
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    expect(
      await screen.findByText("Please select at least one day for each working-hours rule."),
    ).toBeInTheDocument();
    expect(editActions.saveDoctorEdit).not.toHaveBeenCalled();
  }, 15_000);

  // =========================================================================
  // S2.2.6 Working hours & unavailable times UI
  // =========================================================================

  it("S2.2.6:T9 [OK] — adding/updating/removing working-hours rules updates scoped rule containers, summary preview, and scheduled branch-days", async () => {
    const user = userEvent.setup();
    render(<EditDoctorPage />);
    await screen.findByText("Working hours 1", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: /\+ Add new working hours/i }));
    expect(screen.getByText("Working hours 2")).toBeInTheDocument();

    await user.click(screen.getAllByLabelText("Wed")[1]);
    await user.click(screen.getAllByLabelText("Fri")[1]);
    fireEvent.change(screen.getAllByLabelText("Start time")[1], {
      target: { value: "13:00" },
    });
    fireEvent.change(screen.getAllByLabelText("End time")[1], {
      target: { value: "17:00" },
    });

    expect(screen.getByText("3 scheduled branch-days")).toBeInTheDocument();
    expect(screen.getByText(/Mon 08:30–12:00 · Wed, Fri 13:00–17:00/)).toBeInTheDocument();

    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    await user.click(removeButtons[1]);
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByText("No working hours configured for this branch yet.")).toBeInTheDocument();
  }, 15_000);

  it("S2.2.6:T10 [NG] — setting startTime >= endTime with a selected day shows working-hours validation Toast on submit", async () => {
    const user = userEvent.setup();
    render(<EditDoctorPage />);
    await screen.findByText("Working hours 1", {}, { timeout: 3000 });

    fireEvent.change(screen.getByLabelText("Start time"), {
      target: { value: "17:00" },
    });
    fireEvent.change(screen.getByLabelText("End time"), {
      target: { value: "09:00" },
    });
    await user.click(screen.getByRole("button", { name: /Save changes/i }));

    expect(
      await screen.findByText("Please ensure each working-hours rule ends later than it starts."),
    ).toBeInTheDocument();
    expect(editActions.saveDoctorEdit).not.toHaveBeenCalled();
  }, 15_000);

  it("S2.2.6:T11 [OK] — DoctorUnavailableTimes filters past rows, discards unsaved rows locally, disables row during save, and deletes saved rows", async () => {
    const user = userEvent.setup();
    const pastDate = getLocalTodayOffset(-2);
    const futureDate = getLocalTodayOffset(3);
    const pendingSave = deferred<string>();
    vi.mocked(editActions.saveDoctorUnavailableTime).mockReturnValueOnce(pendingSave.promise.then(actionOk));

    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce(
      { ok: true, data: makeEditData({
        unavailableTimes: [
          {
            id: "u-past",
            startDate: pastDate,
            endDate: pastDate,
            startTime: "09:00",
            endTime: "12:00",
            reason: "Past Leave",
          },
          {
            id: "u-future",
            startDate: futureDate,
            endDate: futureDate,
            startTime: "09:00",
            endTime: "12:00",
            reason: "Upcoming Leave",
          },
        ],
      }) },
    );

    render(<EditDoctorPage />);
    await screen.findByText("Doctor unavailable times", {}, { timeout: 3000 });

    expect(screen.queryByDisplayValue("Past Leave")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Reason for unavailable time 1")).toHaveValue("Upcoming Leave");

    await user.click(screen.getByRole("button", { name: "Add unavailable time" }));
    const reason2 = screen.getByLabelText("Reason for unavailable time 2");
    await user.type(reason2, "Draft Leave");
    await user.click(screen.getByRole("button", { name: "Delete unavailable time 2" }));
    expect(editActions.deleteDoctorUnavailableTime).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Reason for unavailable time 2")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add unavailable time" }));
    await user.type(screen.getByLabelText("Reason for unavailable time 2"), "Conference");
    const saveButtons = screen.getAllByRole("button", { name: /^Save$/ });
    await user.click(saveButtons[1]);

    expect(screen.getByRole("button", { name: "Saving" })).toBeDisabled();
    expect(screen.getByLabelText("Start date for unavailable time 2")).toBeDisabled();
    expect(screen.getByLabelText("Reason for unavailable time 2")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete unavailable time 2" })).toBeDisabled();

    await act(async () => {
      pendingSave.resolve("u-saved-2");
    });

    await waitFor(() => {
      expect(screen.getByLabelText("Reason for unavailable time 2")).toBeEnabled();
    });

    await user.click(screen.getByRole("button", { name: "Delete unavailable time 2" }));
    expect(editActions.deleteDoctorUnavailableTime).toHaveBeenCalledWith("doc-1", "u-saved-2");
    await waitFor(() => {
      expect(screen.queryByLabelText("Reason for unavailable time 2")).not.toBeInTheDocument();
    });
  }, 15_000);

  it("S2.2.6:T12 [NG] — DoctorUnavailableTimes displays per-row role='alert' errors on save/delete rejections and empty placeholder", async () => {
    const user = userEvent.setup();
    vi.mocked(editActions.saveDoctorUnavailableTime).mockResolvedValueOnce(
      { ok: false, error: "Please provide a reason for this unavailable time." },
    );
    vi.mocked(editActions.deleteDoctorUnavailableTime).mockResolvedValueOnce(
      { ok: false, error: "Delete unavailable failed" },
    );

    const futureDate = getLocalTodayOffset(2);
    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce(
      { ok: true, data: makeEditData({
        unavailableTimes: [
          {
            id: "u-1",
            startDate: futureDate,
            endDate: futureDate,
            startTime: "09:00",
            endTime: "12:00",
            reason: "Existing",
          },
        ],
      }) },
    );

    render(<EditDoctorPage />);
    await screen.findByText("Doctor unavailable times", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please provide a reason for this unavailable time.",
    );
    expect(screen.getByLabelText("Reason for unavailable time 1")).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Delete unavailable time 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Delete unavailable failed");
    cleanup();

    vi.mocked(editActions.getDoctorEditData).mockResolvedValueOnce({ ok: true, data: makeEditData({ unavailableTimes: [] }) });
    render(<EditDoctorPage />);
    expect(await screen.findByText("No unavailable times added.", {}, { timeout: 3000 })).toBeInTheDocument();
  }, 15_000);

  // =========================================================================
  // S2.2.7 Assign services to doctors UI
  // =========================================================================

  it("S2.2.7:T6 [OK] — checking a service reveals override inputs, updates Applied preview and summary count, and unchecking clears", async () => {
    const user = userEvent.setup();
    render(<EditDoctorPage />);
    await screen.findByText("Services at Makati Main", {}, { timeout: 3000 });

    expect(screen.getByText("0 service assignments")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Rate override/i)).not.toBeInTheDocument();

    const consultCheckbox = screen.getByRole("checkbox", { name: /Consultation/i });
    await user.click(consultCheckbox);

    expect(screen.getByText("1 service assignments")).toBeInTheDocument();
    expect(screen.getByText("Applied: ₱850 · 30 min")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Rate override/i), "1500");
    await user.type(screen.getByLabelText(/Duration override/i), "45");
    expect(screen.getByText("Applied: ₱1,500 · 45 min")).toBeInTheDocument();

    await user.click(consultCheckbox);
    expect(screen.getByText("0 service assignments")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Rate override/i)).not.toBeInTheDocument();
  }, 15_000);

  it("S2.2.7:T7 [NG] — bypassing HTML5 number validation with negative rate or fractional duration renders override error Toast", async () => {
    const user = userEvent.setup();
    const { container } = render(<EditDoctorPage />);
    await screen.findByText("Services at Makati Main", {}, { timeout: 3000 });

    await user.click(screen.getByRole("checkbox", { name: /Consultation/i }));
    const rateInput = screen.getByLabelText(/Rate override/i);
    const durationInput = screen.getByLabelText(/Duration override/i);
    fireEvent.change(rateInput, { target: { value: "-10" } });
    fireEvent.change(durationInput, { target: { value: "15.5" } });

    // Native HTML5 min="0"/step="1" blocks userEvent.click before handleSave runs
    const formEl = container.querySelector("form")!;
    fireEvent.submit(formEl);

    expect(
      await screen.findByText(
        "Please enter a valid non-negative rate and a positive whole-number duration.",
      ),
    ).toBeInTheDocument();
    expect(editActions.saveDoctorEdit).not.toHaveBeenCalled();
  }, 15_000);

  // =========================================================================
  // S2.2.8 View doctor plan allowance UI
  // =========================================================================

  it("S2.2.8:T4 [OK] — /doctors renders Unlimited vs finite plan cap, counts Inactive doctors toward cap, and restores Add after delete", async () => {
    const user = userEvent.setup();
    vi.mocked(listActions.getDoctors).mockResolvedValueOnce({ ok: true, data: [makeDoctor()] });
    vi.mocked(listActions.getDoctorLimit).mockResolvedValueOnce({ ok: true, data: -1 });

    render(<DoctorsPage />);
    expect(await screen.findByText(/\(1 \/ Unlimited plan limit\)/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add doctor" })).toBeInTheDocument();
    cleanup();

    vi.mocked(listActions.getDoctors).mockResolvedValueOnce({ ok: true, data: [
      makeDoctor(),
      makeDoctor({ id: "doc-2", name: "Dr. Inactive Two", status: "Inactive" }),
    ] });
    vi.mocked(listActions.getDoctorLimit).mockResolvedValueOnce({ ok: true, data: 2 });

    render(<DoctorsPage />);
    expect(await screen.findByText(/\(2 \/ 2 plan limit\)/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add doctor" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete Dr. Inactive Two" }));
    await user.click(screen.getByRole("button", { name: "Delete doctor" }));

    expect(await screen.findByText(/\(1 \/ 2 plan limit\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add doctor" })).toBeInTheDocument();
  }, 15_000);

  it("S2.2.8:T5 [NG] — getDoctorLimit failure logs to console.error and defaults limit to 0 hiding Add button", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(listActions.getDoctors).mockResolvedValueOnce({ ok: true, data: [makeDoctor()] });
    vi.mocked(listActions.getDoctorLimit).mockResolvedValueOnce({ ok: false, error: "Plan fetch failed" });

    render(<DoctorsPage />);
    expect(await screen.findByText(/\(1 \/ 0 plan limit\)/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add doctor" })).not.toBeInTheDocument();
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  }, 15_000);
});
