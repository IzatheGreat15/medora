import { randomUUID } from "node:crypto";
import { expect, test } from "../fixtures/medora.fixture";
import { signInAs } from "../fixtures/rbac-helpers";
import { getE2eAdminClient } from "../fixtures/supabase";

test("S2.2.1:T12 [OK] — clinic owner creates a doctor with branch assignment and verifies persistence across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const newDoctorName = `Dr. E2E Created ${world.tag}`;
  const newDoctorEmail = `e2e-doc-${world.tag}@example.invalid`;

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Doctors$/i }).click();
  await expect(page).toHaveURL(/\/doctors/);
  await expect(page.getByRole("table").getByText(world.doctorName)).toBeVisible({
    timeout: 45_000,
  });

  await page.getByRole("button", { name: "Add doctor" }).click();
  const dialog = page.getByRole("dialog", { name: /Add doctor/i });
  await dialog.getByLabel(/Doctor's full name/i).fill(newDoctorName);
  await dialog.getByLabel(/Specialty/i).fill("Cardiology");
  await dialog.getByLabel(/Email address/i).fill(newDoctorEmail);
  await dialog.getByLabel(/Phone number/i).fill("+63 917 555 0101");
  await dialog.getByLabel(world.branchName).check();
  await dialog.getByRole("button", { name: /^Save$/i }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Doctor added successfully." }),
  ).toBeVisible({ timeout: 15_000 });
  const preReloadRow = page.getByRole("row").filter({ hasText: newDoctorName });
  await expect(preReloadRow).toBeVisible({ timeout: 15_000 });
  await expect(preReloadRow.getByText(world.branchName)).toBeVisible();

  await page.reload();
  const createdRow = page.getByRole("row").filter({ hasText: newDoctorName });
  await expect(createdRow).toBeVisible({ timeout: 15_000 });
  await expect(createdRow.getByText(world.branchName)).toBeVisible();

  const db = getE2eAdminClient();
  const { data: rawPersistedDoctor } = await db
    .from("doctors")
    .select("id, clinic_id, name, specialty, email, phone, status")
    .eq("clinic_id", world.clinicId)
    .eq("email", newDoctorEmail)
    .single();
  const persistedDoctor = rawPersistedDoctor as unknown as {
    id: string;
    clinic_id: string;
    name: string;
    specialty: string;
    email: string;
    phone: string;
    status: string;
  } | null;
  expect(persistedDoctor).toMatchObject({
    clinic_id: world.clinicId,
    name: newDoctorName,
    specialty: "Cardiology",
    email: newDoctorEmail,
    phone: "+63 917 555 0101",
    status: "Active",
  });

  const { data: branchLinks } = await db
    .from("doctor_branches")
    .select("branch_id")
    .eq("doctor_id", persistedDoctor!.id);
  expect(branchLinks).toEqual([{ branch_id: world.branchId }]);
});

