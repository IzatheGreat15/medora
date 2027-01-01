// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createBranch,
  deleteBranch,
  getBranches,
  updateBranch,
} from "@/app/(dashboard)/branches/actions";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("Branch RBAC integration enforcement (S9.1.3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S9.1.3:T6 [OK] — branch.view enabled allows getBranches() scoped to clinic_id", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const branches = await callAction(getBranches());
      expect(branches.some((b) => b.id === world.branchId && b.name === world.branchName)).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.1.3:T9 [OK] — branch.update enabled updates branch in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const res = await callAction(updateBranch(world.branchId, {
        name: world.branchName,
        code: `IB-${world.tag}`,
        address: "99 Int Updated Ave",
        phone: "09170000101",
        email: "",
        status: "Active",
      }));
      expect(res.success).toBe(true);

      const admin = createSupabaseAdmin();
      const { data: updated } = await admin
        .from("branches")
        .select("address")
        .eq("id", world.branchId)
        .single();
      expect(updated?.address).toBe("99 Int Updated Ave");
    } finally {
      await world.cleanup();
    }
  });

  it("S9.1.3:T10 [NG] — branch.update disabled rejects and leaves branches unchanged", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(updateBranch(world.branchId, {
          name: world.branchName,
          code: `IB-${world.tag}`,
          address: "Unauthorized Int Ave",
          phone: "09170000101",
          email: "",
          status: "Active",
        })),
      ).rejects.toThrow(/branch\.update/);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("branches")
        .select("address")
        .eq("id", world.branchId)
        .single();
      expect(row?.address).toBe("10 Int St");
    } finally {
      await world.cleanup();
    }
  });

  it("S9.1.3:T11 [OK] — branch.delete enabled deletes branch from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const res = await callAction(deleteBranch(world.deletableBranchId));
      expect(res.success).toBe(true);

      const admin = createSupabaseAdmin();
      const { data: remaining } = await admin
        .from("branches")
        .select("id")
        .eq("id", world.deletableBranchId)
        .maybeSingle();
      expect(remaining).toBeNull();
    } finally {
      await world.cleanup();
    }
  });

  it("S9.1.3:T12 [NG] — branch.delete disabled rejects and retains branch in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(deleteBranch(world.deletableBranchId))).rejects.toThrow(
        /branch\.delete/,
      );

      const admin = createSupabaseAdmin();
      const { data: retained } = await admin
        .from("branches")
        .select("id")
        .eq("id", world.deletableBranchId)
        .single();
      expect(retained?.id).toBe(world.deletableBranchId);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.1.3:T13 [NG] — branch.view only rejects createBranch and inserts no branch row", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    const blockedCode = `VIEW-${world.tag}`;
    try {
      await world.setStaffPermissions(["branch.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(createBranch({
          name: `Blocked Branch ${world.tag}`,
          code: blockedCode,
          address: "100 Readonly Ave",
          phone: "09170000102",
          email: "",
          status: "Active",
        })),
      ).rejects.toThrow(/branch\.create/);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("branches")
        .select("id")
        .eq("clinic_id", world.clinicId)
        .eq("code", blockedCode);
      expect(rows ?? []).toHaveLength(0);
    } finally {
      await world.cleanup();
    }
  });
});
