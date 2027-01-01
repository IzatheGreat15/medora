// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import {
  createService,
  deleteService,
  getServices,
  setServiceStatus,
  updateService,
} from "@/app/(dashboard)/services/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("F2.3 Services integration characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S2.3.1:T8 [OK] — createService persists trimmed clinic service with Active status and audit columns in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const created = await callAction(createService({
        name: "  Integ Ultrasound  ",
        duration: 45,
        rate: 1850.5,
      }));

      expect(created).toMatchObject({
        clinic_id: world.clinicId,
        name: "Integ Ultrasound",
        duration: 45,
        rate: 1850.5,
        status: "Active",
        created_by: world.staffId,
        updated_by: world.staffId,
      });

      const admin = createSupabaseAdmin();
      const { data: persisted } = await admin
        .from("services")
        .select("clinic_id, name, duration, rate, status, created_by, updated_by")
        .eq("id", created.id)
        .single();
      expect(persisted).toEqual({
        clinic_id: world.clinicId,
        name: "Integ Ultrasound",
        duration: 45,
        rate: 1850.5,
        status: "Active",
        created_by: world.staffId,
        updated_by: world.staffId,
      });
    } finally {
      await world.cleanup();
    }
  }, 20_000);

  it("S2.3.1:T9 [NG] — NG-Auth: createService denies restricted clinic_user lacking service.create in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const admin = createSupabaseAdmin();
      const { count: beforeCount } = await admin
        .from("services")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", world.clinicId);

      await expect(
        callAction(createService({ name: "Blocked Svc", duration: 30, rate: 500 })),
      ).rejects.toThrow(
        'You do not have permission ("service.create") to perform this action.',
      );

      const { count: afterCount } = await admin
        .from("services")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", world.clinicId);
      expect(afterCount).toBe(beforeCount);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.3.2:T6 [OK] — getServices returns clinic services ordered created_at DESC with zero foreign clinic leakage", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      const admin = createSupabaseAdmin();
      const newerId = randomUUID();
      const newerTimestamp = new Date(Date.now() + 10_000).toISOString();
      const { error: insertErr } = await admin.from("services").insert({
        id: newerId,
        clinic_id: worldA.clinicId,
        name: `Newest Service ${worldA.tag}`,
        duration: 20,
        rate: 450,
        status: "Active",
        created_at: newerTimestamp,
        updated_at: newerTimestamp,
      });
      if (insertErr) throw new Error(insertErr.message);

      await worldA.setStaffPermissions(["service.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const list = await callAction(getServices());
      expect(list[0].id).toBe(newerId);
      expect(list.some((s) => s.id === worldA.serviceId)).toBe(true);
      expect(list.some((s) => s.id === worldB.serviceId || s.clinic_id === worldB.clinicId)).toBe(false);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.3.3:T8 [OK] — updateService updates columns and updated_by while preserving status in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const updated = await callAction(updateService(world.serviceId, {
        name: "  Updated Integ Svc  ",
        duration: 60,
        rate: 1499.99,
      }));
      expect(updated.name).toBe("Updated Integ Svc");

      const admin = createSupabaseAdmin();
      const { data: persisted } = await admin
        .from("services")
        .select("name, duration, rate, status, updated_by")
        .eq("id", world.serviceId)
        .single();
      expect(persisted).toEqual({
        name: "Updated Integ Svc",
        duration: 60,
        rate: 1499.99,
        status: "Active",
        updated_by: world.staffId,
      });
    } finally {
      await world.cleanup();
    }
  });

  it("S2.3.3:T9 [NG] — NG-Tenant: foreign clinic updateService leaves target service unchanged in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldB.setStaffPermissions(["service.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      const admin = createSupabaseAdmin();
      const { data: before } = await admin
        .from("services")
        .select("name, duration, rate")
        .eq("id", worldA.serviceId)
        .single();

      await expect(
        callAction(updateService(worldA.serviceId, { name: "Tampered", duration: 99, rate: 1 })),
      ).rejects.toThrow("Service not found or you are not authorized to edit it.");

      const { data: after } = await admin
        .from("services")
        .select("name, duration, rate")
        .eq("id", worldA.serviceId)
        .single();
      expect(after).toEqual(before);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.3.4:T8 [OK] — setServiceStatus transitions Active -> Inactive -> Active in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);
      const admin = createSupabaseAdmin();

      await callAction(setServiceStatus(world.serviceId, "Inactive"));
      const { data: inactiveRow } = await admin
        .from("services")
        .select("status, updated_by")
        .eq("id", world.serviceId)
        .single();
      expect(inactiveRow).toEqual({ status: "Inactive", updated_by: world.staffId });

      await callAction(setServiceStatus(world.serviceId, "Active"));
      const { data: activeRow } = await admin
        .from("services")
        .select("status")
        .eq("id", world.serviceId)
        .single();
      expect(activeRow).toEqual({ status: "Active" });
    } finally {
      await world.cleanup();
    }
  });

  it("S2.3.4:T9 [NG] — NG-Tenant: foreign clinic setServiceStatus leaves target Active in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldB.setStaffPermissions(["service.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      await expect(callAction(setServiceStatus(worldA.serviceId, "Inactive"))).rejects.toThrow(
        "Service not found or you are not authorized to update it.",
      );

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("services")
        .select("status")
        .eq("id", worldA.serviceId)
        .single();
      expect(row?.status).toBe("Active");
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.3.5:T7 [OK] — deleteService deletes service and cascades doctor_branch_services while leaving booking_services snapshot intact", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);
      const admin = createSupabaseAdmin();

      const { data: preBranchSvc } = await admin
        .from("doctor_branch_services")
        .select("id")
        .eq("service_id", world.serviceId);
      const { data: preBookingSvc } = await admin
        .from("booking_services")
        .select("id, service_name")
        .eq("service_id", world.serviceId);
      expect(preBranchSvc!.length).toBeGreaterThan(0);
      expect(preBookingSvc!.length).toBeGreaterThan(0);

      await callAction(deleteService(world.serviceId));

      const [svcAfter, branchSvcAfter, bookingSvcAfter] = await Promise.all([
        admin.from("services").select("id").eq("id", world.serviceId),
        admin.from("doctor_branch_services").select("id").eq("service_id", world.serviceId),
        admin.from("booking_services").select("service_name").eq("booking_id", world.bookingId),
      ]);
      expect(svcAfter.data).toEqual([]);
      expect(branchSvcAfter.data).toEqual([]);
      expect(bookingSvcAfter.data).toEqual([{ service_name: world.serviceName }]);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.3.5:T8 [NG] — NG-Tenant: foreign clinic deleteService preserves target service in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldB.setStaffPermissions(["service.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      await expect(callAction(deleteService(worldA.serviceId))).rejects.toThrow(
        "Service not found or you are not authorized to delete it.",
      );

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("services")
        .select("id")
        .eq("id", worldA.serviceId)
        .maybeSingle();
      expect(row?.id).toBe(worldA.serviceId);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.3.6:T5 [OK] — Postgres allows self-recasing update and same service name across distinct clinics", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["service.create", "service.update"]);
      await worldB.setStaffPermissions(["service.create"]);

      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);
      const recased = await callAction(updateService(worldA.serviceId, {
        name: worldA.serviceName.toLowerCase(),
        duration: 30,
        rate: 850,
      }));
      expect(recased.name).toBe(worldA.serviceName.toLowerCase());

      const dualA = await callAction(createService({
        name: "Consultation Dual",
        duration: 30,
        rate: 750,
      }));

      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);
      const dualB = await callAction(createService({
        name: "Consultation Dual",
        duration: 30,
        rate: 950,
      }));

      expect(dualA.clinic_id).toBe(worldA.clinicId);
      expect(dualB.clinic_id).toBe(worldB.clinicId);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.3.6:T6 [NG] — Postgres rejects case-insensitive duplicate names on createService and cross-service updateService", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.create", "service.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const admin = createSupabaseAdmin();
      const { count: beforeCount } = await admin
        .from("services")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", world.clinicId);

      await expect(
        callAction(createService({
          name: world.serviceName.toUpperCase(),
          duration: 30,
          rate: 600,
        })),
      ).rejects.toThrow("A service with this name already exists.");

      await expect(
        callAction(updateService(world.deletableServiceId, {
          name: world.serviceName.toLowerCase(),
          duration: 30,
          rate: 600,
        })),
      ).rejects.toThrow("A service with this name already exists.");

      const { count: afterCount } = await admin
        .from("services")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", world.clinicId);
      expect(afterCount).toBe(beforeCount);

      const { data: unchangedRow } = await admin
        .from("services")
        .select("name")
        .eq("id", world.deletableServiceId)
        .single();
      expect(unchangedRow?.name).toBe(world.deletableServiceName);
    } finally {
      await world.cleanup();
    }
  });
});
