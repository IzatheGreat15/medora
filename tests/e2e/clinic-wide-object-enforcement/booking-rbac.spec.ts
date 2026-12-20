import { expect, test } from "../fixtures/medora.fixture";
import {
  escapeRegExp,
  navigateDirectly,
  signInAs,
} from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test.setTimeout(90_000);

test("S9.2.2:T4 [NG] - booking.view disabled hides Bookings sidebar item and denies staff access on Bookings", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions([]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await expect(page.getByRole("link", { name: /^Bookings$/i })).toHaveCount(0);

  await navigateDirectly(page, "/bookings");
  await expect(page).toHaveURL(/\/bookings/);

  await expect(
    page.getByRole("heading", { name: "Access Restricted" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("alert").filter({ hasText: /booking\.view/i }),
  ).toBeVisible();
  await expect(page.getByText(world.patientName)).toHaveCount(0);
});

test("S9.2.2:T8 [OK] - booking.update enabled allows staff to approve a pending booking and persists across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions(["booking.view", "booking.update"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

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

  await page.getByRole("button", { name: /^Approve$/i }).click();
  await page.getByRole("button", { name: /^Yes, approve booking$/i }).click();

  await expect(page.getByText(/was approved/i)).toBeVisible({ timeout: 15_000 });

  await page.reload();
  const bookingRow = page.locator("tr", { hasText: world.patientName });
  await expect(bookingRow).toContainText("Approved", { timeout: 15_000 });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select("status")
    .eq("id", world.bookingId)
    .single();
  expect(persisted?.status).toBe("Approved");

  const { data: approvedEmail } = await db
    .from("emails")
    .select("email_type, status")
    .eq("clinic_id", world.clinicId)
    .eq("email_type", "booking_approved")
    .maybeSingle();
  expect(approvedEmail).toMatchObject({
    email_type: "booking_approved",
    status: "sent",
  });
});

test("S9.2.2:T9 [NG] - booking.update disabled blocks staff from updating a booking and leaves DB unchanged", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions(["booking.view"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Bookings$/i }).click();
  await expect(page).toHaveURL(/\/bookings/);
  await expect(
    page.getByRole("table").getByText(world.patientName),
  ).toBeVisible({ timeout: 20_000 });

  const bookingRow = page.locator("tr", { hasText: world.patientName });
  await expect(
    bookingRow.getByRole("button", { name: /^Approve$/i }),
  ).toHaveCount(0);

  await page
    .getByRole("button", {
      name: new RegExp(`View ${escapeRegExp(world.patientName)}'s booking`, "i"),
    })
    .click();

  await expect(
    page.getByRole("button", { name: /Close details/i }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", { name: /^Approve$/i }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Close details/i }).click();
  await expect(bookingRow).toContainText("Pending");

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("bookings")
    .select("status")
    .eq("id", world.bookingId)
    .single();
  expect(persisted?.status).toBe("Pending");
});
