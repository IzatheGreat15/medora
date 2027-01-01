// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { getAuditLogs } from "@/app/(dashboard)/settings/audit-logs/actions";
import { DEFAULT_ACTION_ERROR_MESSAGE } from "@/lib/actions/result";
import type { User } from "@supabase/supabase-js";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { PermissionKey } from "@/lib/auth/permissions";
import { callAction } from "@/tests/helpers/action-result";

type Session = Awaited<ReturnType<typeof getCurrentStaff>>;
import {
  installInMemorySupabase,
  type DoubleOptions,
  type QueryCall,
  type Row,
} from "@/tests/helpers/supabase-double";

const CLINIC_A = "11111111-1111-4111-8111-111111111111";
const CLINIC_B = "22222222-2222-4222-8222-222222222222";
const STAFF_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER_B = "b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0";
const ADMIN_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ROLE_B = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const staffRows: Row[] = [
  { id: STAFF_A, clinic_id: CLINIC_A, first_name: "Andres", last_name: "Clinica", role: "clinic_user", clinic_role: "staff" },
  { id: STAFF_B, clinic_id: CLINIC_B, first_name: "Bea", last_name: "Santos", role: "clinic_user", clinic_role: "staff" },
  { id: OWNER_B, clinic_id: CLINIC_B, first_name: "Olivia", last_name: "Reyes", role: "clinic_user", clinic_role: "owner" },
  { id: ADMIN_ID, clinic_id: null, first_name: "Pia", last_name: "Admin", role: "platform_admin", clinic_role: null },
];

let seq = 0;
function auditRow(overrides: Row): Row {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    clinic_id: CLINIC_B,
    actor_staff_id: OWNER_B,
    actor_role: "clinic_user",
    actor_clinic_role: "owner",
    action: "update",
    table_name: "branches",
    record_id: `record-${seq}`,
    changes: { old: { address: "1 Old St" }, new: { address: "2 New St" } },
    via_admin_override: false,
    created_at: new Date(Date.UTC(2027, 0, 1, 0, seq)).toISOString(),
    ...overrides,
  };
}

function signInAsStaffB() {
  vi.mocked(getCurrentStaff).mockResolvedValue({
    user: { id: STAFF_B } as User,
    staff: {
      id: STAFF_B,
      clinic_id: CLINIC_B,
      clinic_name: "Clinic B",
      first_name: "Bea",
      last_name: "Santos",
      role: "clinic_user",
      clinic_role: "staff",
    },
  });
}

function installAuditDb(
  auditLogs: Row[],
  permissions: PermissionKey[] = ["audit_log.view"],
  options: DoubleOptions = {},
) {
  return installInMemorySupabase(
    {
      staff: staffRows,
      roles: [{ id: ROLE_B, clinic_id: CLINIC_B, name: "Auditor" }],
      role_permissions: permissions.map((permission_key) => ({
        role_id: ROLE_B,
        permission_key,
      })),
      staff_roles: [{ staff_id: STAFF_B, role_id: ROLE_B }],
      audit_logs: auditLogs,
    },
    options,
  );
}

function auditSelects(calls: QueryCall[]) {
  return calls.filter((c) => c.table === "audit_logs" && c.operation === "select");
}

