import { expect, test } from "../fixtures/medora.fixture";
import { signInAs } from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test("S2.1.1:T13 [OK] — clinic owner creates a branch and verifies persistence across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const newBranchName = `E2E North Branch ${world.tag}`;
  const newBranchCode = `E2E-N-${world.tag}`;

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Branches$/i }).click();
  await expect(page).toHaveURL(/\/branches/);
  await expect(page.getByRole("table").getByText(world.branchName)).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("button", { name: /^Add branch$/i }).click();
  const dialog = page.getByRole("dialog", { name: /Add branch/i });
  await dialog.getByLabel(/Branch name/i).fill(newBranchName);
  await dialog.getByLabel(/Branch code/i).fill(newBranchCode);
  await dialog.getByLabel(/^Address/i).fill("456 Mango Ave");
  await dialog.getByLabel(/Phone number/i).fill("09170001122");
  await dialog.getByLabel(/Email address/i).fill("north@example.invalid");
  await dialog.getByRole("button", { name: /^Create branch$/i }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Branch created successfully." }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("table").getByText(newBranchName)).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByRole("table").getByText(newBranchName)).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("table").getByText(`Code: ${newBranchCode}`),
  ).toBeVisible();

  const db = getE2eAdminClient();
  const { data: persisted } = await db
    .from("branches")
    .select("name, code, address, phone, email, status")
    .eq("clinic_id", world.clinicId)
    .eq("code", newBranchCode)
    .single();
  expect(persisted).toEqual({
    name: newBranchName,
    code: newBranchCode,
    address: "456 Mango Ave",
    phone: "09170001122",
    email: "north@example.invalid",
    status: "Active",
  });
});

test("S2.1.2:T12 [NG] — NG-Tenant clinic owner opening foreign branch edit URL is denied without exposing foreign data", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.evaluate((foreignUrl) => {
    window.location.assign(foreignUrl);
  }, `/branches/${world.foreignBranchId}/edit`);

  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: /Branch not found/i }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(
    main.getByText("Branch not found or you are not authorized to access it."),
  ).toBeVisible();
  await expect(main.getByText(world.foreignBranchName)).toHaveCount(0);
  await expect(main.getByText(world.foreignBranchAddress)).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: foreignRow } = await db
    .from("branches")
    .select("name, address")
    .eq("id", world.foreignBranchId)
    .single();
  expect(foreignRow).toEqual({
    name: world.foreignBranchName,
    address: world.foreignBranchAddress,
  });
});

test("S2.1.3:T11 [OK] — clinic owner edits branch details, hours, and status and verifies persistence across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const updatedName = `Updated Main Branch ${world.tag}`;
  const updatedAddress = "99 Updated St";

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Branches$/i }).click();
  await expect(page).toHaveURL(/\/branches/);
  await page
    .getByRole("button", { name: `Edit ${world.branchName}` })
    .click();
  await expect(page).toHaveURL(new RegExp(`/branches/${world.branchId}/edit`));
  await page.waitForLoadState("networkidle");

  const codeInput = page.getByLabel(/Branch code/i);
  await expect(codeInput).toHaveValue(`B-${world.tag}`);
  await expect(codeInput).toHaveAttribute("readonly", "");

  const nameInput = page.getByPlaceholder("e.g. Cebu Branch");
  const addressInput = page.getByPlaceholder("Street, city, province");
  const mondayCheckbox = page.getByRole("checkbox", { name: "Open" }).first();
  const statusSelect = page.getByRole("combobox", { name: /Branch status/i });

  await expect(async () => {
    if ((await nameInput.inputValue()) !== updatedName) {
      await nameInput.fill(updatedName);
    }
    if ((await addressInput.inputValue()) !== updatedAddress) {
      await addressInput.fill(updatedAddress);
    }
    if (await mondayCheckbox.isChecked()) {
      await mondayCheckbox.uncheck();
    }
    if (!(await statusSelect.innerText()).includes("Inactive")) {
      await statusSelect.click();
      await page.getByRole("option", { name: "Inactive" }).click();
    }
    expect(await nameInput.inputValue()).toBe(updatedName);
    expect(await addressInput.inputValue()).toBe(updatedAddress);
    expect(await mondayCheckbox.isChecked()).toBe(false);
    expect(await statusSelect.innerText()).toContain("Inactive");
  }).toPass({ intervals: [500], timeout: 20_000 });

  await page.getByRole("button", { name: /Save changes/i }).click();
  await expect(page.getByText("Branch details saved successfully.")).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByPlaceholder("e.g. Cebu Branch")).toHaveValue(
    updatedName,
    { timeout: 15_000 },
  );
  await expect(page.getByPlaceholder("Street, city, province")).toHaveValue(
    updatedAddress,
  );
  await expect(
    page.getByRole("combobox", { name: /Branch status/i }),
  ).toContainText("Inactive");
  await expect(page.getByText("Closed")).toHaveCount(2);
  await expect(page.getByLabel(/Branch code/i)).toHaveValue(`B-${world.tag}`);
  await expect(page.getByLabel(/Branch code/i)).toHaveAttribute(
    "readonly",
    "",
  );

  const db = getE2eAdminClient();
  const { data: rawPersisted } = await db
    .from("branches")
    .select("name, code, address, status, opening_hours")
    .eq("id", world.branchId)
    .single();
  const persisted = rawPersisted as unknown as {
    name: string;
    code: string;
    address: string;
    status: string;
    opening_hours: Record<string, { open: boolean }> | null;
  } | null;
  expect(persisted).toMatchObject({
    name: updatedName,
    code: `B-${world.tag}`,
    address: updatedAddress,
    status: "Inactive",
  });
  expect(persisted?.opening_hours?.Monday?.open).toBe(false);
});

test("S2.1.5:T10 [OK] — clinic owner deletes a branch and verifies removal across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Branches$/i }).click();
  await expect(page).toHaveURL(/\/branches/);
  await expect(
    page.getByRole("table").getByText(world.deletableBranchName),
  ).toBeVisible({ timeout: 15_000 });

  await page
    .getByRole("button", { name: `Delete ${world.deletableBranchName}` })
    .click();
  const dialog = page.getByRole("dialog", { name: /Delete branch/i });
  await expect(dialog.getByText(world.deletableBranchName)).toBeVisible();
  await expect(dialog.getByText(`Branch code: DEL-${world.tag}`)).toBeVisible();

  await dialog.getByRole("button", { name: /^Delete branch$/i }).click();

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: `${world.deletableBranchName} was deleted successfully.` }),
  ).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(page.getByRole("table").getByText(world.branchName)).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("table").getByText(world.deletableBranchName),
  ).toHaveCount(0);

  const db = getE2eAdminClient();
  const { data: remaining } = await db
    .from("branches")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("name", world.deletableBranchName);
  expect(remaining).toHaveLength(0);
});
