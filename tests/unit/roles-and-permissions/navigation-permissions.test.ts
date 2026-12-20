// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  filterNavigationItems,
  ROUTE_VIEW_PERMISSIONS,
} from "@/lib/auth/navigation-permissions";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "@/lib/auth/permissions";

const SAMPLE_NAV = [
  { label: "Dashboard", href: "/dashboard" },
  {
    label: "Bookings",
    href: "/bookings",
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/bookings"],
  },
  {
    label: "Branches",
    href: "/branches",
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/branches"],
  },
  {
    label: "Doctors",
    href: "/doctors",
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/doctors"],
  },
  {
    label: "Services",
    href: "/services",
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/services"],
  },
  {
    label: "Settings",
    href: "/settings",
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings"],
    children: [
      {
        label: "Staff",
        href: "/settings/staff",
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/staff"],
      },
      {
        label: "Roles",
        href: "/settings/roles",
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/roles"],
      },
      {
        label: "Email Templates",
        href: "/settings/email-templates",
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/email-templates"],
      },
    ],
  },
  { label: "Help & support", href: "/help" },
];

describe("Navigation permissions filtering", () => {
  it("[NG] — empty permissions hides all permission-gated routes and Settings while keeping Dashboard and Help", () => {
    const visible = filterNavigationItems(SAMPLE_NAV, new Set<PermissionKey>());

    expect(visible.map((item) => item.label)).toEqual([
      "Dashboard",
      "Help & support",
    ]);
  });

  it("[OK] — single branch.view permission exposes only Branches among gated modules", () => {
    const visible = filterNavigationItems(
      SAMPLE_NAV,
      new Set<PermissionKey>(["branch.view"]),
    );

    expect(visible.map((item) => item.label)).toEqual([
      "Dashboard",
      "Branches",
      "Help & support",
    ]);
  });

  it("[OK] — clinic_settings.view without child permissions keeps Settings navigable with empty children", () => {
    const visible = filterNavigationItems(
      SAMPLE_NAV,
      new Set<PermissionKey>(["clinic_settings.view"]),
    );

    const settings = visible.find((item) => item.label === "Settings");
    expect(settings).toBeDefined();
    expect(settings?.canNavigateSelf).toBe(true);
    expect(settings?.children).toEqual([]);
  });

  it("[OK] — staff.view without clinic_settings.view keeps Settings non-navigable with only Staff child", () => {
    const visible = filterNavigationItems(
      SAMPLE_NAV,
      new Set<PermissionKey>(["staff.view"]),
    );

    const settings = visible.find((item) => item.label === "Settings");
    expect(settings).toBeDefined();
    expect(settings?.canNavigateSelf).toBe(false);
    expect(settings?.children?.map((child) => child.label)).toEqual(["Staff"]);
  });

  it("[OK] — full permissions expose every navigation item and Settings child", () => {
    const visible = filterNavigationItems(SAMPLE_NAV, ALL_PERMISSION_KEYS);

    expect(visible.map((item) => item.label)).toEqual([
      "Dashboard",
      "Bookings",
      "Branches",
      "Doctors",
      "Services",
      "Settings",
      "Help & support",
    ]);
    const settings = visible.find((item) => item.label === "Settings");
    expect(settings?.canNavigateSelf).toBe(true);
    expect(settings?.children?.map((child) => child.label)).toEqual([
      "Staff",
      "Roles",
      "Email Templates",
    ]);
  });
});
