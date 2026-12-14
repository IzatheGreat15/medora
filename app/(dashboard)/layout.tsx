
import { Suspense } from "react";
import { connection } from "next/server";

import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import DashboardLayoutClient from "@/components/dashboard/DashboardLayoutClient";
import LoadingSpinner from "@/components/shared/LoadingSpinner";

async function AuthenticatedDashboard({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();

  const { staff } = await requireClinicUser();

  return (
    <DashboardLayoutClient
      staff={{
        id: staff.id,
        first_name: staff.first_name,
        last_name: staff.last_name,
        role: "clinic_user",
        clinic_role: staff.clinic_role,
        clinic_id: staff.clinic_id!,
        clinic_name: staff.clinic_name,
      }}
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
