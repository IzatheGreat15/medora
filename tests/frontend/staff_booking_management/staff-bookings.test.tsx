import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithPermissions as render } from "@/tests/helpers/render-with-permissions";
import type { DashboardBooking } from "@/app/(dashboard)/bookings/actions";
import type { CalendarEvent } from "@/lib/calendar/types";

vi.mock("@/app/(dashboard)/bookings/actions", () => ({
  getClinicBookings: vi.fn(),
  updateBookingStatus: vi.fn(),
  getBookingEditOptions: vi.fn(),
  getPendingBookingEditSlots: vi.fn(),
  createBooking: vi.fn(),
  updatePendingBooking: vi.fn(),
}));
vi.mock("@/components/calendar/Calendar", () => ({
  default: ({
    events,
    onEventClick,
  }: {
    events: CalendarEvent[];
    onEventClick: (event: CalendarEvent) => void;
  }) => (
    <div data-testid="calendar">
      {events.map((event) => (
        <button key={event.id} onClick={() => onEventClick(event)}>
          {event.title}
        </button>
      ))}
    </div>
  ),
}));

import * as actions from "@/app/(dashboard)/bookings/actions";
import BookingsPage from "@/app/(dashboard)/bookings/BookingsPageClient";
import Drawer from "@/components/bookings/SelectedBookingDrawer";
import Modal from "@/components/bookings/EditBookingModal";
import { actionOk } from "@/tests/helpers/action-result";

type User = ReturnType<typeof userEvent.setup>;
type BookingStatusResult = { success: boolean };

const booking: DashboardBooking = {
  id: "booking-one",
  patient: "Alice Patient",
  email: "alice@example.com",
  phone: "0912345",
  branch: "Central",
  date: "2030-01-03",
  status: "Pending",
  notes: "Follow up",
  clinicEditReason: "",
  services: [
    {
      id: "bs-1",
      serviceId: "s1",
      service: "Consultation",
      doctorId: "d1",
      doctor: "Dr Green",
      time: "09:00",
      duration: 30,
      price: 100,
    },
  ],
};

const second: DashboardBooking = {
  ...booking,
  id: "booking-two",
  patient: "Bob Person",
  email: "bob@example.com",
  phone: "0999999",
  branch: "North",
  status: "Approved",
  services: [
    {
      id: "bs-2",
      serviceId: "s2",
      service: "Dental",
      doctorId: "d2",
      doctor: "Dr Blue",
      time: "10:00",
      duration: 45,
      price: 200,
    },
  ],
};

const allWeekdayHours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  dayOfWeek,
  startTime: "09:00",
  endTime: "17:00",
}));

const options: actions.BookingEditOptions = {
  branches: [
    { id: "b1", name: "Central" },
    { id: "b2", name: "North" },
  ],
  services: [
    { id: "s1", name: "Consultation", durationMinutes: 30, price: 100 },
    { id: "s2", name: "Dental", durationMinutes: 45, price: 200 },
  ],
  doctors: [
    {
      id: "d1",
      name: "Dr Green",
      branchServices: [
        { branchId: "b1", serviceId: "s1", price: null, durationMinutes: null },
        { branchId: "b1", serviceId: "s2", price: null, durationMinutes: null },
      ],
      workingHoursByBranch: {
        b1: allWeekdayHours,
      },
      unavailableTimes: [],
    },
    {
      id: "d2",
      name: "Dr Blue",
      branchServices: [
        { branchId: "b2", serviceId: "s1", price: null, durationMinutes: null },
        { branchId: "b2", serviceId: "s2", price: null, durationMinutes: null },
      ],
      workingHoursByBranch: {
        b2: allWeekdayHours,
      },
      unavailableTimes: [],
    },
    {
      id: "d3",
      name: "Dr Gray",
      branchServices: [
        { branchId: "b1", serviceId: "s1", price: null, durationMinutes: null },
        { branchId: "b1", serviceId: "s2", price: null, durationMinutes: null },
      ],
      workingHoursByBranch: {
        b1: allWeekdayHours,
      },
      unavailableTimes: [],
    },
  ],
};

