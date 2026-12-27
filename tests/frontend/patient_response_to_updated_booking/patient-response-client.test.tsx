import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/bookings/[id]/decline-changes/actions", () => ({
  cancelUpdatedBooking: vi.fn(),
}));

import { cancelUpdatedBooking } from "@/app/bookings/[id]/decline-changes/actions";
import DeclineChangesClient from "@/app/bookings/[id]/decline-changes/DeclineChangesClient";

const booking = {
  id: "123e4567-e89b-12d3-a456-426614174000",
  clinicId: "clinic-test",
  patientName: "Alice Patient",
  appointmentDate: "2030-01-03",
  services: [
    {
      id: "svc-1",
      serviceName: "Consultation",
      appointmentTime: "09:30",
      duration: 30,
      price: 500,
    },
  ],
  status: "Approved",
  isUpdated: true,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("updated booking response client", () => {
  it("S1.3.1:T8 [OK] shows appointment details and the cancellation response rather than an accept or continue choice", () => {
    render(<DeclineChangesClient booking={booking} initialError={null} />);

    expect(
      screen.getByRole("heading", { name: "Decline appointment changes?" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Alice Patient")).toBeInTheDocument();
    expect(screen.getByText("January 3, 2030")).toBeInTheDocument();
    expect(screen.getByText("1. Consultation")).toBeInTheDocument();
    expect(screen.getByText("09:30 · 30 min")).toBeInTheDocument();
    expect(screen.getAllByText("₱500").length).toBeGreaterThan(0);
    expect(
      screen.getByText("Estimated Total"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Confirm Cancellation" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /accept|continue/i }),
    ).not.toBeInTheDocument();
  });

  it("S1.3.2:T8 [OK] displays booking details and disables confirmation while cancellation is pending", async () => {
    const user = userEvent.setup();
    const pending = deferred<
      | { success: true; alreadyCancelled: boolean }
      | { success: false; message: string }
    >();
    vi.mocked(cancelUpdatedBooking).mockReturnValue(pending.promise);
    render(<DeclineChangesClient booking={booking} initialError={null} />);

    expect(screen.getByText("Alice Patient")).toBeInTheDocument();
    expect(screen.getByText("January 3, 2030")).toBeInTheDocument();
    expect(screen.getByText("1. Consultation")).toBeInTheDocument();
    expect(screen.getByText("09:30 · 30 min")).toBeInTheDocument();
    expect(
      screen.getByText(
        /If you cancel, your appointment will no longer be reserved/,
      ),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Confirm Cancellation" }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Cancelling Appointment..." }),
      ).toBeDisabled();
    });

    await act(async () =>
      pending.resolve({ success: true, alreadyCancelled: false }),
    );
  });

  it("S1.3.2:T9 [OK] shows a cancellation confirmation and clinic-specific booking link on success", async () => {
    const user = userEvent.setup();
    vi.mocked(cancelUpdatedBooking).mockResolvedValue({
      success: true,
      alreadyCancelled: false,
    });
    render(<DeclineChangesClient booking={booking} initialError={null} />);

    await user.click(
      screen.getByRole("button", { name: "Confirm Cancellation" }),
    );

    expect(
      await screen.findByText("Your appointment has been cancelled."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Book Another Appointment" }),
    ).toHaveAttribute("href", "/book-an-appointment?clinic=clinic-test");
    expect(
      screen.queryByRole("button", { name: "Confirm Cancellation" }),
    ).not.toBeInTheDocument();
  });

  it("S1.3.2:T10 [NG] shows the returned error and retains the confirmation action", async () => {
    const user = userEvent.setup();
    vi.mocked(cancelUpdatedBooking).mockResolvedValue({
      success: false,
      message: "Unable to cancel your appointment. Please try again.",
    });
    render(<DeclineChangesClient booking={booking} initialError={null} />);

    await user.click(
      screen.getByRole("button", { name: "Confirm Cancellation" }),
    );

    expect(
      await screen.findByText(
        "Unable to cancel your appointment. Please try again.",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Confirm Cancellation" }),
    ).toBeEnabled();
  });

  it("S1.3.2:T18 [OK] submits the signed link token together with the booking ID when cancellation is confirmed", async () => {
    const user = userEvent.setup();
    vi.mocked(cancelUpdatedBooking).mockResolvedValue({
      success: true,
      alreadyCancelled: false,
    });
    render(
      <DeclineChangesClient
        booking={booking}
        initialError={null}
        token="signed-token"
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Confirm Cancellation" }),
    );

    await waitFor(() => {
      expect(cancelUpdatedBooking).toHaveBeenCalledWith(
        booking.id,
        "signed-token",
      );
    });
  });
});
