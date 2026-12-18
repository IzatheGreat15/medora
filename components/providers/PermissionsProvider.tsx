"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { PermissionKey } from "@/lib/auth/permissions";

type PermissionsContextValue = {
  permissions: PermissionKey[];
  hasPermission: (permission: PermissionKey) => boolean;
};

const EMPTY_PERMISSIONS: PermissionKey[] = [];
const EMPTY_SET = new Set<PermissionKey>();

const PermissionsContext = createContext<PermissionsContextValue>({
  permissions: EMPTY_PERMISSIONS,
  hasPermission: () => false,
});

export function PermissionsProvider({
  permissions = EMPTY_PERMISSIONS,
  children,
}: {
  permissions?: PermissionKey[];
  children: ReactNode;
}) {
  const permissionSet = useMemo(
    () => (permissions.length === 0 ? EMPTY_SET : new Set<PermissionKey>(permissions)),
    [permissions],
  );

  const hasPermission = useCallback(
    (permission: PermissionKey) => permissionSet.has(permission),
    [permissionSet],
  );

  const value = useMemo(
    () => ({
      permissions,
      hasPermission,
    }),
    [permissions, hasPermission],
  );

  return (
    <PermissionsContext.Provider value={value}>
      {children}
    </PermissionsContext.Provider>
  );
}

/**
 * Returns the caller's effective clinic permissions from the nearest server-supplied
 * PermissionsProvider. Fails closed (empty permissions) when no provider is present.
 */
export function usePermissions(): PermissionsContextValue {
  return useContext(PermissionsContext);
}
