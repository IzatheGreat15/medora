// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { exportAuditLogs } from "@/app/(dashboard)/settings/audit-logs/actions";
import type { User } from "@supabase/supabase-js";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { PermissionKey } from "@/lib/auth/permissions";
import { callAction } from "@/tests/helpers/action-result";

type Session = Awaited<ReturnType<typeof getCurrentStaff>>;
import {
  installInMemorySupabase,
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
const BOTH_KEYS: PermissionKey[] = ["audit_log.view", "audit_log.export"];

const staffRows: Row[] = [
  { id: STAFF_A, clinic_id: CLINIC_A, first_name: "Andres", last_name: "Clinica", role: "clinic_user", clinic_role: "staff" },
  { id: STAFF_B, clinic_id: CLINIC_B, first_name: "Bea", last_name: "Santos", role: "clinic_user", clinic_role: "staff" },
  { id: OWNER_B, clinic_id: CLINIC_B, first_name: "Olivia", last_name: "Reyes", role: "clinic_user", clinic_role: "owner" },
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
    created_at: new Date(Date.UTC(2027, 0, 1, 0, 0, seq)).toISOString(),
    ...overrides,
  };
}

function installExportDb(auditLogs: Row[], permissions: PermissionKey[] = BOTH_KEYS) {
  return installInMemorySupabase({
    staff: staffRows,
    roles: [{ id: ROLE_B, clinic_id: CLINIC_B, name: "Auditor" }],
    role_permissions: permissions.map((permission_key) => ({
      role_id: ROLE_B,
      permission_key,
    })),
    staff_roles: [{ staff_id: STAFF_B, role_id: ROLE_B }],
    audit_logs: auditLogs,
  });
}

const auditCalls = (calls: QueryCall[], operation: QueryCall["operation"]) =>
  calls.filter((c) => c.table === "audit_logs" && c.operation === operation);

function dataRows(csv: string): string[] {
  return csv.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).slice(1);
}

describe("exportAuditLogs (S3.4.3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seq = 0;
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
  });

  it("S3.4.3:T4 [OK] — exports every matching own-clinic entry newest first and records one export entry", async () => {
    const rows = [
      auditRow({ record_id: "oldest" }),
      auditRow({ record_id: "middle" }),
      auditRow({ record_id: "newest" }),
      auditRow({ table_name: "services", record_id: "not-a-branch" }),
    ];
    const db = installExportDb(rows);

    const result = await callAction(
      exportAuditLogs({ filters: { recordType: "branches" } }),
    );

    expect(result.filename).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = dataRows(result.csv);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain(",newest,");
    expect(lines[1]).toContain(",middle,");
    expect(lines[2]).toContain(",oldest,");

    expect(auditCalls(db.calls, "insert")).toHaveLength(1);
    const exportRow = db.tables.audit_logs.find((r) => r.action === "export");
    expect(exportRow).toMatchObject({
      clinic_id: CLINIC_B,
      actor_staff_id: STAFF_B,
      actor_role: "clinic_user",
      actor_clinic_role: "staff",
      action: "export",
      table_name: "audit_logs",
      record_id: null,
      via_admin_override: false,
      changes: { filters: { recordType: "branches" }, row_count: 3 },
    });
  });

  it("S3.4.3:T5 [OK] — no matching entries yields a header-only CSV and an export entry with row_count 0", async () => {
    const db = installExportDb([auditRow({})]);

    const result = await callAction(
      exportAuditLogs({ filters: { recordType: "services" } }),
    );

    expect(dataRows(result.csv)).toEqual([]);
    expect(result.csv.replace(/^\uFEFF/, "")).toMatch(/^Date and time \(Asia\/Manila\),/);
    const exportRow = db.tables.audit_logs.find((r) => r.action === "export");
    expect(exportRow?.changes).toEqual({
      filters: { recordType: "services" },
      row_count: 0,
    });
  });

  it("S3.4.3:T6 [NG] — refuses more than 10,000 entries and invalid filters without reading rows or recording an export", async () => {
    const many = Array.from({ length: 10_001 }, () => auditRow({}));
    const tooMany = installExportDb(many);

    await expect(callAction(exportAuditLogs({ filters: {} }))).rejects.toThrow(
      "Too many entries to export (10001). Narrow the filters to 10,000 or fewer.",
    );
    expect(
      auditCalls(tooMany.calls, "select").filter((c) => !c.selectOptions?.head),
    ).toHaveLength(0);
    expect(auditCalls(tooMany.calls, "insert")).toHaveLength(0);

    const invalid = installExportDb([auditRow({})]);
    await expect(
      callAction(exportAuditLogs({ filters: { from: "2027-01-05", to: "2027-01-04" } })),
    ).rejects.toThrow(/start date/i);
    expect(auditCalls(invalid.calls, "select")).toHaveLength(0);
    expect(auditCalls(invalid.calls, "insert")).toHaveLength(0);
  });

  it.each([
    { label: "unauthenticated caller", session: { user: null, staff: null }, permissions: BOTH_KEYS },
    {
      label: "platform admin",
      session: {
        user: { id: ADMIN_ID },
        staff: { id: ADMIN_ID, clinic_id: null, clinic_name: "", first_name: "Pia", last_name: "Admin", role: "platform_admin", clinic_role: null },
      },
      permissions: [] as PermissionKey[],
    },
    { label: "clinic user with audit_log.view only", session: null, permissions: ["audit_log.view"] as PermissionKey[] },
    { label: "clinic user with audit_log.export only", session: null, permissions: ["audit_log.export"] as PermissionKey[] },
    { label: "clinic user with no keys", session: null, permissions: [] as PermissionKey[] },
  ])(
    "S3.4.3:T7 [NG] — NG-Auth $label cannot export",
    async ({ session, permissions }) => {
      if (session) {
        vi.mocked(getCurrentStaff).mockResolvedValue(session as unknown as Session);
      }
      const db = installExportDb([auditRow({})], permissions);

      await expect(callAction(exportAuditLogs({ filters: {} }))).rejects.toThrow(
        /not authorized|audit_log\.(view|export)/,
      );
      expect(auditCalls(db.calls, "select")).toHaveLength(0);
      expect(auditCalls(db.calls, "insert")).toHaveLength(0);
    },
  );

  it("S3.4.3:T8 [NG] — NG-Tenant the CSV never holds another clinic's or platform-level rows, even with forged filters", async () => {
    const db = installExportDb([
      auditRow({ clinic_id: CLINIC_A, actor_staff_id: STAFF_A, record_id: "foreign-record" }),
      auditRow({ clinic_id: null, table_name: "subscription_plans", record_id: "platform-record" }),
      auditRow({ record_id: "own-record" }),
    ]);
    // Not a fresh literal, so the extra clinicId field type-checks and reaches the action.
    const forged = { actor: STAFF_A, clinicId: CLINIC_A };

    const foreignActor = await callAction(exportAuditLogs({ filters: forged }));
    expect(dataRows(foreignActor.csv)).toEqual([]);

    const all = await callAction(exportAuditLogs({ filters: {} }));
    expect(all.csv).toContain("own-record");
    expect(all.csv).not.toContain("foreign-record");
    expect(all.csv).not.toContain("platform-record");
    expect(all.csv).not.toContain("Andres");

    for (const select of auditCalls(db.calls, "select")) {
      expect(select.filters).toContainEqual(["eq", "clinic_id", CLINIC_B]);
    }
  });
});
