// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

const hasDb = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    (process.env.RUN_SUPABASE_INTEGRATION === "1" ||
      process.env.E2E_TEST_DATABASE === "1"),
);

describe("emails RLS isolation", () => {
  it("S9.2.3:T30 [NG] — an authenticated clinic user cannot read email history through the anon client", async (ctx) => {
    if (!hasDb) {
      ctx.skip();
      return;
    }

    const admin = createSupabaseAdmin();
    const clinicId = randomUUID();
    const emailId = randomUUID();
    const staffEmail = `emails-rls-${randomUUID()}@example.invalid`;
    let staffId = "";

    try {
      await admin.from("clinics").insert({
        id: clinicId,
        name: "Email RLS Clinic",
        contact_email: `clinic-${randomUUID()}@example.invalid`,
        status: "active",
      });

      const { data: authData, error: authError } =
        await admin.auth.admin.createUser({
          email: staffEmail,
          password: "EmailRlsPassword123!",
          email_confirm: true,
        });
      if (authError || !authData.user) {
        throw new Error(authError?.message ?? "Failed to create test user");
      }
      staffId = authData.user.id;

      await admin.from("staff").insert({
        id: staffId,
        clinic_id: clinicId,
        first_name: "Email",
        last_name: "RLS",
        role: "clinic_user",
        clinic_role: "staff",
      });

      await admin.from("emails").insert({
        id: emailId,
        clinic_id: clinicId,
        recipient_email: staffEmail,
        subject: "Secret",
        body_html: '<a href="[REDACTED]">Set password</a>',
        body_text: "Set password: [REDACTED]",
        status: "queued",
      });

      const anon = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { error: signInError } = await anon.auth.signInWithPassword({
        email: staffEmail,
        password: "EmailRlsPassword123!",
      });
      if (signInError) throw signInError;

      const { data } = await anon
        .from("emails")
        .select("id")
        .eq("clinic_id", clinicId);

      expect(data ?? []).toEqual([]);
    } finally {
      await admin.from("emails").delete().eq("id", emailId);
      if (staffId) await admin.auth.admin.deleteUser(staffId);
      await admin.from("staff").delete().eq("clinic_id", clinicId);
      await admin.from("clinics").delete().eq("id", clinicId);
    }
  });
});
