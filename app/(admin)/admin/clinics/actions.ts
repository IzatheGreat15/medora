"use server";

import { redirect } from "next/navigation";

import {
  clearAdminClinicContext,
  setAdminClinicContext,
} from "@/lib/auth/admin-clinic-context";
import { requirePlatformAdmin } from "@/lib/auth/require-platform-admin";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

async function switchClinicContext(clinicId: string) {
  const { staff } = await requirePlatformAdmin();

  if (!isUuid(clinicId)) {
    throw new Error("A valid clinic is required.");
  }

  const { data: clinic, error } = await createSupabaseAdmin()
    .from("clinics")
    .select("id")
    .eq("id", clinicId)
    .maybeSingle();

  if (error || !clinic) {
    throw new Error("The selected clinic could not be found.");
  }

  await setAdminClinicContext(staff.id, clinic.id);
}

export async function accessClinicAsAdmin(clinicId: string) {
  await switchClinicContext(clinicId);
  redirect("/dashboard");
}

export async function selectClinicAsAdmin(clinicId: string) {
  await switchClinicContext(clinicId);
}

export async function exitClinicContext() {
  await requirePlatformAdmin();
  await clearAdminClinicContext();
}
