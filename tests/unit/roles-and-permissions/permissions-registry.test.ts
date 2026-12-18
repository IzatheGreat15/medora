// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_CATEGORIES,
  PERMISSION_REGISTRY,
  aggregateRolePermissions,
  isValidPermissionKey,
} from "@/lib/auth/permissions";

describe("RBAC permissions registry & union aggregation", () => {
  it("S9.1.1:T1 [OK] — permission registry defines all 8 clinic objects with unique keys and active branch.*", () => {
    const expectedObjects = [
      "branch",
      "doctor",
      "service",
      "booking",
      "staff",
      "role",
      "email_template",
      "clinic_settings",
    ];

    expect(PERMISSION_CATEGORIES.map((c) => c.object)).toEqual(
      expect.arrayContaining(expectedObjects),
    );
    expect(PERMISSION_CATEGORIES).toHaveLength(8);

    const seenKeys = new Set<string>();
    for (const entry of PERMISSION_REGISTRY) {
      expect(entry.key).toMatch(/^[a-z_]+\.[a-z]+$/);
      expect(entry.label.trim().length).toBeGreaterThan(0);
      expect(seenKeys.has(entry.key)).toBe(false);
      seenKeys.add(entry.key);
      expect(isValidPermissionKey(entry.key)).toBe(true);
    }

    for (const branchKey of [
      "branch.view",
      "branch.create",
      "branch.update",
      "branch.delete",
    ] as const) {
      const entry = PERMISSION_REGISTRY.find((p) => p.key === branchKey);
      expect(entry).toBeDefined();
      expect(entry?.active).toBe(true);
      expect(ALL_PERMISSION_KEYS.has(branchKey)).toBe(true);
    }

    expect(isValidPermissionKey("branch.hack")).toBe(false);
  });

  it("S9.1.3:T1 [OK] — aggregateRolePermissions returns deduplicated union across multiple clinic roles", () => {
    const effective = aggregateRolePermissions([
      ["branch.view", "branch.create"],
      ["branch.view", "branch.update"],
    ]);

    expect(effective).toBeInstanceOf(Set);
    expect(Array.from(effective).sort()).toEqual([
      "branch.create",
      "branch.update",
      "branch.view",
    ]);
  });

  it("S9.1.3:T2 [OK] — aggregateRolePermissions returns an empty Set for 0 roles", () => {
    const effective = aggregateRolePermissions([]);

    expect(effective).toBeInstanceOf(Set);
    expect(effective.size).toBe(0);
  });
});
