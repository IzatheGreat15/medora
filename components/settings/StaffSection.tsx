
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  UserRoundPlus,
  UserRoundX,
  X,
} from "lucide-react";

import {
  getClinicStaff,
  createClinicStaff,
  updateClinicStaff,
  updateClinicStaffStatus,
  deleteClinicStaff,
  type ClinicStaffMember,
} from "./actions";
import {
  getClinicRoles,
  type ClinicRole,
} from "@/app/(dashboard)/settings/roles/actions";
import Toast, { ToastType } from "../shared/Toast";
import LoadingSpinner from "../shared/LoadingSpinner";
import CustomSelect from "../shared/CustomSelect";
import { usePermissions } from "@/components/providers/PermissionsProvider";
import { unwrapActionResult } from "@/lib/actions/result";

type StaffStatus = "Active" | "Inactive";
type StaffMember = ClinicStaffMember;

type ConfirmationState = {
  title: string;
  message: string;
  confirmLabel: string;
  isDanger?: boolean;
  onConfirm: () => Promise<void>;
};

export default function StaffSection() {
  const { hasPermission } = usePermissions();
  const canCreateStaff = hasPermission("staff.create");
  const canUpdateStaff = hasPermission("staff.update");
  const canDeleteStaff = hasPermission("staff.delete");
  const canViewRoles = hasPermission("role.view");
  const showActionsColumn = canUpdateStaff || canDeleteStaff;

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [availableRoles, setAvailableRoles] = useState<ClinicRole[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");

  const [isLoading, setIsLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [rolesAccessDenied, setRolesAccessDenied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [toast, setToast] = useState<{
    message: string;
    type: ToastType;
  } | null>(null);

  const closeToast = useCallback(() => {
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = "success") => {
      setToast({ message, type });
    },
    [],
  );

  const loadStaff = useCallback(async () => {
    setIsLoading(true);
    setAccessError(null);

    try {
      const result = unwrapActionResult(await getClinicStaff());
      let rolesResult: ClinicRole[] = [];
      if (canViewRoles) {
        try {
          rolesResult = unwrapActionResult(await getClinicRoles());
          setRolesAccessDenied(false);
        } catch {
          setRolesAccessDenied(true);
        }
      } else {
        setRolesAccessDenied(true);
      }
      setStaff(result);
      setAvailableRoles(rolesResult);
    } catch (error) {
      console.error("Failed to load clinic staff:", error);
      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong while loading staff.";
      setAccessError(message);
      showToast(message, "error");
    } finally {
      setIsLoading(false);
    }
  }, [canViewRoles, showToast]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const filteredStaff = useMemo(() => {
    const query = search.trim().toLowerCase();

    return staff.filter((member) => {
      const matchesSearch =
        !query ||
        member.name.toLowerCase().includes(query) ||
        member.email.toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "All statuses" ||
        member.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [staff, search, statusFilter]);

  function openAddModal() {
    setEditingStaff(null);
    setName("");
    setEmail("");
    setSelectedRoleIds([]);
    setIsModalOpen(true);
  }

  function openEditModal(member: StaffMember) {
    setEditingStaff(member);
    setName(member.name);
    setEmail(member.email);
    setSelectedRoleIds((member.roles ?? []).map((r) => r.id));
    setIsModalOpen(true);
  }

  function closeModal() {
    if (isSaving) return;

    setIsModalOpen(false);
    setEditingStaff(null);
    setName("");
    setEmail("");
    setSelectedRoleIds([]);
  }

  function toggleRoleSelection(roleId: string) {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId)
        ? prev.filter((id) => id !== roleId)
        : [...prev, roleId],
    );
  }

  async function handleSaveStaff(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      showToast("Enter the staff member's name and email.", "error");
      return;
    }

    const duplicateEmail = staff.some(
      (member) =>
        member.email.toLowerCase() === cleanEmail &&
        member.id !== editingStaff?.id,
    );

    if (duplicateEmail) {
      showToast("A staff member with this email already exists.", "error");
      return;
    }

    setIsSaving(true);

    try {
      if (editingStaff) {
        const result = unwrapActionResult(await updateClinicStaff({
          id: editingStaff.id,
          name: cleanName,
          email: cleanEmail,
          roleIds: rolesAccessDenied ? undefined : selectedRoleIds,
        }));

        if (!result.success) {
          throw new Error(result.message || "Failed to update staff member.");
        }

        setIsModalOpen(false);
        setEditingStaff(null);
        setName("");
        setEmail("");
        setSelectedRoleIds([]);

        showToast(result.message || `${cleanName}'s details were updated.`);

        await loadStaff();
      } else {
        const result = unwrapActionResult(await createClinicStaff({
          name: cleanName,
          email: cleanEmail,
          roleIds: selectedRoleIds,
        }));

        if (!result.success) {
          throw new Error(result.message || "Failed to create staff member.");
        }

        setIsModalOpen(false);
        setEditingStaff(null);
        setName("");
        setEmail("");
        setSelectedRoleIds([]);

        showToast(
          result.warning ||
            result.message ||
            `${cleanName} was added successfully. An invitation email will be sent.`,
        );

        await loadStaff();
      }
    } catch (error) {
      console.error("Failed to save staff member:", error);

      showToast(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
        "error",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function executeToggleStatus(member: StaffMember) {
    const nextStatus: StaffStatus =
      member.status === "Active" ? "Inactive" : "Active";
    const action = nextStatus === "Inactive" ? "deactivate" : "activate";

    setProcessingId(member.id);

    try {
      const result = unwrapActionResult(await updateClinicStaffStatus({
        id: member.id,
        status: nextStatus,
      }));

      if (!result.success) {
        throw new Error(result.message || `Failed to ${action} staff member.`);
      }

      showToast(
        result.message ||
          `${member.name} was ${nextStatus === "Active" ? "activated" : "deactivated"} successfully.`,
      );

      await loadStaff();
    } catch (error) {
      console.error("Failed to update staff status:", error);
      showToast(
        error instanceof Error
          ? error.message
          : "Something went wrong while updating staff status.",
        "error",
      );
    } finally {
      setProcessingId(null);
    }
  }

  function toggleStatus(member: StaffMember) {
    const nextStatus: StaffStatus =
      member.status === "Active" ? "Inactive" : "Active";
    const action = nextStatus === "Inactive" ? "Deactivate" : "Activate";

    setConfirmation({
      title: `${action} staff member?`,
      message: `Are you sure you want to ${action.toLowerCase()} ${member.name}?`,
      confirmLabel: action,
      isDanger: nextStatus === "Inactive",
      onConfirm: () => executeToggleStatus(member),
    });
  }

  async function executeDeleteStaff(member: StaffMember) {
    setProcessingId(member.id);

    try {
      const result = unwrapActionResult(await deleteClinicStaff(member.id));

      if (!result.success) {
        throw new Error(result.message || "Failed to delete staff member.");
      }

      showToast(result.message || `${member.name} was deleted successfully.`);
      await loadStaff();
    } catch (error) {
      console.error("Failed to delete staff member:", error);
      showToast(
        error instanceof Error
          ? error.message
          : "Something went wrong while deleting staff.",
        "error",
      );
    } finally {
      setProcessingId(null);
    }
  }

  function handleDeleteStaff(member: StaffMember) {
    setConfirmation({
      title: "Delete staff member?",
      message: `Are you sure you want to permanently delete ${member.name}? This action cannot be undone.`,
      confirmLabel: "Delete staff",
      isDanger: true,
      onConfirm: () => executeDeleteStaff(member),
    });
  }

  async function handleConfirmAction() {
    if (!confirmation || isConfirming) return;

    setIsConfirming(true);
    try {
      await confirmation.onConfirm();
      setConfirmation(null);
    } finally {
      setIsConfirming(false);
    }
  }


  return (
    <>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={closeToast}
        />
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {/* Section header */}
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDF3E7] text-[#176B55]">
              <UserRoundPlus size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-[#173F35]">
                Staff members
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Manage who can access your clinic.
              </p>
            </div>
          </div>

          {!accessError && canCreateStaff && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#176B55] px-4 text-sm font-semibold text-white transition hover:bg-[#173F35] focus:outline-none focus:ring-2 focus:ring-[#82A995] focus:ring-offset-2"
            >
              <Plus size={17} />
              Add staff
            </button>
          )}
        </div>

        <div className="p-4 sm:p-6">
          {/* Search and filters */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4 sm:gap-3">
            <p className="hidden shrink-0 text-sm text-slate-500 md:block">
              <span className="font-semibold text-[#173F35]">
                {filteredStaff.length}
              </span>{" "}
              found
            </p>

            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-4">
              {/* Search */}
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  size={18}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search staff..."
                  aria-label="Search staff"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-2 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] sm:h-11 sm:pl-10 sm:pr-4"
                />
              </div>

              {/* Status filter */}
              <CustomSelect
                  value={statusFilter}
                  onValueChange={setStatusFilter}
                  aria-label="Filter staff by status"
                  containerClassName="w-[112px] shrink-0 sm:w-36"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white py-2 pl-2 pr-7 text-xs text-slate-600 outline-none focus:border-[#82A995] sm:h-11 sm:pl-3 sm:pr-9 sm:text-sm"
              >
                  <option>All statuses</option>
                  <option>Active</option>
                  <option>Inactive</option>
              </CustomSelect>
            </div>
          </div>

          {/* Loading */}
          {isLoading ? (
            <div className="py-12 text-center">
              <LoadingSpinner
                label="Loading staff members..."
                className="flex-col text-sm text-slate-500"
                size={28}
              />
            </div>
          ) : accessError ? (
            <div role="alert" className="py-12 text-center">
              <p className="text-base font-semibold text-[#173F35]">
                Access Restricted
              </p>
              <p className="mt-1 text-sm text-slate-500">{accessError}</p>
            </div>
          ) : filteredStaff.length > 0 ? (
            /* Staff table */
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="px-3 py-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Staff member
                    </th>
                    <th className="px-3 py-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Access
                    </th>
                    <th className="px-3 py-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Status
                    </th>
                    {showActionsColumn && (
                      <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredStaff.map((member) => {
                    const initials = member.name
                      .split(/\s+/)
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();

                    const isProcessing = processingId === member.id;

                    return (
                      <tr
                        key={member.id}
                        className="transition hover:bg-slate-50/70"
                      >
                        {/* Name and email */}
                        <td className="px-3 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDF3E7] text-sm font-semibold text-[#176B55]">
                              {initials}
                            </div>

                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#173F35]">
                                {member.name}
                              </p>
                              <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                                <Mail size={13} />
                                {member.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Assigned roles */}
                        <td className="px-3 py-4">
                          {member.clinic_role === "owner" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DDF3E7] px-2.5 py-1 text-xs font-semibold text-[#176B55]">
                              <ShieldCheck size={14} />
                              Clinic Owner
                            </span>
                          ) : (member.roles ?? []).length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {member.roles.map((role) => (
                                <span
                                  key={role.id}
                                  className="inline-flex items-center rounded-md border border-slate-200 bg-[#F7F9F6] px-2 py-0.5 text-xs font-medium text-[#173F35]"
                                >
                                  {role.name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              No roles assigned
                            </span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-3 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                              member.status === "Active"
                                ? "bg-[#DDF3E7] text-[#176B55]"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                member.status === "Active"
                                  ? "bg-[#176B55]"
                                  : "bg-slate-400"
                              }`}
                            />
                            {member.status}
                          </span>
                        </td>

                        {/* Actions */}
                        {showActionsColumn && (
                          <td className="px-3 py-4">
                            <div className="flex items-center justify-end gap-1">
                              {/* Edit */}
                              {canUpdateStaff && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(member)}
                                  disabled={isProcessing}
                                  aria-label={`Edit ${member.name}`}
                                  title="Edit staff"
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-[#DDF3E7] hover:text-[#176B55] focus:outline-none focus:ring-2 focus:ring-[#82A995] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Pencil size={16} />
                                </button>
                              )}

                              {/* Activate / Deactivate */}
                              {canUpdateStaff && (
                                <button
                                  type="button"
                                  onClick={() => toggleStatus(member)}
                                  disabled={isProcessing}
                                  aria-label={
                                    member.status === "Active"
                                      ? `Deactivate ${member.name}`
                                      : `Activate ${member.name}`
                                  }
                                  title={
                                    member.status === "Active"
                                      ? "Deactivate staff"
                                      : "Activate staff"
                                  }
                                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition focus:outline-none focus:ring-2 focus:ring-[#82A995] disabled:cursor-not-allowed disabled:opacity-40 ${
                                    member.status === "Active"
                                      ? "text-amber-600 hover:bg-amber-50"
                                      : "text-[#176B55] hover:bg-[#DDF3E7]"
                                  }`}
                                >
                                  {isProcessing ? (
                                    <LoadingSpinner
                                      label={`${member.status === "Active" ? "Deactivating" : "Activating"} ${member.name}`}
                                      showLabel={false}
                                      size={16}
                                    />
                                  ) : (
                                    <UserRoundX size={17} />
                                  )}
                                </button>
                              )}

                              {/* Delete */}
                              {canDeleteStaff && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStaff(member)}
                                  disabled={isProcessing}
                                  aria-label={`Delete ${member.name}`}
                                  title="Delete staff"
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-200 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center">
              <UserRound
                size={30}
                className="mx-auto text-slate-300"
              />

              <p className="mt-3 text-sm font-medium text-[#173F35]">
                No staff found
              </p>

              <p className="mt-1 text-sm text-slate-500">
                {search || statusFilter !== "All statuses"
                  ? "Try another search or change the status filter."
                  : canCreateStaff
                    ? "Add your first staff member to get started."
                    : "No staff members have been added yet."}
              </p>
            </div>
          )}

          {/* Permissions notice */}
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" />
            <p>
              Staff permissions are aggregated from their assigned clinic roles.
              Clinic owners retain full clinic access.
            </p>
          </div>
        </div>
      </section>

      {/* Add / Edit staff modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto mb-0 bg-black/40 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !isSaving
            ) {
              closeModal();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="staff-modal-title"
            className="my-auto w-full max-w-md rounded-2xl bg-white shadow-xl"
          >
            {/* Modal header */}
            <div className="flex items-start justify-between border-b border-slate-100 p-5">
              <div>
                <h3
                  id="staff-modal-title"
                  className="text-lg font-semibold text-[#173F35]"
                >
                  {editingStaff ? "Edit staff member" : "Add staff member"}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  {editingStaff
                    ? "Update this staff member's details."
                    : "Add someone to your clinic team."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={isSaving}
                aria-label="Close modal"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
              >
                <X size={19} />
              </button>
            </div>

            {/* Modal form */}
            <form onSubmit={handleSaveStaff}>
              <div className="space-y-4 p-5">
                <div className="space-y-2">
                  <label
                    htmlFor="staffName"
                    className="block text-sm font-medium text-[#173F35]"
                  >
                    Full name
                  </label>

                  <input
                    id="staffName"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Enter full name"
                    maxLength={120}
                    autoFocus
                    required
                    disabled={isSaving}
                    className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:bg-slate-50"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="staffEmail"
                    className="block text-sm font-medium text-[#173F35]"
                  >
                    Email address
                  </label>

                  <input
                    id="staffEmail"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@clinic.com"
                    maxLength={254}
                    required
                    disabled={isSaving}
                    className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#82A995] focus:ring-2 focus:ring-[#DDF3E7] disabled:bg-slate-50"
                  />
                </div>

                <div className="space-y-2">
                  <span className="block text-sm font-medium text-[#173F35]">
                    Roles
                  </span>
                  {rolesAccessDenied ? (
                    <p
                      role="status"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800"
                    >
                      You don&apos;t have permission to view or change role assignments.
                    </p>
                  ) : availableRoles.length === 0 ? (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                      No custom roles created yet. Create roles in Settings &gt; Roles.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
                      {availableRoles.map((role) => (
                        <label
                          key={role.id}
                          className="flex cursor-pointer items-center gap-2.5 text-sm text-[#173F35]"
                        >
                          <input
                            type="checkbox"
                            checked={selectedRoleIds.includes(role.id)}
                            onChange={() => toggleRoleSelection(role.id)}
                            disabled={isSaving}
                            className="h-4 w-4 accent-[#176B55]"
                          />
                          <span>{role.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-start gap-2 rounded-xl bg-[#F7F9F6] p-3 text-sm text-slate-600">
                  <ShieldCheck
                    size={17}
                    className="mt-0.5 shrink-0 text-[#176B55]"
                  />
                  <p>
                    {editingStaff
                      ? "Changes will be applied to this staff member's account."
                      : "An account will be created and an email will be sent so this staff member can set their password."}
                  </p>
                </div>

              </div>

              {/* Modal footer */}
              <div className="flex justify-end gap-3 border-t border-slate-100 p-5">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSaving}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#176B55] px-4 text-sm font-semibold text-white transition hover:bg-[#173F35] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSaving ? (
                    <LoadingSpinner
                      label="Saving staff member"
                      showLabel={false}
                      size={16}
                    />
                  ) : editingStaff ? (
                    <Check size={16} />
                  ) : (
                    <Plus size={16} />
                  )}

                  {isSaving
                    ? "Saving..."
                    : editingStaff
                      ? "Save changes"
                      : "Add staff"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation modal */}
      {confirmation && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isConfirming) {
              setConfirmation(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="staff-confirmation-title"
            aria-describedby="staff-confirmation-message"
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className={`mb-4 flex h-11 w-11 items-center justify-center rounded-full ${
              confirmation.isDanger
                ? "bg-red-50 text-red-600"
                : "bg-[#DDF3E7] text-[#176B55]"
            }`}>
              <ShieldCheck size={22} />
            </div>

            <h3
              id="staff-confirmation-title"
              className="text-lg font-semibold text-[#173F35]"
            >
              {confirmation.title}
            </h3>
            <p
              id="staff-confirmation-message"
              className="mt-2 text-sm leading-6 text-slate-500"
            >
              {confirmation.message}
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                disabled={isConfirming}
                className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={isConfirming}
                className={`inline-flex h-10 min-w-[108px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  confirmation.isDanger
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#176B55] hover:bg-[#173F35]"
                }`}
              >
                {isConfirming && (
                  <LoadingSpinner
                    label="Processing staff action"
                    showLabel={false}
                    size={16}
                  />
                )}
                {isConfirming ? "Processing..." : confirmation.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
