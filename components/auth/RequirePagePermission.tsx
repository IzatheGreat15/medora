import "server-only";

import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ShieldAlert } from "lucide-react";

import { PermissionsProvider } from "@/components/providers/PermissionsProvider";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import { PERMISSION_REGISTRY, type PermissionKey } from "@/lib/auth/permissions";
import { checkPagePermission } from "@/lib/auth/require-permission";

export async function PermissionGate({
  permission,
  children,
}: {
  permission: PermissionKey;
  children: React.ReactNode;
}) {
  await connection();

  const result = await checkPagePermission(permission);

  if (!result.allowed) {
    const permissionMeta = PERMISSION_REGISTRY.find(
      (entry) => entry.key === result.requiredPermission,
    );
    const permissionLabel = permissionMeta?.label ?? result.requiredPermission;

    return (
      <section
        aria-labelledby="access-restricted-heading"
        className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2
          id="access-restricted-heading"
          className="mt-4 text-lg font-semibold text-[#173F35]"
        >
          Access Restricted
        </h2>
        <p role="alert" className="mt-2 text-sm text-slate-600">
          You need the {permissionLabel} (&ldquo;{result.requiredPermission}&rdquo;)
          permission to view this page. Contact your clinic administrator if you
          need access.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-[#176B55] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#173F35]"
        >
          Back to Dashboard
        </Link>
      </section>
    );
  }

  return (
    <PermissionsProvider permissions={Array.from(result.permissions)}>
      {children}
    </PermissionsProvider>
  );
}

export default function RequirePagePermission({
  permission,
  children,
}: {
  permission: PermissionKey;
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-64 items-center justify-center text-sm text-slate-500">
          <LoadingSpinner label="Checking permissions..." size={20} />
        </div>
      }
    >
      <PermissionGate permission={permission}>{children}</PermissionGate>
    </Suspense>
  );
}
