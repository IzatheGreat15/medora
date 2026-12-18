import { expect, test } from "../fixtures/medora.fixture";
import {
  escapeRegExp,
  navigateDirectly,
  openSettingsSubmenu,
  signInAs,
} from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test.setTimeout(90_000);

test("S9.2.3:T17 [OK] - staff.update without role.view updates staff details while preserving existing staff_roles", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const updatedTargetName = `Carlos Updated ${world.tag}`;
  await world.assignExistingRoleToTargetStaff(world.existingRoleId);
  await world.setStaffPermissions(["staff.view", "staff.update"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await openSettingsSubmenu(page, /^Staff$/i);
  await expect(page).toHaveURL(/\/settings\/staff/);
  await expect(
    page.getByRole("table").getByText(world.targetStaffName),
  ).toBeVisible({ timeout: 15_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`Edit ${escapeRegExp(world.targetStaffName)}`, "i"),
    })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText(
      /don't have permission to view or change role assignments/i,
    ),
  ).toBeVisible();
  await dialog.getByLabel(/Full name/i).fill(updatedTargetName);
  await dialog.getByRole("button", { name: /^Save changes$/i }).click();

  await expect(
    page.getByRole("table").getByText(updatedTargetName),
  ).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(
    page.getByRole("table").getByText(updatedTargetName),
  ).toBeVisible({ timeout: 15_000 });

  const db = getE2eAdminClient();
  const { data: staffRow } = await db
    .from("staff")
    .select("first_name, last_name")
    .eq("id", world.targetStaffId)
    .single();
  expect(`${staffRow?.first_name} ${staffRow?.last_name}`).toBe(
    updatedTargetName,
  );

  const { data: preservedRoles } = await db
    .from("staff_roles")
    .select("role_id")
    .eq("staff_id", world.targetStaffId);
  expect(preservedRoles).toEqual([{ role_id: world.existingRoleId }]);
});

test("S9.2.3:T23 [OK] - email_template.update enabled saves template subject and persists across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const updatedSubject = `E2E Updated Subject ${world.tag}`;
  await world.setStaffPermissions([
    "email_template.view",
    "email_template.update",
  ]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await openSettingsSubmenu(page, /^Email Templates$/i);
  await expect(page).toHaveURL(/\/settings\/email-templates/);
  await expect(
    page.getByRole("table").getByText(world.emailTemplateName),
  ).toBeVisible({ timeout: 15_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`Edit ${escapeRegExp(world.emailTemplateName)}`, "i"),
    })
    .click();

  await expect(page).toHaveURL(
    /\/settings\/email-templates\/booking_approved/,
  );
  const subjectInput = page.getByLabel(/Email Subject/i);
  await expect(subjectInput).toBeVisible({ timeout: 15_000 });
  await subjectInput.fill(updatedSubject);
  await page.getByRole("button", { name: /^Save Changes$/i }).click();

  await expect(
    page.getByText(/Email template saved successfully/i),
  ).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(page.getByLabel(/Email Subject/i)).toHaveValue(updatedSubject, {
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("email_templates")
    .select("subject")
    .eq("clinic_id", world.clinicId)
    .eq("code", world.emailTemplateCode)
    .single();
  expect(persisted?.subject).toBe(updatedSubject);
});

test("S9.2.3:T26 [NG] - clinic_settings.view disabled hides Settings sidebar item, shows Access Restricted, and hides settings form and save button", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions([]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await expect(page.getByRole("link", { name: /^Settings$/i })).toHaveCount(0);

  await navigateDirectly(page, "/settings");
  await expect(page).toHaveURL(/\/settings$/);

  await expect(
    page.getByRole("heading", { name: "Access Restricted" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("alert").filter({ hasText: /clinic_settings\.view/i }),
  ).toBeVisible();
  await expect(page.getByLabel(/Clinic name/i)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Save changes$/i }),
  ).toHaveCount(0);
});

test("S9.2.3:T27 [OK] - clinic_settings.update enabled saves clinic name and notification switch across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const updatedClinicName = `E2E Updated Clinic ${world.tag}`;
  await world.setStaffPermissions([
    "clinic_settings.view",
    "clinic_settings.update",
  ]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Settings$/i }).click();
  await expect(page).toHaveURL(/\/settings$/);

  const clinicNameInput = page.getByLabel(/Clinic name/i);
  await expect(clinicNameInput).toHaveValue(world.clinicName, {
    timeout: 15_000,
  });
  await clinicNameInput.fill(updatedClinicName);

  const reminderSwitch = page.getByRole("switch", {
    name: /Appointment reminder: email notifications/i,
  });
  const wasChecked = (await reminderSwitch.getAttribute("aria-checked")) === "true";
  await reminderSwitch.click();

  await page.getByRole("button", { name: /^Save changes$/i }).click();
  await expect(
    page.getByText(/Your clinic settings have been saved/i),
  ).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(page.getByLabel(/Clinic name/i)).toHaveValue(updatedClinicName, {
    timeout: 15_000,
  });
  await expect(
    page.getByRole("switch", {
      name: /Appointment reminder: email notifications/i,
    }),
  ).toHaveAttribute("aria-checked", String(!wasChecked));

  const db = getE2eAdminClient();
  const { data: clinicRow } = await db
    .from("clinics")
    .select("name")
    .eq("id", world.clinicId)
    .single();
  expect(clinicRow?.name).toBe(updatedClinicName);

  const { data: settingsRow } = await db
    .from("clinic_settings")
    .select("notification_preferences")
    .eq("clinic_id", world.clinicId)
    .single();
  expect(settingsRow?.notification_preferences?.appointment_reminder).toBe(
    !wasChecked,
  );
});

test("S9.2.3:T28 [NG] - clinic_settings.update disabled blocks saving Clinic Settings and leaves DB unchanged", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions(["clinic_settings.view"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Settings$/i }).click();
  await expect(page).toHaveURL(/\/settings$/);

  const clinicNameInput = page.getByLabel(/Clinic name/i);
  await expect(clinicNameInput).toHaveValue(world.clinicName, {
    timeout: 15_000,
  });
  await expect(clinicNameInput).toBeDisabled();
  await expect(
    page.getByRole("switch", {
      name: /Appointment reminder: email notifications/i,
    }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: /^Save changes$/i }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/read-only access to clinic settings/i),
  ).toBeVisible();

  const db = getE2eAdminClient();
  const { data: clinicRow } = await db
    .from("clinics")
    .select("name")
    .eq("id", world.clinicId)
    .single();
  expect(clinicRow?.name).toBe(world.clinicName);
});
