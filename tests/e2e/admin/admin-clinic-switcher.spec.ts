import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures/medora.fixture";
import { signInAs } from "../fixtures/rbac-helpers";

const CONTEXT_COOKIE = "medora_admin_clinic_ctx";
const LEGACY_COOKIE = "medora_clinic_access";

async function signInAsPlatformAdmin(page: Page, email: string, password: string) {
  await page.getByLabel(/Email address/i).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin(?:$|[/?#])/, { timeout: 25_000 });
}

/** A token with a valid-looking payload but a signature not made with the server key. */
function forgedContextToken(clinicId: string, staffId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      c: clinicId,
      s: staffId,
      e: Math.floor(Date.now() / 1000) + 30 * 60,
    }),
  ).toString("base64url");
  const signature = Buffer.from("forged-signature-not-from-server").toString(
    "base64url",
  );
  return `${payload}.${signature}`;
}

test("[OK] - platform admin selects a clinic in the admin sidebar and the signed context persists across reload", async ({
  page,
  context,
  platformAdminWorld: world,
}) => {
  test.setTimeout(90_000);

  await page.goto("/login");
  await signInAsPlatformAdmin(page, world.adminEmail, world.adminPassword);

  const sidebar = page.getByRole("complementary").first();
  await sidebar.getByRole("button", { name: /Select clinic/i }).click();
  await sidebar.getByRole("button", { name: world.clinicName, exact: true }).click();

  // The dashboard still admits clinic users only, so the admin lands back on /admin.
  await expect(page).toHaveURL(/\/admin(?:$|[/?#])/, { timeout: 25_000 });
  await expect(
    sidebar.getByRole("button", { name: world.clinicName, exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  // The URL and the open menu already match before the switch action answers,
  // so wait for its Set-Cookie instead of reading the jar once.
  await expect
    .poll(
      async () =>
        (await context.cookies()).some((cookie) => cookie.name === CONTEXT_COOKIE),
      { message: "signed clinic-context cookie is set", timeout: 25_000 },
    )
    .toBe(true);

  const cookies = await context.cookies();
  const contextCookie = cookies.find((cookie) => cookie.name === CONTEXT_COOKIE);
  expect(contextCookie, "signed clinic-context cookie is set").toBeDefined();
  expect(contextCookie!.httpOnly).toBe(true);
  expect(contextCookie!.sameSite).toBe("Lax");
  expect(contextCookie!.value).not.toBe(world.clinicId);
  expect(contextCookie!.value.split(".")).toHaveLength(2);
  expect(cookies.some((cookie) => cookie.name === LEGACY_COOKIE)).toBe(false);

  await page.reload();
  await expect(
    sidebar.getByRole("button", { name: world.clinicName, exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(sidebar.getByRole("link", { name: "Branches" })).toBeVisible();
});

test("[NG] - platform admin with a forged or legacy unsigned clinic-context cookie gets no clinic selected", async ({
  page,
  context,
  platformAdminWorld: world,
}) => {
  test.setTimeout(90_000);

  await page.goto("/login");
  await signInAsPlatformAdmin(page, world.adminEmail, world.adminPassword);

  const origin = new URL(page.url()).origin;
  await context.addCookies([
    {
      name: CONTEXT_COOKIE,
      value: forgedContextToken(world.clinicId, world.adminId),
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
    { name: LEGACY_COOKIE, value: world.clinicId, url: origin },
  ]);

  await page.reload();

  const sidebar = page.getByRole("complementary").first();
  await expect(
    sidebar.getByRole("button", { name: /Select clinic/i }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    sidebar.getByRole("button", { name: world.clinicName, exact: true }),
  ).toHaveCount(0);
  await expect(sidebar.getByRole("link", { name: "Branches" })).toHaveCount(0);
});

test("[NG] - NG-Tenant clinic user with injected admin clinic-context cookies sees no admin switcher or other clinics", async ({
  page,
  context,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  const origin = new URL(page.url()).origin;
  await context.addCookies([
    { name: LEGACY_COOKIE, value: world.foreignClinicId, url: origin },
    {
      name: CONTEXT_COOKIE,
      value: forgedContextToken(world.foreignClinicId, world.ownerId),
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

  await page.reload();
  await expect(page).toHaveURL(/\/dashboard/);

  await expect(page.getByRole("button", { name: /Select clinic/i })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /Subscription Plans/i }),
  ).toHaveCount(0);
  await expect(page.getByText(`E2E Foreign Clinic ${world.tag}`)).toHaveCount(0);
  await expect(page.getByText(world.clinicName).first()).toBeVisible();
});
