// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdmin: vi.fn(),
}));
vi.mock("@/lib/email/send-email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/render-email-template", () => ({
  getEmailTemplate: vi.fn(),
}));

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requirePlatformAdminApi } from "@/lib/auth/require-platform-admin";
import * as clinicsRoute from "@/app/api/admin/clinics/route";
import * as plansRoute from "@/app/api/admin/subscription-plans/route";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CLINIC_B = "22222222-2222-4222-8222-222222222222";
const PLAN_ID = "33333333-3333-4333-8333-333333333333";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";

const STAFF = [
  {
    id: ADMIN_ID,
    clinic_id: null,
    first_name: "Platform",
    last_name: "Admin",
    role: "platform_admin",
    clinic_role: null,
  },
  {
    id: OWNER_ID,
    clinic_id: CLINIC_B,
    first_name: "Clinic",
    last_name: "Owner",
    role: "clinic_user",
    clinic_role: "owner",
  },
];

function signInAs(userId: string | null) {
  vi.mocked(createSupabaseServerClient).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue(
        userId
          ? { data: { user: { id: userId } }, error: null }
          : { data: { user: null }, error: null },
      ),
    },
  } as unknown as Awaited<ReturnType<typeof createSupabaseServerClient>>);
}

function seed() {
  return installInMemorySupabase({
    staff: STAFF,
    clinics: [{ id: CLINIC_B, name: "Clinic B", status: "active" }],
    subscription_plans: [{ id: PLAN_ID, name: "Starter", is_active: true }],
  });
}

function request(url: string, init?: { method: string; body?: unknown }) {
  return new NextRequest(`http://localhost${url}`, {
    method: init?.method ?? "GET",
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const VALID_PLAN = {
  name: "Growth",
  description: "",
  price: 1000,
  billing_interval: "monthly",
  features: [],
  max_doctors: 2,
  max_branches: 1,
  is_active: true,
};

describe("requirePlatformAdminApi", () => {
  beforeEach(() => vi.clearAllMocks());

  it("[NG] unauthenticated caller gets a 401 JSON response", async () => {
    signInAs(null);
    seed();
    const result = await requirePlatformAdminApi();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(401);
  });

  it("[NG] clinic_user caller gets a 403 JSON response", async () => {
    signInAs(OWNER_ID);
    seed();
    const result = await requirePlatformAdminApi();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(403);
  });

  it("[OK] platform_admin caller is admitted with its staff record", async () => {
    signInAs(ADMIN_ID);
    seed();
    const result = await requirePlatformAdminApi();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.staff.id).toBe(ADMIN_ID);
  });
});

describe("/api/admin/clinics auth and ID validation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("[NG] unauthenticated GET returns 401, not 500", async () => {
    signInAs(null);
    seed();
    const response = await clinicsRoute.GET();
    expect(response.status).toBe(401);
  });

  it("[NG] clinic_user DELETE returns 403 and leaves Clinic B untouched", async () => {
    signInAs(OWNER_ID);
    const db = seed();
    const response = await clinicsRoute.DELETE(
      request(`/api/admin/clinics?id=${CLINIC_B}`, { method: "DELETE" }),
    );
    expect(response.status).toBe(403);
    expect(db.tables.clinics[0].status).toBe("active");
    expect(db.calls.some((call) => call.operation === "update")).toBe(false);
  });

  it("[NG] PATCH with a malformed clinic ID returns 400 without updating", async () => {
    signInAs(ADMIN_ID);
    const db = seed();
    const response = await clinicsRoute.PATCH(
      request("/api/admin/clinics", {
        method: "PATCH",
        body: {
          id: "not-a-uuid",
          name: "Clinic B",
          email: "b@clinic.test",
          planId: PLAN_ID,
          status: "Active",
        },
      }),
    );
    expect(response.status).toBe(400);
    expect(db.calls.some((call) => call.operation === "update")).toBe(false);
  });

  it("[NG] DELETE with a malformed clinic ID returns 400", async () => {
    signInAs(ADMIN_ID);
    seed();
    const response = await clinicsRoute.DELETE(
      request("/api/admin/clinics?id=123", { method: "DELETE" }),
    );
    expect(response.status).toBe(400);
  });

  it("[NG] DELETE with a nonexistent clinic UUID returns 404", async () => {
    signInAs(ADMIN_ID);
    seed();
    const response = await clinicsRoute.DELETE(
      request(`/api/admin/clinics?id=${MISSING_ID}`, { method: "DELETE" }),
    );
    expect(response.status).toBe(404);
  });
});

describe("/api/admin/subscription-plans auth, ID validation and audit columns", () => {
  beforeEach(() => vi.clearAllMocks());

  it("[NG] unauthenticated GET returns 401, not a 307 redirect", async () => {
    signInAs(null);
    seed();
    const response = await plansRoute.GET();
    expect(response.status).toBe(401);
  });

  it("[NG] clinic_user POST returns 403 without inserting a plan", async () => {
    signInAs(OWNER_ID);
    const db = seed();
    const response = await plansRoute.POST(
      request("/api/admin/subscription-plans", { method: "POST", body: VALID_PLAN }),
    );
    expect(response.status).toBe(403);
    expect(db.tables.subscription_plans).toHaveLength(1);
  });

  it("[OK] platform_admin POST records id_user_created and id_user_last_modified", async () => {
    signInAs(ADMIN_ID);
    const db = seed();
    const response = await plansRoute.POST(
      request("/api/admin/subscription-plans", { method: "POST", body: VALID_PLAN }),
    );
    expect(response.status).toBe(201);
    const insert = db.calls.find(
      (call) => call.table === "subscription_plans" && call.operation === "insert",
    );
    expect(insert?.insert).toMatchObject({
      id_user_created: ADMIN_ID,
      id_user_last_modified: ADMIN_ID,
    });
  });

  it("[NG] PATCH with a malformed plan ID returns 400 without updating", async () => {
    signInAs(ADMIN_ID);
    const db = seed();
    const response = await plansRoute.PATCH(
      request("/api/admin/subscription-plans", {
        method: "PATCH",
        body: { ...VALID_PLAN, id: "plan-1" },
      }),
    );
    expect(response.status).toBe(400);
    expect(db.calls.some((call) => call.operation === "update")).toBe(false);
  });

  it("[NG] DELETE with a malformed plan ID returns 400", async () => {
    signInAs(ADMIN_ID);
    seed();
    const response = await plansRoute.DELETE(
      request("/api/admin/subscription-plans?id=abc", { method: "DELETE" }),
    );
    expect(response.status).toBe(400);
  });

  it("[NG] DELETE with a nonexistent plan UUID returns 404", async () => {
    signInAs(ADMIN_ID);
    seed();
    const response = await plansRoute.DELETE(
      request(`/api/admin/subscription-plans?id=${MISSING_ID}`, {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(404);
  });
});
