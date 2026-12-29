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

  const admin = createSupabaseAdmin({ actorId: staff.id });
  const { data: clinic, error } = await admin
    .from("clinics")
    .select("id")
    .eq("id", clinicId)
    .maybeSingle();

  if (error || !clinic) {
    throw new Error("The selected clinic could not be found.");
  }

  // Switching changes no table row, so the audit trigger can't see it:
  // record it explicitly. Fail closed: no audit entry, no access.
  const { error: auditError } = await admin.from("audit_logs").insert({
    clinic_id: clinic.id,
    actor_staff_id: staff.id,
    actor_role: "platform_admin",
    action: "context_switch",
    table_name: "clinics",
    record_id: clinic.id,
    via_admin_override: true,
  });

  if (auditError) {
    console.error("Failed to record clinic context switch:", auditError);
    throw new Error("Could not switch clinics. Please try again.");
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
