
"use client";

import { Suspense, useState } from "react";
import { usePathname } from "next/navigation";
import DashboardSidebar from "@/components/dashboard/Sidebar";
import PlatformAdminSidebar from "@/components/admin/PlatformAdminSidebar";
import DashboardNavbar from "@/components/dashboard/Navbar";
import AuthProvider from "@/components/providers/AuthProvider";
import { PermissionsProvider } from "@/components/providers/PermissionsProvider";
import type { PermissionKey } from "@/lib/auth/permissions";
import type { DashboardStaff } from "@/lib/auth/types";

export type { DashboardStaff } from "@/lib/auth/types";

export default function DashboardLayoutClient({
  children,
  staff,
  isPlatformAdmin,
  clinics,
  selectedClinicId,
  permissions = [],
}: Readonly<{
  children: React.ReactNode;
  staff: DashboardStaff;
  isPlatformAdmin: boolean;
  clinics: { id: string; name: string }[];
  selectedClinicId: string | null;
  permissions?: PermissionKey[];
}>) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  function closeMobileMenu() {
    setMobileMenuOpen(false);
  }

  return (
    <AuthProvider initialStaff={staff} initialPermissions={permissions}>
      <PermissionsProvider permissions={permissions}>
    <div className="min-h-screen bg-[#F7F9F6]">
      <div className="flex min-h-screen">
        {/* Desktop sidebar */}
        <div className="sticky top-0 hidden h-screen shrink-0 lg:block">
          <Suspense
            fallback={<div className="h-screen w-64 bg-[#173F35]" />}
          >
            {isPlatformAdmin ? (
              <PlatformAdminSidebar
                collapsed={collapsed}
                onToggle={() => setCollapsed((value) => !value)}
                clinics={clinics}
                selectedClinicId={selectedClinicId}
              />
            ) : (
              <DashboardSidebar
                staff={staff}
                permissions={permissions}
                collapsed={collapsed}
                onToggle={() => setCollapsed((value) => !value)}
              />
            )}
          </Suspense>
        </div>

        {/* Mobile sidebar overlay */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={closeMobileMenu}
              className="absolute inset-0 h-full w-full bg-black/40"
            />

            <div className="absolute inset-y-0 left-0 z-10 h-full shadow-2xl">
              <Suspense
                fallback={
                  <div className="h-screen w-64 bg-[#173F35]" />
                }
              >
                {isPlatformAdmin ? (
                  <PlatformAdminSidebar
                    collapsed={false}
                    onToggle={closeMobileMenu}
                    onNavigate={closeMobileMenu}
                    clinics={clinics}
                    selectedClinicId={selectedClinicId}
                  />
                ) : (
                  <DashboardSidebar
                    staff={staff}
                    permissions={permissions}
                    collapsed={false}
                    onToggle={closeMobileMenu}
                    onNavigate={closeMobileMenu}
                  />
                )}
              </Suspense>
            </div>
          </div>
        )}

        {/* Main workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <Suspense
            fallback={
              <div className="h-16 shrink-0 border-b border-slate-200 bg-white" />
            }
          >
            <DashboardNavbarWithPathname
              staff={staff}
              onMenuClick={() => setMobileMenuOpen(true)}
            />
          </Suspense>

          <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
            {children}
          </main>
        </div>
      </div>
      </div>
      </PermissionsProvider>
    </AuthProvider>
  );
}

function DashboardNavbarWithPathname({
  staff,
  onMenuClick,
}: {
  staff: DashboardStaff;
  onMenuClick: () => void;
}) {
  const pathname = usePathname();

  return (
    <DashboardNavbar
      key={pathname}
      staff={staff}
      onMenuClick={onMenuClick}
    />
  );
}
