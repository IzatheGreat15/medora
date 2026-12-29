import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures/medora.fixture";
import { escapeRegExp } from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test("S1.1.1:T9 [OK] - patient submits a 2-service, 2-doctor booking with overrides and persists Pending rows", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  // Step 1: Branch (2 active branches seeded; Continue gated until selected)
  await expect(page.getByText(world.clinicName, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toBeVisible();
  await expect(page.getByText("Step 1 of 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Booking progress" }).locator("li[aria-current='step']"),
  ).toContainText("Branch");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();

  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.branchName)) })
    .click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: Multi-service selection (select 2 services)
  await expect(page.getByText("Step 2 of 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Booking progress" }).locator("li[aria-current='step']"),
  ).toContainText("Services");
  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.serviceName)) })
    .click();
  await page
    .getByRole("button", {
      name: new RegExp(escapeRegExp(world.secondServiceName)),
    })
    .click();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: Schedule both services explicitly across 2 doctors (with override on service 1)
  await expect(page.getByText("Step 3 of 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Booking progress" }).locator("li[aria-current='step']"),
  ).toContainText("Schedule");
  await page.getByLabel(/Appointment date/i).fill(world.availableDate);

  // Service 1: explicitly select Dr Mira (45 min, ₱1,000 override) at 9:00 AM
  const service1Accordion = page.getByRole("button", {
    name: new RegExp(escapeRegExp(world.serviceName)),
  });
  const service2Accordion = page.getByRole("button", {
    name: new RegExp(escapeRegExp(world.secondServiceName)),
  });

  const doctorComboboxes = page.getByRole("combobox", {
    name: "Select a doctor",
  });
  await expect(doctorComboboxes).toHaveCount(2);
  await doctorComboboxes.nth(0).click();
  await page
    .getByRole("listbox", { name: "Select a doctor" })
    .getByRole("option", { name: new RegExp(escapeRegExp(world.doctorName)) })
    .click();
  await expect(doctorComboboxes.nth(0)).toContainText(world.doctorName);
  await page.getByRole("button", { name: "9:00 AM" }).first().click();

  // Completing Service 1 collapses its accordion and leaves Service 2's combobox active
  await expect(service1Accordion).toHaveAttribute("aria-expanded", "false");
  await expect(service2Accordion).toHaveAttribute("aria-expanded", "true");
  await expect(doctorComboboxes).toHaveCount(1);

  // Service 2: explicitly select Dr Liam (45 min, ₱1,200) at 10:00 AM
  await doctorComboboxes.nth(0).click();
  await page
    .getByRole("listbox", { name: "Select a doctor" })
    .getByRole("option", {
      name: new RegExp(escapeRegExp(world.secondDoctorName)),
    })
    .click();
  await expect(doctorComboboxes.nth(0)).toContainText(world.secondDoctorName);
  await page.getByRole("button", { name: "10:00 AM" }).click();

  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: Patient details + verify Back navigation preserves selections
  await expect(page.getByText("Step 4 of 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Booking progress" }).locator("li[aria-current='step']"),
  ).toContainText("Your details");

  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByText("Step 3 of 5", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("button", { name: "Review booking" }),
  ).toBeDisabled();
  await page.getByLabel(/Full name/i).fill("Alex E2E Patient");
  await page.getByLabel(/Email address/i).fill("alex.e2e@example.invalid");
  await page.getByLabel(/Phone number/i).fill("09171234567");
  await page
    .getByLabel(/Reason for visit or additional notes/i)
    .fill("Follow-up checkup");
  await expect(
    page.getByRole("button", { name: "Review booking" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Review booking" }).click();

  // Step 5: Review & Submit (verify totals with override: ₱1,000 + ₱1,200 = ₱2,200, 90 min)
  await expect(page.getByText("Step 5 of 5", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Booking progress" }).locator("li[aria-current='step']"),
  ).toContainText("Review");
  await expect(page.getByText("Scheduled services (2)")).toBeVisible();
  await expect(page.getByText("90 minutes").first()).toBeVisible();
  await expect(page.getByText("₱2,200").first()).toBeVisible();
  await expect(
    page.getByText(/combined duration and total price shown are estimates/i),
  ).toBeVisible();

  await page.getByRole("button", { name: "Confirm booking" }).click();

  await expect(
    page.getByRole("heading", { name: "Booking request received" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByText(/Please check your email for more details/i),
  ).toBeVisible();
  await expect(page.getByText("Pending approval", { exact: true })).toBeVisible();
  await expect(page.getByText("Estimated total: ₱2,200")).toBeVisible();

  const refText = await page.getByText(/^Reference:\s+/).textContent();
  const bookingId = refText!.replace("Reference:", "").trim();

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select(
      "status, patient_email, patient_notes, booking_services(service_id, doctor_id, appointment_time, service_price, service_duration)",
    )
    .eq("id", bookingId)
    .single();

  expect(persisted).toMatchObject({
    status: "Pending",
    patient_email: "alex.e2e@example.invalid",
    patient_notes: "Follow-up checkup",
  });
  expect(persisted?.booking_services).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        service_id: world.serviceId,
        doctor_id: world.doctorId,
        appointment_time: "09:00:00",
        service_price: 1000,
        service_duration: 45,
      }),
      expect.objectContaining({
        service_id: world.secondServiceId,
        doctor_id: world.secondDoctorId,
        appointment_time: "10:00:00",
        service_price: 1200,
        service_duration: 45,
      }),
    ]),
  );

  const { data: queuedEmail } = await db
    .from("emails")
    .select("email_type, recipient_email, subject, status")
    .eq("clinic_id", world.clinicId)
    .eq("recipient_email", "alex.e2e@example.invalid")
    .eq("email_type", "booking_received")
    .single();

  expect(queuedEmail).toMatchObject({
    email_type: "booking_received",
    recipient_email: "alex.e2e@example.invalid",
    status: "sent",
  });
});

