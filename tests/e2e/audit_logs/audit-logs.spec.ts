import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures/medora.fixture";
import {
  escapeRegExp,
  navigateDirectly,
  openSettingsSubmenu,
  signInAs,
} from "../fixtures/rbac-helpers";

test.setTimeout(90_000);

/** Service-role client whose writes the audit trigger attributes to `actorId`. */
function adminAs(actorId?: string) {
  return createClient(
    process.env.E2E_SUPABASE_URL!,
    process.env.E2E_SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: actorId ? { headers: { "x-medora-actor-id": actorId } } : undefined,
    },
  );
}

async function seedOwnerBranchChange(
  world: { ownerId: string; branchId: string; clinicId: string },
  newAddress: string,
) {
  const admin = adminAs();
  const { data: owner, error: ownerError } = await admin
    .from("staff")
    .select("first_name, last_name")
    .eq("id", world.ownerId)
    .eq("clinic_id", world.clinicId)
    .single();
  if (ownerError) throw ownerError;
  const { data: branch, error: branchError } = await admin
    .from("branches")
    .select("address")
    .eq("id", world.branchId)
    .eq("clinic_id", world.clinicId)
    .single();
  if (branchError) throw branchError;

  const { error } = await adminAs(world.ownerId)
    .from("branches")
    .update({ address: newAddress })
    .eq("id", world.branchId)
    .eq("clinic_id", world.clinicId);
  if (error) throw error;

  return {
    ownerName: `${owner.first_name} ${owner.last_name}`,
    oldAddress: String(branch.address),
  };
}

async function openAuditLogs(page: Page) {
  await openSettingsSubmenu(page, /^Audit Logs$/i);
  await expect(page).toHaveURL(/\/settings\/audit-logs/);
  const firstRow = page.getByRole("row").nth(1);
  await expect(firstRow).toBeVisible({ timeout: 15_000 });
  return firstRow;
}

test("S3.4.1:T22 [OK] - staff granted audit_log.view sees the owner's branch change with name, clinic and Owner badge", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions(["audit_log.view"]);
  const newAddress = `E2E Audit Rd ${world.tag}`;
  const { ownerName, oldAddress } = await seedOwnerBranchChange(world, newAddress);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);
  const firstRow = await openAuditLogs(page);

  await expect(firstRow).toContainText("Branch");
  await expect(firstRow).toContainText("Updated");
  await expect(firstRow).toContainText(ownerName);
  await expect(firstRow).toContainText(world.clinicName);
  await expect(firstRow).toContainText("Owner");
  await expect(firstRow).toContainText(world.branchId);

  await firstRow.getByRole("button", { name: /show changes/i }).click();
  await expect(
    page.getByText(`address: ${oldAddress} → ${newAddress}`),
  ).toBeVisible();

  const { data: rows, error } = await adminAs()
    .from("audit_logs")
    .select("actor_staff_id, changes")
    .eq("clinic_id", world.clinicId)
    .eq("table_name", "branches")
    .eq("record_id", world.branchId)
    .eq("action", "update")
    .order("created_at", { ascending: false })
    .limit(1);
  expect(error).toBeNull();
  expect(rows?.[0]).toMatchObject({
    actor_staff_id: world.ownerId,
    changes: { old: { address: oldAddress }, new: { address: newAddress } },
  });
});

test("S3.4.1:T23 [NG] - staff without audit_log.view has no Audit Logs link and sees Access Restricted", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions([]);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);

  await expect(page.getByRole("link", { name: /^Audit Logs$/i })).toHaveCount(0);

  await navigateDirectly(page, "/settings/audit-logs");
  await expect(
    page.getByRole("heading", { name: "Access Restricted" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("alert").filter({ hasText: /audit_log\.view/ }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("S3.4.3:T14 [OK] - staff granted view and export downloads a CSV whose first row matches the newest entry", async ({
  page,
  rbacClinicWorld: world,
}) => {
  await world.setStaffPermissions(["audit_log.view", "audit_log.export"]);
  const { ownerName } = await seedOwnerBranchChange(world, `E2E Export Rd ${world.tag}`);

  await page.goto("/login");
  await signInAs(page, world.staffEmail, world.staffPassword);
  const firstRow = await openAuditLogs(page);
  await expect(firstRow).toContainText(world.branchId);
  const shownTime = (await firstRow.getByRole("cell").first().innerText()).trim();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);

  expect(download.suggestedFilename()).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/);
  const filePath = await download.path();
  const csv = (await readFile(filePath, "utf8")).replace(/^\uFEFF/, "");
  const firstDataRow = csv.split("\r\n")[1];
  expect(firstDataRow).toMatch(new RegExp(`^"?${escapeRegExp(shownTime)}"?,`));
  expect(firstDataRow).toContain(ownerName);
  expect(firstDataRow).toContain(",Updated,Branch,");
  expect(firstDataRow).toContain(world.branchId);

  await expect
    .poll(async () => {
      const { data } = await adminAs()
        .from("audit_logs")
        .select("id")
        .eq("clinic_id", world.clinicId)
        .eq("action", "export")
        .eq("actor_staff_id", world.staffId);
      return data?.length ?? 0;
    })
    .toBe(1);
});
