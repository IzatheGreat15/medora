import { expect, test } from "../fixtures/medora.fixture";
import {
  escapeRegExp,
  navigateDirectly,
  signInAs,
} from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test.setTimeout(90_000);

test("S9.2.1:T5 [NG] - doctor.view disabled hides Doctors sidebar item and denies staff access on Doctors", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions([]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await expect(page.getByRole("link", { name: /^Doctors$/i })).toHaveCount(0);

  await navigateDirectly(page, "/doctors");
  await expect(page).toHaveURL(/\/doctors/);

  await expect(
    page.getByRole("heading", { name: "Access Restricted" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("alert").filter({ hasText: /doctor\.view/i }),
  ).toBeVisible();
  await expect(page.getByText(world.doctorName)).toHaveCount(0);
});

test("S9.2.1:T7 [OK] - doctor.create enabled allows staff to add a doctor and persists across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const newDoctorName = `Dr Created ${world.tag}`;
  const newDoctorEmail = `dr-created-${world.tag}@example.invalid`;
  await world.setStaffPermissions(["doctor.view", "doctor.create"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Doctors$/i }).click();
  await expect(page).toHaveURL(/\/doctors/);
  await expect(
    page.getByRole("table").getByText(world.doctorName),
  ).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: /^Add doctor$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Doctor's full name/i).fill(newDoctorName);
  await dialog.getByLabel(/Specialty/i).fill("Cardiology");
  await dialog.getByLabel(/Email address/i).fill(newDoctorEmail);
  await dialog.getByLabel(/Phone number/i).fill("09171110001");
  await dialog.getByRole("button", { name: /^Save$/i }).click();

  await expect(page.getByText(/Doctor added successfully/i)).toBeVisible({
    timeout: 25_000,
  });

  await page.reload();
  await expect(page.getByRole("table").getByText(newDoctorName)).toBeVisible({
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("doctors")
    .select("name, specialty, email")
    .eq("clinic_id", world.clinicId)
    .eq("email", newDoctorEmail)
    .single();
  expect(persisted).toEqual({
    name: newDoctorName,
    specialty: "Cardiology",
    email: newDoctorEmail,
  });
});

test("S9.2.1:T16 [NG] - service.create disabled blocks staff from adding a service and leaves DB unchanged", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const blockedServiceName = `Blocked Service ${world.tag}`;
  await world.setStaffPermissions(["service.view"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Services$/i }).click();
  await expect(page).toHaveURL(/\/services/);
  await expect(
    page.getByRole("table").getByText(world.serviceName),
  ).toBeVisible({ timeout: 15_000 });

  await expect(
    page.getByRole("button", { name: /^Add service$/i }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("columnheader", { name: /^Actions$/i }),
  ).toHaveCount(0);
  await expect(page.getByText(blockedServiceName)).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: rows } = await db
    .from("services")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("name", blockedServiceName);
  expect(rows ?? []).toHaveLength(0);
});

test("S9.2.1:T17 [OK] - service.update enabled allows staff to edit a service and persists across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions(["service.view", "service.update"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Services$/i }).click();
  await expect(page).toHaveURL(/\/services/);
  await expect(
    page.getByRole("table").getByText(world.serviceName),
  ).toBeVisible({ timeout: 15_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`Edit ${escapeRegExp(world.serviceName)}`, "i"),
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Default rate/i).fill("925");
  await dialog.getByRole("button", { name: /^Save changes$/i }).click();

  await expect(page.getByText(/Service updated successfully/i)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  const serviceRow = page.locator("tr", { hasText: world.serviceName });
  await expect(serviceRow).toContainText("925", { timeout: 15_000 });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("services")
    .select("rate")
    .eq("id", world.serviceId)
    .single();
  expect(Number(persisted?.rate)).toBe(925);
});
