// @vitest-environment node
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

const hasDb = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.RUN_SUPABASE_INTEGRATION === "1" ||
      process.env.E2E_TEST_DATABASE === "1"),
);

describe("RBAC schema & constraint integration tests", () => {
  it("S9.1.1:T13 [OK] — isolated DB supports per-clinic role name uniqueness, permission sync, and cascade deletion", async (ctx) => {
    if (!hasDb) {
      ctx.skip();
      return;
    }

    const admin = createSupabaseAdmin();
    const clinicA = randomUUID();
    const clinicB = randomUUID();
    const roleA = randomUUID();
    const roleB = randomUUID();

    try {
      const { error: clinicErr } = await admin.from("clinics").insert([
        {
          id: clinicA,
          name: "RBAC Int Clinic A",
          contact_email: "rbac-int-a@example.invalid",
          status: "active",
        },
        {
          id: clinicB,
          name: "RBAC Int Clinic B",
          contact_email: "rbac-int-b@example.invalid",
          status: "active",
        },
      ]);
      expect(clinicErr).toBeNull();

      const { error: errA } = await admin.from("roles").insert({
        id: roleA,
        clinic_id: clinicA,
        name: "Branch Manager",
      });
      const { error: errB } = await admin.from("roles").insert({
        id: roleB,
        clinic_id: clinicB,
        name: "Branch Manager",
      });

      expect(errA).toBeNull();
      expect(errB).toBeNull();

      await admin.from("role_permissions").insert([
        { role_id: roleA, permission_key: "branch.view" },
        { role_id: roleA, permission_key: "branch.create" },
      ]);

      await admin.from("roles").delete().eq("id", roleA).eq("clinic_id", clinicA);

      const { data: remainingPerms } = await admin
        .from("role_permissions")
        .select("permission_key")
        .eq("role_id", roleA);
      const { data: clinicBRole } = await admin
        .from("roles")
        .select("id")
        .eq("id", roleB)
        .maybeSingle();

      expect(remainingPerms ?? []).toHaveLength(0);
      expect(clinicBRole?.id).toBe(roleB);
    } finally {
      await admin.from("roles").delete().in("id", [roleA, roleB]);
      await admin.from("clinics").delete().in("id", [clinicA, clinicB]);
    }
  });

  it("S9.1.2:T8 [OK] — isolated DB enforces staff_roles composite PK uniqueness and cascades deletes", async (ctx) => {
    if (!hasDb) {
      ctx.skip();
      return;
    }

    const admin = createSupabaseAdmin();
    const clinicId = randomUUID();
    const roleA = randomUUID();
    const roleB = randomUUID();
    let staffId = "";

    try {
      const { error: clinicErr } = await admin
        .from("clinics")
        .insert({
          id: clinicId,
          name: "RBAC Staff Int Clinic",
          contact_email: "rbac-staff-int@example.invalid",
          status: "active",
        });
      expect(clinicErr).toBeNull();

      const { data: userRes } = await admin.auth.admin.createUser({
        email: `rbac-${clinicId}@example.invalid`,
        password: "Password123!",
        email_confirm: true,
      });
      staffId = userRes.user!.id;

      const { error: staffErr } = await admin.from("staff").insert({
        id: staffId,
        clinic_id: clinicId,
        first_name: "Int",
        last_name: "Staff",
        role: "clinic_user",
        clinic_role: "staff",
      });
      expect(staffErr).toBeNull();

      const { error: rolesErr } = await admin.from("roles").insert([
        { id: roleA, clinic_id: clinicId, name: "Role A" },
        { id: roleB, clinic_id: clinicId, name: "Role B" },
      ]);
      expect(rolesErr).toBeNull();

      const first = await admin
        .from("staff_roles")
        .insert({ staff_id: staffId, role_id: roleA });
      expect(first.error).toBeNull();

      const dup = await admin
        .from("staff_roles")
        .insert({ staff_id: staffId, role_id: roleA });
      expect(dup.error?.code).toBe("23505");

      await admin.from("staff_roles").insert({ staff_id: staffId, role_id: roleB });
      await admin.from("roles").delete().eq("id", roleA);

      const { data: remaining } = await admin
        .from("staff_roles")
        .select("role_id")
        .eq("staff_id", staffId);
      expect(remaining).toEqual([{ role_id: roleB }]);
    } finally {
      if (staffId) {
        await admin.auth.admin.deleteUser(staffId);
        await admin.from("staff").delete().eq("id", staffId);
      }
      await admin.from("roles").delete().in("id", [roleA, roleB]);
      await admin.from("clinics").delete().eq("id", clinicId);
    }
  });
});
