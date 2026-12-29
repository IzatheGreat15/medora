// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createDoctor,
  deleteDoctor,
  getDoctors,
} from "@/app/(dashboard)/doctors/actions";
import { saveDoctorEdit } from "@/app/(dashboard)/doctors/[id]/edit/actions";
import {
  createService,
  deleteService,
  getServices,
  updateService,
} from "@/app/(dashboard)/services/actions";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("Doctor & Service RBAC integration enforcement (S9.2.1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S9.2.1:T6 [OK] — doctor.view enabled returns clinic doctors from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const doctors = await callAction(getDoctors());
      expect(doctors.some((d) => d.id === world.doctorId && d.name === world.doctorName)).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T8 [NG] — doctor.create disabled rejects and inserts no doctor", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const blockedName = `Dr Blocked ${world.tag}`;
      await expect(
        callAction(createDoctor({
          name: blockedName,
          specialty: "Dermatology",
          email: `dr-blocked-${world.tag}@example.invalid`,
          phone: "09171110002",
          status: "Active",
          branchIds: [],
        })),
      ).rejects.toThrow(/doctor\.create/);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("doctors")
        .select("id")
        .eq("clinic_id", world.clinicId)
        .eq("name", blockedName);
      expect(rows ?? []).toHaveLength(0);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T9 [OK] — doctor.update enabled updates doctor in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await callAction(saveDoctorEdit({
        doctor: {
          id: world.doctorId,
          name: world.doctorName,
          specialty: "Updated Internal Medicine",
          email: `dr-int-${world.tag}@example.invalid`,
          phone: "09171110003",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [
          {
            branchId: world.branchId,
            rules: [
              {
                id: "rule-1",
                selectedDays: ["monday"],
                startTime: "09:00",
                endTime: "12:00",
              },
            ],
          },
        ],
        assignments: [
          {
            branchId: world.branchId,
            serviceId: world.serviceId,
            assigned: true,
            priceOverride: "",
            durationOverride: "",
          },
        ],
      }));

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("doctors")
        .select("specialty")
        .eq("id", world.doctorId)
        .single();
      expect(row?.specialty).toBe("Updated Internal Medicine");
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T10 [NG] — doctor.update disabled rejects and leaves doctor unchanged", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(saveDoctorEdit({
          doctor: {
            id: world.doctorId,
            name: world.doctorName,
            specialty: "Unauthorized Specialty",
            email: `dr-int-${world.tag}@example.invalid`,
            phone: "",
            licenseNumber: "",
            status: "Active",
            bio: "",
          },
          schedules: [],
          assignments: [],
        })),
      ).rejects.toThrow(/doctor\.update/);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("doctors")
        .select("specialty")
        .eq("id", world.doctorId)
        .single();
      expect(row?.specialty).toBe("General Medicine");
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T11 [OK] — doctor.delete enabled deletes doctor from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await callAction(deleteDoctor(world.deletableDoctorId));

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("doctors")
        .select("id")
        .eq("id", world.deletableDoctorId)
        .maybeSingle();
      expect(row).toBeNull();
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T12 [NG] — doctor.delete disabled rejects and retains doctor in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(deleteDoctor(world.deletableDoctorId))).rejects.toThrow(
        /doctor\.delete/,
      );

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("doctors")
        .select("id")
        .eq("id", world.deletableDoctorId)
        .single();
      expect(row?.id).toBe(world.deletableDoctorId);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T13 [OK] — service.view enabled returns clinic services from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const services = await callAction(getServices());
      expect(services.some((s) => s.id === world.serviceId && s.name === world.serviceName)).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T14 [NG] — service.view disabled rejects getServices()", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions([]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(getServices())).rejects.toThrow(/service\.view/);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T15 [OK] — service.create enabled inserts service in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const created = await callAction(createService({
        name: `Int Created Service ${world.tag}`,
        duration: 45,
        rate: 950,
      }));

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("services")
        .select("name, duration, rate")
        .eq("id", created.id)
        .single();
      expect(row).toMatchObject({
        name: `Int Created Service ${world.tag}`,
        duration: 45,
        rate: 950,
      });
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T18 [NG] — service.update disabled rejects and leaves service unchanged", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(updateService(world.serviceId, {
          name: world.serviceName,
          duration: 30,
          rate: 999,
        })),
      ).rejects.toThrow(/service\.update/);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("services")
        .select("rate")
        .eq("id", world.serviceId)
        .single();
      expect(Number(row?.rate)).toBe(850);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T19 [OK] — service.delete enabled deletes service from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await callAction(deleteService(world.deletableServiceId));

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("services")
        .select("id")
        .eq("id", world.deletableServiceId)
        .maybeSingle();
      expect(row).toBeNull();
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T20 [NG] — service.delete disabled rejects and retains service in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["service.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(deleteService(world.deletableServiceId))).rejects.toThrow(
        /service\.delete/,
      );

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("services")
        .select("id")
        .eq("id", world.deletableServiceId)
        .single();
      expect(row?.id).toBe(world.deletableServiceId);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.1:T21 [NG] — service.view only rejects createService and inserts no service row", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    const blockedServiceName = `View-Only Service ${world.tag}`;
    try {
      await world.setStaffPermissions(["service.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(createService({
          name: blockedServiceName,
          duration: 30,
          rate: 500,
        })),
      ).rejects.toThrow(/service\.create/);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("services")
        .select("id")
        .eq("clinic_id", world.clinicId)
        .eq("name", blockedServiceName);
      expect(rows ?? []).toHaveLength(0);
    } finally {
      await world.cleanup();
    }
  });
});
