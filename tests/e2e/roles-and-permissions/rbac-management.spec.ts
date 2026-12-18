import { expect, test } from "../fixtures/medora.fixture";
import {
  escapeRegExp,
  navigateDirectly,
  openSettingsSubmenu,
  signInAs,
} from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test.setTimeout(90_000);

test("S9.1.1:T14 [OK] - clinic owner creates a custom role and persists role_permissions across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const newRoleName = `E2E Manager ${world.tag}`;
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await openSettingsSubmenu(page, /^Roles$/i);
  await expect(page).toHaveURL(/\/settings\/roles/);

  await page.getByRole("button", { name: /^Create Role$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Role Name/i).fill(newRoleName);
  await dialog.getByRole("checkbox", { name: /Select All Branches/i }).check();
  await dialog.getByRole("button", { name: /^Save Role$/i }).click();

  await expect(page.getByRole("table").getByText(newRoleName)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByRole("table").getByText(newRoleName)).toBeVisible({
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: roleRow } = await db
    .from("roles")
    .select("id, name")
    .eq("clinic_id", world.clinicId)
    .eq("name", newRoleName)
    .single();
  expect(roleRow?.name).toBe(newRoleName);

  const { data: permRows } = await db
    .from("role_permissions")
    .select("permission_key")
    .eq("role_id", roleRow!.id);
  expect((permRows ?? []).map((r) => r.permission_key).sort()).toEqual([
    "branch.create",
    "branch.delete",
    "branch.update",
    "branch.view",
  ]);
});

test("S9.1.1:T16 [OK] - clinic owner edits a role name and toggles permissions across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const updatedRoleName = `E2E Edited Role ${world.tag}`;
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await openSettingsSubmenu(page, /^Roles$/i);
  await expect(page).toHaveURL(/\/settings\/roles/);
  await expect(
    page.getByRole("table").getByText(world.existingRoleName),
  ).toBeVisible({ timeout: 15_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`Edit ${escapeRegExp(world.existingRoleName)}`, "i"),
    })
    .click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Role Name/i).fill(updatedRoleName);
  await dialog.getByRole("checkbox", { name: /branch\.create/i }).check();
  await dialog.getByRole("button", { name: /^Save Role$/i }).click();

  await expect(page.getByRole("table").getByText(updatedRoleName)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByRole("table").getByText(updatedRoleName)).toBeVisible({
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: roleRow } = await db
    .from("roles")
    .select("name")
    .eq("id", world.existingRoleId)
    .single();
  expect(roleRow?.name).toBe(updatedRoleName);

  const { data: permRows } = await db
    .from("role_permissions")
    .select("permission_key")
    .eq("role_id", world.existingRoleId);
  expect((permRows ?? []).map((r) => r.permission_key).sort()).toEqual([
    "branch.create",
    "branch.view",
  ]);
});

test("S9.1.1:T17 [OK] - clinic owner deletes a custom role and persists removal across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await openSettingsSubmenu(page, /^Roles$/i);
  await expect(page).toHaveURL(/\/settings\/roles/);
  await expect(
    page.getByRole("table").getByText(world.existingRoleName),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("table").getByText(world.deletableRoleName),
  ).toBeVisible({ timeout: 15_000 });

  await page
    .getByRole("button", {
      name: new RegExp(`Delete ${escapeRegExp(world.deletableRoleName)}`, "i"),
    })
    .click();
  await page.getByRole("button", { name: /^Delete Role$/i }).click();

  await expect(page.getByText(/Deleted role/i)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByText(world.deletableRoleName)).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: remaining } = await db
    .from("roles")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("name", world.deletableRoleName);
  expect(remaining ?? []).toHaveLength(0);
});

