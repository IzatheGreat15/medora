"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { CLINIC_ACCESS_COOKIE } from "@/lib/auth/clinic-access";
import { requirePlatformAdmin } from "@/lib/auth/require-platform-admin";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

export async function accessClinicAsAdmin(clinicId: string) {
  await requirePlatformAdmin();

  if (!clinicId) {
    throw new Error("A clinic is required.");
  }

  const admin = createSupabaseAdmin();
  const { data: clinic, error } = await admin
    .from("clinics")
    .select("id")
    .eq("id", clinicId)
    .maybeSingle();

  if (error || !clinic) {
    throw new Error("The selected clinic could not be found.");
  }

  const cookieStore = await cookies();
  cookieStore.set(CLINIC_ACCESS_COOKIE, clinic.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });

  redirect("/dashboard");
}

export async function selectClinicAsAdmin(clinicId: string) {
  await requirePlatformAdmin();

  if (!clinicId) {
    throw new Error("A clinic is required.");
  }

  const admin = createSupabaseAdmin();
  const { data: clinic, error } = await admin
    .from("clinics")
    .select("id")
    .eq("id", clinicId)
    .maybeSingle();

  if (error || !clinic) {
    throw new Error("The selected clinic could not be found.");
  }

  const cookieStore = await cookies();
  cookieStore.set(CLINIC_ACCESS_COOKIE, clinic.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}
