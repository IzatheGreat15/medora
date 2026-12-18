import { expect, test } from "../fixtures/medora.fixture";
import { signInAs } from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test("S2.3.1:T10 [OK] — clinic owner creates a service and verifies persistence across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const newServiceName = `E2E Ultrasound ${world.tag}`;

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Services$/i }).click();
  await expect(page).toHaveURL(/\/services/, { timeout: 45_000 });
  await expect(page.getByRole("table").getByText(world.serviceName)).toBeVisible({
    timeout: 45_000,
  });

  await page.getByRole("button", { name: "Add service" }).click();
  const dialog = page.getByRole("dialog", { name: /Add a service/i });
  await dialog.getByLabel("Service name").fill(newServiceName);
  await dialog.getByLabel("Default duration").fill("45");
  await dialog.getByLabel("Default rate").fill("1250");
  await dialog.getByRole("button", { name: /^Add service$/i }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Service added successfully." }),
  ).toBeVisible({ timeout: 15_000 });
  const createdRow = page.getByRole("row").filter({ hasText: newServiceName });
  await expect(createdRow).toBeVisible({ timeout: 15_000 });
  await expect(createdRow.getByText("45 minutes")).toBeVisible();
  await expect(createdRow.getByText("₱1,250.00")).toBeVisible();

  await page.reload();
  const reloadedRow = page.getByRole("row").filter({ hasText: newServiceName });
  await expect(reloadedRow).toBeVisible({ timeout: 15_000 });
  await expect(reloadedRow.getByText("₱1,250.00")).toBeVisible();

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("services")
    .select("clinic_id, name, duration, rate, status")
    .eq("clinic_id", world.clinicId)
    .eq("name", newServiceName)
    .single();
  expect(persisted).toEqual({
    clinic_id: world.clinicId,
    name: newServiceName,
    duration: 45,
    rate: 1250,
    status: "Active",
  });
});

test("S2.3.3:T10 [OK] — clinic owner edits an existing service and verifies persistence across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const editedName = `E2E Edited Service ${world.tag}`;
  const db = getE2eAdminClient();
  const { data: targetRow } = await db
    .from("services")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("name", world.secondServiceName)
    .single();
  expect(targetRow?.id).toBeTruthy();

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Services$/i }).click();
  await expect(page).toHaveURL(/\/services/, { timeout: 45_000 });
  await expect(
    page.getByRole("table").getByText(world.secondServiceName),
  ).toBeVisible({ timeout: 45_000 });

  await page
    .getByRole("button", { name: `Edit ${world.secondServiceName}` })
    .click();
  const dialog = page.getByRole("dialog", { name: /Edit service/i });
  await dialog.getByLabel("Service name").fill(editedName);
  await dialog.getByLabel("Default duration").fill("60");
  await dialog.getByLabel("Default rate").fill("1950");
  await dialog.getByRole("button", { name: "Save changes" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Service updated successfully." }),
  ).toBeVisible({ timeout: 15_000 });
  const updatedRow = page.getByRole("row").filter({ hasText: editedName });
  await expect(updatedRow).toBeVisible({ timeout: 15_000 });
  await expect(updatedRow.getByText("60 minutes")).toBeVisible();
  await expect(updatedRow.getByText("₱1,950.00")).toBeVisible();

  await page.reload();
  const reloadedRow = page.getByRole("row").filter({ hasText: editedName });
  await expect(reloadedRow).toBeVisible({ timeout: 15_000 });
  await expect(reloadedRow.getByText("₱1,950.00")).toBeVisible();

  const { data: persisted } = await db
    .from("services")
    .select("name, duration, rate, status")
    .eq("id", targetRow!.id)
    .single();
  expect(persisted).toEqual({
    name: editedName,
    duration: 60,
    rate: 1950,
    status: "Active",
  });
});

test("S2.3.5:T9 [OK] — clinic owner deletes a service via alertdialog and verifies removal across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const db = getE2eAdminClient();
  const { data: targetRow } = await db
    .from("services")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("name", world.deletableServiceName)
    .single();
  expect(targetRow?.id).toBeTruthy();

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Services$/i }).click();
  await expect(page).toHaveURL(/\/services/, { timeout: 45_000 });
  await expect(
    page.getByRole("table").getByText(world.deletableServiceName),
  ).toBeVisible({ timeout: 45_000 });

  await page
    .getByRole("button", { name: `Delete ${world.deletableServiceName}` })
    .click();
  const confirmDialog = page.getByRole("alertdialog", {
    name: /Delete service\?/i,
  });
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByRole("button", { name: /^Delete service$/i }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Service deleted successfully." }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("table").getByText(world.deletableServiceName),
  ).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("table").getByText(world.serviceName)).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("table").getByText(world.deletableServiceName),
  ).toHaveCount(0);

  const { data: deletedSvc } = await db
    .from("services")
    .select("id")
    .eq("id", targetRow!.id)
    .maybeSingle();
  expect(deletedSvc).toBeNull();
});
