import { google } from "googleapis";
import { connection, NextResponse } from "next/server";

import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function authorizePlatformAdmin(): Promise<NextResponse | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdmin();
  const { data: staff, error: staffError } = await admin
    .from("staff")
    .select("id, role, clinic_id, clinic_role")
    .eq("id", user.id)
    .maybeSingle();

  if (
    staffError ||
    !staff ||
    staff.role !== "platform_admin" ||
    staff.clinic_id !== null ||
    staff.clinic_role != null
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return null;
}

export async function GET() {
  await connection();

  const authError = await authorizePlatformAdmin();
  if (authError) {
    return authError;
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  const authorizationUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [
      "https://www.googleapis.com/auth/gmail.send",
    ],
  });

  return NextResponse.redirect(authorizationUrl);
}