
import "server-only";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import type { User } from "@supabase/supabase-js";
import type { CurrentStaff } from "@/lib/auth/types";
import { cache } from "react";

export const getCurrentStaff = cache(async (): Promise<{ user: User; staff: CurrentStaff }> => {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const admin = createSupabaseAdmin();

  const { data: staff, error: staffError } = await admin
    .from("staff")
    .select("id, clinic_id, first_name, last_name, role, clinic_role")
    .eq("id", user.id)
    .maybeSingle();

  if (staffError || !staff) {
    console.error(
      "Failed to retrieve current staff:",
      staffError?.message ?? "No staff record found",
    );

    await supabase.auth.signOut();
    redirect("/login?error=unauthorized");
  }

  // Validate the staff record's role and clinic assignment.
  const validPlatformAdmin =
    staff.role === "platform_admin" &&
    staff.clinic_id === null &&
    staff.clinic_role === null;

  const validClinicUser =
    staff.role === "clinic_user" &&
    staff.clinic_id !== null &&
    ["owner", "manager", "staff"].includes(staff.clinic_role);

  if (!validPlatformAdmin && !validClinicUser) {
    await supabase.auth.signOut();
    redirect("/login?error=unauthorized");
  }

  // Platform admins do not belong to a clinic.
  let clinic: {
    id: string;
    name: string;
    status: string | null;
    trial_ends_at: string | null;
  } | null = null;

  if (validClinicUser) {
    const { data, error: clinicError } = await admin
      .from("clinics")
      .select("id, name, status, trial_ends_at")
      .eq("id", staff.clinic_id)
      .maybeSingle();

    if (clinicError || !data) {
      console.error(
        "Failed to retrieve clinic:",
        clinicError?.message ?? "Clinic not found",
      );

      redirect("/login?error=unauthorized");
    }

    const status = String(data.status ?? "").toLowerCase();
    const hasAccess =
      status === "active" ||
      (status === "trial" &&
        Boolean(data.trial_ends_at) &&
        Date.now() <= new Date(data.trial_ends_at!).getTime());

    if (!hasAccess) {
      await supabase.auth.signOut();
      redirect("/login?error=unauthorized");
    }

    clinic = data;
  }

  if (validPlatformAdmin) {
    return {
      user,
      staff: {
        id: staff.id,
        first_name: staff.first_name,
        last_name: staff.last_name,
        role: "platform_admin",
        clinic_role: null,
        clinic_id: null,
        clinic_name: "",
      },
    };
  }

  // Attach the clinic information to the staff object.
  const clinicStaff: CurrentStaff = {
    id: staff.id,
    first_name: staff.first_name,
    last_name: staff.last_name,
    role: "clinic_user",
    clinic_role: staff.clinic_role as "owner" | "manager" | "staff",
    clinic_id: staff.clinic_id,
    clinic_name: clinic?.name ?? "",
  };

  return {
    user,
    staff: clinicStaff,
  };
});
