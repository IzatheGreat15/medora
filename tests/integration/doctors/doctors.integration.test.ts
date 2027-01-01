// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));

import {
  createDoctor,
  deleteDoctor,
  getDoctorBranchOptions,
  getDoctorLimit,
  getDoctors,
  getDoctorSchedules,
} from "@/app/(dashboard)/doctors/actions";
import {
  deleteDoctorUnavailableTime,
  getDoctorEditData,
  saveDoctorEdit,
  saveDoctorUnavailableTime,
} from "@/app/(dashboard)/doctors/[id]/edit/actions";
import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  createIntegrationRbacWorld,
  hasIntegrationDb,
} from "@/tests/integration/helpers/rbac-db";
import { callAction } from "@/tests/helpers/action-result";

describe("F2.2 Doctors integration characterization tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("S2.2.1:T10 [OK] — createDoctor persists normalized doctor and doctor_branches row in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const res = await callAction(createDoctor({
        name: "  Dr. Integ Create  ",
        specialty: "  Cardiology  ",
        email: "  INTEG.DOC@EXAMPLE.INVALID  ",
        phone: "  09171234567  ",
        status: "Active",
        branchIds: [world.branchId],
      }));

      expect(res).toEqual({ success: true });
      const admin = createSupabaseAdmin();
      const { data: docRow } = await admin
        .from("doctors")
        .select("id, clinic_id, name, specialty, email, phone, status, created_by, updated_by")
        .eq("clinic_id", world.clinicId)
        .eq("name", "Dr. Integ Create")
        .single();

      expect(docRow).toMatchObject({
        clinic_id: world.clinicId,
        name: "Dr. Integ Create",
        specialty: "Cardiology",
        email: "integ.doc@example.invalid",
        phone: "09171234567",
        status: "Active",
        created_by: world.staffId,
        updated_by: world.staffId,
      });

      const { data: dbLinks } = await admin
        .from("doctor_branches")
        .select("clinic_id, branch_id")
        .eq("doctor_id", docRow!.id);
      expect(dbLinks).toEqual([{ clinic_id: world.clinicId, branch_id: world.branchId }]);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.1:T11 [NG] — NG-Tenant: createDoctor rejects foreign clinic branchId in Postgres without inserting doctor", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["doctor.create"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const admin = createSupabaseAdmin();
      const { count: beforeCount } = await admin
        .from("doctors")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", worldA.clinicId);

      await expect(
        callAction(createDoctor({
          name: "Dr. Cross Tenant",
          specialty: "General",
          email: "cross@example.invalid",
          phone: "09170001111",
          status: "Active",
          branchIds: [worldB.branchId],
        })),
      ).rejects.toThrow("One or more selected branches are invalid.");

      const { count: afterCount } = await admin
        .from("doctors")
        .select("id", { count: "exact", head: true })
        .eq("clinic_id", worldA.clinicId);
      expect(afterCount).toBe(beforeCount);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.2:T8 [OK] — getDoctors, getDoctorBranchOptions, and getDoctorSchedules stay scoped to caller clinic in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["doctor.view"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const [doctors, branches, schedules] = await Promise.all([
        callAction(getDoctors()),
        callAction(getDoctorBranchOptions()),
        callAction(getDoctorSchedules()),
      ]);

      expect(doctors.some((d) => d.id === worldA.doctorId)).toBe(true);
      expect(doctors.some((d) => d.id === worldB.doctorId || d.name === worldB.doctorName)).toBe(false);

      expect(branches.some((b) => b.id === worldA.branchId)).toBe(true);
      expect(branches.some((b) => b.id === worldB.branchId || b.name === worldB.branchName)).toBe(false);

      expect(schedules.some((s) => s.doctorId === worldA.doctorId && s.branchId === worldA.branchId)).toBe(true);
      expect(schedules.some((s) => s.doctorId === worldB.doctorId || s.branchId === worldB.branchId)).toBe(false);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.3:T9 [OK] — saveDoctorEdit updates personal profile fields and updated_by in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const res = await callAction(saveDoctorEdit({
        doctor: {
          id: world.doctorId,
          name: "Dr. Updated Integ",
          specialty: "Dermatology",
          email: `dr-updated-${world.tag}@example.invalid`,
          phone: "09178889999",
          licenseNumber: "PRC-9988",
          status: "Inactive",
          bio: "Board certified dermatologist",
        },
        schedules: [],
        assignments: [],
      }));

      expect(res).toEqual({ success: true });
      const admin = createSupabaseAdmin();
      const { data: updated } = await admin
        .from("doctors")
        .select("name, specialty, email, phone, license_number, status, bio, updated_by")
        .eq("id", world.doctorId)
        .single();

      expect(updated).toEqual({
        name: "Dr. Updated Integ",
        specialty: "Dermatology",
        email: `dr-updated-${world.tag}@example.invalid`,
        phone: "09178889999",
        license_number: "PRC-9988",
        status: "Inactive",
        bio: "Board certified dermatologist",
        updated_by: world.staffId,
      });
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.3:T10 [NG] — NG-Tenant: foreign clinic cannot read or update doctor in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldB.setStaffPermissions(["doctor.view", "doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      const admin = createSupabaseAdmin();
      const { data: before } = await admin
        .from("doctors")
        .select("name, specialty, status")
        .eq("id", worldA.doctorId)
        .single();

      await expect(callAction(getDoctorEditData(worldA.doctorId))).rejects.toThrow("Doctor not found.");
      await expect(
        callAction(saveDoctorEdit({
          doctor: {
            id: worldA.doctorId,
            name: "Dr. Tampered",
            specialty: "Surgery",
            email: "tampered@example.invalid",
            phone: "",
            licenseNumber: "",
            status: "Inactive",
            bio: "",
          },
          schedules: [],
          assignments: [],
        })),
      ).rejects.toThrow("Doctor not found or you do not have permission to edit it.");

      const { data: after } = await admin
        .from("doctors")
        .select("name, specialty, status")
        .eq("id", worldA.doctorId)
        .single();
      expect(after).toEqual(before);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.3:T11 [NG] — saveDoctorEdit with whitespace email hits Postgres NOT NULL constraint without altering email", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const admin = createSupabaseAdmin();
      const { data: before } = await admin
        .from("doctors")
        .select("email")
        .eq("id", world.doctorId)
        .single();

      await expect(
        callAction(saveDoctorEdit({
          doctor: {
            id: world.doctorId,
            name: world.doctorName,
            specialty: "General Medicine",
            email: "   ",
            phone: "",
            licenseNumber: "",
            status: "Active",
            bio: "",
          },
          schedules: [],
          assignments: [],
        })),
      ).rejects.toThrow(/Failed to update doctor:/);

      const { data: after } = await admin
        .from("doctors")
        .select("email")
        .eq("id", world.doctorId)
        .single();
      expect(after).toEqual(before);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.4:T7 [OK] — deleteDoctor removes doctor and cascades working hours, services, branches, and unavailable times in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const admin = createSupabaseAdmin();
      const tempDocId = randomUUID();
      const tempAssignId = randomUUID();

      const { error: docErr } = await admin.from("doctors").insert({
        id: tempDocId,
        clinic_id: world.clinicId,
        name: `Dr Temp Delete ${world.tag}`,
        specialty: "Pediatrics",
        email: `temp-del-${world.tag}@example.invalid`,
        status: "Active",
      });
      if (docErr) throw new Error(docErr.message);

      const { error: assignErr } = await admin.from("doctor_branches").insert({
        id: tempAssignId,
        clinic_id: world.clinicId,
        doctor_id: tempDocId,
        branch_id: world.branchId,
      });
      if (assignErr) throw new Error(assignErr.message);

      await admin.from("doctor_working_hours").insert({
        doctor_branch_id: tempAssignId,
        day_of_week: 2,
        start_time: "09:00:00",
        end_time: "12:00:00",
      });
      await admin.from("doctor_branch_services").insert({
        doctor_branch_id: tempAssignId,
        service_id: world.serviceId,
      });
      await admin.from("doctor_unavailable_times").insert({
        clinic_id: world.clinicId,
        doctor_id: tempDocId,
        start_date: world.availableDate,
        end_date: world.availableDate,
        start_time: "09:00:00",
        end_time: "11:00:00",
        reason: "Leave",
      });

      const res = await callAction(deleteDoctor(tempDocId));
      expect(res).toEqual({ success: true });

      const [docRes, brRes, hrsRes, svcRes, unavailRes] = await Promise.all([
        admin.from("doctors").select("id").eq("id", tempDocId),
        admin.from("doctor_branches").select("id").eq("doctor_id", tempDocId),
        admin.from("doctor_working_hours").select("id").eq("doctor_branch_id", tempAssignId),
        admin.from("doctor_branch_services").select("id").eq("doctor_branch_id", tempAssignId),
        admin.from("doctor_unavailable_times").select("id").eq("doctor_id", tempDocId),
      ]);

      expect(docRes.data).toEqual([]);
      expect(brRes.data).toEqual([]);
      expect(hrsRes.data).toEqual([]);
      expect(svcRes.data).toEqual([]);
      expect(unavailRes.data).toEqual([]);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.4:T8 [NG] — NG-Tenant: deleteDoctor denies deleting another clinic's doctor in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldB.setStaffPermissions(["doctor.delete"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      const admin = createSupabaseAdmin();
      const { data: beforeLinks } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("doctor_id", worldA.doctorId);

      await expect(callAction(deleteDoctor(worldA.doctorId))).rejects.toThrow("Doctor not found.");

      const { data: docRow } = await admin
        .from("doctors")
        .select("id")
        .eq("id", worldA.doctorId)
        .maybeSingle();
      expect(docRow?.id).toBe(worldA.doctorId);

      const { data: afterLinks } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("doctor_id", worldA.doctorId);
      expect(beforeLinks?.length).toBeGreaterThan(0);
      expect(afterLinks).toEqual(beforeLinks);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.5:T8 [OK] — saveDoctorEdit synchronizes multi-branch & multi-doctor assignments, retains existing ID, and cascades deselected branches", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      await callAction(saveDoctorEdit({
        doctor: {
          id: world.doctorId,
          name: world.doctorName,
          specialty: "General Medicine",
          email: `dr-int-${world.tag}@example.invalid`,
          phone: "",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [
          {
            branchId: world.branchId,
            rules: [{ id: "r1", selectedDays: ["monday"], startTime: "09:00", endTime: "12:00" }],
          },
          {
            branchId: world.deletableBranchId,
            rules: [{ id: "r2", selectedDays: ["tuesday"], startTime: "13:00", endTime: "17:00" }],
          },
        ],
        assignments: [
          { branchId: world.deletableBranchId, serviceId: world.serviceId, assigned: true, priceOverride: "", durationOverride: "" },
        ],
      }));

      await callAction(saveDoctorEdit({
        doctor: {
          id: world.deletableDoctorId,
          name: world.deletableDoctorName,
          specialty: "Pediatrics",
          email: `dr-del-${world.tag}@example.invalid`,
          phone: "",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [
          {
            branchId: world.branchId,
            rules: [{ id: "r3", selectedDays: ["wednesday"], startTime: "09:00", endTime: "12:00" }],
          },
        ],
        assignments: [],
      }));

      const admin = createSupabaseAdmin();
      const { data: beforeDeselect } = await admin
        .from("doctor_branches")
        .select("id, branch_id")
        .eq("doctor_id", world.doctorId);

      const keptIdBefore = beforeDeselect!.find((b) => b.branch_id === world.branchId)!.id;
      const removedIdBefore = beforeDeselect!.find((b) => b.branch_id === world.deletableBranchId)!.id;

      await callAction(saveDoctorEdit({
        doctor: {
          id: world.doctorId,
          name: world.doctorName,
          specialty: "General Medicine",
          email: `dr-int-${world.tag}@example.invalid`,
          phone: "",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [
          {
            branchId: world.branchId,
            rules: [{ id: "r1", selectedDays: ["monday"], startTime: "09:00", endTime: "12:00" }],
          },
        ],
        assignments: [],
      }));

      const { data: afterDeselect } = await admin
        .from("doctor_branches")
        .select("id, branch_id")
        .eq("doctor_id", world.doctorId);
      expect(afterDeselect).toEqual([{ id: keptIdBefore, branch_id: world.branchId }]);

      const { data: cascadedHours } = await admin
        .from("doctor_working_hours")
        .select("id")
        .eq("doctor_branch_id", removedIdBefore);
      expect(cascadedHours).toEqual([]);

      const { data: cascadedServices } = await admin
        .from("doctor_branch_services")
        .select("id")
        .eq("doctor_branch_id", removedIdBefore);
      expect(cascadedServices).toEqual([]);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.5:T9 [NG] — NG-Tenant: saveDoctorEdit rejects foreign clinic branchId without altering doctor_branches in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const admin = createSupabaseAdmin();
      const { data: before } = await admin
        .from("doctor_branches")
        .select("id, branch_id")
        .eq("doctor_id", worldA.doctorId);

      await expect(
        callAction(saveDoctorEdit({
          doctor: {
            id: worldA.doctorId,
            name: worldA.doctorName,
            specialty: "General Medicine",
            email: `dr-int-${worldA.tag}@example.invalid`,
            phone: "",
            licenseNumber: "",
            status: "Active",
            bio: "",
          },
          schedules: [{ branchId: worldB.branchId, rules: [] }],
          assignments: [],
        })),
      ).rejects.toThrow("One or more selected branches are invalid.");

      const { data: after } = await admin
        .from("doctor_branches")
        .select("id, branch_id")
        .eq("doctor_id", worldA.doctorId);
      expect(after).toEqual(before);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.6:T13 [OK] — saveDoctorEdit split shifts & unavailable-time create/update/delete persist accurately in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      await callAction(saveDoctorEdit({
        doctor: {
          id: world.doctorId,
          name: world.doctorName,
          specialty: "General Medicine",
          email: `dr-int-${world.tag}@example.invalid`,
          phone: "",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [
          {
            branchId: world.branchId,
            rules: [
              { id: "r1", selectedDays: ["monday"], startTime: "08:00", endTime: "12:00" },
              { id: "r2", selectedDays: ["monday"], startTime: "13:00", endTime: "17:00" },
            ],
          },
        ],
        assignments: [],
      }));

      const admin = createSupabaseAdmin();
      const { data: assignRow } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("doctor_id", world.doctorId)
        .eq("branch_id", world.branchId)
        .single();

      const { data: hoursRows } = await admin
        .from("doctor_working_hours")
        .select("day_of_week, start_time, end_time")
        .eq("doctor_branch_id", assignRow!.id)
        .order("start_time");
      expect(hoursRows).toEqual([
        { day_of_week: 1, start_time: "08:00:00", end_time: "12:00:00" },
        { day_of_week: 1, start_time: "13:00:00", end_time: "17:00:00" },
      ]);

      const unavailId = await callAction(saveDoctorUnavailableTime(world.doctorId, {
        startDate: world.availableDate,
        endDate: world.availableDate,
        startTime: "09:00",
        endTime: "17:00",
        reason: "  Annual leave  ",
      }));

      const { data: createdUnavail } = await admin
        .from("doctor_unavailable_times")
        .select("reason, start_time, end_time")
        .eq("id", unavailId)
        .single();
      expect(createdUnavail).toEqual({
        reason: "Annual leave",
        start_time: "09:00:00",
        end_time: "17:00:00",
      });

      await callAction(saveDoctorUnavailableTime(world.doctorId, {
        id: unavailId,
        startDate: world.availableDate,
        endDate: world.availableDate,
        startTime: "10:00",
        endTime: "16:00",
        reason: "Updated leave",
      }));

      const { data: updatedUnavail } = await admin
        .from("doctor_unavailable_times")
        .select("reason, start_time, end_time")
        .eq("id", unavailId)
        .single();
      expect(updatedUnavail).toEqual({
        reason: "Updated leave",
        start_time: "10:00:00",
        end_time: "16:00:00",
      });

      await callAction(deleteDoctorUnavailableTime(world.doctorId, unavailId));
      const { data: deletedUnavail } = await admin
        .from("doctor_unavailable_times")
        .select("id")
        .eq("id", unavailId);
      expect(deletedUnavail).toEqual([]);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.6:T14 [NG] — cross-branch overlap preserves pre-seeded hours and NG-Tenant blocks foreign unavailable-time edits/deletes", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      const admin = createSupabaseAdmin();
      const unavailId = randomUUID();
      const { error: seedUnavailErr } = await admin.from("doctor_unavailable_times").insert({
        id: unavailId,
        clinic_id: worldA.clinicId,
        doctor_id: worldA.doctorId,
        start_date: worldA.availableDate,
        end_date: worldA.availableDate,
        start_time: "09:00:00",
        end_time: "12:00:00",
        reason: "Seeded Blackout",
      });
      if (seedUnavailErr) throw new Error(seedUnavailErr.message);

      await worldA.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      await expect(
        callAction(saveDoctorEdit({
          doctor: {
            id: worldA.doctorId,
            name: worldA.doctorName,
            specialty: "General Medicine",
            email: `dr-int-${worldA.tag}@example.invalid`,
            phone: "",
            licenseNumber: "",
            status: "Active",
            bio: "",
          },
          schedules: [
            { branchId: worldA.branchId, rules: [{ id: "r1", selectedDays: ["monday"], startTime: "08:00", endTime: "13:00" }] },
            { branchId: worldA.deletableBranchId, rules: [{ id: "r2", selectedDays: ["monday"], startTime: "12:00", endTime: "17:00" }] },
          ],
          assignments: [],
        })),
      ).rejects.toThrow(
        "The doctor's working hours overlap between two branches on monday. Please adjust the schedule.",
      );

      const { data: assignRow } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("doctor_id", worldA.doctorId)
        .eq("branch_id", worldA.branchId)
        .single();
      const { data: existingHours } = await admin
        .from("doctor_working_hours")
        .select("day_of_week, start_time, end_time")
        .eq("doctor_branch_id", assignRow!.id);
      expect(existingHours).toEqual([
        { day_of_week: 1, start_time: "09:00:00", end_time: "12:00:00" },
      ]);

      await worldB.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);

      await expect(
        callAction(saveDoctorUnavailableTime(worldA.doctorId, {
          id: unavailId,
          startDate: worldA.availableDate,
          endDate: worldA.availableDate,
          startTime: "10:00",
          endTime: "11:00",
          reason: "Tamper",
        })),
      ).rejects.toThrow("Doctor not found or you do not have permission to edit it.");

      await expect(callAction(deleteDoctorUnavailableTime(worldA.doctorId, unavailId))).rejects.toThrow(
        "Doctor not found or you do not have permission to edit it.",
      );

      const { data: intactUnavail } = await admin
        .from("doctor_unavailable_times")
        .select("reason")
        .eq("id", unavailId)
        .single();
      expect(intactUnavail?.reason).toBe("Seeded Blackout");
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.7:T8 [OK] — saveDoctorEdit persists null default overrides, numeric overrides, and service unassignment in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const world = await createIntegrationRbacWorld();
    try {
      await world.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(world.staffContext);

      const baseDoctor = {
        id: world.doctorId,
        name: world.doctorName,
        specialty: "General Medicine",
        email: `dr-int-${world.tag}@example.invalid`,
        phone: "",
        licenseNumber: "",
        status: "Active" as const,
        bio: "",
      };
      const baseSchedules = [
        { branchId: world.branchId, rules: [{ id: "r1", selectedDays: ["monday" as const], startTime: "09:00", endTime: "12:00" }] },
      ];

      await callAction(saveDoctorEdit({
        doctor: baseDoctor,
        schedules: baseSchedules,
        assignments: [
          { branchId: world.branchId, serviceId: world.serviceId, assigned: true, priceOverride: "", durationOverride: "" },
        ],
      }));

      const admin = createSupabaseAdmin();
      const { data: assignRow } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("doctor_id", world.doctorId)
        .eq("branch_id", world.branchId)
        .single();

      const { data: firstSvc } = await admin
        .from("doctor_branch_services")
        .select("price_override, duration_override")
        .eq("doctor_branch_id", assignRow!.id)
        .eq("service_id", world.serviceId)
        .single();
      expect(firstSvc).toEqual({ price_override: null, duration_override: null });

      await callAction(saveDoctorEdit({
        doctor: baseDoctor,
        schedules: baseSchedules,
        assignments: [
          { branchId: world.branchId, serviceId: world.serviceId, assigned: true, priceOverride: "950", durationOverride: "40" },
        ],
      }));

      const { data: secondSvc } = await admin
        .from("doctor_branch_services")
        .select("price_override, duration_override")
        .eq("doctor_branch_id", assignRow!.id)
        .eq("service_id", world.serviceId)
        .single();
      expect(secondSvc).toEqual({ price_override: 950, duration_override: 40 });

      await callAction(saveDoctorEdit({
        doctor: baseDoctor,
        schedules: baseSchedules,
        assignments: [
          { branchId: world.branchId, serviceId: world.serviceId, assigned: false, priceOverride: "", durationOverride: "" },
        ],
      }));

      const { data: remainingSvc } = await admin
        .from("doctor_branch_services")
        .select("id")
        .eq("doctor_branch_id", assignRow!.id);
      expect(remainingSvc).toEqual([]);
    } finally {
      await world.cleanup();
    }
  });

  it("S2.2.7:T9 [NG] — NG-Tenant: saveDoctorEdit rejects foreign clinic serviceId in Postgres without altering doctor_branch_services", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    try {
      await worldA.setStaffPermissions(["doctor.update"]);
      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);

      const admin = createSupabaseAdmin();
      const { data: assignRow } = await admin
        .from("doctor_branches")
        .select("id")
        .eq("doctor_id", worldA.doctorId)
        .eq("branch_id", worldA.branchId)
        .single();
      const { data: before } = await admin
        .from("doctor_branch_services")
        .select("service_id")
        .eq("doctor_branch_id", assignRow!.id);

      await expect(
        callAction(saveDoctorEdit({
          doctor: {
            id: worldA.doctorId,
            name: worldA.doctorName,
            specialty: "General Medicine",
            email: `dr-int-${worldA.tag}@example.invalid`,
            phone: "",
            licenseNumber: "",
            status: "Active",
            bio: "",
          },
          schedules: [{ branchId: worldA.branchId, rules: [] }],
          assignments: [
            { branchId: worldA.branchId, serviceId: worldB.serviceId, assigned: true, priceOverride: "", durationOverride: "" },
          ],
        })),
      ).rejects.toThrow("One or more selected services are invalid.");

      const { data: after } = await admin
        .from("doctor_branch_services")
        .select("service_id")
        .eq("doctor_branch_id", assignRow!.id);
      expect(after).toEqual(before);
    } finally {
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });

  it("S2.2.8:T6 [OK] — getDoctorLimit reads clinic-scoped subscription_plans.max_doctors (-1 vs finite 3) in Postgres", async (ctx) => {
    if (!hasIntegrationDb) {
      ctx.skip();
      return;
    }

    const worldA = await createIntegrationRbacWorld();
    const worldB = await createIntegrationRbacWorld();
    const admin = createSupabaseAdmin();
    const planUnlimitedId = randomUUID();
    const planFiniteId = randomUUID();
    try {
      await worldA.setStaffPermissions(["doctor.view"]);
      await worldB.setStaffPermissions(["doctor.view"]);

      const { error: plansErr } = await admin.from("subscription_plans").insert([
        {
          id: planUnlimitedId,
          name: `Int Plan Unlim ${worldA.tag}`,
          price: 0,
          billing_interval: "monthly",
          max_doctors: -1,
          max_branches: -1,
        },
        {
          id: planFiniteId,
          name: `Int Plan Finite ${worldB.tag}`,
          price: 999,
          billing_interval: "monthly",
          max_doctors: 3,
          max_branches: 1,
        },
      ]);
      if (plansErr) throw new Error(plansErr.message);

      await admin.from("clinics").update({ subscription_plan_id: planUnlimitedId }).eq("id", worldA.clinicId);
      await admin.from("clinics").update({ subscription_plan_id: planFiniteId }).eq("id", worldB.clinicId);

      vi.mocked(getCurrentStaff).mockResolvedValue(worldA.staffContext);
      expect(await callAction(getDoctorLimit())).toBe(-1);

      vi.mocked(getCurrentStaff).mockResolvedValue(worldB.staffContext);
      expect(await callAction(getDoctorLimit())).toBe(3);
    } finally {
      await admin
        .from("clinics")
        .update({ subscription_plan_id: null })
        .in("id", [worldA.clinicId, worldB.clinicId]);
      await admin
        .from("subscription_plans")
        .delete()
        .in("id", [planUnlimitedId, planFiniteId]);
      await Promise.all([worldA.cleanup(), worldB.cleanup()]);
    }
  });
});
