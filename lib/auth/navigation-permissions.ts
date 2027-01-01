import type { PermissionKey } from "./permissions";

export const ROUTE_VIEW_PERMISSIONS = {
  "/bookings": "booking.view",
  "/branches": "branch.view",
  "/doctors": "doctor.view",
  "/services": "service.view",
  "/settings": "clinic_settings.view",
  "/settings/staff": "staff.view",
  "/settings/roles": "role.view",
  "/settings/email-templates": "email_template.view",
  "/settings/audit-logs": "audit_log.view",
} as const satisfies Record<string, PermissionKey>;

export type NavigationChildItem = {
  requiredPermission?: PermissionKey;
};

export type NavigationParentItem<TChild extends NavigationChildItem = NavigationChildItem> = {
  requiredPermission?: PermissionKey;
  children?: readonly TChild[];
};

export type FilteredNavigationItem<
  TItem extends NavigationParentItem<TChild>,
  TChild extends NavigationChildItem = NonNullable<TItem["children"]>[number],
> = Omit<TItem, "children"> & {
  canNavigateSelf: boolean;
  children?: TChild[];
};

/**
 * Filters navigation items and their nested children against a user's effective
 * `*.view` permissions. Parent items with children remain visible if the user
 * can view either the parent itself or at least one child route.
 */
export function filterNavigationItems<
  TItem extends NavigationParentItem<TChild>,
  TChild extends NavigationChildItem = NonNullable<TItem["children"]>[number],
>(
  items: readonly TItem[],
  permissions: ReadonlySet<PermissionKey>,
): FilteredNavigationItem<TItem, TChild>[] {
  const result: FilteredNavigationItem<TItem, TChild>[] = [];

  for (const item of items) {
    const canNavigateSelf =
      !item.requiredPermission || permissions.has(item.requiredPermission);

    if (item.children && item.children.length > 0) {
      const visibleChildren = item.children.filter(
        (child) =>
          !child.requiredPermission ||
          permissions.has(child.requiredPermission),
      );

      if (!canNavigateSelf && visibleChildren.length === 0) {
        continue;
      }

      result.push({
        ...item,
        canNavigateSelf,
        children: visibleChildren,
      });
      continue;
    }

    if (!canNavigateSelf) {
      continue;
    }

    result.push({
      ...item,
      canNavigateSelf: true,
      children: undefined,
    });
  }

  return result;
}
