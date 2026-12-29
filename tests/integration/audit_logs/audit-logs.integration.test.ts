// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import { createBranch, deleteBranch } from "@/app/(dashboard)/branches/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

const hasAnonKey = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

type AuditRow = {
  clinic_id: string | null;
  actor_staff_id: string | null;
  actor_role: string;
  actor_clinic_role: string | null;
  action: string;
  table_name: string;
  record_id: string | null;
  changes: Record<string, unknown> | null;
  via_admin_override: boolean;
};

async function latestAudit(tableName: string, recordId: string, action: string) {
  const { data, error } = await createSupabaseAdmin()
    .from("audit_logs")
    .select(
      "clinic_id, actor_staff_id, actor_role, actor_clinic_role, action, table_name, record_id, changes, via_admin_override",
    )
    .eq("table_name", tableName)
    .eq("record_id", recordId)
    .eq("action", action)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as AuditRow | null;
}

async function createPlatformAdmin() {
  const admin = createSupabaseAdmin();
  const tag = randomUUID().slice(0, 8);
  const { data, error } = await admin.auth.admin.createUser({
    email: `int-platform-admin-${tag}@example.invalid`,
    password: `IntAdmin-${tag}!1`,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(error?.message ?? "createUser failed");
  const adminId = data.user.id;
  const { error: staffErr } = await admin.from("staff").insert({
    id: adminId,
    clinic_id: null,
    first_name: "Pia",
    last_name: `Platform ${tag}`,
    role: "platform_admin",
    clinic_role: null,
  });
  if (staffErr) throw new Error(staffErr.message);

  return {
    adminId,
    cleanup: async () => {
      await admin.from("staff").delete().eq("id", adminId);
      await admin.auth.admin.deleteUser(adminId);
    },
  };
}

describe("audit_logs trigger attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("[OK] — a clinic user's createBranch is logged as an insert attributed to that clinic user", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const result = await callAction(
        createBranch({
          name: `Audit Branch ${world.tag}`,
          code: `AUD-${world.tag}`,
          address: "1 Audit St",
          phone: "09170000999",
          email: "",
        }),
      );
      expect(result.success).toBe(true);

      const row = await latestAudit("branches", result.branch.id, "insert");
      expect(row).toMatchObject({
        clinic_id: world.clinicId,
        actor_staff_id: world.staffId,
        actor_role: "clinic_user",
        actor_clinic_role: "staff",
        via_admin_override: false,
      });
      expect(row?.changes).toMatchObject({
        new: { name: `Audit Branch ${world.tag}` },
      });
    } finally {
      await world.cleanup();
    }
  });

  it("[OK] — a hard delete is attributed to the user who deleted the row, not its last editor", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["branch.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      await callAction(deleteBranch(world.deletableBranchId));

      const row = await latestAudit("branches", world.deletableBranchId, "delete");
      expect(row).toMatchObject({
        clinic_id: world.clinicId,
        actor_staff_id: world.staffId,
        actor_role: "clinic_user",
      });
      expect(row?.changes).toMatchObject({
        old: { name: world.deletableBranchName },
      });
    } finally {
      await world.cleanup();
    }
  });

  it("[OK] — a platform admin's change to clinic config is logged with via_admin_override", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    const platformAdmin = await createPlatformAdmin();
    try {
      const { error } = await createSupabaseAdmin({ actorId: platformAdmin.adminId })
        .from("services")
        .update({ name: `Renamed by admin ${world.tag}` })
        .eq("id", world.serviceId)
        .eq("clinic_id", world.clinicId);
      expect(error).toBeNull();

      const row = await latestAudit("services", world.serviceId, "update");
      expect(row).toMatchObject({
        clinic_id: world.clinicId,
        actor_staff_id: platformAdmin.adminId,
        actor_role: "platform_admin",
        actor_clinic_role: null,
        via_admin_override: true,
      });
      expect(row?.changes).toMatchObject({
        old: { name: world.serviceName },
        new: { name: `Renamed by admin ${world.tag}` },
      });
    } finally {
      await platformAdmin.cleanup();
      await world.cleanup();
    }
  });

  it("[OK] — a public booking change is logged as public and stores changed column names only, never patient values", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    const secretNote = `Allergic to penicillin ${world.tag}`;
    try {
      const { error } = await createSupabaseAdmin({ actorKind: "public" })
        .from("bookings")
        .update({ patient_notes: secretNote })
        .eq("id", world.bookingId)
        .eq("clinic_id", world.clinicId);
      expect(error).toBeNull();

      const row = await latestAudit("bookings", world.bookingId, "update");
      expect(row).toMatchObject({
        clinic_id: world.clinicId,
        actor_staff_id: null,
        actor_role: "public",
        changes: { columns: ["patient_notes"] },
      });
      const serialized = JSON.stringify(row);
      expect(serialized).not.toContain(secretNote);
      expect(serialized).not.toContain(world.patientName);
    } finally {
      await world.cleanup();
    }
  });

  it("[OK] — a service-role write with no actor is logged as system", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      const { error } = await createSupabaseAdmin()
        .from("branches")
        .update({ address: `2 System Rd ${world.tag}` })
        .eq("id", world.branchId)
        .eq("clinic_id", world.clinicId);
      expect(error).toBeNull();

      const row = await latestAudit("branches", world.branchId, "update");
      expect(row).toMatchObject({
        clinic_id: world.clinicId,
        actor_staff_id: null,
        actor_role: "system",
      });
    } finally {
      await world.cleanup();
    }
  });

  it("[NG] — audit_logs rows cannot be updated or deleted, even with the service role", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      const admin = createSupabaseAdmin();
      await admin
        .from("branches")
        .update({ address: `3 Immutable Ave ${world.tag}` })
        .eq("id", world.branchId)
        .eq("clinic_id", world.clinicId);

      const { error: updateError } = await admin
        .from("audit_logs")
        .update({ actor_role: "platform_admin" })
        .eq("table_name", "branches")
        .eq("record_id", world.branchId);
      const { error: deleteError } = await admin
        .from("audit_logs")
        .delete()
        .eq("table_name", "branches")
        .eq("record_id", world.branchId);

      expect(updateError?.message).toMatch(/append-only/);
      expect(deleteError?.message).toMatch(/append-only/);

      const row = await latestAudit("branches", world.branchId, "update");
      expect(row?.actor_role).toBe("system");
    } finally {
      await world.cleanup();
    }
  });
});

