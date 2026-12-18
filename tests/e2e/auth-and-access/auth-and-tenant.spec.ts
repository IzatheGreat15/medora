import { expect, test } from "../fixtures/medora.fixture";
import { signInAs } from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test("[NG] - unauthenticated user visiting /bookings is redirected to /login", async ({
  page,
}) => {
  await page.goto("/bookings");

  await expect(page).toHaveURL(/\/login/);
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
});

test("[NG] - invalid credentials display login error and keep user on /login", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await page.getByLabel(/Email address/i).fill(world.staffEmail);
  await page.getByLabel("Password", { exact: true }).fill("WrongPass!999");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/login\?error=invalid_credentials/);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /Invalid email or password/i }),
  ).toBeVisible();
});

test("[OK] - clinic user signs in, signs out from sidebar, and cannot revisit protected dashboard", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("button", { name: /^Log out$/i }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });

  await page.evaluate((targetPath) => {
    window.location.assign(targetPath);
  }, "/dashboard");
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
});

test("[NG] - NG-Tenant cross-clinic staff opening another clinic's branch edit URL cannot view or modify foreign branch", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  await world.setStaffPermissions(["branch.view", "branch.update"]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await page.evaluate((foreignUrl) => {
    window.location.assign(foreignUrl);
  }, `/branches/${world.foreignBranchId}/edit`);

  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: /Branch not found/i }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(
    main.getByText(/not found or you are not authorized/i),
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
