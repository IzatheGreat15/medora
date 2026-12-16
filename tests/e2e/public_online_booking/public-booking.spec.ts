import { expect, test } from "../fixtures/medora.fixture";
import { getE2eAdminClient } from "../fixtures/supabase";

test("S1.1.1:T9 [OK] - patient submits a multi-service booking and persists Pending rows", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  // Step 1: Branch
  await page.getByRole("button", { name: new RegExp(world.branchName) }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: Multi-service selection
  await page.getByRole("button", { name: new RegExp(world.serviceName) }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: ScheduleServicesStep (date + doctor CustomSelect + slot)
  await page.getByLabel(/Appointment date/i).fill(world.availableDate);
  const doctorCombobox = page.getByRole("combobox", { name: "Select a doctor" });
  await expect(doctorCombobox).toBeVisible();
  if (!(await doctorCombobox.textContent())?.includes(world.doctorName)) {
    await doctorCombobox.click();
    await page
      .getByRole("listbox", { name: "Select a doctor" })
      .getByRole("option", { name: new RegExp(world.doctorName) })
      .click();
  }
  await expect(doctorCombobox).toContainText(world.doctorName);
  await page.getByRole("button", { name: "9:00 AM" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: Patient details
  await page.getByLabel(/Full name/i).fill("Alex E2E Patient");
  await page.getByLabel(/Email address/i).fill("alex.e2e@example.invalid");
  await page.getByLabel(/Phone number/i).fill("09171234567");
  await page.getByRole("button", { name: "Review booking" }).click();

  // Step 5: Review & Submit
  await page.getByRole("button", { name: "Confirm booking" }).click();

  await expect(
    page.getByRole("heading", { name: "Booking request received" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Please check your email for more details/i),
  ).toBeVisible();
  await expect(page.getByText("Pending approval", { exact: true })).toBeVisible();

  const refText = await page.getByText(/^Reference:\s+/).textContent();
  const bookingId = refText!.replace("Reference:", "").trim();

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select(
      "status, patient_email, booking_services(service_id, doctor_id, appointment_time)",
    )
    .eq("id", bookingId)
    .single();

  expect(persisted).toMatchObject({
    status: "Pending",
    patient_email: "alex.e2e@example.invalid",
    booking_services: [
      {
        service_id: world.serviceId,
        doctor_id: world.doctorId,
        appointment_time: "09:00:00",
      },
    ],
  });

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

test("S1.1.1:T12 [OK] - active clinic loads booking options and branch choices", async ({
  page,
  activeClinicWorld: world,
}) => {
  await page.goto(`/book-an-appointment?clinic=${world.clinicId}`);

  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toBeVisible();
  await expect(page.getByText(world.clinicName, { exact: true })).toBeVisible();
  await expect(page.getByText(world.branchName, { exact: true })).toBeVisible();
});
