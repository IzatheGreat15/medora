// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  auditActionLabel,
  auditRecordTypeLabel,
  formatActor,
  formatAuditTimestamp,
  formatChangeSummaryText,
  summarizeChanges,
} from "@/lib/audit-logs/format";
import { AUDIT_RECORD_TYPES } from "@/lib/audit-logs/types";

describe("audit log formatters (S3.4.1)", () => {
  it("S3.4.1:T3 [OK] — formats timestamps in Asia/Manila and maps every action and record type to a human label", () => {
    expect(formatAuditTimestamp("2026-12-31T16:30:00Z")).toBe(
      "Jan 1, 2027, 12:30 AM",
    );

    expect(auditActionLabel("insert")).toBe("Created");
    expect(auditActionLabel("update")).toBe("Updated");
    expect(auditActionLabel("delete")).toBe("Deleted");
    expect(auditActionLabel("context_switch")).toBe("Admin accessed clinic");
    expect(auditActionLabel("export")).toBe("Exported audit log");

    for (const table of AUDIT_RECORD_TYPES) {
      const label = auditRecordTypeLabel(table);
      expect(label.trim().length).toBeGreaterThan(0);
      expect(label).not.toBe(table);
    }
    expect(auditRecordTypeLabel("branches")).toBe("Branch");
    expect(auditRecordTypeLabel("doctor_branch_services")).toBe(
      "Doctor service assignment",
    );
    expect(auditRecordTypeLabel("audit_logs")).toBe("Audit log");
  });

  it("S3.4.1:T4 [OK] — summarizes full-detail updates as old → new, inserts as new values and deletes as old values", () => {
    const update = summarizeChanges(
      { old: { name: "A" }, new: { name: "B" } },
      "update",
    );
    expect(update).toEqual({
      kind: "fields",
      fields: [{ field: "name", before: "A", after: "B" }],
    });
    expect(formatChangeSummaryText(update)).toBe("name: A → B");

    const insert = summarizeChanges(
      { new: { name: "Main", phone: "0917" } },
      "insert",
    );
    expect(insert).toEqual({
      kind: "fields",
      fields: [
        { field: "name", after: "Main" },
        { field: "phone", after: "0917" },
      ],
    });
    expect(formatChangeSummaryText(insert)).toBe("name: Main; phone: 0917");

    const remove = summarizeChanges({ old: { name: "Old Branch" } }, "delete");
    expect(remove).toEqual({
      kind: "fields",
      fields: [{ field: "name", before: "Old Branch" }],
    });
    expect(formatChangeSummaryText(remove)).toBe("name: Old Branch");
  });

  it("S3.4.1:T5 [OK] — summarizes redacted payloads as changed field names only, with no values", () => {
    const summary = summarizeChanges(
      { columns: ["patient_notes", "patient_phone"] },
      "update",
    );
    expect(summary).toEqual({
      kind: "columns",
      columns: ["patient_notes", "patient_phone"],
    });

    const text = formatChangeSummaryText(summary);
    expect(text).toBe("Changed fields: patient_notes, patient_phone");
    expect(text).not.toContain("→");
  });

  it.each([
    {
      label: "clinic owner",
      input: { actorRole: "clinic_user", actorClinicRole: "owner", actorStaffId: "s1" },
      staff: { first_name: "Olivia", last_name: "Reyes", clinic_name: "Sunrise Dental" },
      expected: { name: "Olivia Reyes", badge: "Owner", clinicName: "Sunrise Dental" },
    },
    {
      label: "clinic staff",
      input: { actorRole: "clinic_user", actorClinicRole: "staff", actorStaffId: "s2" },
      staff: { first_name: "Elena", last_name: "Santos", clinic_name: "Sunrise Dental" },
      expected: { name: "Elena Santos", badge: "Staff", clinicName: "Sunrise Dental" },
    },
    {
      label: "platform admin",
      input: { actorRole: "platform_admin", actorClinicRole: null, actorStaffId: "s3" },
      staff: { first_name: "Pia", last_name: "Admin", clinic_name: null },
      expected: { name: "Pia Admin", badge: "Platform admin", clinicName: null },
    },
    {
      label: "public visitor",
      input: { actorRole: "public", actorClinicRole: null, actorStaffId: null },
      staff: null,
      expected: { name: "Public booking", badge: null, clinicName: null },
    },
    {
      label: "system",
      input: { actorRole: "system", actorClinicRole: null, actorStaffId: null },
      staff: null,
      expected: { name: "System", badge: null, clinicName: null },
    },
    {
      label: "removed manager",
      input: { actorRole: "clinic_user", actorClinicRole: "manager", actorStaffId: "gone" },
      staff: null,
      expected: { name: "Removed user", badge: "Manager", clinicName: null },
    },
  ])(
    "S3.4.1:T6 [OK] — labels a $label actor with name, badge and clinic",
    ({ input, staff, expected }) => {
      expect(formatActor(input, staff)).toEqual(expected);
    },
  );
});
