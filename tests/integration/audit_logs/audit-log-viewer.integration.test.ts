// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import {
  exportAuditLogs,
  getAuditLogs,
} from "@/app/(dashboard)/settings/audit-logs/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { callAction } from "@/tests/helpers/action-result";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
  type IntegrationRbacWorld,
} from "@/tests/integration/helpers/rbac-db";

async function insertAuditRow(row: Record<string, unknown>) {
  const { error } = await createSupabaseAdmin().from("audit_logs").insert({
    actor_role: "system",
    action: "update",
    table_name: "branches",
    ...row,
  });
  if (error) throw new Error(error.message);
}

async function signIn(world: IntegrationRbacWorld, permissions: Parameters<IntegrationRbacWorld["setStaffPermissions"]>[0]) {
  await world.setStaffPermissions(permissions);
  vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);
}

describe("audit log viewer against local Supabase", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S3.4.1:T19 [OK] — returns full-detail branch changes and redacted booking changes without patient values", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const world = await createIntegrationRbacWorld();
    const note = `Allergic to penicillin ${world.tag}`;
    try {
      await signIn(world, ["audit_log.view"]);
      const admin = createSupabaseAdmin();
      await admin
        .from("branches")
        .update({ address: `5 Audit Ave ${world.tag}` })
        .eq("id", world.branchId)
        .eq("clinic_id", world.clinicId);
      await admin
        .from("bookings")
        .update({ patient_notes: note })
        .eq("id", world.bookingId)
        .eq("clinic_id", world.clinicId);

      const result = await callAction(getAuditLogs({ page: 1 }));

      const branch = result.entries.find(
        (e) => e.recordType === "branches" && e.recordId === world.branchId && e.action === "update",
      );
      expect(branch?.changes).toMatchObject({
        old: { address: "10 Int St" },
        new: { address: `5 Audit Ave ${world.tag}` },
      });
      const booking = result.entries.find(
        (e) => e.recordType === "bookings" && e.recordId === world.bookingId && e.action === "update",
      );
      expect(booking?.changes).toEqual({ columns: ["patient_notes"] });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(note);
      expect(serialized).not.toContain(world.patientName);
    } finally {
      await world.cleanup();
    }
  });

  it("S3.4.1:T20 [NG] — NG-Tenant excludes other clinics' and platform-level entries and never names a foreign actor", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    const platformRecord = `platform-${randomUUID()}`;
    const foreignActorRecord = `foreign-actor-${randomUUID()}`;
    try {
      await signIn(worldB, ["audit_log.view"]);
      await createSupabaseAdmin({ actorId: worldA.staffId })
        .from("branches")
        .update({ address: `9 Tenant Way ${worldA.tag}` })
        .eq("id", worldA.branchId)
        .eq("clinic_id", worldA.clinicId);
      await insertAuditRow({ clinic_id: null, table_name: "subscription_plans", record_id: platformRecord });
      await insertAuditRow({
        clinic_id: worldB.clinicId,
        actor_staff_id: worldA.staffId,
        actor_role: "clinic_user",
        actor_clinic_role: "staff",
        record_id: foreignActorRecord,
      });

      const result = await callAction(getAuditLogs({ page: 1 }));

      expect(result.entries.length).toBeGreaterThan(0);
      expect(result.entries.map((e) => e.recordId)).not.toContain(platformRecord);
      expect(result.entries.map((e) => e.recordId)).not.toContain(worldA.branchId);
      const foreignActor = result.entries.find((e) => e.recordId === foreignActorRecord);
      expect(foreignActor?.actor.name).toBe("Removed user");
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(worldA.clinicId);
      expect(serialized).not.toContain(worldA.clinicName);
      expect(serialized).not.toContain(`Int ${worldA.tag}`);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S3.4.1:T21 [NG] — NG-Auth a staff member with no roles is denied", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const world = await createIntegrationRbacWorld();
    try {
      await signIn(world, []);
      await expect(callAction(getAuditLogs({ page: 1 }))).rejects.toThrow(
        /audit_log\.view/,
      );
    } finally {
      await world.cleanup();
    }
  });

  it("S3.4.2:T12 [OK] — a date filter includes 00:00:00 to 23:59:59 Manila and excludes the neighbouring days", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const world = await createIntegrationRbacWorld();
    const tag = `boundary-${world.tag}`;
    try {
      await signIn(world, ["audit_log.view"]);
      const stamps = {
        before: "2027-01-03T15:59:59Z",
        start: "2027-01-03T16:00:00Z",
        end: "2027-01-04T15:59:59Z",
        after: "2027-01-04T16:00:00Z",
      };
      for (const [name, created_at] of Object.entries(stamps)) {
        await insertAuditRow({ clinic_id: world.clinicId, record_id: `${tag}-${name}`, created_at });
      }

      const result = await callAction(
        getAuditLogs({ page: 1, filters: { from: "2027-01-04", to: "2027-01-04" } }),
      );

      const tagged = result.entries
        .map((e) => e.recordId)
        .filter((id): id is string => Boolean(id?.startsWith(tag)));
      expect(tagged.sort()).toEqual([`${tag}-end`, `${tag}-start`]);
    } finally {
      await world.cleanup();
    }
  });

  it("S3.4.2:T13 [OK] — the actor filter matches a staff member, platform admins, public visitors and the system", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const world = await createIntegrationRbacWorld();
    const tag = `actor-${world.tag}`;
    try {
      await signIn(world, ["audit_log.view"]);
      await insertAuditRow({
        clinic_id: world.clinicId,
        actor_staff_id: world.staffId,
        actor_role: "clinic_user",
        actor_clinic_role: "staff",
        record_id: `${tag}-staff`,
      });
      await insertAuditRow({ clinic_id: world.clinicId, actor_role: "platform_admin", record_id: `${tag}-admin` });
      await insertAuditRow({ clinic_id: world.clinicId, actor_role: "public", record_id: `${tag}-public` });
      await insertAuditRow({ clinic_id: world.clinicId, actor_role: "system", record_id: `${tag}-system` });

      const expectations: [string, string][] = [
        [world.staffId, `${tag}-staff`],
        ["platform_admin", `${tag}-admin`],
        ["public", `${tag}-public`],
        ["system", `${tag}-system`],
      ];
      for (const [actor, expected] of expectations) {
        const result = await callAction(getAuditLogs({ page: 1, filters: { actor } }));
        const tagged = result.entries
          .map((e) => e.recordId)
          .filter((id): id is string => Boolean(id?.startsWith(tag)));
        expect(tagged).toEqual([expected]);
      }
    } finally {
      await world.cleanup();
    }
  });

  it("S3.4.2:T14 [NG] — NG-Tenant filtering by another clinic's staff member returns nothing", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await createSupabaseAdmin({ actorId: worldA.staffId })
        .from("branches")
        .update({ address: `12 Foreign Rd ${worldA.tag}` })
        .eq("id", worldA.branchId)
        .eq("clinic_id", worldA.clinicId);
      await signIn(worldB, ["audit_log.view"]);

      const result = await callAction(
        getAuditLogs({ page: 1, filters: { actor: worldA.staffId } }),
      );

      expect(result.entries).toEqual([]);
      expect(result.total).toBe(0);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S3.4.3:T12 [OK] — exports branch changes and redacted booking fields, and records the export in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const world = await createIntegrationRbacWorld();
    const note = `Allergic to penicillin ${world.tag}`;
    try {
      await signIn(world, ["audit_log.view", "audit_log.export"]);
      const admin = createSupabaseAdmin();
      await admin
        .from("branches")
        .update({ address: `7 Export St ${world.tag}` })
        .eq("id", world.branchId)
        .eq("clinic_id", world.clinicId);
      await admin
        .from("bookings")
        .update({ patient_notes: note })
        .eq("id", world.bookingId)
        .eq("clinic_id", world.clinicId);

      const result = await callAction(exportAuditLogs({ filters: {} }));

      expect(result.csv).toContain(`address: 10 Int St → 7 Export St ${world.tag}`);
      expect(result.csv).toContain("Changed fields: patient_notes");
      expect(result.csv).not.toContain(note);
      expect(result.csv).not.toContain(world.patientName);

      const rowCount = result.csv.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).length - 1;
      const { data: exports, error } = await admin
        .from("audit_logs")
        .select("clinic_id, actor_staff_id, table_name, changes")
        .eq("clinic_id", world.clinicId)
        .eq("action", "export")
        .eq("actor_staff_id", world.staffId);
      expect(error).toBeNull();
      expect(exports).toHaveLength(1);
      expect(exports?.[0]).toMatchObject({
        clinic_id: world.clinicId,
        table_name: "audit_logs",
        changes: { filters: {}, row_count: rowCount },
      });
    } finally {
      await world.cleanup();
    }
  });

  it("S3.4.3:T13 [NG] — NG-Tenant the export never contains another clinic's or platform-level entries", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }
    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    const platformRecord = `platform-${randomUUID()}`;
    try {
      await createSupabaseAdmin({ actorId: worldA.staffId })
        .from("branches")
        .update({ address: `13 Foreign Rd ${worldA.tag}` })
        .eq("id", worldA.branchId)
        .eq("clinic_id", worldA.clinicId);
      await insertAuditRow({ clinic_id: null, table_name: "subscription_plans", record_id: platformRecord });
      await signIn(worldB, ["audit_log.view", "audit_log.export"]);

      const result = await callAction(exportAuditLogs({ filters: {} }));

      expect(result.csv).not.toContain(worldA.branchId);
      expect(result.csv).not.toContain(`Int ${worldA.tag}`);
      expect(result.csv).not.toContain(platformRecord);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });
});
