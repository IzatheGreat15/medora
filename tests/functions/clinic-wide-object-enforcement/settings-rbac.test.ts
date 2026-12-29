// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/email/send-email", () => ({
  getEmailTemplate: vi.fn().mockResolvedValue({ id: "tpl-invite" }),
  sendEmail: vi.fn().mockResolvedValue({ id: "email-1" }),
}));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createClinicStaff,
  deleteClinicStaff,
  getClinicStaff,
  updateClinicStaff,
  updateClinicStaffStatus,
} from "@/components/settings/actions";
import {
  createClinicRole,
  deleteClinicRole,
  getClinicRoles,
  updateClinicRole,
} from "@/app/(dashboard)/settings/roles/actions";
import { resetEmailTemplate } from "@/components/settings/email-templates/actions";
import {
  getClinicEmailTemplates,
  getClinicSettings,
  resetClinicEmailTemplate,
  saveClinicEmailTemplate,
  saveClinicSettings,
} from "@/components/settings/settings-data-actions";
import { createInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const CLINIC_B = "22222222-2222-2222-2222-222222222222";
const OWNER_A = "00000000-0000-0000-0000-000000000001";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TARGET_A = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const OWNER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ROLE_ADMIN = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const ROLE_OTHER = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";

function installSettingsSupabase(
  initialTables: Record<string, Record<string, unknown>[]>,
) {
  const db = createInMemorySupabase(initialTables);
  let seq = 1;
  const authUsers: Record<string, { email: string; banned_until?: string | null }> = {
    [OWNER_A]: { email: "owner@clinic.test", banned_until: null },
    [STAFF_A]: { email: "elena@clinic.test", banned_until: null },
    [TARGET_A]: { email: "target@clinic.test", banned_until: null },
  };

  const wrapped = Object.assign(db.client, {
    auth: {
      admin: {
        getUserById: vi.fn(async (id: string) => ({
          data: {
            user: authUsers[id]
              ? { id, email: authUsers[id].email, banned_until: authUsers[id].banned_until ?? null, user_metadata: {} }
              : { id, email: `${id}@clinic.test`, banned_until: null, user_metadata: {} },
          },
          error: null,
        })),
        createUser: vi.fn(async ({ email }: { email: string }) => {
          const id = `new-staff-${seq++}`;
          authUsers[id] = { email, banned_until: null };
          return { data: { user: { id, email } }, error: null };
        }),
        updateUserById: vi.fn(async (id: string, attrs: { email?: string }) => {
          if (attrs.email && authUsers[id]) authUsers[id].email = attrs.email;
          return { data: { user: { id, email: attrs.email } }, error: null };
        }),
        deleteUser: vi.fn(async (id: string) => {
          db.tables.staff = (db.tables.staff ?? []).filter((s) => s.id !== id);
          return { data: {}, error: null };
        }),
      },
    },
    storage: {
      from: vi.fn(() => ({
        getPublicUrl: vi.fn(() => ({ data: { publicUrl: "" } })),
      })),
    },
  });
  vi.mocked(createSupabaseAdmin).mockReturnValue(wrapped as never);
  return db;
}

describe("Settings, Staff, Roles & Email Template RBAC enforcement (S9.2.3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EMAIL_TRANSPORT = "sink";
    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: STAFF_A } as never,
      staff: {
        id: STAFF_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Elena",
        last_name: "Santos",
        role: "clinic_user",
        clinic_role: "staff",
      },
    });
  });

  it("S9.2.3:T1 [OK] — staff holding staff.* and role.* permissions can manage staff and subset roles while preserving owner protections", async () => {
    const db = installSettingsSupabase({
      roles: [
        { id: ROLE_ADMIN, clinic_id: CLINIC_A, name: "Settings Admin" },
        { id: ROLE_OTHER, clinic_id: CLINIC_A, name: "Editable Role" },
      ],
      role_permissions: [
        { role_id: ROLE_ADMIN, permission_key: "staff.view" },
        { role_id: ROLE_ADMIN, permission_key: "staff.create" },
        { role_id: ROLE_ADMIN, permission_key: "staff.update" },
        { role_id: ROLE_ADMIN, permission_key: "staff.delete" },
        { role_id: ROLE_ADMIN, permission_key: "role.view" },
        { role_id: ROLE_ADMIN, permission_key: "role.create" },
        { role_id: ROLE_ADMIN, permission_key: "role.update" },
        { role_id: ROLE_ADMIN, permission_key: "role.delete" },
        { role_id: ROLE_OTHER, permission_key: "staff.view" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_ADMIN }],
      staff: [
        {
          id: OWNER_A,
          clinic_id: CLINIC_A,
          first_name: "Owner",
          last_name: "User",
          role: "clinic_user",
          clinic_role: "owner",
        },
        {
          id: STAFF_A,
          clinic_id: CLINIC_A,
          first_name: "Elena",
          last_name: "Santos",
          role: "clinic_user",
          clinic_role: "staff",
        },
        {
          id: TARGET_A,
          clinic_id: CLINIC_A,
          first_name: "Carlos",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
    });

    const staffList = await callAction(getClinicStaff());
    expect(staffList).toHaveLength(3);

    const createdStaff = await callAction(createClinicStaff({
      name: "Nina Cruz",
      email: "nina@clinic.test",
      roleIds: [],
    }));
    expect(createdStaff.success).toBe(true);

    const updatedStaff = await callAction(updateClinicStaff({
      id: TARGET_A,
      name: "Carlos Updated",
      email: "target@clinic.test",
    }));
    expect(updatedStaff.success).toBe(true);

    // Owner account protections remain enforced
    await expect(
      callAction(updateClinicStaff({
        id: OWNER_A,
        name: "Owner Renamed",
        email: "owner@clinic.test",
      })),
    ).rejects.toThrow(/owner/i);
    await expect(
      callAction(updateClinicStaffStatus({ id: OWNER_A, status: "Inactive" })),
    ).rejects.toThrow(/owner/i);
    await expect(callAction(deleteClinicStaff(OWNER_A))).rejects.toThrow(/owner/i);

    const deletedStaff = await callAction(deleteClinicStaff(TARGET_A));
    expect(deletedStaff.success).toBe(true);

    const roleList = await callAction(getClinicRoles());
    expect(roleList).toHaveLength(2);

    // Non-owner creates a role with a subset of permissions they hold
    const newRole = await callAction(createClinicRole({
      name: "Staff Viewer",
      permissions: ["staff.view"],
    }));
    expect(newRole.name).toBe("Staff Viewer");

    await callAction(updateClinicRole({
      id: ROLE_OTHER,
      name: "Renamed Role",
      permissions: ["staff.view"],
    }));
    expect(db.tables.roles.find((r) => r.id === ROLE_OTHER)?.name).toBe("Renamed Role");

    await callAction(deleteClinicRole(ROLE_OTHER));
    expect(db.tables.roles.some((r) => r.id === ROLE_OTHER)).toBe(false);
  });

  it("S9.2.3:T2 [OK] — staff holding email_template.* and clinic_settings.* can read and update templates and settings", async () => {
    const db = installSettingsSupabase({
      roles: [{ id: ROLE_ADMIN, clinic_id: CLINIC_A, name: "Settings Editor" }],
      role_permissions: [
        { role_id: ROLE_ADMIN, permission_key: "email_template.view" },
        { role_id: ROLE_ADMIN, permission_key: "email_template.update" },
        { role_id: ROLE_ADMIN, permission_key: "clinic_settings.view" },
        { role_id: ROLE_ADMIN, permission_key: "clinic_settings.update" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_ADMIN }],
      email_templates: [
        {
          id: "tpl-1",
          clinic_id: null,
          code: "booking_approved",
          name: "Booking Approved",
          description: "Default",
          subject: "Default Subject",
          body: "<p>Default</p>",
          is_active: true,
        },
      ],
      clinics: [
        {
          id: CLINIC_A,
          name: "Clinic A",
          contact_email: "hello@clinic.test",
          phone: "09170000000",
          website_url: "",
          contact_url: "",
          logo_url: "",
          email_header_image_url: "",
        },
      ],
      clinic_settings: [],
    });

    const templates = await callAction(getClinicEmailTemplates());
    expect(templates).toHaveLength(1);

    const savedTemplate = await callAction(saveClinicEmailTemplate({
      code: "booking_approved",
      subject: "Custom Subject",
      body: "<p>Custom Body</p>",
    }));
    expect(savedTemplate.subject).toBe("Custom Subject");
    expect(db.tables.email_templates).toHaveLength(2);

    const settings = await callAction(getClinicSettings());
    expect(settings.clinicName).toBe("Clinic A");

    await callAction(saveClinicSettings({
      clinicName: "Clinic A Updated",
      clinicEmail: "hello@clinic.test",
      clinicPhone: "09170000000",
      clinicWebsiteUrl: "",
      clinicContactUrl: "",
      logoFile: null,
      removeLogo: false,
      emailHeaderImageFile: null,
      removeEmailHeaderImage: false,
      notifications: {},
      reminderDays: 2,
    }));
    expect(db.tables.clinics[0].name).toBe("Clinic A Updated");
  });

  it("S9.2.3:T3 [NG] — staff lacking staff.* or role.* is denied across staff and role actions", async () => {
    const db = installSettingsSupabase({
      roles: [{ id: ROLE_OTHER, clinic_id: CLINIC_A, name: "Existing Role" }],
      role_permissions: [],
      staff_roles: [],
      staff: [
        {
          id: TARGET_A,
          clinic_id: CLINIC_A,
          first_name: "Carlos",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
    });

    await expect(callAction(getClinicStaff())).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(createClinicStaff({ name: "Blocked", email: "blocked@clinic.test" })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(updateClinicStaff({ id: TARGET_A, name: "Blocked", email: "target@clinic.test" })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(updateClinicStaffStatus({ id: TARGET_A, status: "Inactive" })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(deleteClinicStaff(TARGET_A))).rejects.toThrow(/authorized|permission/i);

    await expect(callAction(getClinicRoles())).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(createClinicRole({ name: "Blocked", permissions: ["branch.view"] })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(updateClinicRole({ id: ROLE_OTHER, name: "Blocked", permissions: [] })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(deleteClinicRole(ROLE_OTHER))).rejects.toThrow(/authorized|permission/i);
    expect(db.tables.roles).toHaveLength(1);
    expect(db.tables.staff).toHaveLength(1);
  });

  it("S9.2.3:T4 [NG] — staff lacking email_template.* or clinic_settings.* is denied across template and settings actions", async () => {
    const db = installSettingsSupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      email_templates: [],
      clinics: [
        {
          id: CLINIC_A,
          name: "Clinic A",
          email: "hello@clinic.test",
        },
      ],
    });

    await expect(callAction(getClinicEmailTemplates())).rejects.toThrow(
      /authorized|permission/i,
    );
    await expect(
      callAction(saveClinicEmailTemplate({
        code: "booking_approved",
        subject: "Blocked",
        body: "<p>Blocked</p>",
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(getClinicSettings())).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(saveClinicSettings({
        clinicName: "Hijacked",
        clinicEmail: "hello@clinic.test",
        clinicPhone: "09170000000",
        clinicWebsiteUrl: "",
        clinicContactUrl: "",
        logoFile: null,
        removeLogo: false,
        emailHeaderImageFile: null,
        removeEmailHeaderImage: false,
        notifications: {},
        reminderDays: 1,
      })),
    ).rejects.toThrow(/authorized|permission/i);
    expect(db.tables.clinics[0].name).toBe("Clinic A");
    expect(db.tables.email_templates).toHaveLength(0);
  });

  it("S9.2.3:T32 [NG] — non-owner escalation and *.view wrong-permission callers are denied across settings modules", async () => {
    const db = installSettingsSupabase({
      roles: [
        { id: ROLE_ADMIN, clinic_id: CLINIC_A, name: "Viewer Only" },
        { id: ROLE_OTHER, clinic_id: CLINIC_A, name: "Target Role" },
      ],
      role_permissions: [
        { role_id: ROLE_ADMIN, permission_key: "staff.view" },
        { role_id: ROLE_ADMIN, permission_key: "role.view" },
        { role_id: ROLE_ADMIN, permission_key: "role.create" },
        { role_id: ROLE_ADMIN, permission_key: "email_template.view" },
        { role_id: ROLE_ADMIN, permission_key: "clinic_settings.view" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_ADMIN }],
      staff: [
        {
          id: TARGET_A,
          clinic_id: CLINIC_A,
          first_name: "Carlos",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
      clinics: [{ id: CLINIC_A, name: "Clinic A" }],
      email_templates: [
        {
          id: "tpl-1",
          clinic_id: null,
          code: "booking_approved",
          name: "Booking Approved",
          description: "Default",
          is_active: true,
        },
      ],
    });

    // Privilege escalation: non-owner holds role.create but NOT branch.view
    await expect(
      callAction(createClinicRole({ name: "Escalated", permissions: ["branch.view"] })),
    ).rejects.toThrow(/cannot grant permissions you do not hold/i);

    // Wrong-permission (*.view calling mutations)
    await expect(
      callAction(createClinicStaff({ name: "Blocked", email: "blocked@clinic.test" })),
    ).rejects.toThrow(/staff\.create/);
    await expect(
      callAction(updateClinicStaff({ id: TARGET_A, name: "Blocked", email: "target@clinic.test" })),
    ).rejects.toThrow(/staff\.update/);
    await expect(callAction(deleteClinicStaff(TARGET_A))).rejects.toThrow(/staff\.delete/);
    await expect(
      callAction(updateClinicRole({ id: ROLE_OTHER, name: "Blocked", permissions: [] })),
    ).rejects.toThrow(/role\.update/);
    await expect(callAction(deleteClinicRole(ROLE_OTHER))).rejects.toThrow(/role\.delete/);
    await expect(
      callAction(saveClinicEmailTemplate({
        code: "booking_approved",
        subject: "Blocked",
        body: "<p>Blocked</p>",
      })),
    ).rejects.toThrow(/email_template\.update/);
    await expect(
      callAction(saveClinicSettings({
        clinicName: "Blocked",
        clinicEmail: "",
        clinicPhone: "",
        clinicWebsiteUrl: "",
        clinicContactUrl: "",
        logoFile: null,
        removeLogo: false,
        emailHeaderImageFile: null,
        removeEmailHeaderImage: false,
        notifications: {},
        reminderDays: 1,
      })),
    ).rejects.toThrow(/clinic_settings\.update/);

    expect(db.tables.roles).toHaveLength(2);
    expect(db.tables.clinics[0].name).toBe("Clinic A");
  });

  it("S9.2.3:T33 [NG] — NG-Tenant: Clinic B caller cannot mutate Clinic A staff, roles, templates, or clinic settings", async () => {
    const db = installSettingsSupabase({
      roles: [{ id: ROLE_OTHER, clinic_id: CLINIC_A, name: "Clinic A Role" }],
      role_permissions: [{ role_id: ROLE_OTHER, permission_key: "branch.view" }],
      staff_roles: [{ staff_id: TARGET_A, role_id: ROLE_OTHER }],
      staff: [
        {
          id: TARGET_A,
          clinic_id: CLINIC_A,
          first_name: "Carlos",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
      clinics: [
        {
          id: CLINIC_A,
          name: "Clinic A",
          contact_email: "a@clinic.test",
          logo_url: null,
          email_header_image_url: null,
        },
        {
          id: CLINIC_B,
          name: "Clinic B",
          contact_email: "b@clinic.test",
          logo_url: null,
          email_header_image_url: null,
        },
      ],
      clinic_settings: [
        {
          clinic_id: CLINIC_A,
          notification_preferences: { booking_confirmed: true },
          reminder_days: 1,
        },
      ],
      email_templates: [
        {
          id: "tpl-global",
          clinic_id: null,
          code: "booking_approved",
          name: "Booking Approved",
          description: "Default",
          subject: "Global",
          body: "<p>Global</p>",
          is_active: true,
        },
        {
          id: "tpl-clinic-a",
          clinic_id: CLINIC_A,
          code: "booking_approved",
          name: "Booking Approved",
          description: "Clinic A Custom",
          subject: "Clinic A Subject",
          body: "<p>Clinic A</p>",
          is_active: true,
        },
      ],
    });

    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: OWNER_B } as never,
      staff: {
        id: OWNER_B,
        clinic_id: CLINIC_B,
        clinic_name: "Clinic B",
        first_name: "Ben",
        last_name: "Lee",
        role: "clinic_user",
        clinic_role: "owner",
      },
    });

    // Cross-clinic staff actions
    await expect(
      callAction(updateClinicStaff({
        id: TARGET_A,
        name: "Hijacked",
        email: "hijack@clinic.test",
      })),
    ).rejects.toThrow(/not found/i);
    await expect(
      callAction(updateClinicStaffStatus({ id: TARGET_A, status: "Inactive" })),
    ).rejects.toThrow(/not found/i);
    await expect(callAction(deleteClinicStaff(TARGET_A))).rejects.toThrow(/not found/i);

    // Cross-clinic role actions
    await expect(
      callAction(updateClinicRole({
        id: ROLE_OTHER,
        name: "Hijacked Role",
        permissions: [],
      })),
    ).rejects.toThrow(/not found/i);
    await expect(callAction(deleteClinicRole(ROLE_OTHER))).rejects.toThrow(/not found/i);

    // Email template & clinic settings actions scope strictly to caller's Clinic B
    await resetEmailTemplate("booking_approved");
    await callAction(resetClinicEmailTemplate("booking_approved"));
    await callAction(saveClinicEmailTemplate({
      code: "booking_approved",
      subject: "Clinic B Subject",
      body: "<p>Clinic B</p>",
    }));
    await callAction(saveClinicSettings({
      clinicName: "Clinic B Renamed",
      clinicEmail: "b@clinic.test",
      clinicPhone: "",
      clinicWebsiteUrl: "",
      clinicContactUrl: "",
      logoFile: null,
      removeLogo: false,
      emailHeaderImageFile: null,
      removeEmailHeaderImage: false,
      notifications: { booking_confirmed: false },
      reminderDays: 3,
    }));

    expect(db.tables.staff.find((s) => s.id === TARGET_A)?.first_name).toBe("Carlos");
    expect(db.tables.roles.find((r) => r.id === ROLE_OTHER)?.name).toBe("Clinic A Role");
    expect(
      db.tables.email_templates.find((t) => t.id === "tpl-clinic-a")?.subject,
    ).toBe("Clinic A Subject");
    expect(db.tables.clinics.find((c) => c.id === CLINIC_A)?.name).toBe("Clinic A");
    expect(
      db.tables.clinic_settings.find((s) => s.clinic_id === CLINIC_A)?.reminder_days,
    ).toBe(1);
  });
});
