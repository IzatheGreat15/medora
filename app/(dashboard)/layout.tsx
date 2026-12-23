
import { Suspense } from "react";
import { connection } from "next/server";
import { cookies } from "next/headers";

import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import { getEffectivePermissions } from "@/lib/auth/require-permission";
import DashboardLayoutClient from "@/components/dashboard/DashboardLayoutClient";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { CLINIC_ACCESS_COOKIE } from "@/lib/auth/clinic-access";

async function AuthenticatedDashboard({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();

  const { staff, clinicId } = await requireClinicUser();
  const cookieStore = await cookies();
  const selectedClinicId =
    cookieStore.get(CLINIC_ACCESS_COOKIE)?.value ?? null;
  let clinics: { id: string; name: string }[] = [];

  if (selectedClinicId) {
    const admin = createSupabaseAdmin();
    const { data } = await admin
      .from("clinics")
      .select("id, name")
      .order("name");
    clinics = (data ?? []).map((clinic) => ({
      id: clinic.id,
      name: clinic.name,
    }));
  }
  const effectivePermissions = await getEffectivePermissions(
    staff.id,
    clinicId,
    staff.role,
    staff.clinic_role,
  );

  return (
    <DashboardLayoutClient
      key={staff.id}
      staff={{
        id: staff.id,
        first_name: staff.first_name,
        last_name: staff.last_name,
        role: "clinic_user",
        clinic_role: staff.clinic_role,
        clinic_id: staff.clinic_id!,
        clinic_name: staff.clinic_name,
      }}
      isPlatformAdmin={Boolean(selectedClinicId)}
      clinics={clinics}
      selectedClinicId={selectedClinicId}
      permissions={Array.from(effectivePermissions)}
    >
      {children}
    </DashboardLayoutClient>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          <LoadingSpinner label="Loading dashboard..." />
        </div>
      }
    >
      <AuthenticatedDashboard>{children}</AuthenticatedDashboard>
    </Suspense>
  );
}
