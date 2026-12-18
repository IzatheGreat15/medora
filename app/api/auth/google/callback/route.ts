import { google } from "googleapis";
import { connection, NextRequest, NextResponse } from "next/server";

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

export async function GET(request: NextRequest) {
  await connection();

  const authError = await authorizePlatformAdmin();
  if (authError) {
    return authError;
  }

  try {
    const code = request.nextUrl.searchParams.get("code");

    if (!code) {
      return NextResponse.json(
        { error: "Authorization code missing" },
        { status: 400 }
      );
    }

    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      process.env.GOOGLE_REDIRECT_URI
    );

    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.refresh_token) {
      return NextResponse.json(
        {
          error: "Refresh token was not returned. Reauthorize with consent.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Google account connected successfully.",
    });
  } catch (error) {
    console.error("Google OAuth callback error:", error);

    return NextResponse.json(
      { error: "Unable to authenticate Google account." },
      { status: 500 }
    );
  }
}