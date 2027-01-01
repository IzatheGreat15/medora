// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  AUDIT_CSV_HEADER,
  auditCsvFilename,
  escapeCsvCell,
  toAuditCsv,
} from "@/lib/audit-logs/csv";
import type { AuditLogEntry } from "@/lib/audit-logs/types";

function entry(overrides: Partial<AuditLogEntry>): AuditLogEntry {
  return {
    id: "e1",
    createdAt: "2027-01-04T02:00:00Z",
    action: "update",
    recordType: "branches",
    recordId: "b1",
    changes: { old: { name: "A" }, new: { name: "B" } },
    viaAdminOverride: false,
    actor: { name: "Olivia Reyes", badge: "Owner", clinicName: "Sunrise Dental" },
    ...overrides,
  };
}

function dataRows(csv: string): string[] {
  return csv.replace(/^\uFEFF/, "").split("\r\n").filter(Boolean).slice(1);
}

describe("audit log CSV (S3.4.3)", () => {
  it("S3.4.3:T1 [OK] — writes the BOM, the exact header and one row per entry in order, and names the file by Manila date", () => {
    const csv = toAuditCsv([
      entry({ id: "newer", createdAt: "2027-01-04T02:00:00Z", recordId: "b2" }),
      entry({
        id: "older",
        createdAt: "2027-01-03T02:00:00Z",
        action: "context_switch",
        recordType: "clinics",
        recordId: "c1",
        changes: null,
        viaAdminOverride: true,
        actor: { name: "Pia Admin", badge: "Platform admin", clinicName: null },
      }),
    ]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.replace(/^\uFEFF/, "").split("\r\n")[0]).toBe(AUDIT_CSV_HEADER);
    expect(AUDIT_CSV_HEADER).toBe(
      "Date and time (Asia/Manila),Actor,Actor role,Actor clinic,Action,Record type,Record ID,Changes,Admin override",
    );
    expect(dataRows(csv)).toEqual([
      '"Jan 4, 2027, 10:00 AM",Olivia Reyes,Owner,Sunrise Dental,Updated,Branch,b2,name: A → B,No',
      '"Jan 3, 2027, 10:00 AM",Pia Admin,Platform admin,,Admin accessed clinic,Clinic,c1,,Yes',
    ]);

    expect(auditCsvFilename(new Date("2027-01-04T16:30:00Z"))).toBe(
      "audit-log-2027-01-05.csv",
    );
  });

  it("S3.4.3:T2 [OK] — summarizes full-detail changes as old → new pairs and redacted changes as field names only", () => {
    const csv = toAuditCsv([
      entry({
        changes: { old: { name: "A", phone: "1" }, new: { name: "B", phone: "2" } },
      }),
      entry({
        id: "booking",
        recordType: "bookings",
        changes: { columns: ["patient_notes"] },
        actor: { name: "Public booking", badge: null, clinicName: null },
      }),
    ]);

    const [full, redacted] = dataRows(csv);
    expect(full).toContain("name: A → B; phone: 1 → 2");
    expect(redacted).toContain("Changed fields: patient_notes");
    expect(redacted).not.toContain("→");
  });

  it.each([
    { value: 'say "hi"', expected: '"say ""hi"""' },
    { value: "a,b", expected: '"a,b"' },
    { value: "line1\nline2", expected: '"line1\nline2"' },
    { value: "=SUM(A1)", expected: "'=SUM(A1)" },
    { value: "+1", expected: "'+1" },
    { value: "-1", expected: "'-1" },
    { value: "@cmd", expected: "'@cmd" },
    { value: "\tx", expected: "'\tx" },
    { value: "\rx", expected: "\"'\rx\"" },
  ])(
    "S3.4.3:T3 [OK] — escapes $value so spreadsheets show literal text",
    ({ value, expected }) => {
      expect(escapeCsvCell(value)).toBe(expected);
    },
  );
});
