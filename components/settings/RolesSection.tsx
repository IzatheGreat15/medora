"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import {
  createClinicRole,
  deleteClinicRole,
  getClinicRoles,
  updateClinicRole,
  type ClinicRole,
} from "@/app/(dashboard)/settings/roles/actions";
import {
  PERMISSION_CATEGORIES,
  type PermissionKey,
} from "@/lib/auth/permissions";
import LoadingSpinner from "@/components/shared/LoadingSpinner";
import Toast, { type ToastType } from "@/components/shared/Toast";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { ROLE_PRESETS } from "@/lib/auth/role-presets";
import { unwrapActionResult } from "@/lib/actions/result";

export default function RolesSection() {
  const { hasPermission } = usePermissions();
  const canCreateRole = hasPermission("role.create");
  const canUpdateRole = hasPermission("role.update");
  const canDeleteRole = hasPermission("role.delete");
  const showActionsColumn = canUpdateRole || canDeleteRole;

  const [roles, setRoles] = useState<ClinicRole[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<ClinicRole | null>(null);
  const [roleName, setRoleName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<Set<PermissionKey>>(
    new Set(),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [deletingRole, setDeletingRole] = useState<ClinicRole | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    type: ToastType;
  } | null>(null);

  const loadRoles = useCallback(async () => {
    setIsLoading(true);
    setAccessError(null);
    try {
      const data = unwrapActionResult(await getClinicRoles());
      setRoles(data);
    } catch (error) {
      setAccessError(
        error instanceof Error
          ? error.message
          : "You do not have permission to view roles.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (role) =>
        role.name.toLowerCase().includes(q) ||
        role.permissions.some((key) => key.toLowerCase().includes(q)),
    );
  }, [roles, search]);

  function openCreateModal() {
    setEditingRole(null);
    setRoleName("");
    setSelectedPermissions(new Set());
    setFormError(null);
    setIsModalOpen(true);
  }

  function openEditModal(role: ClinicRole) {
    setEditingRole(role);
    setRoleName(role.name);
    setSelectedPermissions(new Set(role.permissions));
    setFormError(null);
    setIsModalOpen(true);
  }

  function closeModal() {
    if (isSaving) return;
    setIsModalOpen(false);
    setEditingRole(null);
    setFormError(null);
  }

  function togglePermission(key: PermissionKey) {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleCategory(keys: PermissionKey[], checked: boolean) {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  async function handleSaveRole(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = roleName.trim();

    if (!trimmed) {
      setFormError("Role name is required.");
      return;
    }

    const isDuplicate = roles.some(
      (role) =>
        role.id !== editingRole?.id &&
        role.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );

    if (isDuplicate) {
      setFormError(`A role named "${trimmed}" already exists in this clinic.`);
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const permissions = Array.from(selectedPermissions);
      if (editingRole) {
        unwrapActionResult(await updateClinicRole({
          id: editingRole.id,
          name: trimmed,
          permissions,
        }));
        setToast({ message: `Updated role "${trimmed}".`, type: "success" });
      } else {
        unwrapActionResult(await createClinicRole({
          name: trimmed,
          permissions,
        }));
        setToast({ message: `Created role "${trimmed}".`, type: "success" });
      }
      setIsModalOpen(false);
      await loadRoles();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Failed to save role.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingRole) return;
    setIsDeleting(true);
    try {
      unwrapActionResult(await deleteClinicRole(deletingRole.id));
      setToast({
        message: `Deleted role "${deletingRole.name}".`,
        type: "success",
      });
      setDeletingRole(null);
      await loadRoles();
    } catch (error) {
      setToast({
        message:
          error instanceof Error ? error.message : "Failed to delete role.",
        type: "error",
      });
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#173F35]">
            Roles &amp; Permissions
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create custom roles and assign hardcoded object permissions within
            your clinic.
          </p>
        </div>

        {!accessError && canCreateRole && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#176B55] px-4 text-sm font-semibold text-white transition hover:bg-[#173F35]"
          >
            <Plus size={17} />
            Create Role
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center">
          <LoadingSpinner
            label="Loading roles..."
            className="flex-col text-sm text-slate-500"
            size={28}
          />
        </div>
      ) : accessError ? (
        <div
          role="alert"
          className="rounded-2xl border border-slate-200 bg-white p-10 text-center"
        >
          <h2 className="text-lg font-semibold text-[#173F35]">
            Access Restricted
          </h2>
          <p className="mt-2 text-sm text-slate-600">{accessError}</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-sm">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search roles or permissions..."
                aria-label="Search roles"
                className="h-10 w-full rounded-xl border border-slate-200 pl-10 pr-3 text-sm outline-none transition focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7]"
              />
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F7F9F6] px-3 py-1 text-xs font-medium text-[#173F35]">
              <ShieldCheck size={14} className="text-[#176B55]" />
              Own clinic only
            </span>
          </div>

          {filteredRoles.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No roles found for your clinic.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    <th className="px-3 py-3">Role Name</th>
                    <th className="px-3 py-3">Permissions</th>
                    <th className="px-3 py-3">Count</th>
                    {showActionsColumn && (
                      <th className="px-3 py-3 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRoles.map((role) => (
                    <tr key={role.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-4 font-semibold text-[#173F35]">
                        {role.name}
                      </td>
                      <td className="px-3 py-4">
                        {role.permissions.length === 0 ? (
                          <span className="text-xs text-slate-400">
                            No permissions assigned
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {role.permissions.map((key) => (
                              <span
                                key={key}
                                className="inline-flex rounded-md border border-slate-200 bg-[#F7F9F6] px-2 py-0.5 font-mono text-xs text-[#173F35]"
                              >
                                {key}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-4 text-xs text-slate-500">
                        {role.permissionCount}
                      </td>
                      {showActionsColumn && (
                        <td className="px-3 py-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canUpdateRole && (
                              <button
                                type="button"
                                onClick={() => openEditModal(role)}
                                aria-label={`Edit ${role.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-[#DDF3E7] hover:text-[#176B55]"
                              >
                                <Pencil size={16} />
                              </button>
                            )}
                            {canDeleteRole && (
                              <button
                                type="button"
                                onClick={() => setDeletingRole(role)}
                                aria-label={`Delete ${role.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="role-modal-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h2
                  id="role-modal-title"
                  className="text-lg font-bold text-[#173F35]"
                >
                  {editingRole ? `Edit Role: ${editingRole.name}` : "Create Role"}
                </h2>
                <p className="text-xs text-slate-500">
                  Permissions apply strictly to your own clinic.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRole} noValidate>
              <div className="space-y-5 p-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="roleNameInput"
                    className="block text-sm font-medium text-[#173F35]"
                  >
                    Role Name
                  </label>
                  <input
                    id="roleNameInput"
                    type="text"
                    value={roleName}
                    onChange={(e) => {
                      setRoleName(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="e.g., Branch Manager"
                    disabled={isSaving}
                    className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7]"
                  />
                  {formError && (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {formError}
                    </p>
                  )}
                </div>

                {!editingRole && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="rolePresetInput"
                      className="block text-sm font-medium text-[#173F35]"
                    >
                      Starter preset
                    </label>
                    <select
                      id="rolePresetInput"
                      value=""
                      onChange={(event) => {
                        const preset = ROLE_PRESETS.find(
                          (item) => item.name === event.target.value,
                        );
                        if (!preset) return;
                        setRoleName(preset.name);
                        setSelectedPermissions(
                          new Set<PermissionKey>(preset.permissions),
                        );
                        setFormError(null);
                      }}
                      disabled={isSaving}
                      className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7]"
                    >
                      <option value="">Choose a preset (optional)</option>
                      {ROLE_PRESETS.map((preset) => (
                        <option key={preset.name} value={preset.name}>
                          {preset.name} - {preset.description}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#173F35]">
                    Permissions Matrix
                  </h3>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {PERMISSION_CATEGORIES.map((category) => {
                      const catKeys = category.permissions.map((p) => p.key);
                      const allSelected = catKeys.every((k) =>
                        selectedPermissions.has(k),
                      );

                      return (
                        <div
                          key={category.object}
                          className="overflow-hidden rounded-xl border border-slate-200"
                        >
                          <div className="flex items-center justify-between border-b border-slate-200 bg-[#F7F9F6] px-3.5 py-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-[#173F35]">
                              {category.label}
                            </span>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                              <input
                                type="checkbox"
                                checked={allSelected}
                                onChange={(e) =>
                                  toggleCategory(catKeys, e.target.checked)
                                }
                                aria-label={`Select All ${category.label}`}
                                className="h-4 w-4 accent-[#176B55]"
                              />
                              Select All
                            </label>
                          </div>

                          <div className="divide-y divide-slate-100">
                            {category.permissions.map((perm) => (
                              <label
                                key={perm.key}
                                className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-sm hover:bg-slate-50"
                              >
                                <span className="inline-flex items-center gap-2 text-[#173F35]">
                                  <input
                                    type="checkbox"
                                    checked={selectedPermissions.has(perm.key)}
                                    onChange={() => togglePermission(perm.key)}
                                    className="h-4 w-4 accent-[#176B55]"
                                  />
                                  {perm.label}
                                </span>
                                <span className="font-mono text-xs text-slate-400">
                                  {perm.key}
                                </span>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 p-5">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSaving}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-10 items-center rounded-xl bg-[#176B55] px-4 text-sm font-semibold text-white hover:bg-[#173F35] disabled:opacity-60"
                >
                  {isSaving ? "Saving..." : "Save Role"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-role-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
          >
            <h2
              id="delete-role-title"
              className="text-base font-bold text-[#173F35]"
            >
              Delete Role
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Delete &ldquo;{deletingRole.name}&rdquo;? Any assigned staff role
              links will be cleanly removed.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingRole(null)}
                disabled={isDeleting}
                className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="h-10 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700"
              >
                {isDeleting ? "Deleting..." : "Delete Role"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
