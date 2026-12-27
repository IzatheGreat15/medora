import { randomUUID } from "node:crypto";
import { createBookingActionToken } from "../../../lib/booking/action-token";
import { expect, test } from "../fixtures/medora.fixture";
import { getE2eAdminClient } from "../fixtures/supabase";

function declineChangesUrl(fixture: { bookingId: string; clinicId: string }) {
  const token = createBookingActionToken({
    bookingId: fixture.bookingId,
    clinicId: fixture.clinicId,
  });
  return `/bookings/${fixture.bookingId}/decline-changes?token=${token}`;
}

test("S1.3.1:T3 [NG] - malformed booking ID shows invalid-link alert without cancellation warning", async ({
  page,
}) => {
  await page.goto("/bookings/not-a-uuid/decline-changes");

  await expect(
    page.getByRole("alert").getByText("Invalid appointment link.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/If you cancel, your appointment will no longer be reserved/i),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Confirm Cancellation" }),
  ).toHaveCount(0);
});

test("S1.3.1:T4 [NG] - absent booking shows not-found alert without cancellation warning", async ({
  page,
  e2eDatabaseReady,
}) => {
  expect(e2eDatabaseReady).toBe(true);
  const absentBookingId = randomUUID();
  const absentToken = createBookingActionToken({
    bookingId: absentBookingId,
    clinicId: randomUUID(),
  });
  await page.goto(
    `/bookings/${absentBookingId}/decline-changes?token=${absentToken}`,
  );

  await expect(
    page
      .getByRole("alert")
      .getByText("We couldn't find this appointment.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/If you cancel, your appointment will no longer be reserved/i),
  ).toHaveCount(0);
});

test("S1.3.1:T6 [OK] - cancelled booking shows confirmation and clinic booking link", async ({
  page,
  seedPatientResponseBooking,
}) => {
  const fixture = await seedPatientResponseBooking("Cancelled", true);

  await page.goto(declineChangesUrl(fixture));

  await expect(
    page.getByText("Your appointment has been cancelled.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm Cancellation" }),
  ).toHaveCount(0);
  await expect(
    page.getByText(
      "This appointment cannot be cancelled through this link.",
      { exact: true },
    ),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Book Another Appointment" }),
  ).toHaveAttribute(
    "href",
    `/book-an-appointment?clinic=${fixture.clinicId}`,
  );
});

test("S1.3.1:T7 [NG] - pending updated booking cannot be cancelled through the link", async ({
  page,
  seedPatientResponseBooking,
}) => {
  const fixture = await seedPatientResponseBooking("Pending", true);

  await page.goto(declineChangesUrl(fixture));

  await expect(
    page
      .getByRole("alert")
      .getByText("This appointment cannot be cancelled through this link.", {
        exact: true,
      }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm Cancellation" }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/If you cancel, your appointment will no longer be reserved/i),
  ).toHaveCount(0);
});

test("S1.3.2:T11 [OK] - patient reviews and cancels eligible 2-service updated appointment, persists across reload, and navigates to rebook", async ({
  page,
  seedPatientResponseBooking,
}) => {
  const fixture = await seedPatientResponseBooking("Approved", true, {
    servicesCount: 2,
  });

  await page.goto(declineChangesUrl(fixture));

  await expect(
    page.getByRole("heading", { name: "Appointment Details" }),
  ).toBeVisible();
  await expect(page.getByText("Patient: Alice E2E Patient")).toBeVisible();
  await expect(page.getByText(`Date: ${fixture.formattedDate}`)).toBeVisible();
  await expect(page.getByText("1. E2E Consultation")).toBeVisible();
  await expect(page.getByText("09:30 · 30 min")).toBeVisible();
  await expect(page.getByText("2. E2E Follow-up")).toBeVisible();
  await expect(page.getByText("10:30 · 45 min")).toBeVisible();
  await expect(page.getByText("₱1,250")).toBeVisible();
  await expect(
    page.getByText(
      "This appointment cannot be cancelled through this link.",
      { exact: true },
    ),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Book Another Appointment" }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Confirm Cancellation" }).click();

  await expect(
    page.getByText("Your appointment has been cancelled.", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(
    page.getByText("Your appointment has been cancelled.", { exact: true }),
  ).toBeVisible();

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select("status")
    .eq("id", fixture.bookingId)
    .single();
  expect(persisted?.status).toBe("Cancelled");

  const { data: queuedEmails } = await db
    .from("emails")
    .select("email_type")
    .eq("clinic_id", fixture.clinicId);
  expect(queuedEmails ?? []).toEqual([{ email_type: "booking_cancelled" }]);

  await page.getByRole("link", { name: "Book Another Appointment" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/book-an-appointment\\?clinic=${fixture.clinicId}`),
  );
  await expect(
    page.getByRole("heading", { name: "Choose a branch" }),
  ).toBeVisible();
});

test("S1.3.2:T17 [NG] - raw booking link without a signed token is rejected and the booking stays Approved", async ({
  page,
  seedPatientResponseBooking,
}) => {
  const fixture = await seedPatientResponseBooking("Approved", true);

  await page.goto(`/bookings/${fixture.bookingId}/decline-changes`);

  await expect(
    page
      .getByRole("alert")
      .getByText("This appointment link is invalid or has expired.", {
        exact: true,
      }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm Cancellation" }),
  ).toHaveCount(0);
  await expect(page.getByText("Patient: Alice E2E Patient")).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select("status")
    .eq("id", fixture.bookingId)
    .single();
  expect(persisted?.status).toBe("Approved");

  const { data: queuedEmails } = await db
    .from("emails")
    .select("id")
    .eq("clinic_id", fixture.clinicId);
  expect(queuedEmails ?? []).toHaveLength(0);
});