test("S2.2.3:T12 [OK] — clinic owner edits doctor profile, schedule, and service override and verifies persistence across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const updatedName = `Dr. Edited ${world.tag}`;
  const updatedLicense = `PRC-2026-${world.tag}`;
  const updatedBio = `Updated bio ${world.tag}`;

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Doctors$/i }).click();
  await expect(page).toHaveURL(/\/doctors/, { timeout: 45_000 });
  await expect(page.getByRole("table").getByText(world.doctorName)).toBeVisible({
    timeout: 45_000,
  });

  await page.getByRole("button", { name: `Edit ${world.doctorName}` }).click();
  await expect(page).toHaveURL(/\/doctors\/.+\/edit/, { timeout: 45_000 });
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible({ timeout: 45_000 });

  await expect(async () => {
    const nameInput = page.getByLabel(/Full name/i);
    const licenseInput = page.getByLabel(/PRC license number/i);
    const bioInput = page.getByLabel(/Short biography/i);

    await nameInput.fill(updatedName);
    await licenseInput.fill(updatedLicense);
    await bioInput.fill(updatedBio);

    expect(await nameInput.inputValue()).toBe(updatedName);
    expect(await licenseInput.inputValue()).toBe(updatedLicense);
    expect(await bioInput.inputValue()).toBe(updatedBio);
  }).toPass({ intervals: [500], timeout: 20_000 });

  await expect(page.getByLabel("Mon")).toBeChecked();
  await page.getByLabel("Tue").check();

  const serviceCheckbox = page.getByRole("checkbox", {
    name: new RegExp(world.serviceName),
  });
  await expect(serviceCheckbox).toBeChecked();
  const serviceCard = serviceCheckbox.locator("xpath=ancestor::div[1]");
  await serviceCard.getByLabel(/Rate override/i).fill("1500");
  await serviceCard.getByLabel(/Duration override/i).fill("45");

  await page.getByRole("button", { name: /Save changes/i }).click();
  await expect(
    page.getByText(
      "Doctor profile, branch hours, and service assignments saved successfully.",
    ),
  ).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(page.getByLabel(/Full name/i)).toHaveValue(updatedName);
  await expect(page.getByLabel(/PRC license number/i)).toHaveValue(updatedLicense);
  await expect(page.getByLabel(/Short biography/i)).toHaveValue(updatedBio);
  await expect(page.getByLabel("Tue")).toBeChecked();

  const reloadedServiceCard = page
    .getByRole("checkbox", { name: new RegExp(world.serviceName) })
    .locator("xpath=ancestor::div[1]");
  await expect(reloadedServiceCard.getByLabel(/Rate override/i)).toHaveValue("1500");
  await expect(reloadedServiceCard.getByLabel(/Duration override/i)).toHaveValue("45");

  const db = getE2eAdminClient();
  const { data: persistedDoc } = await db
    .from("doctors")
    .select("name, license_number, bio")
    .eq("id", world.doctorId)
    .single();
  expect(persistedDoc).toEqual({
    name: updatedName,
    license_number: updatedLicense,
    bio: updatedBio,
  });

  const { data: assignRow } = await db
    .from("doctor_branches")
    .select("id")
    .eq("doctor_id", world.doctorId)
    .eq("branch_id", world.branchId)
    .single();

  const { data: hoursRows } = await db
    .from("doctor_working_hours")
    .select("day_of_week")
    .eq("doctor_branch_id", assignRow!.id);
  expect((hoursRows ?? []).map((r) => r.day_of_week).sort()).toEqual([1, 2]);

  const { data: svcOverride } = await db
    .from("doctor_branch_services")
    .select("price_override, duration_override")
    .eq("doctor_branch_id", assignRow!.id)
    .eq("service_id", world.serviceId)
    .single();
  expect(svcOverride).toEqual({ price_override: 1500, duration_override: 45 });
});

test("S2.2.4:T9 [OK] — clinic owner deletes a doctor via DeleteConfirmModal and verifies removal across reload", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const db = getE2eAdminClient();
  const { data: targetRow } = await db
    .from("doctors")
    .select("id")
    .eq("clinic_id", world.clinicId)
    .eq("name", world.deletableDoctorName)
    .single();
  expect(targetRow?.id).toBeTruthy();

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Doctors$/i }).click();
  await expect(page).toHaveURL(/\/doctors/);
  await expect(
    page.getByRole("table").getByText(world.deletableDoctorName),
  ).toBeVisible({ timeout: 45_000 });

  await page
    .getByRole("button", { name: `Delete ${world.deletableDoctorName}` })
    .click();
  const confirmDialog = page.getByRole("alertdialog", {
    name: /Delete doctor\?/i,
  });
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByRole("button", { name: /^Delete doctor$/i }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Doctor deleted successfully." }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("table").getByText(world.deletableDoctorName),
  ).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("table").getByText(world.doctorName)).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("table").getByText(world.deletableDoctorName),
  ).toHaveCount(0);

  const { data: deletedDoc } = await db
    .from("doctors")
    .select("id")
    .eq("id", targetRow!.id)
    .maybeSingle();
  expect(deletedDoc).toBeNull();
});

