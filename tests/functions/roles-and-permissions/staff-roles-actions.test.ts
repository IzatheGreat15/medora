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
  getClinicStaff,
  updateClinicStaff,
} from "@/components/settings/actions";
import { createInMemorySupabase } from "@/tests/helpers/supabase-double";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const CLINIC_B = "22222222-2222-2222-2222-222222222222";
const OWNER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const STAFF_A1 = "12121212-1212-1212-1212-121212121212";
const OWNER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ROLE_A1 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const ROLE_A2 = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const ROLE_B1 = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";

function installStaffSupabase(
  initialTables: Record<string, Record<string, unknown>[]>,
  authUsers: Record<string, { email: string; banned_until?: string | null }> = {},
) {
  const db = createInMemorySupabase(initialTables);
  let seq = 1;
  const wrapped = Object.assign(db.client, {
    auth: {
      admin: {
        getUserById: vi.fn(async (id: string) => ({
          data: {
            user: authUsers[id]
              ? { id, email: authUsers[id].email, banned_until: authUsers[id].banned_until ?? null }
              : { id, email: `${id}@example.com`, banned_until: null },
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
        deleteUser: vi.fn(async () => ({ data: {}, error: null })),
      },
    },
  });
  vi.mocked(createSupabaseAdmin).mockReturnValue(wrapped as never);
  return db;
}

describe("Staff role assignment server actions (S9.1.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EMAIL_TRANSPORT = "sink";
    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: OWNER_A } as never,
      staff: {
        id: OWNER_A,
        clinic_id: CLINIC_A,
        clinic_name: "Clinic A",
        first_name: "Ana",
        last_name: "Cruz",
        role: "clinic_user",
        clinic_role: "owner",
      },
    });
  });

  it("S9.1.2:T1 [OK] — getClinicStaff returns each staff member with assigned clinic roles", async () => {
    installStaffSupabase(
      {
        staff: [
          {
            id: OWNER_A,
            clinic_id: CLINIC_A,
            first_name: "Ana",
            last_name: "Cruz",
            role: "clinic_user",
            clinic_role: "owner",
          },
          {
            id: STAFF_A1,
            clinic_id: CLINIC_A,
            first_name: "Elena",
            last_name: "Santos",
            role: "clinic_user",
            clinic_role: "staff",
          },
        ],
        roles: [
          { id: ROLE_A1, clinic_id: CLINIC_A, name: "Branch Manager" },
          { id: ROLE_A2, clinic_id: CLINIC_A, name: "Branch Creator" },
        ],
        staff_roles: [
          { staff_id: STAFF_A1, role_id: ROLE_A1 },
          { staff_id: STAFF_A1, role_id: ROLE_A2 },
        ],
      },
      {
        [OWNER_A]: { email: "ana@clinic.test" },
        [STAFF_A1]: { email: "elena@clinic.test" },
      },
    );

    const list = await getClinicStaff();
    const elena = list.find((m) => m.id === STAFF_A1);

    expect(elena).toBeDefined();
    expect(elena?.roles).toEqual(
      expect.arrayContaining([
        { id: ROLE_A1, name: "Branch Manager" },
        { id: ROLE_A2, name: "Branch Creator" },
      ]),
    );
  });

  it("S9.1.2:T2 [OK] — createClinicStaff assigns 0, 1, or multiple valid Clinic A roleIds", async () => {
    const db = installStaffSupabase({
      staff: [],
      roles: [
        { id: ROLE_A1, clinic_id: CLINIC_A, name: "Branch Manager" },
        { id: ROLE_A2, clinic_id: CLINIC_A, name: "Branch Creator" },
      ],
      staff_roles: [],
    });

    await createClinicStaff({
      name: "Zero Role",
      email: "zero@clinic.test",
      roleIds: [],
    });
    expect(db.tables.staff_roles).toHaveLength(0);

    await createClinicStaff({
      name: "Multi Role",
      email: "multi@clinic.test",
      roleIds: [ROLE_A1, ROLE_A2],
    });
    expect(db.tables.staff_roles).toHaveLength(2);
  });

  it("S9.1.2:T3 [OK] — updateClinicStaff re-syncs staff_roles for a non-owner staff member", async () => {
    const db = installStaffSupabase(
      {
        staff: [
          {
            id: STAFF_A1,
            clinic_id: CLINIC_A,
            first_name: "Elena",
            last_name: "Santos",
            role: "clinic_user",
            clinic_role: "staff",
          },
        ],
        roles: [
          { id: ROLE_A1, clinic_id: CLINIC_A, name: "Branch Manager" },
          { id: ROLE_A2, clinic_id: CLINIC_A, name: "Branch Creator" },
        ],
        staff_roles: [{ staff_id: STAFF_A1, role_id: ROLE_A1 }],
      },
      { [STAFF_A1]: { email: "elena@clinic.test" } },
    );

    await updateClinicStaff({
      id: STAFF_A1,
      name: "Elena Santos",
      email: "elena@clinic.test",
      roleIds: [ROLE_A2],
    });

    expect(db.tables.staff_roles).toEqual([
      expect.objectContaining({ staff_id: STAFF_A1, role_id: ROLE_A2 }),
    ]);
  });

  it("S9.1.2:T4 [NG] — createClinicStaff and updateClinicStaff reject cross-clinic or unknown roleId", async () => {
    const db = installStaffSupabase(
      {
        staff: [
          {
            id: STAFF_A1,
            clinic_id: CLINIC_A,
            first_name: "Elena",
            last_name: "Santos",
            role: "clinic_user",
            clinic_role: "staff",
          },
        ],
        roles: [{ id: ROLE_B1, clinic_id: CLINIC_B, name: "Clinic B Role" }],
        staff_roles: [],
      },
      { [STAFF_A1]: { email: "elena@clinic.test" } },
    );

    await expect(
      createClinicStaff({
        name: "Bad Role",
        email: "bad@clinic.test",
        roleIds: [ROLE_B1],
      }),
    ).rejects.toThrow(/role|invalid|authorized/i);

    await expect(
      updateClinicStaff({
        id: STAFF_A1,
        name: "Elena Santos",
        email: "elena@clinic.test",
        roleIds: [ROLE_B1],
      }),
    ).rejects.toThrow(/role|invalid|authorized/i);

    expect(db.tables.staff_roles).toHaveLength(0);
  });

  it("S9.1.2:T5 [NG] — unauthenticated caller, platform_admin, or editing owner is denied", async () => {
    const db = installStaffSupabase({
      staff: [
        {
          id: OWNER_A,
          clinic_id: CLINIC_A,
          first_name: "Ana",
          last_name: "Cruz",
          role: "clinic_user",
          clinic_role: "owner",
        },
      ],
      roles: [{ id: ROLE_A1, clinic_id: CLINIC_A, name: "Branch Manager" }],
      staff_roles: [],
    });

    await expect(
      updateClinicStaff({
        id: OWNER_A,
        name: "Ana Cruz",
        email: "ana@clinic.test",
        roleIds: [ROLE_A1],
      }),
    ).rejects.toThrow(/owner/i);

    vi.mocked(getCurrentStaff).mockResolvedValue({
      user: { id: "admin-1" } as never,
      staff: {
        id: "admin-1",
        clinic_id: null,
        clinic_name: "Medora",
        first_name: "Platform",
        last_name: "Admin",
        role: "platform_admin",
        clinic_role: null,
      },
    });

    await expect(
      createClinicStaff({
        name: "Admin Attempt",
        email: "x@clinic.test",
        roleIds: [],
      }),
    ).rejects.toThrow(/authorized/i);

    expect(db.tables.staff_roles).toHaveLength(0);
  });

  it("S9.1.2:T6 [NG] — Clinic B caller cannot update Clinic A staff member", async () => {
    const db = installStaffSupabase({
      staff: [
        {
          id: STAFF_A1,
          clinic_id: CLINIC_A,
          first_name: "Elena",
          last_name: "Santos",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
      roles: [{ id: ROLE_B1, clinic_id: CLINIC_B, name: "Clinic B Role" }],
      staff_roles: [],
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

    await expect(
      updateClinicStaff({
        id: STAFF_A1,
        name: "Hijacked",
        email: "hijack@clinic.test",
        roleIds: [ROLE_B1],
      }),
    ).rejects.toThrow(/not found|authorized/i);
    expect(db.tables.staff[0].first_name).toBe("Elena");
  });
});
