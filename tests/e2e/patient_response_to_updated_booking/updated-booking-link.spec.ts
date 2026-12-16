import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  createPatientResponseBooking,
  hasE2eDatabase,
} from "../fixtures/supabase";

test("S1.3.1:T3 [NG] - malformed booking ID shows the invalid-link state", async ({
  page,
}) => {
  await page.goto("/bookings/not-a-uuid/decline-changes");

  await expect(
    page.getByText("Invalid appointment link.", { exact: true }),
  ).toBeVisible();
});

test("S1.3.1:T4 [NG] - absent booking shows the not-found state", async ({
  page,
}) => {
  test.skip(
    !hasE2eDatabase(),
    "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
  );

  await page.goto(`/bookings/${randomUUID()}/decline-changes`);

  await expect(
    page.getByText("We couldn't find this appointment.", { exact: true }),
  ).toBeVisible();
});

test("S1.3.1:T5 [OK] - eligible updated booking shows details and cancellation action", async ({
  page,
}) => {
  test.skip(
    !hasE2eDatabase(),
    "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
  );

  const fixture = await createPatientResponseBooking("Approved", true);
  try {
    await page.goto(`/bookings/${fixture.bookingId}/decline-changes`);

    await expect(
      page.getByRole("heading", { name: "Appointment Details" }),
    ).toBeVisible();
    await expect(page.getByText("Patient: Alice E2E Patient")).toBeVisible();
    await expect(page.getByText("Date: January 3, 2030")).toBeVisible();
    await expect(page.getByText("1. E2E Consultation")).toBeVisible();
    await expect(page.getByText("09:30 · 30 min")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Confirm Cancellation" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "This appointment cannot be cancelled through this link.",
        { exact: true },
      ),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Book Another Appointment" }),
    ).toHaveCount(0);
  } finally {
    await fixture.cleanup();
  }
});

test("S1.3.1:T6 [OK] - cancelled booking shows confirmation and clinic booking link", async ({
  page,
}) => {
  test.skip(
    !hasE2eDatabase(),
    "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
  );

  const fixture = await createPatientResponseBooking("Cancelled", true);
  try {
    await page.goto(`/bookings/${fixture.bookingId}/decline-changes`);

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
  } finally {
    await fixture.cleanup();
  }
});

test("S1.3.1:T7 [NG] - pending updated booking cannot be cancelled through the link", async ({
  page,
}) => {
  test.skip(
    !hasE2eDatabase(),
    "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
  );

  const fixture = await createPatientResponseBooking("Pending", true);
  try {
    await page.goto(`/bookings/${fixture.bookingId}/decline-changes`);

    await expect(
      page.getByText(
        "This appointment cannot be cancelled through this link.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Confirm Cancellation" }),
    ).toHaveCount(0);
  } finally {
    await fixture.cleanup();
  }
});

test("S1.3.1:T9 [NG] - approved unchanged booking cannot be cancelled through the link", async ({
  page,
}) => {
  test.skip(
    !hasE2eDatabase(),
    "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
  );

  const fixture = await createPatientResponseBooking("Approved", false);
  try {
    await page.goto(`/bookings/${fixture.bookingId}/decline-changes`);

    await expect(
      page.getByText(
        "This appointment cannot be cancelled through this link.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Confirm Cancellation" }),
    ).toHaveCount(0);
  } finally {
    await fixture.cleanup();
  }
});
