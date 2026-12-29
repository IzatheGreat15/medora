// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieSet = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ set: cookieSet, get: vi.fn(), delete: vi.fn() })),
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/auth/require-platform-admin", () => ({
  requirePlatformAdmin: vi.fn(),
}));

import { selectClinicAsAdmin } from "@/app/(admin)/admin/clinics/actions";
import { ADMIN_CLINIC_CONTEXT_COOKIE } from "@/lib/auth/admin-clinic-context";
import { requirePlatformAdmin } from "@/lib/auth/require-platform-admin";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLINIC_B = "22222222-2222-4222-8222-222222222222";

describe("selectClinicAsAdmin audit logging", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_CLINIC_CONTEXT_SECRET = "function-test-secret";
    vi.mocked(requirePlatformAdmin).mockResolvedValue({
      user: { id: ADMIN_ID },
      staff: {
        id: ADMIN_ID,
        first_name: "Pia",
        last_name: "Platform",
        role: "platform_admin",
        clinic_id: null,
      },
    } as unknown as Awaited<ReturnType<typeof requirePlatformAdmin>>);
  });

  it("[OK] switching clinics records a context_switch entry for the admin and then sets the signed cookie", async () => {
    const db = installInMemorySupabase({
      clinics: [{ id: CLINIC_B, name: "Clinic B" }],
      audit_logs: [],
    });

    await selectClinicAsAdmin(CLINIC_B);

    expect(createSupabaseAdmin).toHaveBeenCalledWith({ actorId: ADMIN_ID });
    expect(db.tables.audit_logs).toEqual([
      expect.objectContaining({
        clinic_id: CLINIC_B,
        actor_staff_id: ADMIN_ID,
        actor_role: "platform_admin",
        action: "context_switch",
        table_name: "clinics",
        record_id: CLINIC_B,
        via_admin_override: true,
      }),
    ]);
    expect(cookieSet).toHaveBeenCalledWith(
      ADMIN_CLINIC_CONTEXT_COOKIE,
      expect.any(String),
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it("[NG] if the audit entry cannot be written, the switch fails and no context cookie is set", async () => {
    installInMemorySupabase(
      { clinics: [{ id: CLINIC_B, name: "Clinic B" }], audit_logs: [] },
      { errors: { "audit_logs:insert": "relation does not exist" } },
    );

    await expect(selectClinicAsAdmin(CLINIC_B)).rejects.toThrow(
      /Could not switch clinics/,
    );
    expect(cookieSet).not.toHaveBeenCalled();
  });
});
