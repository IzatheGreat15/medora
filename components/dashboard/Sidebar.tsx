
"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarDays,
  Building2,
  Stethoscope,
  ClipboardList,
  Settings,
  HelpCircle,
  ChevronLeft,
  ChevronDown,
  LogOut,
  Users,
  Mail,
  ShieldCheck,
  History,
} from "lucide-react";

import { DashboardStaff } from "./DashboardLayoutClient";
import { logout } from "@/app/actions/auth";
import {
  filterNavigationItems,
  ROUTE_VIEW_PERMISSIONS,
  type FilteredNavigationItem,
} from "@/lib/auth/navigation-permissions";
import type { PermissionKey } from "@/lib/auth/permissions";

type NavigationChild = {
  label: string;
  href: string;
  icon: React.ElementType;
  requiredPermission?: PermissionKey;
};

type NavigationItem = {
  label: string;
  href: string;
  icon: React.ElementType;
  requiredPermission?: PermissionKey;
  children?: NavigationChild[];
};

const mainNavigation: NavigationItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Bookings",
    href: "/bookings",
    icon: CalendarDays,
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/bookings"],
  },
  {
    label: "Branches",
    href: "/branches",
    icon: Building2,
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/branches"],
  },
  {
    label: "Doctors",
    href: "/doctors",
    icon: Stethoscope,
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/doctors"],
  },
  {
    label: "Services",
    href: "/services",
    icon: ClipboardList,
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/services"],
  },
];

const bottomNavigation: NavigationItem[] = [
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings"],
    children: [
      {
        label: "Clinic Settings",
        href: "/settings",
        icon: Settings,
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings"],
      },
      {
        label: "Staff",
        href: "/settings/staff",
        icon: Users,
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/staff"],
      },
      {
        label: "Roles",
        href: "/settings/roles",
        icon: ShieldCheck,
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/roles"],
      },
      {
        label: "Email Templates",
        href: "/settings/email-templates",
        icon: Mail,
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/email-templates"],
      },
      {
        label: "Audit Logs",
        href: "/settings/audit-logs",
        icon: History,
        requiredPermission: ROUTE_VIEW_PERMISSIONS["/settings/audit-logs"],
      },
    ],
  },
  {
    label: "Help & support",
    href: "/help",
    icon: HelpCircle,
  },
];

type DashboardSidebarProps = {
  staff: DashboardStaff;
  permissions?: PermissionKey[];
  collapsed: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
};

