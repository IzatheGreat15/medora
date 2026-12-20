"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  PermissionsProvider,
  usePermissions,
} from "@/components/providers/PermissionsProvider";
import type { PermissionKey } from "@/lib/auth/permissions";
import type { DashboardStaff } from "@/lib/auth/types";

type AuthContextType = {
  staff: DashboardStaff;
  clinicId: string;
  permissions: PermissionKey[];
  hasPermission: (permission: PermissionKey) => boolean;
  setStaff: (staff: DashboardStaff) => void;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function AuthContextInner({
  initialStaff,
  children,
}: {
  initialStaff: DashboardStaff;
  children: ReactNode;
}) {
  const [staff, setStaff] = useState(initialStaff);
  const { permissions, hasPermission } = usePermissions();

  useEffect(() => {
    setStaff(initialStaff);
  }, [initialStaff]);

  const value = useMemo(
    () => ({
      staff,
      clinicId: staff.clinic_id,
      permissions,
      hasPermission,
      setStaff,
    }),
    [staff, permissions, hasPermission],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default function AuthProvider({
  initialStaff,
  initialPermissions = [],
  children,
}: {
  initialStaff: DashboardStaff;
  initialPermissions?: PermissionKey[];
  children: ReactNode;
}) {
  return (
    <PermissionsProvider permissions={initialPermissions}>
      <AuthContextInner initialStaff={initialStaff}>
        {children}
      </AuthContextInner>
    </PermissionsProvider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }

  return context;
}
