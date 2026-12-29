
import { Suspense } from "react";
import { connection } from "next/server";

import PlatformAdminLayout from "@/components/admin/PlatformAdminLayout";
import { requirePlatformAdmin } from "@/lib/auth/require-platform-admin";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getAdminClinicContext } from "@/lib/auth/admin-clinic-context";

async function AuthenticatedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Authentication depends on the current request and its cookies.
  await connection();

  const { staff } = await requirePlatformAdmin();
  const admin = createSupabaseAdmin();
  const [{ data: clinics }, clinicContext] = await Promise.all([
    admin.from("clinics").select("id, name").order("name"),
    getAdminClinicContext(staff.id),
  ]);

  return (
    <PlatformAdminLayout
      staff={{
        first_name: staff.first_name,
        last_name: staff.last_name,
        role: staff.role,
        clinic_role: null,
      }}
      clinics={(clinics ?? []).map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
      }))}
      selectedClinicId={clinicContext?.clinicId ?? null}
    >
      {children}
    </PlatformAdminLayout>
  );
}

export default function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
          <LoadingSpinner label="Loading admin dashboard..." />
        </div>
      }
    >
      <AuthenticatedAdminLayout>
        {children}
      </AuthenticatedAdminLayout>
    </Suspense>
  );
}
