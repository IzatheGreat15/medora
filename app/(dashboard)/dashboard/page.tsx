
import { Suspense } from "react";
import { io } from "next/cache";

import DashboardPageContent from "@/components/dashboard/DashboardPageClient";
import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import { getDashboardData } from "@/lib/dashboard/get-dashboard-data";

async function DashboardDataContent() {
  await io();

  const { staff, clinicId } = await requireClinicUser();

  const dashboardData = await getDashboardData(clinicId);

  return (
    <DashboardPageContent
      staff={staff}
      data={dashboardData}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading dashboard...</p>}>
      <DashboardDataContent />
    </Suspense>
  );
}
