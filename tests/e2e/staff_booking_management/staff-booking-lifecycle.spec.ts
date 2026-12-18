import { expect, test } from "../fixtures/medora.fixture";
import { escapeRegExp, signInAs } from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test("S1.2.1:T10 [OK] - staff searches, filters, toggles Table/Calendar views, and inspects booking drawer", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Bookings$/i }).click();
  await expect(page).toHaveURL(/\/bookings/);
  await expect(
    page.getByRole("table").getByText(world.patientName),
  ).toBeVisible({ timeout: 20_000 });

  await page.getByLabel("Search bookings").fill(world.patientName);
  await page.getByRole("combobox", { name: /Filter by status/i }).click();
  await page
    .getByRole("listbox")
    .getByRole("option", { name: "Pending" })
    .click();
  await page.getByRole("combobox", { name: /Filter by branch/i }).click();
  await page
    .getByRole("listbox")
    .getByRole("option", { name: world.branchName })
    .click();

  await expect(
    page.getByRole("table").getByText(world.patientName),
  ).toBeVisible();

  await page.getByRole("button", { name: /^Calendar$/i }).click();
  await expect(page.getByRole("button", { name: /^Table$/i })).toBeVisible();
  await page.getByLabel("Choose calendar date").fill(world.availableDate);
  await expect(
    page.getByRole("button", {
      name: new RegExp(escapeRegExp(`${world.serviceName} - ${world.patientName}`)),
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Table$/i }).click();

  await page
    .getByRole("button", {
      name: new RegExp(`View ${escapeRegExp(world.patientName)}'s booking`, "i"),
    })
    .click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText(world.serviceName)).toBeVisible();
  await expect(drawer.getByText(world.doctorName)).toBeVisible();
});

test("S1.2.3:T11 [OK] - staff declines pending booking with required reason and persists Rejected state", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Bookings$/i }).click();
  await expect(page).toHaveURL(/\/bookings/);
  await expect(
    page.getByRole("table").getByText(world.patientName),
  ).toBeVisible({ timeout: 20_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`View ${escapeRegExp(world.patientName)}'s booking`, "i"),
    })
    .click();

  await page.getByRole("button", { name: /^Reject$/i }).click();
  const confirmReject = page.getByRole("button", {
    name: /^Yes, reject booking$/i,
  });
  await expect(confirmReject).toBeDisabled();

  await page
    .getByLabel(/Reason for rejection/i)
    .fill("Doctor unavailable on requested slot");
  await expect(confirmReject).toBeEnabled();
  await confirmReject.click();

  await expect(page.getByText(/was rejected/i)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  const bookingRow = page.locator("tr", { hasText: world.patientName });
  await expect(bookingRow).toContainText("Rejected", { timeout: 15_000 });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select("status, clinic_reject_reason")
    .eq("id", world.bookingId)
    .single();
  expect(persisted).toMatchObject({
    status: "Rejected",
    clinic_reject_reason: "Doctor unavailable on requested slot",
  });

  const { data: declinedEmail } = await db
    .from("emails")
    .select("email_type, status")
    .eq("clinic_id", world.clinicId)
    .eq("email_type", "booking_declined")
    .maybeSingle();
  expect(declinedEmail).toMatchObject({
    email_type: "booking_declined",
    status: "sent",
  });
});

