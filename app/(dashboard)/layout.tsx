
import { Suspense } from "react";
import { connection } from "next/server";

import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import { getEffectivePermissions } from "@/lib/auth/require-permission";
import DashboardLayoutClient from "@/components/dashboard/DashboardLayoutClient";
import LoadingSpinner from "@/components/shared/LoadingSpinner";

async function AuthenticatedDashboard({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();

  // requireClinicUser() only admits clinic users. Platform-admin override
  // mode (signed clinic-context cookie) is wired in a later [M-08] step;
  // never derive it from a cookie without verifying the caller's role.
  const { staff, clinicId } = await requireClinicUser();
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
      isPlatformAdmin={false}
      clinics={[]}
      selectedClinicId={null}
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