test("S9.1.2:T9 [OK] - clinic owner assigns multiple roles to a staff member and persists staff_roles", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await openSettingsSubmenu(page, /^Staff$/i);
  await expect(page).toHaveURL(/\/settings\/staff/);
  await expect(page.getByRole("table").getByText(world.staffName)).toBeVisible(
    { timeout: 20_000 },
  );

  await page
    .getByRole("button", {
      name: new RegExp(`Edit ${escapeRegExp(world.staffName)}`, "i"),
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("checkbox", { name: new RegExp(escapeRegExp(world.existingRoleName), "i") })
    .check();
  await dialog
    .getByRole("checkbox", { name: new RegExp(escapeRegExp(world.secondRoleName), "i") })
    .check();
  await dialog.getByRole("button", { name: /^Save changes$/i }).click();

  await page.reload();
  const staffRow = page.locator("tr", { hasText: world.staffName });
  await expect(staffRow).toContainText(world.existingRoleName, {
    timeout: 15_000,
  });
  await expect(staffRow).toContainText(world.secondRoleName);

  const db = getE2eAdminClient();
  const { data: staffRoles } = await db
    .from("staff_roles")
    .select("role_id")
    .eq("staff_id", world.staffId);
  expect(staffRoles ?? []).toHaveLength(2);
});

test("S9.1.3:T5 [NG] - branch.view disabled hides Branches sidebar item and denies staff access on Branches", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions([]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await expect(page.getByRole("link", { name: /^Branches$/i })).toHaveCount(0);

  await navigateDirectly(page, "/branches");
  await expect(page).toHaveURL(/\/branches/);

  await expect(
    page.getByRole("heading", { name: "Access Restricted" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("alert").filter({ hasText: /branch\.view/i }),
  ).toBeVisible();
  await expect(page.getByText(world.branchName)).toHaveCount(0);
  await expect(page.getByText("No branches yet")).toHaveCount(0);
});

test("S9.1.3:T7 [OK] - multi-role union across disjoint roles enables staff to create a branch and persists across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const newBranchName = `E2E Created Branch ${world.tag}`;
  const newBranchCode = `NEW-${world.tag}`;
  await world.assignDisjointRoles([["branch.view"], ["branch.create"]]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Branches$/i }).click();
  await expect(page).toHaveURL(/\/branches/);
  await expect(
    page.getByRole("table").getByText(world.branchName),
  ).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: /^Add branch$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Branch name/i).fill(newBranchName);
  await dialog.getByLabel(/Branch code/i).fill(newBranchCode);
  await dialog.getByLabel(/^Address/i).fill("22 Created St");
  await dialog.getByLabel(/Phone number/i).fill("09179990001");
  await dialog.getByRole("button", { name: /^Create branch$/i }).click();

  await expect(page.getByText(/Branch created successfully/i)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByRole("table").getByText(newBranchName)).toBeVisible({
    timeout: 15_000,
  });

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("branches")
    .select("name, code, address")
    .eq("clinic_id", world.clinicId)
    .eq("code", newBranchCode)
    .single();
  expect(persisted).toEqual({
    name: newBranchName,
    code: newBranchCode,
    address: "22 Created St",
  });
});

test("S9.1.3:T8 [NG] - branch.create disabled blocks staff from creating a branch and leaves DB unchanged", async ({
  page,
  rbacClinicWorld: world,
}) => {
  const blockedBranchName = `E2E Blocked Branch ${world.tag}`;
  const blockedBranchCode = `BLK-${world.tag}`;
  await world.setStaffPermissions(["branch.view"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.getByRole("link", { name: /^Branches$/i }).click();
  await expect(page).toHaveURL(/\/branches/);
  await expect(
    page.getByRole("table").getByText(world.branchName),
  ).toBeVisible({ timeout: 15_000 });

  await expect(
    page.getByRole("button", { name: /^Add branch$/i }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("columnheader", { name: /^Actions$/i }),
  ).toHaveCount(0);
  await expect(page.getByText(blockedBranchName)).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: rows } = await db
    .from("branches")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("code", blockedBranchCode);
  expect(rows ?? []).toHaveLength(0);
});
