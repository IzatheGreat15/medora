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
import { getClinicStaff } from "@/components/settings/actions";
import {
  createClinicRole,
  getClinicRoles,
} from "@/app/(dashboard)/settings/roles/actions";
import {
  getClinicEmailTemplates,
  getClinicSettings,
  saveClinicSettings,
} from "@/components/settings/settings-data-actions";
import { createInMemorySupabase } from "@/tests/helpers/supabase-double";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROLE_ADMIN = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

function installSettingsSupabase(
  initialTables: Record<string, Record<string, unknown>[]>,
) {
  const db = createInMemorySupabase(initialTables);
  const wrapped = Object.assign(db.client, {
    auth: {
      admin: {
        getUserById: vi.fn(async (id: string) => ({
          data: {
            user: { id, email: "elena@clinic.test", banned_until: null },
          },
          error: null,
        })),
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

  it("S9.2.3:T1 [OK] — staff holding staff.view and role.* permissions can manage staff and roles", async () => {
    installSettingsSupabase({
      roles: [{ id: ROLE_ADMIN, clinic_id: CLINIC_A, name: "Settings Admin" }],
      role_permissions: [
        { role_id: ROLE_ADMIN, permission_key: "staff.view" },
        { role_id: ROLE_ADMIN, permission_key: "role.view" },
        { role_id: ROLE_ADMIN, permission_key: "role.create" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_ADMIN }],
      staff: [
        {
          id: STAFF_A,
          clinic_id: CLINIC_A,
          first_name: "Elena",
          last_name: "Santos",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
    });

    const staffList = await getClinicStaff();
    expect(staffList).toHaveLength(1);

    const roleList = await getClinicRoles();
    expect(roleList).toHaveLength(1);

    const newRole = await createClinicRole({
      name: "Viewer",
      permissions: ["branch.view"],
    });
    expect(newRole.name).toBe("Viewer");
  });

  it("S9.2.3:T2 [OK] — staff holding email_template.view and clinic_settings.* can read and update settings", async () => {
    const db = installSettingsSupabase({
      roles: [{ id: ROLE_ADMIN, clinic_id: CLINIC_A, name: "Settings Editor" }],
      role_permissions: [
        { role_id: ROLE_ADMIN, permission_key: "email_template.view" },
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

    const templates = await getClinicEmailTemplates();
    expect(templates).toHaveLength(1);

    const settings = await getClinicSettings();
    expect(settings.clinicName).toBe("Clinic A");

    await saveClinicSettings({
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
    });
    expect(db.tables.clinics[0].name).toBe("Clinic A Updated");
  });

  it("S9.2.3:T3 [NG] — staff lacking staff.* or role.* is denied across staff and role actions", async () => {
    const db = installSettingsSupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      staff: [],
    });

    await expect(getClinicStaff()).rejects.toThrow(/authorized|permission/i);
    await expect(getClinicRoles()).rejects.toThrow(/authorized|permission/i);
    await expect(
      createClinicRole({ name: "Blocked", permissions: ["branch.view"] }),
    ).rejects.toThrow(/authorized|permission/i);
    expect(db.tables.roles).toHaveLength(0);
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

    await expect(getClinicEmailTemplates()).rejects.toThrow(
      /authorized|permission/i,
    );
    await expect(getClinicSettings()).rejects.toThrow(/authorized|permission/i);
    await expect(
      saveClinicSettings({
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
      }),
    ).rejects.toThrow(/authorized|permission/i);
    expect(db.tables.clinics[0].name).toBe("Clinic A");
  });
});