describe("getAuditLogs (S3.4.1, S3.4.2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seq = 0;
    signInAsStaffB();
  });

  it("S3.4.1:T8 [OK] — returns own-clinic entries newest first, 50 per page, with the total count", async () => {
    const rows = Array.from({ length: 120 }, () => auditRow({}));
    const db = installAuditDb(rows);
    const newestFirst = [...rows].reverse().map((r) => r.id);

    const page1 = await callAction(getAuditLogs({ page: 1 }));
    const page2 = await callAction(getAuditLogs({ page: 2 }));

    expect(page1.pageSize).toBe(50);
    expect(page1.total).toBe(120);
    expect(page1.page).toBe(1);
    expect(page1.entries.map((e) => e.id)).toEqual(newestFirst.slice(0, 50));
    expect(page2.page).toBe(2);
    expect(page2.entries.map((e) => e.id)).toEqual(newestFirst.slice(50, 100));

    const select = auditSelects(db.calls)[0];
    expect(select.filters).toContainEqual(["eq", "clinic_id", CLINIC_B]);
    expect(select.orders).toEqual([
      { column: "created_at", ascending: false },
      { column: "id", ascending: false },
    ]);
  });

  it.each([
    {
      label: "unauthenticated caller",
      session: { user: null, staff: null },
      permissions: ["audit_log.view"] as PermissionKey[],
    },
    {
      label: "platform admin",
      session: {
        user: { id: ADMIN_ID },
        staff: { id: ADMIN_ID, clinic_id: null, clinic_name: "", first_name: "Pia", last_name: "Admin", role: "platform_admin", clinic_role: null },
      },
      permissions: [] as PermissionKey[],
    },
    {
      label: "clinic user with no audit_log key",
      session: null,
      permissions: ["branch.view"] as PermissionKey[],
    },
    {
      label: "clinic user with audit_log.export only",
      session: null,
      permissions: ["audit_log.export"] as PermissionKey[],
    },
  ])(
    "S3.4.1:T9 [NG] — NG-Auth $label cannot read the audit log",
    async ({ session, permissions }) => {
      if (session) {
        vi.mocked(getCurrentStaff).mockResolvedValue(session as unknown as Session);
      }
      const db = installAuditDb([auditRow({})], permissions);

      await expect(callAction(getAuditLogs({ page: 1 }))).rejects.toThrow(
        /not authorized|audit_log\.view/,
      );
      expect(auditSelects(db.calls)).toHaveLength(0);
    },
  );

  it("S3.4.1:T10 [NG] — NG-Tenant never returns another clinic's or platform-level entries, nor resolves a foreign actor's name", async () => {
    const foreign = auditRow({ clinic_id: CLINIC_A, actor_staff_id: STAFF_A, actor_clinic_role: "staff" });
    const platform = auditRow({ clinic_id: null, table_name: "subscription_plans" });
    const own = auditRow({});
    const ownByForeignActor = auditRow({ actor_staff_id: STAFF_A, actor_clinic_role: "staff" });
    installAuditDb([foreign, platform, own, ownByForeignActor]);

    const result = await callAction(getAuditLogs({ page: 1 }));

    expect(result.entries.map((e) => e.id).sort()).toEqual(
      [own.id, ownByForeignActor.id].sort(),
    );
    const foreignActorEntry = result.entries.find((e) => e.id === ownByForeignActor.id);
    expect(foreignActorEntry?.actor.name).toBe("Removed user");
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("Andres");
    expect(serialized).not.toContain("Clinica");
    expect(serialized).not.toContain(CLINIC_A);
  });

  it("S3.4.1:T11 [NG] — a database error returns the generic message, never the raw database text", async () => {
    installAuditDb([auditRow({})], ["audit_log.view"], {
      errors: { "audit_logs:select": "relation audit_logs exploded at offset 42" },
    });

    const error = await callAction(getAuditLogs({ page: 1 })).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(DEFAULT_ACTION_ERROR_MESSAGE);
    expect((error as Error).message).not.toMatch(/exploded/);
  });

  it("S3.4.2:T4 [OK] — record type, action and actor filters return only matching own-clinic rows", async () => {
    const branchUpdate = auditRow({ table_name: "branches", action: "update" });
    const branchInsert = auditRow({ table_name: "branches", action: "insert" });
    const serviceUpdate = auditRow({ table_name: "services", action: "update", actor_staff_id: STAFF_B, actor_clinic_role: "staff" });
    const publicBooking = auditRow({ table_name: "bookings", actor_staff_id: null, actor_role: "public", actor_clinic_role: null, changes: { columns: ["patient_notes"] } });
    const foreignBranch = auditRow({ clinic_id: CLINIC_A, table_name: "branches", action: "update" });
    installAuditDb([branchUpdate, branchInsert, serviceUpdate, publicBooking, foreignBranch]);

    const byTypeAndAction = await callAction(
      getAuditLogs({ page: 1, filters: { recordType: "branches", action: "update" } }),
    );
    expect(byTypeAndAction.entries.map((e) => e.id)).toEqual([branchUpdate.id]);

    const byStaff = await callAction(
      getAuditLogs({ page: 1, filters: { actor: STAFF_B } }),
    );
    expect(byStaff.entries.map((e) => e.id)).toEqual([serviceUpdate.id]);

    const byPublic = await callAction(
      getAuditLogs({ page: 1, filters: { actor: "public" } }),
    );
    expect(byPublic.entries.map((e) => e.id)).toEqual([publicBooking.id]);
  });

  it("S3.4.2:T5 [OK] — all filters together apply as AND and the total counts only matching rows", async () => {
    const match = auditRow({ created_at: "2027-01-04T02:00:00.000Z", actor_staff_id: STAFF_B, actor_clinic_role: "staff" });
    const wrongDay = auditRow({ created_at: "2027-01-06T02:00:00.000Z", actor_staff_id: STAFF_B, actor_clinic_role: "staff" });
    const wrongActor = auditRow({ created_at: "2027-01-04T03:00:00.000Z" });
    const wrongAction = auditRow({ created_at: "2027-01-04T04:00:00.000Z", actor_staff_id: STAFF_B, actor_clinic_role: "staff", action: "insert" });
    installAuditDb([match, wrongDay, wrongActor, wrongAction]);

    const result = await callAction(
      getAuditLogs({
        page: 1,
        filters: {
          from: "2027-01-04",
          to: "2027-01-05",
          recordType: "branches",
          actor: STAFF_B,
          action: "update",
        },
      }),
    );

    expect(result.entries.map((e) => e.id)).toEqual([match.id]);
    expect(result.total).toBe(1);
  });

  it.each([
    { label: "from after to", filters: { from: "2027-01-05", to: "2027-01-04" }, message: /start date/i },
    { label: "unknown record type", filters: { recordType: "patients" }, message: /record type/i },
  ])(
    "S3.4.2:T6 [NG] — rejects $label without querying audit_logs",
    async ({ filters, message }) => {
      const db = installAuditDb([auditRow({})]);

      await expect(
        callAction(getAuditLogs({ page: 1, filters })),
      ).rejects.toThrow(message);
      expect(auditSelects(db.calls)).toHaveLength(0);
    },
  );

  it("S3.4.2:T7 [NG] — NG-Auth filters without audit_log.view are denied, and NG-Tenant a foreign actor or forged clinic yields no foreign rows", async () => {
    const denied = installAuditDb([auditRow({})], ["branch.view"]);
    await expect(
      callAction(getAuditLogs({ page: 1, filters: { recordType: "branches" } })),
    ).rejects.toThrow(/audit_log\.view/);
    expect(auditSelects(denied.calls)).toHaveLength(0);

    const db = installAuditDb([
      auditRow({ clinic_id: CLINIC_A, actor_staff_id: STAFF_A, actor_clinic_role: "staff" }),
      auditRow({}),
    ]);
    // Not a fresh literal, so the extra clinicId field type-checks and reaches the action.
    const forged = { actor: STAFF_A, clinicId: CLINIC_A };
    const result = await callAction(getAuditLogs({ page: 1, filters: forged }));

    expect(result.entries).toEqual([]);
    expect(result.total).toBe(0);
    const select = auditSelects(db.calls)[0];
    expect(select.filters).toContainEqual(["eq", "clinic_id", CLINIC_B]);
    expect(select.filters).not.toContainEqual(["eq", "clinic_id", CLINIC_A]);
  });
});
