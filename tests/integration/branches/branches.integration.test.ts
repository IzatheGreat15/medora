// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import {
  createBranch,
  deleteBranch,
  getBranchById,
  getBranches,
  updateBranch,
} from "@/app/(dashboard)/branches/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("F2.1 Branches integration characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S2.1.1:T11 [OK] — createBranch persists clinic-scoped branches and allows identical code across two clinics in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["branch.create"]);
      await worldB.setStaffPermissions(["branch.create"]);

      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);
      const resA = await callAction(createBranch({
        name: "Main Branch A",
        code: "MAIN-01",
        address: "123 Ayala Ave",
        phone: "09171234567",
        email: "",
      }));

      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);
      const resB = await callAction(createBranch({
        name: "Main Branch B",
        code: "MAIN-01",
        address: "456 Mango Ave",
        phone: "09177654321",
        email: "b@example.invalid",
      }));

      expect(resA.success).toBe(true);
      expect(resB.success).toBe(true);
      expect(resA.branch.clinic_id).toBe(worldA.clinicId);
      expect(resA.branch.email).toBeNull();
      expect(resA.branch.created_by).toBe(worldA.staffId);
      expect(resB.branch.clinic_id).toBe(worldB.clinicId);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("branches")
        .select("id, clinic_id, code")
        .in("id", [resA.branch.id, resB.branch.id]);
      expect(rows).toHaveLength(2);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.1.1:T12 [NG] — createBranch rejects duplicate (clinic_id, code) in Postgres without inserting a second row", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["branch.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      await callAction(createBranch({
        name: "First Dup",
        code: "DUP-01",
        address: "100 First St",
        phone: "09170000001",
        email: "",
      }));

      await expect(
        callAction(createBranch({
          name: "Second Dup",
          code: "DUP-01",
          address: "200 Second St",
          phone: "09170000002",
          email: "",
        })),
      ).rejects.toThrow("This branch code is already in use.");

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("branches")
        .select("id")
        .eq("clinic_id", worldA.clinicId)
        .eq("code", "DUP-01");
      expect(rows).toHaveLength(1);
    } finally {
      await worldA.cleanup();
    }
  });

  it("S2.1.2:T11 [OK] — getBranches and getBranchById return strictly own-clinic rows with deduplicated doctorList in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["branch.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const list = await callAction(getBranches());
      expect(list.map((b) => b.clinic_id)).toEqual([worldA.clinicId, worldA.clinicId]);
      expect(list.some((b) => b.clinic_id === worldB.clinicId)).toBe(false);

      const detail = await callAction(getBranchById(worldA.branchId));
      expect(detail.id).toBe(worldA.branchId);
      expect(detail.doctors).toBe(1);
      expect(detail.doctorList).toHaveLength(1);
      expect(detail.doctorList[0].id).toBe(worldA.doctorId);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.1.3:T9 [OK] — updateBranch persists fields, opening_hours, and updated_by while keeping code immutable in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["branch.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const newHours = {
        Monday: { open: false, start: "09:00", end: "17:00" },
      };

      const res = await callAction(updateBranch(worldA.branchId, {
        name: "Updated Clinic Branch",
        code: "HACK-99",
        address: "789 Osmena Blvd",
        phone: "09189990000",
        email: "upd@example.invalid",
        status: "Inactive",
        openingHours: newHours,
      }));

      expect(res).toEqual({ success: true });

      const admin = createSupabaseAdmin();
      const { data: updated } = await admin
        .from("branches")
        .select("name, code, address, phone, email, status, opening_hours, updated_by")
        .eq("id", worldA.branchId)
        .single();

      expect(updated).toEqual({
        name: "Updated Clinic Branch",
        code: `IB-${worldA.tag}`,
        address: "789 Osmena Blvd",
        phone: "09189990000",
        email: "upd@example.invalid",
        status: "Inactive",
        opening_hours: newHours,
        updated_by: worldA.staffId,
      });
    } finally {
      await worldA.cleanup();
    }
  });

  it("S2.1.3:T10 [NG] — NG-Tenant updateBranch from Clinic B against Clinic A branch is rejected and leaves Postgres unchanged", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldB.setStaffPermissions(["branch.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      const admin = createSupabaseAdmin();
      const { data: before } = await admin
        .from("branches")
        .select("updated_by")
        .eq("id", worldA.branchId)
        .single();

      await expect(
        callAction(updateBranch(worldA.branchId, {
          name: "Tampered Name",
          code: "X",
          address: "X",
          phone: "X",
          email: "",
        })),
      ).rejects.toThrow("Branch not found or you are not authorized to edit it.");

      const { data: row } = await admin
        .from("branches")
        .select("name, updated_by")
        .eq("id", worldA.branchId)
        .single();
      expect(row).toEqual({
        name: worldA.branchName,
        updated_by: before?.updated_by ?? null,
      });
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.1.5:T8 [OK] — deleteBranch hard-deletes branch without bookings, cascades doctor_branches, and leaves Clinic B untouched", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["branch.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const admin = createSupabaseAdmin();
      const { error: linkErr } = await admin.from("doctor_branches").insert({
        clinic_id: worldA.clinicId,
        doctor_id: worldA.deletableDoctorId,
        branch_id: worldA.deletableBranchId,
      });
      if (linkErr) throw new Error(linkErr.message);

      const res = await callAction(deleteBranch(worldA.deletableBranchId));
      expect(res).toEqual({ success: true });

      const { data: branchRows } = await admin
        .from("branches")
        .select("id")
        .eq("id", worldA.deletableBranchId);
      expect(branchRows).toHaveLength(0);

      const { data: assignRows } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("branch_id", worldA.deletableBranchId);
      expect(assignRows).toHaveLength(0);

      const { data: clinicBRows } = await admin
        .from("branches")
        .select("id")
        .eq("id", worldB.branchId);
      expect(clinicBRows).toHaveLength(1);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.1.5:T9 [NG] — deleteBranch on branch referenced by bookings rejects (ON DELETE RESTRICT) and retains Postgres row", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["branch.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      await expect(callAction(deleteBranch(worldA.branchId))).rejects.toThrow(
        "Unable to delete this branch. Check whether it has related records.",
      );

      const admin = createSupabaseAdmin();
      const { data: branchRows } = await admin
        .from("branches")
        .select("id")
        .eq("id", worldA.branchId);
      expect(branchRows).toHaveLength(1);
    } finally {
      await worldA.cleanup();
    }
  });
});
