// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

const hasDb = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.RUN_SUPABASE_INTEGRATION === "1" ||
      process.env.E2E_TEST_DATABASE === "1"),
);

const hasAnonDb = Boolean(hasDb && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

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
    let staffA = "";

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

      const { data: authRes, error: authErr } = await admin.auth.admin.createUser({
        email: `rbac-t13-${clinicA}@example.invalid`,
        password: "Password123!",
        email_confirm: true,
      });
      expect(authErr).toBeNull();
      staffA = authRes.user!.id;

      const { error: staffErr } = await admin.from("staff").insert({
        id: staffA,
        clinic_id: clinicA,
        first_name: "Cascade",
        last_name: "Staff",
        role: "clinic_user",
        clinic_role: "staff",
      });
      expect(staffErr).toBeNull();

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

      // Update role_permissions and verify sync
      await admin
        .from("role_permissions")
        .delete()
        .eq("role_id", roleA)
        .eq("permission_key", "branch.create");
      await admin
        .from("role_permissions")
        .insert({ role_id: roleA, permission_key: "branch.update" });

      const { data: syncedPerms } = await admin
        .from("role_permissions")
        .select("permission_key")
        .eq("role_id", roleA);
      expect((syncedPerms ?? []).map((p) => p.permission_key).sort()).toEqual([
        "branch.update",
        "branch.view",
      ]);

      // Link staff_roles to roleA before deleting roleA
      const { error: staffRoleErr } = await admin
        .from("staff_roles")
        .insert({ staff_id: staffA, role_id: roleA });
      expect(staffRoleErr).toBeNull();

      await admin.from("roles").delete().eq("id", roleA).eq("clinic_id", clinicA);

      const { data: remainingPerms } = await admin
        .from("role_permissions")
        .select("permission_key")
        .eq("role_id", roleA);
      const { data: remainingStaffRoles } = await admin
        .from("staff_roles")
        .select("role_id")
        .eq("role_id", roleA);
      const { data: clinicBRole } = await admin
        .from("roles")
        .select("id")
        .eq("id", roleB)
        .maybeSingle();

      expect(remainingPerms ?? []).toHaveLength(0);
      expect(remainingStaffRoles ?? []).toHaveLength(0);
      expect(clinicBRole?.id).toBe(roleB);
    } finally {
      if (staffA) {
        await admin.auth.admin.deleteUser(staffA);
        await admin.from("staff").delete().eq("id", staffA);
      }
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

      const { data: remainingAfterRoleDelete } = await admin
        .from("staff_roles")
        .select("role_id")
        .eq("staff_id", staffId);
      expect(remainingAfterRoleDelete).toEqual([{ role_id: roleB }]);

      // Deleting staff cascades remaining staff_roles rows
      await admin.from("staff").delete().eq("id", staffId);
      const { data: remainingAfterStaffDelete } = await admin
        .from("staff_roles")
        .select("role_id")
        .eq("staff_id", staffId);
      expect(remainingAfterStaffDelete ?? []).toHaveLength(0);
    } finally {
      if (staffId) {
        await admin.auth.admin.deleteUser(staffId);
        await admin.from("staff").delete().eq("id", staffId);
      }
      await admin.from("roles").delete().in("id", [roleA, roleB]);
      await admin.from("clinics").delete().eq("id", clinicId);
    }
  });

  it("S9.1.1:T20 [NG] — Postgres RLS isolates roles, role_permissions, and staff_roles from unauthenticated and cross-clinic anon clients", async (ctx) => {
    if (!hasAnonDb) {
      ctx.skip();
      return;
    }

    const admin = createSupabaseAdmin();
    const clinicA = randomUUID();
    const clinicB = randomUUID();
    const roleA = randomUUID();
    const roleB = randomUUID();
    const staffAEmail = `rbac-rls-a-${clinicA}@example.invalid`;
    let staffAId = "";
    let staffBId = "";

    try {
      await admin.from("clinics").insert([
        {
          id: clinicA,
          name: "RLS Clinic A",
          contact_email: "rls-a@example.invalid",
          status: "active",
        },
        {
          id: clinicB,
          name: "RLS Clinic B",
          contact_email: "rls-b@example.invalid",
          status: "active",
        },
      ]);

      const { data: userA } = await admin.auth.admin.createUser({
        email: staffAEmail,
        password: "RlsPassword123!",
        email_confirm: true,
      });
      staffAId = userA.user!.id;

      const { data: userB } = await admin.auth.admin.createUser({
        email: `rbac-rls-b-${clinicB}@example.invalid`,
        password: "RlsPassword123!",
        email_confirm: true,
      });
      staffBId = userB.user!.id;

      await admin.from("staff").insert([
        {
          id: staffAId,
          clinic_id: clinicA,
          first_name: "Staff",
          last_name: "A",
          role: "clinic_user",
          clinic_role: "staff",
        },
        {
          id: staffBId,
          clinic_id: clinicB,
          first_name: "Staff",
          last_name: "B",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ]);

      await admin.from("roles").insert([
        { id: roleA, clinic_id: clinicA, name: "Role A" },
        { id: roleB, clinic_id: clinicB, name: "Role B" },
      ]);
      await admin.from("role_permissions").insert([
        { role_id: roleA, permission_key: "branch.view" },
        { role_id: roleB, permission_key: "doctor.view" },
      ]);
      await admin.from("staff_roles").insert([
        { staff_id: staffAId, role_id: roleA },
        { staff_id: staffBId, role_id: roleB },
      ]);

      const anon = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );

      // Unauthenticated anon client sees 0 rows and cannot write
      const unauthRoles = await anon.from("roles").select("id").in("id", [roleA, roleB]);
      const unauthPerms = await anon
        .from("role_permissions")
        .select("role_id")
        .in("role_id", [roleA, roleB]);
      const unauthStaffRoles = await anon
        .from("staff_roles")
        .select("staff_id")
        .in("staff_id", [staffAId, staffBId]);
      expect(unauthRoles.data ?? []).toHaveLength(0);
      expect(unauthPerms.data ?? []).toHaveLength(0);
      expect(unauthStaffRoles.data ?? []).toHaveLength(0);

      const unauthInsert = await anon
        .from("roles")
        .insert({ clinic_id: clinicA, name: "Anon Rogue" });
      expect(unauthInsert.error).not.toBeNull();

      // Authenticated Clinic A user sees only Clinic A rows and cannot see Clinic B or write directly via anon
      const { error: signInErr } = await anon.auth.signInWithPassword({
        email: staffAEmail,
        password: "RlsPassword123!",
      });
      expect(signInErr).toBeNull();

      const clinicBRoles = await anon.from("roles").select("id").eq("id", roleB);
      const clinicBPerms = await anon
        .from("role_permissions")
        .select("role_id")
        .eq("role_id", roleB);
      const clinicBStaffRoles = await anon
        .from("staff_roles")
        .select("staff_id")
        .eq("staff_id", staffBId);
      expect(clinicBRoles.data ?? []).toHaveLength(0);
      expect(clinicBPerms.data ?? []).toHaveLength(0);
      expect(clinicBStaffRoles.data ?? []).toHaveLength(0);

      const directRoleInsert = await anon
        .from("roles")
        .insert({ clinic_id: clinicA, name: "Client Bypass" });
      const directPermInsert = await anon
        .from("role_permissions")
        .insert({ role_id: roleA, permission_key: "role.delete" });
      const directStaffRoleInsert = await anon
        .from("staff_roles")
        .insert({ staff_id: staffAId, role_id: roleB });
      expect(directRoleInsert.error).not.toBeNull();
      expect(directPermInsert.error).not.toBeNull();
      expect(directStaffRoleInsert.error).not.toBeNull();
    } finally {
      if (staffAId) {
        await admin.auth.admin.deleteUser(staffAId);
        await admin.from("staff").delete().eq("id", staffAId);
      }
      if (staffBId) {
        await admin.auth.admin.deleteUser(staffBId);
        await admin.from("staff").delete().eq("id", staffBId);
      }
      await admin.from("roles").delete().in("id", [roleA, roleB]);
      await admin.from("clinics").delete().in("id", [clinicA, clinicB]);
    }
  });
});
