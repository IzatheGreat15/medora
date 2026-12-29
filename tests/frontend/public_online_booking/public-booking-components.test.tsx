import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/book-an-appointment/actions", () => ({
  checkExistingPublicBooking: vi.fn(),
  createPublicBooking: vi.fn(),
  getAvailableBookingSlots: vi.fn(),
}));

import {
  checkExistingPublicBooking,
  createPublicBooking,
  getAvailableBookingSlots,
} from "@/app/book-an-appointment/actions";
import BookingWizard from "@/components/booking/BookingWizard";
import BranchStep from "@/components/booking/steps/BranchStep";
import ServiceStep from "@/components/booking/steps/ServiceStep";
import DoctorStep from "@/components/booking/steps/DoctorStep";
import DateTimeStep from "@/components/booking/steps/DateTimeStep";
import ScheduleServicesStep from "@/components/booking/steps/ScheduleServicesStep";
import PatientDetailsStep from "@/components/booking/steps/PatientDetailsStep";
import ReviewStep from "@/components/booking/steps/ReviewStep";
import type { BookingOptions } from "@/app/book-an-appointment/actions";
import type { PatientDetails } from "@/lib/booking/types";
import { actionOk } from "@/tests/helpers/action-result";

const clinicId = "123e4567-e89b-12d3-a456-426614174000";
const branchId = "123e4567-e89b-12d3-a456-426614174001";
const secondBranchId = "123e4567-e89b-12d3-a456-426614174002";
const serviceId = "123e4567-e89b-12d3-a456-426614174003";
const secondServiceId = "123e4567-e89b-12d3-a456-426614174004";
const unassignedServiceId = "123e4567-e89b-12d3-a456-426614174005";
const doctorId = "123e4567-e89b-12d3-a456-426614174006";
const secondDoctorId = "123e4567-e89b-12d3-a456-426614174007";

const allWeekdayHours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  dayOfWeek,
  startTime: "09:00:00",
  endTime: "17:00:00",
}));

const options: BookingOptions = {
  clinicId,
  clinicName: "Harbor Clinic",
  clinicLogoUrl: "",
  branches: [
    {
      id: branchId,
      name: "Central Branch",
      address: "10 Main Street",
      hours: "Mon · 09:00 AM – 05:00 PM",
      amenities: [],
    },
    {
      id: secondBranchId,
      name: "North Branch",
      address: "20 North Road",
      hours: "Tue · 10:00 AM – 04:00 PM",
      amenities: [],
    },
  ],
  services: [
    {
      id: serviceId,
      name: "Consultation",
      description: "General check-up",
      durationMinutes: 30,
      price: 850,
      category: "Clinic service",
    },
    {
      id: secondServiceId,
      name: "Dental care",
      description: "Dental consultation",
      durationMinutes: 40,
      price: 1200,
      category: "Clinic service",
    },
    {
      id: unassignedServiceId,
      name: "Unavailable service",
      description: "Not assigned",
      durationMinutes: 30,
      price: 500,
      category: "Clinic service",
    },
  ],
  doctors: [
    {
      id: doctorId,
      name: "Mira Santos",
      title: "Cardiology",
      branchIds: [branchId],
      serviceIds: [serviceId, secondServiceId],
      branchServices: [
        { branchId, serviceId, price: 1000, durationMinutes: 45 },
        { branchId, serviceId: secondServiceId, price: null, durationMinutes: null },
      ],
      workingHoursByBranch: {
        [branchId]: allWeekdayHours,
      },
      unavailableTimes: [],
      availability: "Availability depends on the selected schedule.",
      initials: "MS",
    },
    {
      id: secondDoctorId,
      name: "Kai Lee",
      title: "Doctor",
      branchIds: [secondBranchId],
      serviceIds: [serviceId, secondServiceId],
      branchServices: [
        { branchId: secondBranchId, serviceId, price: null, durationMinutes: null },
        { branchId: secondBranchId, serviceId: secondServiceId, price: 1400, durationMinutes: 50 },
      ],
      workingHoursByBranch: {
        [secondBranchId]: allWeekdayHours,
      },
      unavailableTimes: [],
      availability: "Availability depends on the selected schedule.",
      initials: "KL",
    },
  ],
};