describe("audit_logs RLS", () => {
  it("[NG] — NG-Tenant a clinic owner cannot read another clinic's audit entries", async (ctx) => {
    if (!hasIntegrationDb || !hasAnonKey) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      const admin = createSupabaseAdmin();
      // Generate an entry for clinic A, and make clinic B's user an owner.
      await admin
        .from("branches")
        .update({ address: `4 Tenant Way ${worldA.tag}` })
        .eq("id", worldA.branchId)
        .eq("clinic_id", worldA.clinicId);
      await admin
        .from("staff")
        .update({ clinic_role: "owner" })
        .eq("id", worldB.staffId);

      const ownerB = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { error: signInError } = await ownerB.auth.signInWithPassword({
        email: worldB.staffEmail,
        password: `IntPass-${worldB.tag}!1`,
      });
      if (signInError) throw signInError;

      const { data: foreign } = await ownerB
        .from("audit_logs")
        .select("id")
        .eq("clinic_id", worldA.clinicId);
      const { data: own } = await ownerB
        .from("audit_logs")
        .select("id")
        .eq("clinic_id", worldB.clinicId);

      expect(foreign ?? []).toEqual([]);
      // Sanity: the owner can read their own clinic (the role promotion itself was logged).
      expect((own ?? []).length).toBeGreaterThan(0);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });
});
