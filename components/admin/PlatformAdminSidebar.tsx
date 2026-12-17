
"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  Layers3,
  ChevronLeft,
  ChevronDown,
  LogOut,
  CalendarDays,
  Stethoscope,
  ClipboardList,
  Settings,
  HelpCircle,
} from "lucide-react";
import { logout } from "@/app/actions/auth";
import { selectClinicAsAdmin } from "@/app/(admin)/admin/clinics/actions";

const navigation = [
  {
    label: "Overview",
    href: "/admin",
    icon: LayoutDashboard,
  },
  {
    label: "Clinics",
    href: "/admin/clinics",
    icon: Building2,
  },
  {
    label: "Subscription Plans",
    href: "/admin/subscription-plans",
    icon: Layers3,
  },
];

type Props = {
  collapsed: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
  clinics: { id: string; name: string }[];
  selectedClinicId: string | null;
};

export default function PlatformAdminSidebar({
  collapsed,
  onToggle,
  onNavigate,
  clinics,
  selectedClinicId,
}: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [clinicMenuOpen, setClinicMenuOpen] = useState(false);
  const selectedClinic = clinics.find(
    (clinic) => clinic.id === selectedClinicId,
  );

  async function selectClinic(clinicId: string) {
    if (!clinicId) return;
    await selectClinicAsAdmin(clinicId);
    setClinicMenuOpen(false);
    router.push("/dashboard");
    router.refresh();
  }

  function isActive(href: string) {
    if (href === "/admin") {
      return pathname === href;
    }

    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside
      className={`relative flex h-full shrink-0 flex-col
        bg-[#173F35] text-white transition-[width] duration-200
        ${collapsed ? "w-[76px]" : "w-[260px]"}`}
    >
      {/* Brand */}
      <div
        className={`flex h-[76px] shrink-0 items-center
          border-b border-white/10
          ${collapsed ? "justify-center px-2" : "justify-between px-6"}`}
      >
        <Link
          href="/admin"
          onClick={onNavigate}
          title={collapsed ? "Medora" : undefined}
          className="flex items-center gap-3 overflow-hidden"
        >
          <span className="flex h-9 w-9 shrink-0 items-center
            justify-center rounded-xl bg-white">
            <img
              src="/logo.webp"
              alt="Medora"
            />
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
            className="rounded-lg p-1.5 text-white/60 transition
              hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft size={18} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-6">
        {!collapsed && (
          <p className="mb-3 px-3 text-[10px] font-bold uppercase
            tracking-[0.16em] text-white/45">
            Workspace
          </p>
        )}

        <nav className="space-y-1.5">
          {navigation.map(({ label, href, icon: Icon }) => {
            const active = isActive(href);

            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                title={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                className={`group flex items-center gap-3 rounded-xl
                  px-3 py-3 text-sm font-medium transition
                  ${active
                    ? "bg-white/15 text-white shadow-sm"
                    : "text-white/65 hover:bg-white/8 hover:text-white"
                  }
                  ${collapsed ? "justify-center" : ""}`}
              >
                <Icon
                  size={19}
                  strokeWidth={active ? 2.2 : 1.8}
                  className={`shrink-0 ${active
                      ? "text-[#B8E6D0]"
                      : "text-white/60 group-hover:text-white"
                    }`}
                />

                {!collapsed && <span>{label}</span>}

                {active && !collapsed && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full
                    bg-[#B8E6D0]" />
                )}
              </Link>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="mt-5">
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
              Clinic
            </p>
            <button
              type="button"
              onClick={() => setClinicMenuOpen((open) => !open)}
              aria-expanded={clinicMenuOpen}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-left text-sm text-white/80 transition hover:bg-white/10"
            >
              <Building2 size={19} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {selectedClinic?.name ?? "Select clinic"}
              </span>
              <ChevronDown
                size={16}
                className={`shrink-0 transition-transform ${
                  clinicMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {clinicMenuOpen && (
              <div className="mt-1 max-h-52 overflow-y-auto rounded-xl border border-white/10 bg-[#173F35] p-1 shadow-xl">
                {clinics.map((clinic) => (
                  <button
                    key={clinic.id}
                    type="button"
                    onClick={() => void selectClinic(clinic.id)}
                    className={`w-full rounded-lg px-3 py-2 text-left text-sm transition ${
                      selectedClinicId === clinic.id
                        ? "bg-white/15 text-white"
                        : "text-white/65 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {clinic.name}
                  </button>
                ))}
              </div>
            )}

            {selectedClinicId && (
              <nav className="mt-4 space-y-1.5">
                {[
                  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
                  { label: "Bookings", href: "/bookings", icon: CalendarDays },
                  { label: "Branches", href: "/branches", icon: Building2 },
                  { label: "Doctors", href: "/doctors", icon: Stethoscope },
                  { label: "Services", href: "/services", icon: ClipboardList },
                  { label: "Settings", href: "/settings", icon: Settings },
                  { label: "Help & support", href: "/help", icon: HelpCircle },
                ].map(({ label, href, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={onNavigate}
                    title={collapsed ? label : undefined}
                    aria-current={
                      pathname === href || pathname.startsWith(`${href}/`)
                        ? "page"
                        : undefined
                    }
                    className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                      pathname === href || pathname.startsWith(`${href}/`)
                        ? "bg-white/15 text-white"
                        : "text-white/65 hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    <Icon size={19} className="shrink-0 text-white/60 group-hover:text-white" />
                    <span>{label}</span>
                  </Link>
                ))}
              </nav>
            )}
          </div>
        )}
      </div>

      {/* Platform account card */}
      {!collapsed && (
        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="rounded-xl border border-white/10
            bg-white/5 p-3">
            <p className="truncate text-sm font-semibold">
              Medora Platform
            </p>
            <p className="mt-1 text-xs text-white/55">
              Administration
            </p>

            <div className="mt-3">
              <form action={logout}>
                <button
                  type="submit"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-white/65 transition hover:bg-white/10 hover:text-white"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Logout</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Expand button */}
      {collapsed && (
        <button
          type="button"
          onClick={onToggle}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="absolute -right-3 top-[86px] z-20
            flex h-6 w-6 items-center justify-center rounded-full
            border border-slate-200 bg-white text-[#173F35] shadow-sm"
        >
          <ChevronLeft size={14} className="rotate-180" />
        </button>
      )}
    </aside>
  );
}
