import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import type { CurrentStaff } from "@/lib/auth/types";
import { cache } from "react";

export const getCurrentStaff = cache(
  async (): Promise<{ user: User; staff: CurrentStaff }> => {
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

    const { data: clinic, error: clinicError } = await admin
      .from("clinics")
      .select("id, name, status, trial_ends_at")
      .eq("id", staff.clinic_id)
      .maybeSingle();

    if (clinicError || !clinic) {
      console.error(
        "Failed to retrieve clinic:",
        clinicError?.message ?? "Clinic not found",
      );

      redirect("/login?error=unauthorized");
    }

    const status = String(clinic.status ?? "").toLowerCase();
    const hasAccess =
      status === "active" ||
      (status === "trial" &&
        Boolean(clinic.trial_ends_at) &&
        Date.now() <= new Date(clinic.trial_ends_at!).getTime());

    if (!hasAccess) {
      await supabase.auth.signOut();
      redirect("/login?error=unauthorized");
    }

    return {
      user,
      staff: {
        id: staff.id,
        first_name: staff.first_name,
        last_name: staff.last_name,
        role: "clinic_user",
        clinic_role: staff.clinic_role as "owner" | "manager" | "staff",
        clinic_id: staff.clinic_id,
        clinic_name: clinic.name,
      },
    };
  },
);