const emptyPatient: PatientDetails = { fullName: "", email: "", phone: "", notes: "" };
const filledPatient: PatientDetails = {
  fullName: "Alex Patient",
  email: "alex@example.com",
  phone: "0917 123 4567",
  notes: "Follow-up visit",
};
const doctorComponentFixture = {
  ...options.doctors[0],
  branchServices: options.doctors[0].branchServices.map((bs) => ({
    branchId: bs.branchId,
    serviceId: bs.serviceId,
    price: bs.price ?? undefined,
    durationMinutes: bs.durationMinutes ?? undefined,
  })),
};

async function clickContinue(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

async function reachScheduleStep(
  user: ReturnType<typeof userEvent.setup>,
  branch = "Central Branch",
) {
  render(<BookingWizard options={options} />);
  await user.click(screen.getByRole("button", { name: new RegExp(branch) }));
  await clickContinue(user);
  await user.click(screen.getByRole("button", { name: /Consultation/ }));
  await clickContinue(user);
}

async function chooseSchedule(
  user: ReturnType<typeof userEvent.setup>,
  doctor = "Mira Santos",
  date = "2026-02-03",
) {
  const dateInput = screen.getByLabelText(/Appointment date/i);
  await user.clear(dateInput);
  await user.type(dateInput, date);
  const doctorCombobox = screen.getByRole("combobox", { name: "Select a doctor" });
  if (!doctorCombobox.textContent?.includes(doctor)) {
    await user.click(doctorCombobox);
    const listbox = document.getElementById(
      doctorCombobox.getAttribute("aria-controls")!,
    )!;
    await user.click(within(listbox).getByRole("option", { name: doctor }));
  }
  const slot = await screen.findByRole("button", { name: "10:00 AM" });
  await user.click(slot);
}

async function reachPatientStep(user: ReturnType<typeof userEvent.setup>) {
  await reachScheduleStep(user);
  await chooseSchedule(user);
  await clickContinue(user);
}

async function reachReview(user: ReturnType<typeof userEvent.setup>) {
  await reachPatientStep(user);
  await user.type(screen.getByLabelText(/Full name/), filledPatient.fullName);
  await user.type(screen.getByLabelText(/Email address/), filledPatient.email);
  await user.type(screen.getByLabelText(/Phone number/), filledPatient.phone);
  await user.type(screen.getByLabelText(/Reason for visit/), filledPatient.notes);
  await user.click(screen.getByRole("button", { name: "Review booking" }));
}

describe("public booking components", () => {
  beforeEach(() => {
    vi.mocked(checkExistingPublicBooking).mockReset().mockResolvedValue({ ok: true, data: { exists: false } });
    vi.mocked(getAvailableBookingSlots)
      .mockReset()
      .mockResolvedValue({ ok: true, data: ["10:00 AM", "10:30 AM"] });
    vi.mocked(createPublicBooking).mockReset().mockResolvedValue({ ok: true, data: {
      success: true,
      bookingId: "test-reference",
      replacedExistingBooking: false,
    } });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("S1.1.1:T7 [OK] renders branch, service, and doctor details and selection callbacks", async () => {
    const user = userEvent.setup();
    const branchSelect = vi.fn();
    const serviceChange = vi.fn();
    const doctorSelect = vi.fn();

    const { rerender } = render(
      <BranchStep branches={options.branches} selectedId="" onSelect={branchSelect} />,
    );
    expect(screen.getByText("Central Branch")).toBeInTheDocument();
    expect(screen.getByText("10 Main Street")).toBeInTheDocument();
    expect(screen.getByText("Mon · 09:00 AM – 05:00 PM")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Central Branch/ }));
    expect(branchSelect).toHaveBeenCalledWith(branchId);

    rerender(
      <ServiceStep services={[options.services[0]]} selectedIds={[]} onChange={serviceChange} />,
    );
    expect(screen.getByText("General check-up")).toBeInTheDocument();
    expect(screen.getByText("30 minutes")).toBeInTheDocument();
    expect(screen.getByText("₱850")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Consultation/ }));
    expect(serviceChange).toHaveBeenCalledWith([serviceId]);

    rerender(
      <DoctorStep doctors={[doctorComponentFixture]} selectedId="" onSelect={doctorSelect} />,
    );
    expect(screen.getByText("Mira Santos")).toBeInTheDocument();
    expect(screen.getByText("Cardiology")).toBeInTheDocument();
    expect(screen.getByText("MS")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Mira Santos/ }));
    expect(doctorSelect).toHaveBeenCalledWith(doctorId);

    rerender(<ServiceStep services={[]} selectedIds={[]} onChange={serviceChange} />);
    expect(screen.getByText("No services available")).toBeInTheDocument();

    rerender(<DoctorStep doctors={[]} selectedId="" onSelect={doctorSelect} />);
    expect(screen.getByText("No doctors available")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /No doctors available/ })).not.toBeInTheDocument();
  });

  it("S1.1.1:T8 [OK] filters by branch/service, applies doctor overrides, and clears dependent selections", async () => {
    const user = userEvent.setup();
    await reachReview(user);
    expect(screen.getAllByText("₱1,000").length).toBeGreaterThan(0);

    // Return to branch step (Review -> Patient -> Schedule -> Service -> Branch)
    for (let i = 0; i < 4; i++) {
      await user.click(screen.getByRole("button", { name: "Back" }));
    }
    await user.click(screen.getByRole("button", { name: /North Branch/ }));
    await clickContinue(user);

    expect(screen.getByRole("button", { name: /Consultation/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("button", { name: /Unavailable service/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Consultation/ }));
    await clickContinue(user);

    const doctorCombobox = screen.getByRole("combobox", { name: "Select a doctor" });
    const doctorListbox = document.getElementById(
      doctorCombobox.getAttribute("aria-controls")!,
    )!;
    expect(
      within(doctorListbox).getByRole("option", { name: "Kai Lee", hidden: true }),
    ).toBeInTheDocument();
    expect(
      within(doctorListbox).queryByRole("option", { name: "Mira Santos", hidden: true }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Appointment date/i)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  }, 15000);

  it("S1.1.2:T2 [OK] sets the date minimum from the browser-local calendar date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-14T01:15:00.000Z"));
    render(
      <DateTimeStep
        clinicId={clinicId}
        branchId={branchId}
        serviceId={serviceId}
        doctorId={doctorId}
        date=""
        time=""
        onDateChange={vi.fn()}
        onTimeChange={vi.fn()}
        getAvailableSlots={vi.fn().mockResolvedValue([])}
      />,
    );
    expect(screen.getByLabelText("Appointment date")).toHaveAttribute("min", "2026-07-14");
  });

  it("S1.1.2:T9 [OK] shows pending, available, and empty slot states", async () => {
    let resolveSlots!: (slots: string[]) => void;
    const deferred = new Promise<string[]>((resolve) => {
      resolveSlots = resolve;
    });
    const getSlots = vi.fn().mockReturnValueOnce(deferred).mockResolvedValueOnce([]);
    const props = {
      clinicId,
      branchId,
      serviceId,
      doctorId,
      date: "2026-02-03",
      time: "",
      onDateChange: vi.fn(),
      onTimeChange: vi.fn(),
      getAvailableSlots: getSlots,
    };

    const view = render(<DateTimeStep {...props} />);
    expect(
      await screen.findByText(/Checking the doctor's availability/),
    ).toBeInTheDocument();
    resolveSlots(["10:00 AM"]);
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toBeInTheDocument();

    view.rerender(<DateTimeStep {...props} date="2026-02-04" />);
    expect(
      await screen.findByText(/No available times for this date/),
    ).toBeInTheDocument();
  });

  it("S1.1.2:T17 [NG] shows error alert when getAvailableSlots rejects", async () => {
    render(
      <DateTimeStep
        clinicId={clinicId}
        branchId={branchId}
        serviceId={serviceId}
        doctorId={doctorId}
        date="2026-02-03"
        time=""
        onDateChange={vi.fn()}
        onTimeChange={vi.fn()}
        getAvailableSlots={vi.fn().mockRejectedValue(new Error("Schedule unavailable"))}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Schedule unavailable");
  });

  it("S1.1.2:T10 [OK] clears date changes and reconciles selected time with refreshed slots", async () => {
    const user = userEvent.setup();
    const onDateChange = vi.fn();
    const onTimeChange = vi.fn();
    const getSlots = vi.fn().mockResolvedValue(["10:00 AM"]);
    const baseProps = {
      clinicId,
      branchId,
      serviceId,
      doctorId,
      time: "10:00 AM",
      getAvailableSlots: getSlots,
    };

    function Harness({
      initialDate,
      selectedTime,
    }: {
      initialDate: string;
      selectedTime: string;
    }) {
      const [currentDate, setCurrentDate] = useState(initialDate);
      return (
        <DateTimeStep
          {...baseProps}
          date={currentDate}
          time={selectedTime}
          onDateChange={(nextDate) => {
            setCurrentDate(nextDate);
            onDateChange(nextDate);
          }}
          onTimeChange={onTimeChange}
        />
      );
    }

    const view = render(<Harness initialDate="2026-02-03" selectedTime="10:00 AM" />);
    await waitFor(() =>
      expect(getSlots).toHaveBeenCalledWith({
        clinicId,
        branchId,
        serviceId,
        doctorId,
        date: "2026-02-03",
      }),
    );

    const dateInput = screen.getByLabelText("Appointment date");
    await user.clear(dateInput);
    await user.type(dateInput, "2026-02-04");
    expect(onDateChange).toHaveBeenLastCalledWith("2026-02-04");
    expect(onTimeChange).toHaveBeenLastCalledWith("");

    getSlots.mockResolvedValueOnce([]);
    view.rerender(<Harness key="empty" initialDate="2026-02-04" selectedTime="10:00 AM" />);
    await waitFor(() => expect(onTimeChange).toHaveBeenCalledWith(""));
    const clearCallsBeforeValidRefresh = onTimeChange.mock.calls.length;

    getSlots.mockResolvedValueOnce(["10:00 AM"]);
    view.rerender(<Harness key="kept" initialDate="2026-02-05" selectedTime="10:00 AM" />);
    await waitFor(() =>
      expect(getSlots).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-02-05" })),
    );
    expect(onTimeChange).toHaveBeenCalledTimes(clearCallsBeforeValidRefresh);
    expect(screen.getByRole("button", { name: "10:00 AM" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("S1.1.2:T11 [OK] gates continuation on date, doctor, and time and clears time on date change", async () => {
    const user = userEvent.setup();
    await reachScheduleStep(user);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    await chooseSchedule(user);
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();

    const dateInput = screen.getByLabelText(/Appointment date/i);
    await user.clear(dateInput);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    await user.type(dateInput, "2026-02-04");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    const serviceCardToggle = screen.getByRole("button", { name: /Consultation/i });
    if (serviceCardToggle.getAttribute("aria-expanded") === "false") {
      await user.click(serviceCardToggle);
    }
    const doctorCombobox = screen.getByRole("combobox", { name: "Select a doctor" });
    if (!doctorCombobox.textContent?.includes("Mira Santos")) {
      await user.click(doctorCombobox);
      const listbox = document.getElementById(
        doctorCombobox.getAttribute("aria-controls")!,
      )!;
      await user.click(within(listbox).getByRole("option", { name: "Mira Santos" }));
    }
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    await user.click(await screen.findByRole("button", { name: "10:00 AM" }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  }, 15000);

  it("S1.1.3:T1 [OK] exposes required contact fields, notes limit, and controlled updates", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PatientDetailsStep patient={emptyPatient} onChange={onChange} />);
    const name = screen.getByLabelText(/Full name/) as HTMLInputElement;
    const email = screen.getByLabelText(/Email address/) as HTMLInputElement;
    const phone = screen.getByLabelText(/Phone number/) as HTMLInputElement;
    const notes = screen.getByLabelText(/Reason for visit/) as HTMLTextAreaElement;

    expect(name).toHaveAttribute("required");
    expect(name).toHaveAttribute("type", "text");
    expect(email).toHaveAttribute("required");
    expect(email).toHaveAttribute("type", "email");
    expect(phone).toHaveAttribute("required");
    expect(phone).toHaveAttribute("type", "tel");
    expect(phone).toHaveAttribute("inputMode", "tel");
    expect(name).toHaveAttribute("maxLength", "150");
    expect(email).toHaveAttribute("maxLength", "254");
    expect(phone).toHaveAttribute("maxLength", "20");
    for (const field of [name, email, phone, notes]) {
      expect(field).not.toHaveAttribute("aria-invalid");
    }
    expect(notes).not.toHaveAttribute("required");
    expect(notes).toHaveAttribute("maxLength", "1000");
    expect(
      screen.getByText(/avoid including highly sensitive medical information/),
    ).toBeInTheDocument();

    await user.type(name, "A");
    expect(onChange).toHaveBeenLastCalledWith({ ...emptyPatient, fullName: "A" });
    await user.type(email, "a");
    expect(onChange).toHaveBeenLastCalledWith({ ...emptyPatient, email: "a" });
    await user.type(phone, "1");
    expect(onChange).toHaveBeenLastCalledWith({ ...emptyPatient, phone: "1" });
    await user.type(notes, "n");
    expect(onChange).toHaveBeenLastCalledWith({ ...emptyPatient, notes: "n" });
  });

  it("S1.1.3:T2 [OK] enables Review booking when required patient fields are valid", async () => {
    const user = userEvent.setup();
    await reachPatientStep(user);
    const continueButton = screen.getByRole("button", { name: "Review booking" });
    expect(continueButton).toBeDisabled();

    await user.type(screen.getByLabelText(/Full name/), " Alex ");
    await user.type(screen.getByLabelText(/Email address/), " alex@example.com ");
    await user.type(screen.getByLabelText(/Phone number/), " 0917 123 4567 ");
    expect(continueButton).toBeEnabled();
  });

  it.each([
    { fullName: "", email: "alex@example.com", phone: "0917 123 4567" },
    { fullName: "   ", email: "alex@example.com", phone: "0917 123 4567" },
    { fullName: "Alex", email: "bad", phone: "0917 123 4567" },
    { fullName: "Alex", email: "   ", phone: "0917 123 4567" },
    { fullName: "Alex", email: "alex@example.com", phone: "" },
    { fullName: "Alex", email: "alex@example.com", phone: "   " },
    { fullName: "Alex", email: "alex@example.com", phone: "abc" },
    { fullName: "Alex", email: "alex@example.com", phone: "0917" },
    { fullName: "Alex", email: "alex@example.com", phone: "+1 415 555 0100" },
  ])(
    "S1.1.3:T8 [NG] keeps Review booking disabled for invalid patient input ($fullName / $email / $phone)",
    async ({ fullName, email, phone }) => {
      const user = userEvent.setup();
      await reachPatientStep(user);
      const continueButton = screen.getByRole("button", { name: "Review booking" });

      if (fullName) await user.type(screen.getByLabelText(/Full name/), fullName);
      if (email) await user.type(screen.getByLabelText(/Email address/), email);
      if (phone) await user.type(screen.getByLabelText(/Phone number/), phone);

      expect(continueButton).toBeDisabled();
    },
  );

  it("S1.1.3:T15 [NG] shows an accessible inline phone error for alphabetic input and blocks Review", async () => {
    const user = userEvent.setup();
    await reachPatientStep(user);
    const name = screen.getByLabelText(/Full name/);
    const email = screen.getByLabelText(/Email address/);
    const phone = screen.getByLabelText(/Phone number/);

    await user.type(name, "Alex Patient");
    await user.type(email, "alex@example.com");
    await user.type(phone, "abc");
    await user.tab();

    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(phone).toHaveAccessibleDescription(/valid Philippine phone number/);
    expect(screen.getByRole("button", { name: "Review booking" })).toBeDisabled();
    expect(name).toHaveValue("Alex Patient");
    expect(email).toHaveValue("alex@example.com");
    expect(phone).toHaveValue("abc");
    expect(screen.getByText("Step 4 of 5")).toBeInTheDocument();
  });

  it("S1.1.3:T16 [NG] shows field-specific errors for whitespace name and malformed email without clearing valid input", async () => {
    const user = userEvent.setup();
    await reachPatientStep(user);
    const name = screen.getByLabelText(/Full name/);
    const email = screen.getByLabelText(/Email address/);
    const phone = screen.getByLabelText(/Phone number/);

    await user.type(name, "   ");
    await user.type(email, "alex@");
    await user.type(phone, "0917 123 4567");
    await user.tab();

    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription(/enter your full name/);
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAccessibleDescription(/valid email address/);
    expect(phone).not.toHaveAttribute("aria-invalid");
    expect(phone).toHaveValue("0917 123 4567");
    expect(email).toHaveValue("alex@");
    expect(screen.getByRole("button", { name: "Review booking" })).toBeDisabled();
  });

  it("S1.1.3:T17 [OK] accepts valid details without errors and advances to Review", async () => {
    const user = userEvent.setup();
    await reachPatientStep(user);
    const fields = [
      [screen.getByLabelText(/Full name/), "Alex Patient"],
      [screen.getByLabelText(/Email address/), "alex@example.com"],
      [screen.getByLabelText(/Phone number/), "+63 (917) 123-4567"],
    ] as const;

    for (const [field, value] of fields) {
      await user.type(field, value);
      await user.tab();
    }

    for (const [field] of fields) {
      expect(field).not.toHaveAttribute("aria-invalid");
      expect(field).not.toHaveAttribute("aria-describedby");
    }
    await user.click(screen.getByRole("button", { name: "Review booking" }));
    expect(screen.getByText("Step 5 of 5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
  });

  it("S1.1.3:T18 [OK] sets the schedule date minimum from the Asia/Manila calendar date", () => {
    vi.useFakeTimers();
    // 2026-07-14 17:30 UTC == 2026-07-15 01:30 Asia/Manila
    vi.setSystemTime(new Date("2026-07-14T17:30:00.000Z"));
    render(
      <ScheduleServicesStep
        clinicId={clinicId}
        branchId={branchId}
        services={[]}
        availableServices={[]}
        doctors={options.doctors}
        date=""
        onDateChange={vi.fn()}
        onScheduleChange={vi.fn()}
        getAvailableSlots={vi.fn().mockResolvedValue([])}
      />,
    );
    expect(screen.getByLabelText(/Appointment date/)).toHaveAttribute("min", "2026-07-15");
  });

  it("S1.1.4:T1 [OK] reviews appointment and patient details while omitting absent optional values", () => {
    const { rerender } = render(
      <ReviewStep
        branch={options.branches[0]}
        services={[
          {
            service: options.services[0],
            doctor: doctorComponentFixture,
            time: "10:00 AM",
            price: 1000,
            durationMinutes: 45,
          },
        ]}
        date="2026-02-03"
        patient={filledPatient}
      />,
    );

    expect(screen.getByText("Central Branch")).toBeInTheDocument();
    expect(screen.getByText("10 Main Street")).toBeInTheDocument();
    expect(screen.getByText("Consultation")).toBeInTheDocument();
    expect(screen.getByText("Mira Santos")).toBeInTheDocument();
    expect(screen.getByText("10:00 AM")).toBeInTheDocument();
    expect(screen.getAllByText("45 minutes").length).toBeGreaterThan(0);
    expect(screen.getAllByText("₱1,000").length).toBeGreaterThan(0);
    expect(screen.getByText("Alex Patient")).toBeInTheDocument();
    expect(screen.getByText("alex@example.com")).toBeInTheDocument();
    expect(screen.getByText("0917 123 4567")).toBeInTheDocument();
    expect(screen.getByText(/Follow-up visit/)).toBeInTheDocument();
    expect(screen.getByText("Estimated total")).toBeInTheDocument();

    rerender(
      <ReviewStep
        branch={options.branches[0]}
        services={[
          {
            service: options.services[0],
            doctor: doctorComponentFixture,
            time: "10:00 AM",
            price: 850,
            durationMinutes: 30,
          },
        ]}
        date="2026-02-03"
        patient={{ ...filledPatient, phone: "", notes: "" }}
      />,
    );
    expect(screen.queryByText("0917 123 4567")).not.toBeInTheDocument();
    expect(screen.queryByText(/Notes:/)).not.toBeInTheDocument();
  });

  it("S1.1.4:T2 [OK] submits reviewed values once and disables the in-flight action", async () => {
    const user = userEvent.setup();
    let resolveBooking!: (value: {
      success: boolean;
      bookingId: string;
      replacedExistingBooking: boolean;
    }) => void;
    vi.mocked(createPublicBooking).mockReturnValue(
      new Promise<Parameters<typeof resolveBooking>[0]>((resolve) => {
        resolveBooking = resolve;
      }).then(actionOk),
    );

    await reachReview(user);
    const confirm = screen.getByRole("button", { name: "Confirm booking" });
    expect(confirm).toBeEnabled();

    await user.click(confirm);
    await waitFor(() => expect(createPublicBooking).toHaveBeenCalledTimes(1));
    expect(createPublicBooking).toHaveBeenCalledWith({
      clinicId,
      branchId,
      date: "2026-02-03",
      services: [{ serviceId, doctorId, time: "10:00 AM" }],
      patient: filledPatient,
    });
    expect(screen.getByRole("button", { name: "Submitting..." })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Submitting..." }));
    expect(createPublicBooking).toHaveBeenCalledTimes(1);

    resolveBooking({
      success: true,
      bookingId: "test-reference",
      replacedExistingBooking: false,
    });
    expect(await screen.findByText("Reference: test-reference")).toBeInTheDocument();
  });

  it("S1.1.4:T3 [OK] transitions to submitted confirmation with returned reference and appointment summary", async () => {
    const user = userEvent.setup();
    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));
    expect(await screen.findByText("Reference: test-reference")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Booking request received" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Central Branch")).toBeInTheDocument();
    expect(screen.getByText("February 3, 2026")).toBeInTheDocument();
    expect(screen.getByText("Consultation")).toBeInTheDocument();
    expect(screen.getByText(/Mira Santos · 10:00 AM/)).toBeInTheDocument();
    expect(screen.getByText("45 minutes")).toBeInTheDocument();
    expect(screen.getByText("₱1,000")).toBeInTheDocument();
    expect(screen.getByText("Patient: Alex Patient")).toBeInTheDocument();
    expect(screen.getByText("Estimated total: ₱1,000")).toBeInTheDocument();
    expect(screen.getByText("Pending approval")).toBeInTheDocument();
  });

  it("S1.1.5:T2 [OK] shows pending confirmation copy, badge, reference, and appointment summary", async () => {
    const user = userEvent.setup();
    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    expect(
      await screen.findByRole("heading", { name: "Booking request received" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/awaiting confirmation from the clinic/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Please check your email for more details/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Pending approval")).toBeInTheDocument();
    expect(screen.getByText("Reference: test-reference")).toBeInTheDocument();
    expect(screen.getByText("Consultation")).toBeInTheDocument();
    expect(screen.getByText(/Mira Santos · 10:00 AM/)).toBeInTheDocument();
    expect(screen.getByText("Patient: Alex Patient")).toBeInTheDocument();
  });

  it("S1.1.4:T8 [NG] shows submission failure and keeps Confirm booking enabled", async () => {
    const user = userEvent.setup();
    vi.mocked(createPublicBooking).mockResolvedValueOnce(
      { ok: false, error: "The slot is no longer available" },
    );

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The slot is no longer available",
    );
    expect(
      screen.queryByRole("heading", { name: "Booking request received" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
  });

  it("S1.1.5:T3 [NG] omits pending confirmation and reference when submission rejects", async () => {
    const user = userEvent.setup();
    vi.mocked(createPublicBooking).mockResolvedValueOnce(
      { ok: false, error: "Unable to submit booking" },
    );

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to submit booking",
    );
    expect(screen.queryByText("Booking request received")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Please check your email for more details/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Pending approval")).not.toBeInTheDocument();
    expect(screen.queryByText(/Reference:/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
  });
});
