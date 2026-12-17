"use server";

import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { CLINIC_ACCESS_COOKIE } from "@/lib/auth/clinic-access";

export async function logout() {
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error("Logout error:", error.message);
    throw new Error("Failed to log out.");
  }

  const cookieStore = await cookies();
  cookieStore.delete(CLINIC_ACCESS_COOKIE);

  redirect("/login");
}