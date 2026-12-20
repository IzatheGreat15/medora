// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

describe("getCurrentStaff", () => {
  const signOutMock = vi.fn().mockResolvedValue({ error: null });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("[OK] returns platform_admin role without coercing to clinic_user", async () => {
    const user = { id: "admin-1", email: "admin@medora.test" };
    vi.mocked(createSupabaseServerClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
        signOut: signOutMock,
      },
    } as never);

    installInMemorySupabase({
      staff: [
        {
          id: "admin-1",
          clinic_id: null,
          first_name: "Platform",
          last_name: "Admin",
          role: "platform_admin",
          clinic_role: null,
        },
      ],
    });

    const result = await getCurrentStaff();

    expect(result.user).toEqual(user);
    expect(result.staff).toEqual({
      id: "admin-1",
      clinic_id: null,
      first_name: "Platform",
      last_name: "Admin",
      role: "platform_admin",
      clinic_role: null,
      clinic_name: "",
    });
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it("[OK] returns clinic_user staff with clinic_name", async () => {
    const user = { id: "staff-1", email: "ana@clinic.test" };
    vi.mocked(createSupabaseServerClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
        signOut: signOutMock,
      },
    } as never);

    installInMemorySupabase({
      staff: [
        {
          id: "staff-1",
          clinic_id: "clinic-1",
          first_name: "Ana",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "owner",
        },
      ],
      clinics: [{ id: "clinic-1", name: "Harbor Clinic", status: "active", trial_ends_at: null }],
    });

    const result = await getCurrentStaff();

    expect(result.staff).toEqual({
      id: "staff-1",
      clinic_id: "clinic-1",
      first_name: "Ana",
      last_name: "Reyes",
      role: "clinic_user",
      clinic_role: "owner",
      clinic_name: "Harbor Clinic",
    });
  });

  it("[NG] redirects unauthenticated requests to /login", async () => {
    vi.mocked(createSupabaseServerClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        signOut: signOutMock,
      },
    } as never);

    await expect(getCurrentStaff()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("[NG] signs out and redirects unauthorized when staff record is missing", async () => {
    vi.mocked(createSupabaseServerClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "missing-staff" } },
          error: null,
        }),
        signOut: signOutMock,
      },
    } as never);

    installInMemorySupabase({ staff: [] });

    await expect(getCurrentStaff()).rejects.toThrow(
      "NEXT_REDIRECT:/login?error=unauthorized",
    );
    expect(signOutMock).toHaveBeenCalledOnce();
  });

  it("[NG] signs out and redirects unauthorized when clinic status is inactive", async () => {
    vi.mocked(createSupabaseServerClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "staff-1" } },
          error: null,
        }),
        signOut: signOutMock,
      },
    } as never);

    installInMemorySupabase({
      staff: [
        {
          id: "staff-1",
          clinic_id: "clinic-1",
          first_name: "Ana",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
      clinics: [
        {
          id: "clinic-1",
          name: "Harbor Clinic",
          status: "inactive",
          trial_ends_at: null,
        },
      ],
    });

    await expect(getCurrentStaff()).rejects.toThrow(
      "NEXT_REDIRECT:/login?error=unauthorized",
    );
    expect(signOutMock).toHaveBeenCalledOnce();
  });

  it("[NG] signs out and redirects unauthorized when clinic trial has expired", async () => {
    vi.mocked(createSupabaseServerClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "staff-1" } },
          error: null,
        }),
        signOut: signOutMock,
      },
    } as never);

    installInMemorySupabase({
      staff: [
        {
          id: "staff-1",
          clinic_id: "clinic-1",
          first_name: "Ana",
          last_name: "Reyes",
          role: "clinic_user",
          clinic_role: "staff",
        },
      ],
      clinics: [
        {
          id: "clinic-1",
          name: "Harbor Clinic",
          status: "trial",
          trial_ends_at: "2020-01-01T00:00:00.000Z",
        },
      ],
    });

    await expect(getCurrentStaff()).rejects.toThrow(
      "NEXT_REDIRECT:/login?error=unauthorized",
    );
    expect(signOutMock).toHaveBeenCalledOnce();
  });
});

