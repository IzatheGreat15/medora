
import "server-only";

import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

type PlatformAdminStaff = {
  id: string;
  first_name: string;
  last_name: string;
  role: "platform_admin";
  clinic_id: null;
};

export type PlatformAdminApiResult =
  | { ok: true; user: User; staff: PlatformAdminStaff }
  | { ok: false; response: NextResponse };

/**
 * Route Handler variant of requirePlatformAdmin(). Never redirects: returns
 * a JSON 401 (unauthenticated) or 403 (not a platform admin) response for
 * the handler to return as-is.
 */
export async function requirePlatformAdminApi(): Promise<PlatformAdminApiResult> {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      ),
    };
  }

  const { data: staff, error: staffError } = await createSupabaseAdmin()
    .from("staff")
    .select("id, first_name, last_name, role, clinic_id")
    .eq("id", user.id)
    .maybeSingle();

  if (staffError) {
    console.error("requirePlatformAdminApi staff lookup failed:", staffError);
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Failed to verify access." },
        { status: 500 },
      ),
    };
  }

  if (!staff || staff.role !== "platform_admin" || staff.clinic_id !== null) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Platform admin access required." },
        { status: 403 },
      ),
    };
  }

  return { ok: true, user, staff: staff as PlatformAdminStaff };
}

export async function requirePlatformAdmin() {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  const admin = createSupabaseAdmin();

  const { data: staff, error: staffError } = await admin
    .from("staff")
    .select("id, first_name, last_name, role, clinic_id")
    .eq("id", user.id)
    .maybeSingle();

  if (
    staffError ||
    !staff ||
    staff.role !== "platform_admin" ||
    staff.clinic_id !== null
  ) {
    redirect("/login?error=unauthorized");
  }

  return { user, staff };
}