function getCustomSelect(label: string) {
  if (label === "Rows:") {
    const rowsSelect = screen
      .getAllByRole("combobox")
      .find(
        (cb) =>
          !cb.hasAttribute("aria-label") &&
          /^(10|25|50)$/.test(cb.textContent?.trim() ?? ""),
      );
    if (!rowsSelect) {
      throw new Error("Unable to find Rows page-size combobox");
    }
    return rowsSelect;
  }
  return screen.getByRole("combobox", { name: label });
}

function queryCustomSelect(label: string) {
  if (label === "Rows:") {
    return (
      screen
        .queryAllByRole("combobox")
        .find(
          (cb) =>
            !cb.hasAttribute("aria-label") &&
            /^(10|25|50)$/.test(cb.textContent?.trim() ?? ""),
        ) ?? null
    );
  }
  return screen.queryByRole("combobox", { name: label });
}

function getCustomSelectOptions(label: string) {
  const combobox = getCustomSelect(label);
  const listboxId = combobox.getAttribute("aria-controls")!;
  const listbox = document.getElementById(listboxId)!;
  return within(listbox).getAllByRole("option", { hidden: true });
}

async function selectCustomOption(user: User, label: string, optionName: string) {
  const combobox = getCustomSelect(label);
  await user.click(combobox);
  const listboxId = combobox.getAttribute("aria-controls")!;
  const listbox = document.getElementById(listboxId)!;
  await user.click(within(listbox).getByRole("option", { name: optionName }));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(actions.getClinicBookings).mockResolvedValue({ ok: true, data: [booking, second] });
  vi.mocked(actions.getBookingEditOptions).mockResolvedValue({ ok: true, data: options });
  vi.mocked(actions.getPendingBookingEditSlots).mockResolvedValue({ ok: true, data: [
    "9:00 AM",
    "9:30 AM",
  ] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const drawer = (b = booking, callback = vi.fn()) =>
  render(
    <Drawer
      booking={b}
      isUpdatingStatus={false}
      onClose={vi.fn()}
      onEdit={vi.fn()}
      onUpdateStatus={callback}
    />,
  );

describe("staff booking interactions", () => {
  it("S1.2.2:T6 [OK] confirms approval only for pending bookings", async () => {
    const user = userEvent.setup();
    const callback = vi.fn();
    const view = drawer(booking, callback);
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(
      within(screen.getByRole("alertdialog")).getByText("Alice Patient"),
    ).toBeInTheDocument();
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }),
    );
    expect(callback).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(screen.getByRole("button", { name: "Yes, approve booking" }));
    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith(booking, "Approved");

    view.unmount();
    drawer(second);
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("S1.2.3:T1 [OK] confirms decline only for pending bookings", async () => {
    const user = userEvent.setup();
    const callback = vi.fn();
    const view = drawer(booking, callback);
    await user.click(screen.getByRole("button", { name: "Reject" }));
    expect(
      within(screen.getByRole("alertdialog")).getByText("Alice Patient"),
    ).toBeInTheDocument();
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }),
    );
    expect(callback).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Reject" }));
    await user.type(
      screen.getByLabelText(/Reason for rejection/i),
      "Doctor unavailable",
    );
    await user.click(screen.getByRole("button", { name: "Yes, reject booking" }));
    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith(booking, "Rejected", "Doctor unavailable");

    view.unmount();
    drawer(second);
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });

  it("S1.2.1:T5 [OK] searches all fields, retains summary counts, and filters calendar events", async () => {
    const user = userEvent.setup();
    render(<BookingsPage />);
    await screen.findByText("Alice Patient");

    const searchBox = screen.getByLabelText("Search bookings");
    for (const term of [
      "BOOKING-ONE",
      "ALICE PATIENT",
      "ALICE@EXAMPLE.COM",
      "0912345",
      "DR GREEN",
      "CONSULTATION",
      "CENTRAL",
    ]) {
      await user.clear(searchBox);
      await user.type(searchBox, `  ${term}  `);
      expect(screen.getByText("Alice Patient")).toBeInTheDocument();
      expect(screen.queryByText("Bob Person")).not.toBeInTheDocument();
    }

    const card = (name: string) =>
      screen
        .getAllByRole("article")
        .find((article) => within(article).queryByText(name))!;
    expect(within(card("All bookings")).getByText("2")).toBeInTheDocument();
    expect(within(card("Pending approval")).getByText("1")).toBeInTheDocument();
    expect(within(card("Approved")).getByText("1")).toBeInTheDocument();
    expect(within(card("Completed")).getByText("0")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Calendar" }));
    expect(screen.getByRole("button", { name: "Calendar" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      within(screen.getByTestId("calendar")).getByText("Consultation - Alice Patient"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("calendar")).queryByText("Dental - Bob Person"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("button", { name: "Table" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("S1.2.1:T6 [OK] combines filters and resets and clamps pagination", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 31 }, (_, i) => ({
      ...booking,
      id: `id-${i}`,
      patient: `Person ${i}`,
      branch: i % 2 ? "North" : "Central",
      status: i % 2 ? ("Approved" as const) : ("Pending" as const),
    }));
    vi.mocked(actions.getClinicBookings).mockResolvedValue({ ok: true, data: rows });
    const view = render(<BookingsPage />);
    await screen.findByText("Person 0");

    expect(getCustomSelectOptions("Rows:").map((o) => o.textContent)).toEqual([
      "10",
      "25",
      "50",
    ]);
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Person 10")).toBeInTheDocument();

    await selectCustomOption(user, "Filter by status", "Pending");
    expect(screen.getByText("Person 0")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    await selectCustomOption(user, "Filter by branch", "Central");
    expect(screen.getByText("Person 0")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    const searchBox = screen.getByLabelText("Search bookings");
    await user.clear(searchBox);
    await user.type(searchBox, "Person 2");
    expect(screen.getByText("Person 2")).toBeInTheDocument();
    expect(screen.queryByText("Person 21")).not.toBeInTheDocument();

    await user.clear(searchBox);
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await selectCustomOption(user, "Rows:", "25");
    expect(screen.getByText("Person 0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    view.unmount();

    vi.mocked(actions.getClinicBookings)
      .mockReset()
      .mockResolvedValueOnce({ ok: true, data: rows })
      .mockResolvedValueOnce({ ok: true, data: rows.slice(0, 15) });
    vi.mocked(actions.updateBookingStatus).mockResolvedValue({
      ok: true,
      data: { success: true },
    });
    render(<BookingsPage />);
    await screen.findByText("Person 0");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await user.click(screen.getByRole("button", { name: "View Person 20's booking" }));
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(screen.getByRole("button", { name: "Yes, approve booking" }));
    await screen.findByText("Person 10");
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(screen.queryByText("Person 0")).not.toBeInTheDocument();
  }, 15_000);

  it("S1.2.1:T7 [OK] distinguishes loading, empty, and no-match states", async () => {
    const user = userEvent.setup();
    const pending = deferred<DashboardBooking[]>();
    vi.mocked(actions.getClinicBookings).mockReturnValueOnce(pending.promise.then(actionOk));
    const view = render(<BookingsPage />);
    expect(screen.getByText("Loading bookings...")).toBeInTheDocument();

    await act(async () => pending.resolve([]));
    expect(
      screen.getByText(/Bookings submitted through your public booking page/),
    ).toBeInTheDocument();
    view.unmount();

    vi.mocked(actions.getClinicBookings).mockResolvedValueOnce({ ok: true, data: [booking] });
    render(<BookingsPage />);
    await screen.findByText("Alice Patient");
    await user.type(screen.getByLabelText("Search bookings"), "missing");
    expect(
      screen.getByText("Try adjusting your search or filters."),
    ).toBeInTheDocument();
  });

  it("S1.2.1:T9 [NG] displays load error alert without rendering booking rows", async () => {
    vi.mocked(actions.getClinicBookings).mockResolvedValueOnce(
      { ok: false, error: "network failed" },
    );

    render(<BookingsPage />);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Unable to load bookings")).toBeInTheDocument();
    expect(within(alert).getByText("network failed")).toBeInTheDocument();
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByText("No bookings found")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /View .*'s booking/i }),
    ).not.toBeInTheDocument();
  });

  it("S1.2.1:T11 [OK-RECOVERY] retries loading bookings via Try again after an initial load error", async () => {
    const user = userEvent.setup();
    vi.mocked(actions.getClinicBookings)
      .mockResolvedValueOnce({ ok: false, error: "network failed" })
      .mockResolvedValueOnce({ ok: true, data: [booking] });

    render(<BookingsPage />);
    expect(await screen.findByText("network failed")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Alice Patient");
    expect(actions.getClinicBookings).toHaveBeenCalledTimes(2);
  });

  it("S1.2.1:T8 [OK] opens and closes complete details from row, button, and calendar", async () => {
    const user = userEvent.setup();
    render(<BookingsPage />);
    await screen.findByText("Alice Patient");

    const check = async () => {
      const dialog = within(screen.getByRole("dialog"));
      for (const value of [
        "alice@example.com",
        "0912345",
        "Central",
        "Dr Green",
        "Consultation",
        "Follow up",
      ]) {
        expect(dialog.getByText(value)).toBeInTheDocument();
      }
      expect(dialog.getByText(/Jan 3, 2030/)).toBeInTheDocument();
      expect(dialog.getByText(/30 minutes/)).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Close details" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    };

    await user.click(screen.getByText("Alice Patient"));
    await check();
    await user.click(
      screen.getByRole("button", { name: "View Alice Patient's booking" }),
    );
    await check();
    await user.click(screen.getByRole("button", { name: "Calendar" }));
    await user.click(
      within(screen.getByTestId("calendar")).getByText("Consultation - Alice Patient"),
    );
    await check();
  });

  it("S1.2.2:T7 [OK] disables controls and reports approval success", async () => {
    const user = userEvent.setup();
    const pending = deferred<BookingStatusResult>();
    vi.mocked(actions.updateBookingStatus).mockReturnValueOnce(pending.promise.then(actionOk));

    render(<BookingsPage />);
    await screen.findByText("Alice Patient");
    await user.click(
      screen.getByRole("button", { name: "View Alice Patient's booking" }),
    );
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(screen.getByRole("button", { name: "Yes, approve booking" }));

    expect(actions.updateBookingStatus).toHaveBeenLastCalledWith(
      booking.id,
      "Approved",
      "",
    );
    for (const name of ["Approve", "Reject", "Edit"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    await act(async () =>
      pending.resolve({ success: true }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText("Alice Patient's booking was approved."),
    ).toBeInTheDocument();
    expect(actions.getClinicBookings).toHaveBeenCalledTimes(2);
  });

  it("S1.2.2:T10 [NG] keeps drawer open and displays error when approval rejects", async () => {
    const user = userEvent.setup();
    const pending = deferred<BookingStatusResult>();
    vi.mocked(actions.updateBookingStatus).mockReturnValueOnce(pending.promise.then(actionOk));

    render(<BookingsPage />);
    await screen.findByText("Alice Patient");
    await user.click(
      screen.getByRole("button", { name: "View Alice Patient's booking" }),
    );
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await user.click(screen.getByRole("button", { name: "Yes, approve booking" }));

    await act(async () => pending.reject(new Error("status failed")));
    expect(screen.getByText("status failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(actions.getClinicBookings).toHaveBeenCalledTimes(1);
  });

  it("S1.2.3:T6 [OK] disables controls and reports rejection success", async () => {
    const user = userEvent.setup();
    const pending = deferred<BookingStatusResult>();
    vi.mocked(actions.updateBookingStatus).mockReturnValueOnce(pending.promise.then(actionOk));

    render(<BookingsPage />);
    await screen.findByText("Alice Patient");
    await user.click(
      screen.getByRole("button", { name: "View Alice Patient's booking" }),
    );
    await user.click(screen.getByRole("button", { name: "Reject" }));
    await user.type(
      screen.getByLabelText(/Reason for rejection/i),
      "Doctor unavailable",
    );
    await user.click(screen.getByRole("button", { name: "Yes, reject booking" }));

    expect(actions.updateBookingStatus).toHaveBeenLastCalledWith(
      booking.id,
      "Rejected",
      "Doctor unavailable",
    );
    for (const name of ["Approve", "Reject", "Edit"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    await act(async () =>
      pending.resolve({ success: true }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText("Alice Patient's booking was rejected."),
    ).toBeInTheDocument();
    expect(actions.getClinicBookings).toHaveBeenCalledTimes(2);
  });

  it("S1.2.3:T10 [NG] keeps drawer open and displays error when rejection fails", async () => {
    const user = userEvent.setup();
    const pending = deferred<BookingStatusResult>();
    vi.mocked(actions.updateBookingStatus).mockReturnValueOnce(pending.promise.then(actionOk));

    render(<BookingsPage />);
    await screen.findByText("Alice Patient");
    await user.click(
      screen.getByRole("button", { name: "View Alice Patient's booking" }),
    );
    await user.click(screen.getByRole("button", { name: "Reject" }));
    await user.type(
      screen.getByLabelText(/Reason for rejection/i),
      "Doctor unavailable",
    );
    await user.click(screen.getByRole("button", { name: "Yes, reject booking" }));

    await act(async () => pending.reject(new Error("status failed")));
    expect(screen.getByText("status failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    expect(actions.getClinicBookings).toHaveBeenCalledTimes(1);
  });

  it("S1.2.4:T1 [OK] offers editing only while pending and initializes the form", async () => {
    const user = userEvent.setup();
    const view = render(<BookingsPage />);
    await screen.findByText("Alice Patient");
    await user.click(
      screen.getByRole("button", { name: "View Alice Patient's booking" }),
    );
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByRole("heading", { name: "Edit booking" });

    expect(screen.getByLabelText("Full name")).toHaveValue("Alice Patient");
    expect(screen.getByLabelText("Full name")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Email")).toHaveValue("alice@example.com");
    expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Phone")).toHaveValue("0912345");
    expect(screen.getByLabelText("Phone")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Patient notes")).toHaveValue("Follow up");
    expect(screen.getByLabelText("Patient notes")).toHaveAttribute("readonly");
    expect(getCustomSelect("Branch")).toHaveTextContent("Central");
    expect(getCustomSelect("Service")).toHaveTextContent("Consultation");
    expect(getCustomSelect("Doctor")).toHaveTextContent("Dr Green");
    await waitFor(() =>
      expect(screen.getByLabelText("Appointment time")).toBeEnabled(),
    );
    expect(screen.getByLabelText("Appointment time")).toHaveValue("9:00 AM");

    view.unmount();
    drawer(second);
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("S1.2.5:T1 [OK] opens blank create mode with today's Manila date", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2030-01-01T18:00:00Z"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.mocked(actions.getClinicBookings).mockResolvedValue({ ok: true, data: [] });

    render(<BookingsPage />);
    const addButton = await screen.findByRole("button", { name: "Add booking" });
    await user.click(addButton);

    expect(screen.getByRole("heading", { name: "Add booking" })).toBeInTheDocument();
    expect(screen.getByText("New booking")).toBeInTheDocument();
    for (const label of ["Full name", "Email", "Phone", "Patient notes"]) {
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
    expect(getCustomSelect("Branch")).toHaveTextContent("Select branch");
    expect(screen.getByLabelText("Appointment date")).toHaveValue("2030-01-02");
  });

  it("S1.2.4:T4 [OK] clears dependent selections and replaces deferred edit slots", async () => {
    const user = userEvent.setup();
    const later = deferred<string[]>();
    vi.mocked(actions.getPendingBookingEditSlots)
      .mockResolvedValueOnce({ ok: true, data: ["9:00 AM"] })
      .mockReturnValueOnce(later.promise.then(actionOk));

    render(
      <Modal
        booking={booking}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onMessage={vi.fn()}
      />,
    );
    await screen.findByRole("option", { name: "9:00 AM" });
    expect(actions.getPendingBookingEditSlots).toHaveBeenLastCalledWith(
      booking.id,
      { branchId: "b1", serviceId: "s1", doctorId: "d1", date: booking.date },
    );

    await user.selectOptions(screen.getByLabelText("Appointment time"), "9:00 AM");
    const dateInput = screen.getByLabelText("Appointment date");
    await user.clear(dateInput);
    await user.type(dateInput, "2030-01-04");
    expect(getCustomSelect("Doctor")).toHaveTextContent("Select doctor");
    expect(
      screen.queryByRole("option", { name: "9:00 AM" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Appointment time")).not.toBeInTheDocument();
    await selectCustomOption(user, "Doctor", "Dr Green");
    expect(actions.getPendingBookingEditSlots).toHaveBeenLastCalledWith(
      booking.id,
      { branchId: "b1", serviceId: "s1", doctorId: "d1", date: "2030-01-04" },
    );

    await act(async () => later.resolve(["10:00 AM"]));
    expect(screen.getByRole("option", { name: "10:00 AM" })).toBeInTheDocument();

    await selectCustomOption(user, "Doctor", "Select doctor");
    expect(screen.queryByLabelText("Appointment time")).not.toBeInTheDocument();

    await selectCustomOption(user, "Branch", "North");
    expect(queryCustomSelect("Service")).not.toBeInTheDocument();
  });

  it("S1.2.5:T3 [OK] selects dependent create options and refreshes available slots", async () => {
    const user = userEvent.setup();
    render(
      <Modal
        booking={null}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onMessage={vi.fn()}
      />,
    );
    await screen.findByRole("heading", { name: "Add booking" });
    expect(
      screen.getByRole("button", { name: "Add another service" }),
    ).toBeDisabled();

    const dateInput = screen.getByLabelText("Appointment date");
    await user.clear(dateInput);
    await user.type(dateInput, "2030-01-03");
    await selectCustomOption(user, "Branch", "Central");
    await user.click(screen.getByRole("button", { name: "Add another service" }));

    expect(screen.queryByLabelText("Appointment time")).not.toBeInTheDocument();
    await selectCustomOption(user, "Service", "Consultation");
    await selectCustomOption(user, "Doctor", "Dr Green");
    await screen.findByRole("option", { name: "9:00 AM" });
    expect(actions.getPendingBookingEditSlots).toHaveBeenLastCalledWith(null, {
      branchId: "b1",
      serviceId: "s1",
      doctorId: "d1",
      date: "2030-01-03",
    });

    await selectCustomOption(user, "Branch", "North");
    expect(queryCustomSelect("Service")).not.toBeInTheDocument();
  });

  it("S1.2.4:T8 [OK] saves edited booking with selected time and reports success", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onMessage = vi.fn();
    vi.mocked(actions.updatePendingBooking).mockResolvedValueOnce({ ok: true, data: {
      success: true,
    } });

    render(
      <Modal
        booking={booking}
        onClose={vi.fn()}
        onSaved={onSaved}
        onMessage={onMessage}
      />,
    );
    await screen.findByRole("option", { name: "9:00 AM" });
    await user.selectOptions(screen.getByLabelText("Appointment time"), "9:00 AM");
    await user.type(
      screen.getByLabelText(/Clinic Edit Reason/i),
      "Rescheduled by clinic",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(actions.updatePendingBooking).toHaveBeenCalledOnce());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(onMessage).toHaveBeenCalledWith(
      "Booking updated successfully.",
      "success",
    );
  });

  it("S1.2.4:T13 [NG] disables save without time and reports rejection error", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onMessage = vi.fn();
    vi.mocked(actions.updatePendingBooking).mockResolvedValueOnce(
      { ok: false, error: "save failed" },
    );

    render(
      <Modal
        booking={booking}
        onClose={vi.fn()}
        onSaved={onSaved}
        onMessage={onMessage}
      />,
    );
    await screen.findByRole("option", { name: "9:00 AM" });
    const button = screen.getByRole("button", { name: "Save changes" });
    await selectCustomOption(user, "Doctor", "Select doctor");
    expect(button).toBeDisabled();

    await selectCustomOption(user, "Doctor", "Dr Green");
    await screen.findByRole("option", { name: "9:00 AM" });
    await user.selectOptions(screen.getByLabelText("Appointment time"), "9:00 AM");
    await user.type(
      screen.getByLabelText(/Clinic Edit Reason/i),
      "Rescheduled by clinic",
    );
    await user.click(button);

    await waitFor(() =>
      expect(onMessage).toHaveBeenCalledWith("save failed", "error"),
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("S1.2.5:T8 [OK] creates booking with selected time and reports success", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onMessage = vi.fn();
    vi.mocked(actions.createBooking).mockResolvedValueOnce({ ok: true, data: {
      success: true,
      bookingId: "new-id",
    } });

    render(
      <Modal
        booking={null}
        onClose={vi.fn()}
        onSaved={onSaved}
        onMessage={onMessage}
      />,
    );
    await screen.findByRole("heading", { name: "Add booking" });
    await user.type(screen.getByLabelText("Full name"), "Alice");
    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.type(screen.getByLabelText("Phone"), "123");
    const dateInput = screen.getByLabelText("Appointment date");
    await user.clear(dateInput);
    await user.type(dateInput, "2030-01-03");
    await selectCustomOption(user, "Branch", "Central");
    await user.click(screen.getByRole("button", { name: "Add another service" }));
    await selectCustomOption(user, "Service", "Consultation");
    await selectCustomOption(user, "Doctor", "Dr Green");
    await screen.findByRole("option", { name: "9:00 AM" });
    await user.selectOptions(screen.getByLabelText("Appointment time"), "9:00 AM");

    await user.click(screen.getByRole("button", { name: "Create booking" }));
    await waitFor(() => expect(actions.createBooking).toHaveBeenCalledOnce());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(onMessage).toHaveBeenCalledWith(
      "Booking created successfully.",
      "success",
    );
  });

  it("S1.2.5:T11 [NG] disables create without time and reports rejection error", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const onMessage = vi.fn();
    vi.mocked(actions.createBooking).mockResolvedValueOnce(
      { ok: false, error: "save failed" },
    );

    render(
      <Modal
        booking={null}
        onClose={vi.fn()}
        onSaved={onSaved}
        onMessage={onMessage}
      />,
    );
    await screen.findByRole("heading", { name: "Add booking" });
    await user.type(screen.getByLabelText("Full name"), "Alice");
    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.type(screen.getByLabelText("Phone"), "123");
    const dateInput = screen.getByLabelText("Appointment date");
    await user.clear(dateInput);
    await user.type(dateInput, "2030-01-03");
    await selectCustomOption(user, "Branch", "Central");
    await user.click(screen.getByRole("button", { name: "Add another service" }));
    await selectCustomOption(user, "Service", "Consultation");
    await selectCustomOption(user, "Doctor", "Dr Green");
    await screen.findByRole("option", { name: "9:00 AM" });

    const button = screen.getByRole("button", { name: "Create booking" });
    expect(button).toBeDisabled();

    await user.selectOptions(screen.getByLabelText("Appointment time"), "9:00 AM");
    await user.click(button);

    await waitFor(() =>
      expect(onMessage).toHaveBeenCalledWith("save failed", "error"),
    );
    expect(onSaved).not.toHaveBeenCalled();
  });
});
