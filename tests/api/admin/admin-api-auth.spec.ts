import type { Page } from "@playwright/test";
import { expect, test } from "../../e2e/fixtures/medora.fixture";
import { signInAs } from "../../e2e/fixtures/rbac-helpers";
import { getE2eAdminClient } from "../../e2e/fixtures/supabase";

const MISSING_UUID = "99999999-9999-4999-8999-999999999999";

async function signInAsPlatformAdmin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/Email address/i).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin(?:$|[/?#])/, { timeout: 25_000 });
}

test.describe("Admin API auth (no session)", () => {
  test("[NG] NG-Auth: unauthenticated GET /api/admin/clinics returns 401 JSON, not 500", async ({
    request,
  }) => {
    const response = await request.get("/api/admin/clinics", { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: "Authentication required." });
  });

  test("[NG] NG-Auth: unauthenticated GET /api/admin/subscription-plans returns 401 JSON, not a 307 redirect", async ({
    request,
  }) => {
    const response = await request.get("/api/admin/subscription-plans", {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(401);
    expect(response.headers()["location"]).toBeUndefined();
  });

  test("[NG] NG-Auth: unauthenticated DELETE /api/admin/subscription-plans returns 401 before touching data", async ({
    request,
  }) => {
    const response = await request.delete(
      `/api/admin/subscription-plans?id=${MISSING_UUID}`,
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(401);
  });
});

test.describe("Admin API auth (signed in)", () => {
  test("[NG] NG-Auth: clinic owner DELETE /api/admin/clinics returns 403 and the clinic stays active", async ({
    page,
    rbacClinicWorld: world,
  }) => {
    await page.goto("/login");
    await signInAs(page, world.ownerEmail, world.ownerPassword);

    const response = await page.request.delete(
      `/api/admin/clinics?id=${world.foreignClinicId}`,
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(403);

    const { data } = await getE2eAdminClient()
      .from("clinics")
      .select("status")
      .eq("id", world.foreignClinicId)
      .single();
    expect(data?.status).toBe("active");
  });

  test("[NG] platform admin DELETE /api/admin/clinics with a malformed ID returns 400", async ({
    page,
    platformAdminWorld: world,
  }) => {
    await signInAsPlatformAdmin(page, world.adminEmail, world.adminPassword);

    const response = await page.request.delete("/api/admin/clinics?id=not-a-uuid");
    expect(response.status()).toBe(400);
  });

  test("[NG] platform admin DELETE /api/admin/subscription-plans with a nonexistent UUID returns 404", async ({
    page,
    platformAdminWorld: world,
  }) => {
    await signInAsPlatformAdmin(page, world.adminEmail, world.adminPassword);

    const response = await page.request.delete(
      `/api/admin/subscription-plans?id=${MISSING_UUID}`,
    );
    expect(response.status()).toBe(404);
  });

  test("[OK] platform admin GET /api/admin/clinics returns 200 with the seeded clinic", async ({
    page,
    platformAdminWorld: world,
  }) => {
    await signInAsPlatformAdmin(page, world.adminEmail, world.adminPassword);

    const response = await page.request.get("/api/admin/clinics");
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { clinics: { id: string; name: string }[] };
    expect(body.clinics).toContainEqual(
      expect.objectContaining({ id: world.clinicId, name: world.clinicName }),
    );
  });
});
