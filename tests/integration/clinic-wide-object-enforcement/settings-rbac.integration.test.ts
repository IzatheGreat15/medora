// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createClinicRole,
  deleteClinicRole,
  getClinicRoles,
  updateClinicRole,
} from "@/app/(dashboard)/settings/roles/actions";
import {
  createClinicStaff,
  deleteClinicStaff,
  getClinicStaff,
  updateClinicStaff,
} from "@/components/settings/actions";
import {
  getClinicEmailTemplates,
  getClinicSettings,
  saveClinicEmailTemplate,
  saveClinicSettings,
} from "@/components/settings/settings-data-actions";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("Settings, Staff, Role & Email Template RBAC integration enforcement (S9.2.3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S9.2.3:T5 [NG] — role.view disabled rejects getClinicRoles()", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions([]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(getClinicRoles())).rejects.toThrow(/role\.view/);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T6 [OK] — role.view enabled returns clinic roles from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["role.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const roles = await callAction(getClinicRoles());
      expect(roles.some((r) => r.id === world.existingRoleId && r.name === world.existingRoleName)).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T7 [OK] — role.create enabled inserts role in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      // Per S9.1.1 B7, a non-owner may only grant permissions they hold.
      await world.setStaffPermissions(["role.create", "branch.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const roleName = `Int Front Desk ${world.tag}`;
      const created = await callAction(createClinicRole({
        name: roleName,
        permissions: ["branch.view"],
      }));
      expect(created.name).toBe(roleName);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("roles")
        .select("name")
        .eq("id", created.id)
        .single();
      expect(row?.name).toBe(roleName);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T8 [NG] — role.create disabled rejects and inserts no role", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["role.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const blockedName = `Int Blocked Role ${world.tag}`;
      await expect(
        callAction(createClinicRole({ name: blockedName, permissions: ["branch.view"] })),
      ).rejects.toThrow(/role\.create/);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("roles")
        .select("id")
        .eq("clinic_id", world.clinicId)
        .eq("name", blockedName);
      expect(rows ?? []).toHaveLength(0);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T9 [OK] — role.update enabled updates role in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      // Per S9.1.1 B7, a non-owner may only grant permissions they hold.
      await world.setStaffPermissions(["role.update", "branch.view", "branch.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const renamed = `Int Renamed Role ${world.tag}`;
      await callAction(updateClinicRole({
        id: world.existingRoleId,
        name: renamed,
        permissions: ["branch.view", "branch.update"],
      }));

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("roles")
        .select("name")
        .eq("id", world.existingRoleId)
        .single();
      expect(row?.name).toBe(renamed);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T10 [NG] — role.update disabled rejects and leaves role unchanged", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["role.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(updateClinicRole({
          id: world.existingRoleId,
          name: `Denied Rename ${world.tag}`,
          permissions: ["branch.view"],
        })),
      ).rejects.toThrow(/role\.update/);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("roles")
        .select("name")
        .eq("id", world.existingRoleId)
        .single();
      expect(row?.name).toBe(world.existingRoleName);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T11 [OK] — role.delete enabled deletes role from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["role.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await callAction(deleteClinicRole(world.deletableRoleId));

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("roles")
        .select("id")
        .eq("id", world.deletableRoleId)
        .maybeSingle();
      expect(row).toBeNull();
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T12 [NG] — role.delete disabled rejects and retains role in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["role.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(deleteClinicRole(world.deletableRoleId))).rejects.toThrow(
        /role\.delete/,
      );

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("roles")
        .select("id")
        .eq("id", world.deletableRoleId)
        .single();
      expect(row?.id).toBe(world.deletableRoleId);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T13 [OK] — staff.view enabled returns clinic staff from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["staff.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const list = await callAction(getClinicStaff());
      expect(list.some((s) => s.id === world.targetStaffId && s.name === world.targetStaffName)).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T14 [NG] — staff.view disabled rejects getClinicStaff()", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions([]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(getClinicStaff())).rejects.toThrow(/staff\.view/);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T15 [OK] — staff.create enabled creates staff row and queues sink email", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["staff.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const inviteEmail = `int-invited-${world.tag}@example.invalid`;
      const res = await callAction(createClinicStaff({
        name: `Nina Int ${world.tag}`,
        email: inviteEmail,
        roleIds: [],
      }));
      expect(res.success).toBe(true);

      const admin = createSupabaseAdmin();
      const { data: queuedEmail } = await admin
        .from("emails")
        .select("email_type, recipient_email, status")
        .eq("clinic_id", world.clinicId)
        .eq("recipient_email", inviteEmail)
        .eq("email_type", "clinic_account_invitation")
        .single();
      expect(queuedEmail).toMatchObject({
        email_type: "clinic_account_invitation",
        recipient_email: inviteEmail,
        status: "sent",
      });
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T16 [NG] — staff.create disabled rejects and inserts no staff", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["staff.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const admin = createSupabaseAdmin();
      const { count: beforeCount } = await admin
        .from("staff")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", world.clinicId);

      await expect(
        callAction(createClinicStaff({
          name: `Blocked Int ${world.tag}`,
          email: `int-blocked-staff-${world.tag}@example.invalid`,
          roleIds: [],
        })),
      ).rejects.toThrow(/staff\.create/);

      const { count: afterCount } = await admin
        .from("staff")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", world.clinicId);
      expect(afterCount).toBe(beforeCount);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T18 [NG] — staff.update disabled rejects and leaves target staff unchanged", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["staff.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(updateClinicStaff({
          id: world.targetStaffId,
          name: `Blocked Update ${world.tag}`,
          email: `int-target-${world.tag}@example.invalid`,
        })),
      ).rejects.toThrow(/staff\.update/);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("staff")
        .select("first_name, last_name")
        .eq("id", world.targetStaffId)
        .single();
      expect(`${row?.first_name} ${row?.last_name}`).toBe(world.targetStaffName);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T19 [OK] — staff.delete enabled deletes target staff from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["staff.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const res = await callAction(deleteClinicStaff(world.targetStaffId));
      expect(res.success).toBe(true);

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("staff")
        .select("id")
        .eq("id", world.targetStaffId)
        .maybeSingle();
      expect(row).toBeNull();
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T20 [NG] — staff.delete disabled rejects and retains target staff", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["staff.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(deleteClinicStaff(world.targetStaffId))).rejects.toThrow(
        /staff\.delete/,
      );

      const admin = createSupabaseAdmin();
      const { data: row } = await admin
        .from("staff")
        .select("id")
        .eq("id", world.targetStaffId)
        .single();
      expect(row?.id).toBe(world.targetStaffId);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T21 [OK] — email_template.view enabled returns templates including booking_approved", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["email_template.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const templates = await callAction(getClinicEmailTemplates());
      expect(templates.some((t) => t.code === "booking_approved")).toBe(true);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T22 [NG] — email_template.view disabled rejects getClinicEmailTemplates()", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions([]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(callAction(getClinicEmailTemplates())).rejects.toThrow(
        /email_template\.view/,
      );
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T24 [NG] — email_template.update disabled rejects and inserts no clinic template override", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["email_template.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(saveClinicEmailTemplate({
          code: "booking_approved",
          subject: `Blocked Subject ${world.tag}`,
          body: "<p>Blocked</p>",
        })),
      ).rejects.toThrow(/email_template\.update/);

      const admin = createSupabaseAdmin();
      const { data: rows } = await admin
        .from("email_templates")
        .select("id")
        .eq("clinic_id", world.clinicId);
      expect(rows ?? []).toHaveLength(0);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T25 [OK] — clinic_settings.view enabled returns clinicName from Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["clinic_settings.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      const settings = await callAction(getClinicSettings());
      expect(settings.clinicName).toBe(world.clinicName);
    } finally {
      await world.cleanup();
    }
  });

  it("S9.2.3:T31 [NG] — clinic_settings.view only rejects saveClinicSettings and leaves clinics row unchanged in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["clinic_settings.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext as never);

      await expect(
        callAction(saveClinicSettings({
          clinicName: `Unauthorized Rename ${world.tag}`,
          clinicEmail: "",
          clinicPhone: "",
          clinicWebsiteUrl: "",
          clinicContactUrl: "",
          logoFile: null,
          removeLogo: false,
          emailHeaderImageFile: null,
          removeEmailHeaderImage: false,
          notifications: { appointment_reminder: true },
          reminderDays: 2,
        })),
      ).rejects.toThrow(/clinic_settings\.update/);

      const admin = createSupabaseAdmin();
      const { data: clinicRow } = await admin
        .from("clinics")
        .select("name")
        .eq("id", world.clinicId)
        .single();
      expect(clinicRow?.name).toBe(world.clinicName);
    } finally {
      await world.cleanup();
    }
  });
});