test("S1.2.1:T12 [NG] - unauthenticated navigation to /bookings redirects to /login without exposing bookings", async ({
  page,
}) => {
  await page.goto("/bookings");

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("S1.2.4:T14 [OK] - staff reschedules pending booking, approves, and persists updated state and email", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Bookings$/i }).click();
  await expect(page).toHaveURL(/\/bookings/);
  await expect(
    page.getByRole("table").getByText(world.patientName),
  ).toBeVisible({ timeout: 20_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`View ${escapeRegExp(world.patientName)}'s booking`, "i"),
    })
    .click();
  await page.getByRole("button", { name: /^Edit$/i }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(/Full name/i)).toHaveAttribute("readonly", "");
  await expect(dialog.getByRole("button", { name: /^Remove$/i })).toHaveCount(0);

  const timeSelect = dialog.getByLabel(/Appointment time/i);
  await expect(timeSelect).toBeEnabled({ timeout: 15_000 });
  await timeSelect.selectOption("10:30 AM");

  await dialog
    .getByLabel(/Clinic Edit Reason/i)
    .fill("Moved to 10:30 AM per clinic schedule");
  await dialog.getByRole("button", { name: /^Save changes$/i }).click();

  await expect(page.getByText(/Booking updated successfully/i)).toBeVisible({
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: afterEdit } = await db
    .from("bookings")
    .select(
      "status, is_updated, clinic_edit_reason, booking_services(appointment_time)",
    )
    .eq("id", world.bookingId)
    .single();
  expect(afterEdit).toMatchObject({
    status: "Pending",
    is_updated: true,
    clinic_edit_reason: "Moved to 10:30 AM per clinic schedule",
    booking_services: [{ appointment_time: "10:30:00" }],
  });

  await page
    .getByRole("button", {
      name: new RegExp(`View ${escapeRegExp(world.patientName)}'s booking`, "i"),
    })
    .click();
  await page.getByRole("button", { name: /^Approve$/i }).click();
  await page.getByRole("button", { name: /^Yes, approve booking$/i }).click();
  await expect(page.getByText(/was approved/i)).toBeVisible({ timeout: 15_000 });

  await page.reload();
  const bookingRow = page.locator("tr", { hasText: world.patientName });
  await expect(bookingRow).toContainText("Approved", { timeout: 15_000 });

  const { data: afterApprove } = await db
    .from("bookings")
    .select("status, is_updated")
    .eq("id", world.bookingId)
    .single();
  expect(afterApprove).toMatchObject({ status: "Approved", is_updated: true });

  const { data: updatedEmail } = await db
    .from("emails")
    .select("email_type, status")
    .eq("clinic_id", world.clinicId)
    .eq("email_type", "booking_updated")
    .maybeSingle();
  expect(updatedEmail).toMatchObject({
    email_type: "booking_updated",
    status: "sent",
  });
});

test("S1.2.5:T12 [OK] - staff creates a 2-service manual booking and persists rows across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const manualPatient = `Manual Multi ${world.tag}`;
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Bookings$/i }).click();
  await expect(page).toHaveURL(/\/bookings/);
  await expect(
    page.getByRole("table").getByText(world.patientName),
  ).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: /^Add booking$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Full name/i).fill(manualPatient);
  await dialog
    .getByLabel(/^Email$/i)
    .fill(`manual-${world.tag}@example.invalid`);
  await dialog.getByLabel(/^Phone$/i).fill("09178880099");
  await dialog.getByLabel(/Patient notes/i).fill("Walk-in multi-service");

  await dialog.getByRole("combobox", { name: "Branch" }).click();
  await dialog
    .getByRole("listbox")
    .getByRole("option", { name: world.branchName })
    .click();
  await dialog.getByLabel(/Appointment date/i).fill(world.availableDate);

  await dialog.getByRole("button", { name: /Add another service/i }).click();
  await dialog.getByRole("combobox", { name: "Service" }).nth(0).click();
  await dialog
    .getByRole("listbox")
    .getByRole("option", { name: world.serviceName })
    .click();
  await dialog.getByRole("combobox", { name: "Doctor" }).nth(0).click();
  await dialog
    .getByRole("listbox")
    .getByRole("option", { name: world.doctorName })
    .click();
  const timeSelect1 = dialog.getByLabel(/Appointment time/i).nth(0);
  await expect(timeSelect1).toBeEnabled({ timeout: 25_000 });
  await timeSelect1.selectOption("9:00 AM");

  await dialog.getByRole("button", { name: /Add another service/i }).click();
  await dialog.getByRole("combobox", { name: "Service" }).nth(1).click();
  await dialog
    .getByRole("listbox")
    .getByRole("option", { name: world.secondServiceName })
    .click();
  const doctorCombo2 = dialog.getByRole("combobox", { name: "Doctor" }).nth(1);
  await doctorCombo2.click();
  await dialog
    .getByRole("listbox")
    .getByRole("option", { name: world.secondDoctorName })
    .click();
  const timeSelect2 = dialog.getByLabel(/Appointment time/i).nth(1);
  await expect(timeSelect2).toBeEnabled({ timeout: 25_000 });
  await timeSelect2.selectOption("10:00 AM");

  await expect(dialog.getByText("₱2,050.00")).toBeVisible();
  await dialog.getByRole("button", { name: /^Create booking$/i }).click();

  await expect(page.getByText(/Booking created successfully/i)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByRole("table").getByText(manualPatient)).toBeVisible({
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select(
      "status, patient_notes, booking_services(service_id, doctor_id, appointment_time)",
    )
    .eq("clinic_id", world.clinicId)
    .eq("patient_full_name", manualPatient)
    .single();

  expect(persisted).toMatchObject({
    status: "Pending",
    patient_notes: "Walk-in multi-service",
  });
  expect(persisted?.booking_services).toHaveLength(2);
});
