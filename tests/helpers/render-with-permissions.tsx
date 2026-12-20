import type { ReactElement } from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { PermissionsProvider } from "@/components/providers/PermissionsProvider";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "@/lib/auth/permissions";

export function renderWithPermissions(
  ui: ReactElement,
  permissions: PermissionKey[] = [...ALL_PERMISSION_KEYS],
  options?: Omit<RenderOptions, "wrapper">,
) {
  return render(
    <PermissionsProvider permissions={permissions}>{ui}</PermissionsProvider>,
    options,
  );
}
