import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/(dashboard)/services/actions", () => ({
  getServices: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  setServiceStatus: vi.fn(),
  deleteService: vi.fn(),
}));

import * as actions from "@/app/(dashboard)/services/actions";
import ServicesPage from "@/app/(dashboard)/services/ServicesPageClient";
import { actionOk } from "@/tests/helpers/action-result";

function makeService(overrides: Partial<actions.Service> = {}): actions.Service {
  return {
    id: "svc-1",
    clinic_id: "clinic-1",
    name: "General Consultation",
    duration: 30,
    rate: 850,
    status: "Active",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    created_by: "staff-1",
    updated_by: "staff-1",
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

describe("F2.3 Services UI characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(actions.getServices).mockResolvedValue({ ok: true, data: [makeService()] });
    vi.mocked(actions.createService).mockResolvedValue(
      { ok: true, data: makeService({ id: "svc-new", name: "Ultrasound", duration: 45, rate: 1250 }) },
    );
    vi.mocked(actions.updateService).mockResolvedValue(
      { ok: true, data: makeService({ name: "Updated Consult", duration: 60, rate: 1500 }) },
    );
    vi.mocked(actions.setServiceStatus).mockResolvedValue({ ok: true, data: undefined });
    vi.mocked(actions.deleteService).mockResolvedValue({ ok: true, data: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  // =========================================================================
  // S2.3.1 Create a service UI
  // =========================================================================

  it("S2.3.1:T5 [OK] — Add a service modal resets defaults, dismisses cleanly, disables modal buttons while saving, reloads, and dismisses toast", async () => {
    const user = userEvent.setup();
    const pendingCreate = deferred<actions.Service>();
    vi.mocked(actions.createService).mockReturnValueOnce(pendingCreate.promise.then(actionOk));
    vi.mocked(actions.getServices)
      .mockResolvedValueOnce({ ok: true, data: [makeService()] })
      .mockResolvedValueOnce({ ok: true, data: [
        makeService({ id: "svc-new", name: "Ultrasound", duration: 45, rate: 1250 }),
        makeService(),
      ] });

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Add service" }));
    const cancelDialog = screen.getByRole("dialog", { name: /Add a service/i });
    expect(within(cancelDialog).getByLabelText("Default duration")).toHaveValue(30);
    expect(within(cancelDialog).getByLabelText("Default rate")).toHaveValue(null);
    await user.click(within(cancelDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add service" }));
    await user.click(screen.getByRole("button", { name: "Close modal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add service" }));
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.createService).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Add service" }));
    const dialog = screen.getByRole("dialog", { name: /Add a service/i });
    const nameInput = within(dialog).getByLabelText("Service name");
    const durationInput = within(dialog).getByLabelText("Default duration");
    const rateInput = within(dialog).getByLabelText("Default rate");

    await user.type(nameInput, "Ultrasound");
    await user.clear(durationInput);
    await user.type(durationInput, "45");
    await user.type(rateInput, "1250");
    await user.click(within(dialog).getByRole("button", { name: /^Add service$/i }));

    expect(within(dialog).getByRole("button", { name: /Saving\.\.\./i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Close modal" })).toBeDisabled();
    expect(nameInput).toBeEnabled();

    fireEvent.mouseDown(dialog.parentElement!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await act(async () => {
      pendingCreate.resolve(makeService({ id: "svc-new", name: "Ultrasound", duration: 45, rate: 1250 }));
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(await screen.findByText("Ultrasound")).toBeInTheDocument();
    const toast = screen
      .getAllByRole("status")
      .find((el) => el.textContent?.includes("Service added successfully."));
    expect(toast).toBeTruthy();

    await user.click(within(toast!).getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Service added successfully.")).not.toBeInTheDocument();
  }, 15_000);

  it("S2.3.1:T6 [NG] — client validation rejects blank name, >100 char name, bad duration, and bad rate without calling createService", async () => {
    const user = userEvent.setup();
    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Add service" }));
    const dialog = screen.getByRole("dialog", { name: /Add a service/i });
    const nameInput = within(dialog).getByLabelText("Service name");
    const durationInput = within(dialog).getByLabelText("Default duration");
    const rateInput = within(dialog).getByLabelText("Default rate");
    const formEl = dialog.querySelector("form")!;

    await user.type(nameInput, "   ");
    await user.type(rateInput, "500");
    await user.click(within(dialog).getByRole("button", { name: /^Add service$/i }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Please enter a service name.");

    // Bypass HTML5 maxLength / max="1440" / min="0" constraints to test JS fallback validation
    fireEvent.change(nameInput, { target: { value: "S".repeat(101) } });
    fireEvent.submit(formEl);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "The service name cannot exceed 100 characters.",
    );

    fireEvent.change(nameInput, { target: { value: "Consult" } });
    fireEvent.change(durationInput, { target: { value: "1441" } });
    fireEvent.submit(formEl);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Duration must be between 1 and 1440 minutes.",
    );

    fireEvent.change(durationInput, { target: { value: "30" } });
    fireEvent.change(rateInput, { target: { value: "-10" } });
    fireEvent.submit(formEl);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Please enter a valid rate of zero or more.",
    );

    expect(actions.createService).not.toHaveBeenCalled();
  }, 15_000);

  it("S2.3.1:T7 [NG] — createService rejection keeps Add modal open with role='alert' and re-enables buttons", async () => {
    const user = userEvent.setup();
    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Add service" }));
    const dialog = screen.getByRole("dialog", { name: /Add a service/i });
    await user.type(within(dialog).getByLabelText("Service name"), "Consult");
    await user.type(within(dialog).getByLabelText("Default rate"), "500");

    vi.mocked(actions.createService).mockResolvedValueOnce({ ok: false, error: "Create failed" });
    await user.click(within(dialog).getByRole("button", { name: /^Add service$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Create failed");
    expect(within(dialog).getByRole("button", { name: /^Add service$/i })).toBeEnabled();

    vi.mocked(actions.createService).mockRejectedValueOnce("non-error");
    await user.click(within(dialog).getByRole("button", { name: /^Add service$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Unable to save service.");
  }, 15_000);

  // =========================================================================
  // S2.3.2 List and view services UI
  // =========================================================================

  it("S2.3.2:T4 [OK] — /services shows loading spinner, empty state, KPI cards, live search, Clear search, and result count footer", async () => {
    const user = userEvent.setup();
    const pendingEmpty = deferred<actions.Service[]>();
    vi.mocked(actions.getServices).mockReturnValueOnce(pendingEmpty.promise.then(actionOk));

    render(<ServicesPage />);
    expect(screen.getAllByText("Loading services...").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Showing 0 of 0 services")).toBeInTheDocument();

    await act(async () => {
      pendingEmpty.resolve([]);
    });

    await screen.findByText("Add your first service to get started.", {}, { timeout: 3000 });
    expect(screen.getByText("Average default rate").parentElement).toHaveTextContent("₱0.00");
    cleanup();

    vi.mocked(actions.getServices).mockResolvedValueOnce({ ok: true, data: [
      makeService({ id: "svc-1", name: "Cardio Check", duration: 30, rate: 1000, status: "Active" }),
      makeService({ id: "svc-2", name: "Archived Lab", duration: 15, rate: 500, status: "Inactive" }),
    ] });

    render(<ServicesPage />);
    await screen.findByText("Cardio Check", {}, { timeout: 3000 });

    expect(screen.getByText("Total services").parentElement).toHaveTextContent("2");
    expect(screen.getByText("Active services").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Average default rate").parentElement).toHaveTextContent("₱750.00");
    expect(screen.getByText("Showing 2 of 2 services")).toBeInTheDocument();

    const search = screen.getByRole("searchbox", { name: "Search services" });
    await user.type(search, "Archived");
    expect(screen.queryByText("Cardio Check")).not.toBeInTheDocument();
    expect(screen.getByText("1 service found")).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 2 services")).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "no-such-service");
    expect(screen.getByText("No services found")).toBeInTheDocument();
    expect(screen.getByText("Try another search term.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Cardio Check")).toBeInTheDocument();
    expect(screen.getByText("2 services found")).toBeInTheDocument();
  }, 15_000);

  it("S2.3.2:T5 [NG] — /services displays dismissible role='alert' banner when initial getServices rejects", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getServices).mockResolvedValueOnce({ ok: false, error: "Service read outage" });

    render(<ServicesPage />);
    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent("Service read outage");
    expect(screen.getByText("No services found")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss error" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  }, 15_000);

  // =========================================================================
  // S2.3.3 Update a service UI
  // =========================================================================

  it("S2.3.3:T6 [OK] — Edit service modal pre-fills fields, dismisses cleanly, disables buttons while saving, reloads, and shows toast", async () => {
    const user = userEvent.setup();
    const pendingUpdate = deferred<actions.Service>();
    vi.mocked(actions.updateService).mockReturnValueOnce(pendingUpdate.promise.then(actionOk));
    vi.mocked(actions.getServices)
      .mockResolvedValueOnce({ ok: true, data: [makeService()] })
      .mockResolvedValueOnce({ ok: true, data: [
        makeService({ name: "Updated Consult", duration: 60, rate: 1500 }),
      ] });

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Edit General Consultation" }));
    const cancelDialog = screen.getByRole("dialog", { name: /Edit service/i });
    expect(within(cancelDialog).getByLabelText("Service name")).toHaveValue("General Consultation");
    expect(within(cancelDialog).getByLabelText("Default duration")).toHaveValue(30);
    expect(within(cancelDialog).getByLabelText("Default rate")).toHaveValue(850);
    await user.click(within(cancelDialog).getByRole("button", { name: "Cancel" }));
    expect(actions.updateService).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Edit General Consultation" }));
    const dialog = screen.getByRole("dialog", { name: /Edit service/i });
    const nameInput = within(dialog).getByLabelText("Service name");
    const durationInput = within(dialog).getByLabelText("Default duration");
    const rateInput = within(dialog).getByLabelText("Default rate");

    await user.clear(nameInput);
    await user.type(nameInput, "Updated Consult");
    await user.clear(durationInput);
    await user.type(durationInput, "60");
    await user.clear(rateInput);
    await user.type(rateInput, "1500");

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).getByRole("button", { name: /Saving\.\.\./i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(nameInput).toBeEnabled();

    await act(async () => {
      pendingUpdate.resolve(makeService({ name: "Updated Consult", duration: 60, rate: 1500 }));
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(actions.updateService).toHaveBeenCalledWith("svc-1", {
      name: "Updated Consult",
      duration: 60,
      rate: 1500,
    });
    expect(await screen.findByText("Updated Consult")).toBeInTheDocument();
    expect(
      screen.getAllByRole("status").find((el) => el.textContent?.includes("Service updated successfully.")),
    ).toBeTruthy();
  }, 15_000);

  it("S2.3.3:T7 [NG] — updateService failure keeps Edit service modal open showing role='alert' error", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.updateService).mockResolvedValueOnce({ ok: false, error: "Update error occurred" });

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Edit General Consultation" }));
    const dialog = screen.getByRole("dialog", { name: /Edit service/i });
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Update error occurred");
    expect(within(dialog).getByRole("button", { name: "Save changes" })).toBeEnabled();
  }, 15_000);

  // =========================================================================
  // S2.3.4 Activate or deactivate a service UI
  // =========================================================================

  it("S2.3.4:T6 [OK] — toggling service status disables only target row actions while pending, reloads, and shows toast", async () => {
    const user = userEvent.setup();
    const svc1 = makeService({ id: "svc-1", name: "Primary Consult", status: "Active" });
    const svc2 = makeService({ id: "svc-2", name: "Follow-up Visit", status: "Active" });
    const pendingToggle = deferred<void>();
    vi.mocked(actions.setServiceStatus)
      .mockReturnValueOnce(pendingToggle.promise.then(actionOk))
      .mockResolvedValueOnce({ ok: true, data: undefined });
    vi.mocked(actions.getServices)
      .mockResolvedValueOnce({ ok: true, data: [svc1, svc2] })
      .mockResolvedValueOnce({ ok: true, data: [{ ...svc1, status: "Inactive" }, svc2] })
      .mockResolvedValueOnce({ ok: true, data: [svc1, svc2] });

    render(<ServicesPage />);
    await screen.findByText("Primary Consult", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: /^Deactivate Primary Consult$/i }));

    expect(screen.getByRole("button", { name: "Edit Primary Consult" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Deactivate Primary Consult$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete Primary Consult" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit Follow-up Visit" })).toBeEnabled();

    await act(async () => {
      pendingToggle.resolve();
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Activate Primary Consult$/i })).toBeEnabled();
    });
    const row1 = screen.getByRole("row", { name: /Primary Consult/i });
    expect(within(row1).getByText("Inactive")).toBeInTheDocument();
    expect(screen.getByText("Active services").parentElement).toHaveTextContent("1");
    expect(
      screen.getAllByRole("status").find((el) => el.textContent?.includes("Service deactivated successfully.")),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /^Activate Primary Consult$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Deactivate Primary Consult$/i })).toBeEnabled();
    });
    expect(
      screen.getAllByRole("status").find((el) => el.textContent?.includes("Service activated successfully.")),
    ).toBeTruthy();
  }, 15_000);

  it("S2.3.4:T7 [NG] — failing setServiceStatus shows pageError alert and re-enables row buttons", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.setServiceStatus).mockResolvedValueOnce({ ok: false, error: "Status update blocked" });

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: /^Deactivate General Consultation$/i }));
    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent("Status update blocked");
    expect(screen.getByRole("button", { name: /^Deactivate General Consultation$/i })).toBeEnabled();
  }, 15_000);

  // =========================================================================
  // S2.3.5 Delete a service UI
  // =========================================================================

  it("S2.3.5:T5 [OK] — DeleteConfirmationModal supports Cancel/backdrop dismissal, Deleting... busy state, optimistic removal, and toast", async () => {
    const user = userEvent.setup();
    const pendingDelete = deferred<void>();
    vi.mocked(actions.deleteService).mockReturnValueOnce(pendingDelete.promise.then(actionOk));

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Delete General Consultation" }));
    const cancelDialog = screen.getByRole("alertdialog", { name: /Delete service\?/i });
    await user.click(within(cancelDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete General Consultation" }));
    fireEvent.mouseDown(screen.getByRole("alertdialog").parentElement!);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(actions.deleteService).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete General Consultation" }));
    const dialog = screen.getByRole("alertdialog", { name: /Delete service\?/i });
    await user.click(within(dialog).getByRole("button", { name: /^Delete service$/i }));

    expect(within(dialog).getByRole("button", { name: /Deleting\.\.\./i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete General Consultation" })).toBeDisabled();

    fireEvent.mouseDown(dialog.parentElement!);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await act(async () => {
      pendingDelete.resolve();
    });

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("General Consultation")).not.toBeInTheDocument();
    expect(screen.getByText("Total services").parentElement).toHaveTextContent("0");
    expect(
      screen.getAllByRole("status").find((el) => el.textContent?.includes("Service deleted successfully.")),
    ).toBeTruthy();
  }, 15_000);

  it("S2.3.5:T6 [NG] — deleteService failure closes DeleteConfirmationModal, retains row, and shows pageError alert", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.deleteService).mockResolvedValueOnce({ ok: false, error: "Delete prevented" });

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Delete General Consultation" }));
    const dialog = screen.getByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: /^Delete service$/i }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Delete prevented");
    expect(screen.getByText("General Consultation")).toBeInTheDocument();
  }, 15_000);

  // =========================================================================
  // S2.3.6 Keep service names distinct UI
  // =========================================================================

  it("S2.3.6:T4 [NG] — duplicate service name rejection keeps Add/Edit modal open and shows error inside role='alert'", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.createService).mockResolvedValueOnce(
      { ok: false, error: "A service with this name already exists." },
    );
    vi.mocked(actions.updateService).mockResolvedValueOnce(
      { ok: false, error: "A service with this name already exists." },
    );

    render(<ServicesPage />);
    await screen.findByText("General Consultation", {}, { timeout: 3000 });

    await user.click(screen.getByRole("button", { name: "Add service" }));
    const addDialog = screen.getByRole("dialog", { name: /Add a service/i });
    await user.type(within(addDialog).getByLabelText("Service name"), "General Consultation");
    await user.type(within(addDialog).getByLabelText("Default rate"), "500");
    await user.click(within(addDialog).getByRole("button", { name: /^Add service$/i }));

    expect(await within(addDialog).findByRole("alert")).toHaveTextContent(
      "A service with this name already exists.",
    );
    await user.click(within(addDialog).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Edit General Consultation" }));
    const editDialog = screen.getByRole("dialog", { name: /Edit service/i });
    await user.click(within(editDialog).getByRole("button", { name: "Save changes" }));
    expect(await within(editDialog).findByRole("alert")).toHaveTextContent(
      "A service with this name already exists.",
    );
  }, 15_000);
});
