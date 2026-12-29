// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import {
  ADMIN_CLINIC_CONTEXT_TTL_SECONDS,
  createClinicContextToken,
  isAdminOverrideConfigPath,
  verifyClinicContextToken,
} from "@/lib/auth/admin-clinic-context";

const KEY = Buffer.from("unit-test-signing-key");
const OTHER_KEY = Buffer.from("some-other-key");
const NOW = Date.UTC(2026, 11, 23, 2, 0, 0);
const CLINIC_A = "11111111-1111-4111-8111-111111111111";
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function token(overrides: { now?: number; key?: Buffer } = {}) {
  return createClinicContextToken(
    { clinicId: CLINIC_A, staffId: ADMIN },
    { now: overrides.now ?? NOW, key: overrides.key ?? KEY },
  );
}

describe("admin clinic-context token", () => {
  it("[OK] a freshly signed token verifies to its clinic for the bound admin", () => {
    expect(verifyClinicContextToken(token(), ADMIN, { now: NOW, key: KEY })).toBe(
      CLINIC_A,
    );
  });

  it("[NG] a token bound to another admin is rejected", () => {
    expect(
      verifyClinicContextToken(token(), OTHER_ADMIN, { now: NOW, key: KEY }),
    ).toBeNull();
  });

  it("[NG] an expired token is rejected", () => {
    const later = NOW + ADMIN_CLINIC_CONTEXT_TTL_SECONDS * 1000;
    expect(
      verifyClinicContextToken(token(), ADMIN, { now: later, key: KEY }),
    ).toBeNull();
  });

  it("[NG] a token signed with a different key is rejected", () => {
    expect(
      verifyClinicContextToken(token({ key: OTHER_KEY }), ADMIN, {
        now: NOW,
        key: KEY,
      }),
    ).toBeNull();
  });

  it("[NG] a payload tampered to target another clinic is rejected", () => {
    const [, signature] = token().split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        c: "22222222-2222-4222-8222-222222222222",
        s: ADMIN,
        e: Math.floor(NOW / 1000) + 600,
      }),
    ).toString("base64url");

    expect(
      verifyClinicContextToken(`${forgedPayload}.${signature}`, ADMIN, {
        now: NOW,
        key: KEY,
      }),
    ).toBeNull();
  });

  it("[NG] an unsigned raw clinic ID (legacy cookie format) is rejected", () => {
    expect(
      verifyClinicContextToken(CLINIC_A, ADMIN, { now: NOW, key: KEY }),
    ).toBeNull();
  });

  it("[NG] a correctly signed payload with a non-UUID clinic is rejected", () => {
    const encoded = Buffer.from(
      JSON.stringify({ v: 1, c: "not-a-uuid", s: ADMIN, e: Math.floor(NOW / 1000) + 600 }),
    ).toString("base64url");
    const signature = createHmac("sha256", KEY).update(encoded).digest("base64url");

    expect(
      verifyClinicContextToken(`${encoded}.${signature}`, ADMIN, {
        now: NOW,
        key: KEY,
      }),
    ).toBeNull();
  });

  it("[NG] creating a token for a non-UUID clinic throws", () => {
    expect(() =>
      createClinicContextToken(
        { clinicId: "clinic-a", staffId: ADMIN },
        { now: NOW, key: KEY },
      ),
    ).toThrow(/valid UUIDs/);
  });
});

describe("RA 10173 override path boundary", () => {
  it("[OK] clinic configuration modules are allowed under override", () => {
    for (const path of [
      "/branches",
      "/doctors/new",
      "/services",
      "/settings",
      "/settings/roles",
      "/settings/email-templates",
    ]) {
      expect(isAdminOverrideConfigPath(path)).toBe(true);
    }
  });

  it("[NG] patient and booking paths are not allowed under override", () => {
    for (const path of ["/bookings", "/patients", "/dashboard", "/settingsx", "/"]) {
      expect(isAdminOverrideConfigPath(path)).toBe(false);
    }
  });
});
