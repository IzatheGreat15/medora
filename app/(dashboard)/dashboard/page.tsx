import { Suspense } from "react";
import { io } from "next/cache";

import DashboardPageContent from "@/components/dashboard/DashboardPageClient";
import { PermissionsProvider } from "@/components/providers/PermissionsProvider";
import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import { getEffectivePermissions } from "@/lib/auth/require-permission";
import { getDashboardData } from "@/lib/dashboard/get-dashboard-data";

async function DashboardDataContent() {
  await io();

  const { staff, clinicId } = await requireClinicUser();
  const effectivePermissions = await getEffectivePermissions(
    staff.id,
    clinicId,
    staff.role,
    staff.clinic_role,
  );

  const canViewBookings = effectivePermissions.has("booking.view");
  const canViewDoctors = effectivePermissions.has("doctor.view");
  const canViewBranches = effectivePermissions.has("branch.view");

  const dashboardData = await getDashboardData(clinicId, {
    canViewBookings,
    canViewDoctors,
    canViewBranches,
  });

  return (
    <PermissionsProvider permissions={Array.from(effectivePermissions)}>
      <DashboardPageContent staff={staff} data={dashboardData} />
    </PermissionsProvider>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading dashboard...</p>}>
      <DashboardDataContent />
    </Suspense>
  );
}