test("S1.1.1:T10 [NG] - malformed clinic query param renders unavailable state without wizard", async ({
  page,
}) => {
  await page.goto("/book-an-appointment?clinic=not-a-uuid");

  await expect(
    page.getByRole("heading", { name: "Booking page unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toHaveCount(0);
});

test("S1.1.1:T11 [NG] - inactive clinic renders unavailable state and hides booking wizard", async ({
  page,
  inactiveClinicId,
}) => {
  await page.goto(`/book-an-appointment?clinic=${inactiveClinicId}`);

  await expect(
    page.getByRole("heading", { name: "Booking page unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toHaveCount(0);
});

test("S1.1.2:T13 [OK] - already-booked slot is omitted while open slot remains selectable", async ({
  page,
  activeClinicWorld: world,
}) => {
  await world.seedPendingBooking({
    doctorId: world.doctorId,
    serviceId: world.serviceId,
    serviceName: world.serviceName,
    appointmentTime: "09:00:00",
    servicePrice: 1000,
    serviceDuration: 45,
  });

  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.branchName)) })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.serviceName)) })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel(/Appointment date/i).fill(world.availableDate);
  const doctorCombobox = page.getByRole("combobox", { name: "Select a doctor" });
  await doctorCombobox.click();
  await page
    .getByRole("listbox", { name: "Select a doctor" })
    .getByRole("option", { name: new RegExp(escapeRegExp(world.doctorName)) })
    .click();

  await expect(page.getByRole("button", { name: "9:45 AM" })).toBeVisible();
  await expect(page.getByRole("button", { name: "9:00 AM" })).toHaveCount(0);

  await page.getByRole("button", { name: "9:45 AM" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("heading", { name: "Your details" }),
  ).toBeVisible();
});

test("S1.1.2:T15 [NG] - unscheduled future date displays no available times and disables Continue", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.branchName)) })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.serviceName)) })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel(/Appointment date/i).fill(world.unscheduledDate);

  await expect(
    page.getByText(/No doctors are available for this service on the selected date|No available times for this date/i),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("S1.1.4:T12 [NG] - 375px mobile viewport hides the BookingSummary panel without horizontal overflow", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your booking" }),
  ).toBeHidden();
  await expectNoHorizontalOverflow(page);
});