export default function DashboardSidebar({
  staff,
  permissions = [],
  collapsed,
  onToggle,
  onNavigate,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const clinicName = staff.clinic_name;

  const permissionSet = useMemo(
    () => new Set<PermissionKey>(permissions),
    [permissions],
  );

  const visibleMainNavigation = useMemo(
    () => filterNavigationItems(mainNavigation, permissionSet),
    [permissionSet],
  );

  const visibleBottomNavigation = useMemo(
    () => filterNavigationItems(bottomNavigation, permissionSet),
    [permissionSet],
  );

  function isActive(href: string) {
    if (href === "/dashboard") {
      return pathname === href;
    }

    if (href === "/settings") {
      return pathname === href;
    }

    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside
      className={`relative flex h-full shrink-0 flex-col bg-[#173F35] text-white transition-[width] duration-200 ${
        collapsed ? "w-[76px]" : "w-[260px]"
      }`}
    >
      {/* Brand */}
      <div
        className={`flex h-[76px] shrink-0 items-center border-b border-white/10 ${
          collapsed ? "justify-center px-2" : "justify-between px-6"
        }`}
      >
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3 overflow-hidden"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#176B55]">
            <img src="/logo.webp" alt="Medora logo" />
          </span>

          {!collapsed && (
            <span className="text-[23px] font-extrabold tracking-tight">
              medora
            </span>
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggle}
            aria-label="Collapse sidebar"
            className="rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft size={18} />
          </button>
        )}
      </div>

      {/* Main navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-6">
        {!collapsed && (
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
            Workspace
          </p>
        )}

        <nav aria-label="Workspace" className="space-y-1.5">
          {visibleMainNavigation.map((item) => (
            <SidebarNavigationItem
              key={item.href}
              item={item}
              pathname={pathname}
              collapsed={collapsed}
              onToggleSidebar={onToggle}
              onNavigate={onNavigate}
              isActive={isActive}
            />
          ))}
        </nav>

        <div className="my-6 border-t border-white/10" />

        {!collapsed && (
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
            Preferences
          </p>
        )}

        <nav aria-label="Preferences" className="space-y-1.5">
          {visibleBottomNavigation.map((item) => (
            <SidebarNavigationItem
              key={item.href}
              item={item}
              pathname={pathname}
              collapsed={collapsed}
              onToggleSidebar={onToggle}
              onNavigate={onNavigate}
              isActive={isActive}
            />
          ))}
        </nav>
      </div>

      {/* Clinic account and logout */}
      <div className="shrink-0 border-t border-white/10 p-4">
        {!collapsed && (
          <div className="mb-3 rounded-xl border border-white/10 bg-white/5 p-3">
            <p className="truncate text-sm font-semibold">
              {clinicName}
            </p>

            <p className="mt-1 text-xs text-white/55">
              Clinic workspace
            </p>

            <div className="mt-3 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#82D5AC]" />
              <span className="text-[11px] text-white/65">
                Workspace active
              </span>
            </div>
          </div>
        )}

        <form action={logout}>
          <button
            type="submit"
            aria-label={collapsed ? "Log out" : undefined}
            title={collapsed ? "Log out" : undefined}
            className={`group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-white/65 transition hover:bg-rose-500/15 hover:text-rose-200 ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <LogOut
              size={19}
              aria-hidden="true"
              className="shrink-0 transition group-hover:text-rose-300"
            />

            {!collapsed && <span>Log out</span>}
          </button>
        </form>
      </div>

      {/* Expand button when collapsed */}
      {collapsed && (
        <button
          type="button"
          onClick={onToggle}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="absolute -right-3 top-[86px] z-20 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-[#173F35] shadow-sm"
        >
          <ChevronLeft size={14} className="rotate-180" />
        </button>
      )}
    </aside>
  );
}

// Reusable navigation item with optional dropdown children.
type SidebarNavigationItemProps = {
  item: FilteredNavigationItem<NavigationItem, NavigationChild>;
  pathname: string;
  collapsed: boolean;
  onToggleSidebar: () => void;
  onNavigate?: () => void;
  isActive: (href: string) => boolean;
};

function SidebarNavigationItem({
  item,
  pathname,
  collapsed,
  onToggleSidebar,
  onNavigate,
  isActive,
}: SidebarNavigationItemProps) {
  const [expanded, setExpanded] = useState(false);
  const submenuId = useId();

  const hasChildren = Boolean(item.children?.length);

  const childIsActive = item.children?.some((child) =>
    isActive(child.href),
  );

  const selfActive =
    item.canNavigateSelf &&
    (hasChildren ? pathname === item.href : isActive(item.href));
  const active = selfActive || Boolean(childIsActive);

  // Automatically expand when one of its child routes is active.
  useEffect(() => {
    if (childIsActive) {
      setExpanded(true);
    }
  }, [childIsActive, pathname]);

  const Icon = item.icon;
  const labelContent = (
    <>
      <Icon
        size={19}
        aria-hidden="true"
        strokeWidth={active ? 2.2 : 1.8}
        className={`shrink-0 ${
          active
            ? "text-[#B8E6D0]"
            : "text-white/60 group-hover:text-white"
        }`}
      />

      {!collapsed && <span className="truncate">{item.label}</span>}
    </>
  );

  return (
    <div>
      <div
        className={`group flex items-center rounded-xl transition ${
          active
            ? "bg-white/15 text-white shadow-sm"
            : "text-white/65 hover:bg-white/8 hover:text-white"
        } ${collapsed ? "justify-center" : ""}`}
      >
        {item.canNavigateSelf ? (
          <Link
            href={item.href}
            onClick={() => {
              if (collapsed && hasChildren) {
                setExpanded(true);
                onToggleSidebar();
              }
              onNavigate?.();
            }}
            aria-label={collapsed ? item.label : undefined}
            title={collapsed ? item.label : undefined}
            aria-current={selfActive ? "page" : undefined}
            className={`flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-sm font-medium ${
              collapsed ? "justify-center" : ""
            }`}
          >
            {labelContent}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${item.label}`}
            title={collapsed ? item.label : undefined}
            aria-expanded={expanded}
            aria-controls={hasChildren ? submenuId : undefined}
            className={`flex min-w-0 flex-1 items-center justify-between gap-3 px-3 py-3 text-left text-sm font-medium ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              {labelContent}
            </span>
            {hasChildren && !collapsed && (
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={`mr-1 shrink-0 text-white/50 transition-transform duration-200 group-hover:text-white ${
                  expanded ? "rotate-180" : ""
                }`}
              />
            )}
          </button>
        )}

        {item.canNavigateSelf && hasChildren && !collapsed && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${item.label}`}
            aria-expanded={expanded}
            aria-controls={submenuId}
            className="mr-2 rounded-lg p-2 text-white/50 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={`transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
            />
          </button>
        )}
      </div>

      {/* Dropdown children */}
      {hasChildren && expanded && (
        <div
          id={submenuId}
          className={`mt-1 space-y-1 ${
            collapsed
              ? "rounded-xl bg-white/5 p-1"
              : "ml-6 border-l border-white/15 pl-3"
          }`}
        >
          {item.children!.map((child) => {
            const ChildIcon = child.icon;
            const childActive = isActive(child.href);

            return (
              <Link
                key={child.href}
                href={child.href}
                onClick={onNavigate}
                aria-label={collapsed ? child.label : undefined}
                title={collapsed ? child.label : undefined}
                aria-current={childActive ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  childActive
                    ? "bg-white/15 text-[#B8E6D0]"
                    : "text-white/55 hover:bg-white/8 hover:text-white"
                } ${collapsed ? "justify-center" : ""}`}
              >
                <ChildIcon size={17} aria-hidden="true" className="shrink-0" />
                {!collapsed && <span>{child.label}</span>}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