test("S2.2.6:T15 [OK] — clinic owner creates, persists across reload, and deletes a doctor unavailable time", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const reason = `E2E Conference Leave ${world.tag}`;

  await page.goto("/login");
  await signInAs(page, world.ownerEmail, world.ownerPassword);

  await page.getByRole("link", { name: /^Doctors$/i }).click();
  await expect(page).toHaveURL(/\/doctors/);
  await expect(
    page.getByRole("table").getByText(world.secondDoctorName),
  ).toBeVisible({ timeout: 45_000 });

  await page
    .getByRole("button", { name: `Edit ${world.secondDoctorName}` })
    .click();
  await expect(
    page.getByRole("heading", { name: "Doctor unavailable times" }),
  ).toBeVisible({ timeout: 45_000 });

  await page.getByRole("button", { name: "Add unavailable time" }).click();

  await expect(async () => {
    const startDate = page.getByLabel("Start date for unavailable time 1");
    const endDate = page.getByLabel("End date for unavailable time 1");
    const startTime = page.getByLabel("Start time for unavailable time 1");
    const endTime = page.getByLabel("End time for unavailable time 1");
    const reasonInput = page.getByLabel("Reason for unavailable time 1");

    await startDate.fill(world.availableDate);
    await endDate.fill(world.availableDate);
    await startTime.fill("10:00");
    await endTime.fill("14:00");
    await reasonInput.fill(reason);

    expect(await startDate.inputValue()).toBe(world.availableDate);
    expect(await endDate.inputValue()).toBe(world.availableDate);
    expect(await startTime.inputValue()).toBe("10:00");
    expect(await endTime.inputValue()).toBe("14:00");
    expect(await reasonInput.inputValue()).toBe(reason);
  }).toPass({ intervals: [500], timeout: 20_000 });

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saving" })).toHaveCount(0, {
    timeout: 15_000,
  });

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Doctor unavailable times" }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(
    page.getByLabel("Reason for unavailable time 1"),
  ).toHaveValue(reason, { timeout: 15_000 });

  const db = getE2eAdminClient();
  const { data: persistedUnavail } = await db
    .from("doctor_unavailable_times")
    .select("start_date, end_date, start_time, end_time, reason")
    .eq("doctor_id", world.secondDoctorId);
  expect(persistedUnavail).toEqual([
    {
      start_date: world.availableDate,
      end_date: world.availableDate,
      start_time: "10:00:00",
      end_time: "14:00:00",
      reason,
    },
  ]);

  await page.getByRole("button", { name: "Delete unavailable time 1" }).click();
  await expect(page.getByText("No unavailable times added.")).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.getByText("No unavailable times added.")).toBeVisible({
    timeout: 45_000,
  });

  const { data: afterDelete } = await db
    .from("doctor_unavailable_times")
    .select("id")
    .eq("doctor_id", world.secondDoctorId);
  expect(afterDelete).toEqual([]);
});

test("S2.2.3:T14 [NG] — NG-Tenant clinic owner opening foreign doctor edit URL is denied without exposing foreign data", async ({
  page,
  rbacClinicWorld: world,
}) => {
  test.setTimeout(90_000);
  const db = getE2eAdminClient();
  const foreignDoctorId = randomUUID();
  const foreignDoctorName = `Dr. Foreign Hidden ${world.tag}`;
  const foreignDoctorEmail = `foreign-doc-${world.tag}@example.invalid`;

  const { error: insertError } = await db.from("doctors").insert({
    id: foreignDoctorId,
    clinic_id: world.foreignClinicId,
    name: foreignDoctorName,
    specialty: "Dermatology",
    email: foreignDoctorEmail,
    status: "Active",
  });
  expect(insertError).toBeNull();

  try {
    await page.goto("/login");
    await signInAs(page, world.ownerEmail, world.ownerPassword);

    await page.evaluate((foreignUrl) => {
      window.location.assign(foreignUrl);
    }, `/doctors/${foreignDoctorId}/edit`);

    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: /Doctor not found/i }),
    ).toBeVisible({ timeout: 45_000 });
    await expect(main.getByText("Doctor not found.")).toBeVisible();
    await expect(main.getByText(foreignDoctorName)).toHaveCount(0);
    await expect(main.getByText(foreignDoctorEmail)).toHaveCount(0);

    const { data: foreignRow } = await db
      .from("doctors")
      .select("name, email, status")
      .eq("id", foreignDoctorId)
      .single();
    expect(foreignRow).toEqual({
      name: foreignDoctorName,
      email: foreignDoctorEmail,
      status: "Active",
    });
  } finally {
    await db.from("doctors").delete().eq("id", foreignDoctorId);
  }
});