test("S1.1.4:T13 [NG] - 768px tablet viewport hides the BookingSummary panel without horizontal overflow", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your booking" }),
  ).toBeHidden();
  await expectNoHorizontalOverflow(page);
});

test("S1.1.4:T14 [OK] - 1280px desktop viewport shows the sticky BookingSummary panel without horizontal overflow", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your booking" }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("S1.1.4:T10 [NG] - competing actor taking slot before submission blocks first actor and writes only second booking", async ({
  page,
  browser,
  activeClinicWorld: world,
  instrumentActorPage,
}) => {
  test.setTimeout(120_000);
  // Actor 1 reaches Review for 9:00 AM
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);
  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.branchName)) })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page
    .getByRole("button", { name: new RegExp(escapeRegExp(world.serviceName)) })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/Appointment date/i).fill(world.availableDate);
  await page.getByRole("combobox", { name: "Select a doctor" }).click();
  await page
    .getByRole("listbox", { name: "Select a doctor" })
    .getByRole("option", { name: new RegExp(escapeRegExp(world.doctorName)) })
    .click();
  await page.getByRole("button", { name: "9:00 AM" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/Full name/i).fill("Alex First");
  await page.getByLabel(/Email address/i).fill("alex.first@example.invalid");
  await page.getByLabel(/Phone number/i).fill("09171234561");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(
    page.getByRole("heading", { name: "Review your appointment" }),
  ).toBeVisible();

  // Actor 2 opens separate context, books 9:00 AM, and completes submission first
  const actor2Context = await browser.newContext();
  try {
    const actor2Page = instrumentActorPage(await actor2Context.newPage());
    await actor2Page.goto(`/book-an-appointment?clinic=${world.clinicId}`);
    await actor2Page
      .getByRole("button", { name: new RegExp(escapeRegExp(world.branchName)) })
      .click();
    await actor2Page.getByRole("button", { name: "Continue" }).click();
    await actor2Page
      .getByRole("button", { name: new RegExp(escapeRegExp(world.serviceName)) })
      .click();
    await actor2Page.getByRole("button", { name: "Continue" }).click();
    await actor2Page.getByLabel(/Appointment date/i).fill(world.availableDate);
    await actor2Page
      .getByRole("combobox", { name: "Select a doctor" })
      .click();
    await actor2Page
      .getByRole("listbox", { name: "Select a doctor" })
      .getByRole("option", { name: new RegExp(escapeRegExp(world.doctorName)) })
      .click();
    await actor2Page.getByRole("button", { name: "9:00 AM" }).click();
    await actor2Page.getByRole("button", { name: "Continue" }).click();
    await actor2Page.getByLabel(/Full name/i).fill("Casey Competing");
    await actor2Page
      .getByLabel(/Email address/i)
      .fill("casey.competing@example.invalid");
    await actor2Page.getByLabel(/Phone number/i).fill("09171234562");
    await actor2Page.getByRole("button", { name: "Review booking" }).click();
    await actor2Page.getByRole("button", { name: "Confirm booking" }).click();

    await expect(
      actor2Page.getByRole("heading", { name: "Booking request received" }),
    ).toBeVisible({ timeout: 20_000 });
  } finally {
    await actor2Context.close();
  }

  // Actor 1 submits and must be rejected with slot unavailable alert
  await page.getByRole("button", { name: "Confirm booking" }).click();

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /no longer available|unavailable/i }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("heading", { name: "Booking request received" }),
  ).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: alexBookings } = await db
    .from("bookings")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("patient_email", "alex.first@example.invalid");
  expect(alexBookings ?? []).toHaveLength(0);

  const { data: caseyBookings } = await db
    .from("bookings")
    .select("status")
    .eq("clinic_id", world.clinicId)
    .eq("patient_email", "casey.competing@example.invalid");
  expect(caseyBookings).toEqual([{ status: "Pending" }]);
});
