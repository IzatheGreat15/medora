// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ActionError } from "@/lib/actions/result";
import { parseAuditLogFilters } from "@/lib/audit-logs/filters";

const STAFF_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("parseAuditLogFilters (S3.4.2)", () => {
  it("S3.4.2:T1 [OK] — converts Asia/Manila calendar days into a UTC [from, to + 1 day) range", () => {
    expect(
      parseAuditLogFilters({ from: "2027-01-04", to: "2027-01-04" }),
    ).toEqual({
      fromUtc: "2027-01-03T16:00:00.000Z",
      toUtcExclusive: "2027-01-04T16:00:00.000Z",
    });
    expect(
      parseAuditLogFilters({ from: "2027-01-04", to: "2027-01-06" }),
    ).toEqual({
      fromUtc: "2027-01-03T16:00:00.000Z",
      toUtcExclusive: "2027-01-06T16:00:00.000Z",
    });
  });

  it.each([
    { input: { from: "2027-13-01" }, field: /start date/i },
    { input: { from: "2027-02-30" }, field: /start date/i },
    { input: { from: "04/01/2027" }, field: /start date/i },
    { input: { to: "2027-00-10" }, field: /end date/i },
    { input: { from: "2027-01-05", to: "2027-01-04" }, field: /start date/i },
    { input: { recordType: "patients" }, field: /record type/i },
    { input: { action: "truncate" }, field: /action/i },
    { input: { actor: "not-a-uuid" }, field: /person|actor/i },
  ])(
    "S3.4.2:T2 [NG] — rejects $input with a validation message naming the bad field",
    ({ input, field }) => {
      let thrown: unknown;
      try {
        parseAuditLogFilters(input);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ActionError);
      expect((thrown as Error).message).toMatch(field);
    },
  );

  it.each([
    { input: { recordType: "branches" }, expected: { recordType: "branches" } },
    { input: { action: "update" }, expected: { action: "update" } },
    { input: { actor: STAFF_ID }, expected: { actorStaffId: STAFF_ID } },
    { input: { actor: "platform_admin" }, expected: { actorRole: "platform_admin" } },
    { input: { actor: "public" }, expected: { actorRole: "public" } },
    { input: { actor: "system" }, expected: { actorRole: "system" } },
    { input: {}, expected: {} },
    { input: { from: "", recordType: "", actor: "" }, expected: {} },
  ])(
    "S3.4.2:T3 [OK] — normalizes $input",
    ({ input, expected }) => {
      expect(parseAuditLogFilters(input)).toEqual(expected);
    },
  );
});
