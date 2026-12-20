// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ROLE_PRESETS } from "@/lib/auth/role-presets";
import { isValidPermissionKey } from "@/lib/auth/permissions";

describe("role presets", () => {
  it("S9.1.1:T18 [OK] — starter presets use only registered permission keys", () => {
    expect(ROLE_PRESETS.map((preset) => preset.name)).toEqual([
      "Clinic Manager",
      "Front Desk",
      "Dentist",
    ]);

    for (const preset of ROLE_PRESETS) {
      expect(preset.permissions.length).toBeGreaterThan(0);
      for (const permission of preset.permissions) {
        expect(isValidPermissionKey(permission)).toBe(true);
      }
    }
  });
});
