// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  PERMISSION_CATEGORIES,
  PERMISSION_REGISTRY,
  isValidPermissionKey,
} from "@/lib/auth/permissions";
import { ROLE_PRESETS } from "@/lib/auth/role-presets";

describe("audit_log permission registry (S3.4.1)", () => {
  it("S3.4.1:T1 [OK] — registers an Audit Logs category with exactly audit_log.view and audit_log.export, both active", () => {
    const categories = PERMISSION_CATEGORIES.filter(
      (category) => category.object === "audit_log",
    );
    expect(categories).toHaveLength(1);
    expect(categories[0].label).toBe("Audit Logs");
    expect(
      categories[0].permissions.map(({ key, action, label, active }) => ({
        key,
        action,
        label,
        active,
      })),
    ).toEqual([
      { key: "audit_log.view", action: "view", label: "View Audit Logs", active: true },
      { key: "audit_log.export", action: "export", label: "Export Audit Logs", active: true },
    ]);
    expect(isValidPermissionKey("audit_log.view")).toBe(true);
    expect(isValidPermissionKey("audit_log.export")).toBe(true);
  });

  it.each(["audit_log.create", "audit_log.update", "audit_log.delete"])(
    "S3.4.1:T2 [NG] — %s is not a registered permission because the audit log is append-only",
    (key) => {
      expect(isValidPermissionKey(key)).toBe(false);
      expect(
        PERMISSION_REGISTRY.some(
          (entry) =>
            entry.object === "audit_log" &&
            ["create", "update", "delete"].includes(entry.action),
        ),
      ).toBe(false);
    },
  );

  it("S3.4.1:T7 [OK] — the Clinic Manager preset includes audit_log.view but not audit_log.export", () => {
    const manager = ROLE_PRESETS.find((preset) => preset.name === "Clinic Manager");
    expect(manager).toBeDefined();
    expect(manager!.permissions).toContain("audit_log.view");
    expect(manager!.permissions).not.toContain("audit_log.export");
  });
});
