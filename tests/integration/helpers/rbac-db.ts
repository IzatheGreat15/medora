import { randomUUID } from "node:crypto";
import type { getCurrentStaff } from "@/lib/auth/get-current-staff";
import type { PermissionKey } from "@/lib/auth/permissions";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getFutureManilaDate, removeClinicFixtures } from "@/tests/e2e/fixtures/supabase";

export const hasIntegrationDb = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    (process.env.RUN_SUPABASE_INTEGRATION === "1" ||
      process.env.E2E_TEST_DATABASE === "1"),
);

export type IntegrationRbacWorld = {
  tag: string;
  clinicId: string;
  clinicName: string;
  staffId: string;
  staffEmail: string;
  targetStaffId: string;
  targetStaffName: string;
  branchId: string;
  branchName: string;
  deletableBranchId: string;
  deletableBranchName: string;
  doctorId: string;
  doctorName: string;
  deletableDoctorId: string;
  deletableDoctorName: string;
  serviceId: string;
  serviceName: string;
  deletableServiceId: string;
  deletableServiceName: string;
  bookingId: string;
  patientName: string;
  availableDate: string;
  existingRoleId: string;
  existingRoleName: string;
  deletableRoleId: string;
  deletableRoleName: string;
  staffContext: Awaited<ReturnType<typeof getCurrentStaff>>;
  setStaffPermissions: (permissions: PermissionKey[]) => Promise<void>;
  cleanup: () => Promise<void>;
};

export async function createIntegrationRbacWorld(): Promise<IntegrationRbacWorld> {
  const admin = createSupabaseAdmin();
  const clinicId = randomUUID();
  const tag = clinicId.slice(0, 8);
  const staffEmail = `int-staff-${tag}@example.invalid`;
  const targetEmail = `int-target-${tag}@example.invalid`;
  const branchId = randomUUID();
  const deletableBranchId = randomUUID();
  const doctorId = randomUUID();
  const deletableDoctorId = randomUUID();
  const serviceId = randomUUID();
  const deletableServiceId = randomUUID();
  const assignmentId = randomUUID();
  const bookingId = randomUUID();
  const existingRoleId = randomUUID();
  const deletableRoleId = randomUUID();
  const availableDate = getFutureManilaDate(1);
  let staffId = "";
  let targetStaffId = "";

  try {
    const { error: clinicErr } = await admin.from("clinics").insert({
      id: clinicId,
      name: `Int RBAC Clinic ${tag}`,
      contact_email: `int-clinic-${tag}@example.invalid`,
      status: "active",
    });
    if (clinicErr) throw new Error(clinicErr.message);

    const { data: staffAuth, error: staffAuthErr } =
      await admin.auth.admin.createUser({
        email: staffEmail,
        password: `IntPass-${tag}!1`,
        email_confirm: true,
      });
    if (staffAuthErr || !staffAuth.user) {
      throw new Error(staffAuthErr?.message ?? "Failed to seed staff auth");
    }
    staffId = staffAuth.user.id;

    const { error: staffErr } = await admin.from("staff").insert({
      id: staffId,
      clinic_id: clinicId,
      first_name: "Elena",
      last_name: `Int ${tag}`,
      role: "clinic_user",
      clinic_role: "staff",
    });
    if (staffErr) throw new Error(staffErr.message);

    const { data: targetAuth, error: targetAuthErr } =
      await admin.auth.admin.createUser({
        email: targetEmail,
        password: `IntTarget-${tag}!1`,
        email_confirm: true,
      });
    if (targetAuthErr || !targetAuth.user) {
      throw new Error(targetAuthErr?.message ?? "Failed to seed target auth");
    }
    targetStaffId = targetAuth.user.id;

    const { error: targetErr } = await admin.from("staff").insert({
      id: targetStaffId,
      clinic_id: clinicId,
      first_name: "Carlos",
      last_name: `Target ${tag}`,
      role: "clinic_user",
      clinic_role: "staff",
    });
    if (targetErr) throw new Error(targetErr.message);

    const branchName = `Int Branch ${tag}`;
    const deletableBranchName = `Int Del Branch ${tag}`;
    const { error: branchErr } = await admin.from("branches").insert([
      {
        id: branchId,
        clinic_id: clinicId,
        name: branchName,
        code: `IB-${tag}`,
        address: "10 Int St",
        phone: "09170000101",
        status: "Active",
      },
      {
        id: deletableBranchId,
        clinic_id: clinicId,
        name: deletableBranchName,
        code: `IDB-${tag}`,
        address: "11 Int St",
        phone: "09170000102",
        status: "Active",
      },
    ]);
    if (branchErr) throw new Error(branchErr.message);

    const serviceName = `Int Service ${tag}`;
    const deletableServiceName = `Int Del Service ${tag}`;
    const { error: serviceErr } = await admin.from("services").insert([
      {
        id: serviceId,
        clinic_id: clinicId,
        name: serviceName,
        duration: 30,
        rate: 850,
        status: "Active",
      },
      {
        id: deletableServiceId,
        clinic_id: clinicId,
        name: deletableServiceName,
        duration: 30,
        rate: 500,
        status: "Active",
      },
    ]);
    if (serviceErr) throw new Error(serviceErr.message);

    const doctorName = `Dr Int ${tag}`;
    const deletableDoctorName = `Dr Del Int ${tag}`;
    const { error: doctorErr } = await admin.from("doctors").insert([
      {
        id: doctorId,
        clinic_id: clinicId,
        name: doctorName,
        specialty: "General Medicine",
        email: `dr-int-${tag}@example.invalid`,
        status: "Active",
      },
      {
        id: deletableDoctorId,
        clinic_id: clinicId,
        name: deletableDoctorName,
        specialty: "Pediatrics",
        email: `dr-del-${tag}@example.invalid`,
        status: "Active",
      },
    ]);
    if (doctorErr) throw new Error(doctorErr.message);

    const { error: dbErr } = await admin.from("doctor_branches").insert({
      id: assignmentId,
      clinic_id: clinicId,
      doctor_id: doctorId,
      branch_id: branchId,
    });
    if (dbErr) throw new Error(dbErr.message);

    const { error: dbsErr } = await admin.from("doctor_branch_services").insert({
      doctor_branch_id: assignmentId,
      service_id: serviceId,
    });
    if (dbsErr) throw new Error(dbsErr.message);

    const { error: hrsErr } = await admin.from("doctor_working_hours").insert({
      doctor_branch_id: assignmentId,
      day_of_week: 1,
      start_time: "09:00:00",
      end_time: "12:00:00",
    });
    if (hrsErr) throw new Error(hrsErr.message);

    const patientName = `Int Patient ${tag}`;
    const { error: bookingErr } = await admin.from("bookings").insert({
      id: bookingId,
      clinic_id: clinicId,
      branch_id: branchId,
      patient_full_name: patientName,
      patient_email: `int-patient-${tag}@example.invalid`,
      patient_phone: "09170000103",
      appointment_date: availableDate,
      status: "Pending",
      is_updated: false,
    });
    if (bookingErr) throw new Error(bookingErr.message);

    const { error: bsErr } = await admin.from("booking_services").insert({
      booking_id: bookingId,
      service_id: serviceId,
      doctor_id: doctorId,
      appointment_time: "09:30:00",
      service_name: serviceName,
      service_price: 850,
      service_duration: 30,
    });
    if (bsErr) throw new Error(bsErr.message);

    const existingRoleName = `Int Role ${tag}`;
    const deletableRoleName = `Int Del Role ${tag}`;
    const { error: rolesErr } = await admin.from("roles").insert([
      { id: existingRoleId, clinic_id: clinicId, name: existingRoleName },
      { id: deletableRoleId, clinic_id: clinicId, name: deletableRoleName },
    ]);
    if (rolesErr) throw new Error(rolesErr.message);

    const { error: rpErr } = await admin.from("role_permissions").insert({
      role_id: existingRoleId,
      permission_key: "branch.view",
    });
    if (rpErr) throw new Error(rpErr.message);

    const setStaffPermissions = async (permissions: PermissionKey[]) => {
      const { error: clearErr } = await admin
        .from("staff_roles")
        .delete()
        .eq("staff_id", staffId);
      if (clearErr) throw new Error(clearErr.message);

      if (permissions.length === 0) return;

      const grantRoleId = randomUUID();
      const { error: rErr } = await admin.from("roles").insert({
        id: grantRoleId,
        clinic_id: clinicId,
        name: `Int Grant ${grantRoleId.slice(0, 8)}`,
      });
      if (rErr) throw new Error(rErr.message);

      const { error: pErr } = await admin.from("role_permissions").insert(
        permissions.map((permission_key) => ({
          role_id: grantRoleId,
          permission_key,
        })),
      );
      if (pErr) throw new Error(pErr.message);

      const { error: srErr } = await admin.from("staff_roles").insert({
        staff_id: staffId,
        role_id: grantRoleId,
      });
      if (srErr) throw new Error(srErr.message);
    };

    const cleanup = async () => {
      const { data: staffRows } = await admin
        .from("staff")
        .select("id")
        .eq("clinic_id", clinicId);
      const userIds = Array.from(
        new Set([
          staffId,
          targetStaffId,
          ...(staffRows ?? []).map((r) => r.id),
        ].filter(Boolean)),
      );
      await removeClinicFixtures([clinicId], userIds, admin);
    };

    return {
      tag,
      clinicId,
      clinicName: `Int RBAC Clinic ${tag}`,
      staffId,
      staffEmail,
      targetStaffId,
      targetStaffName: `Carlos Target ${tag}`,
      branchId,
      branchName,
      deletableBranchId,
      deletableBranchName,
      doctorId,
      doctorName,
      deletableDoctorId,
      deletableDoctorName,
      serviceId,
      serviceName,
      deletableServiceId,
      deletableServiceName,
      bookingId,
      patientName,
      availableDate,
      existingRoleId,
      existingRoleName,
      deletableRoleId,
      deletableRoleName,
      staffContext: {
        user: {
          id: staffId,
          email: staffEmail,
          app_metadata: {},
          user_metadata: {},
          aud: "authenticated",
          created_at: "2026-12-01T00:00:00Z",
        },
        staff: {
          id: staffId,
          clinic_id: clinicId,
          clinic_name: `Int RBAC Clinic ${tag}`,
          first_name: "Elena",
          last_name: `Int ${tag}`,
          role: "clinic_user",
          clinic_role: "staff",
        },
      },
      setStaffPermissions,
      cleanup,
    };
  } catch (error) {
    const idsToDelete = [staffId, targetStaffId].filter(Boolean);
    await removeClinicFixtures([clinicId], idsToDelete, admin).catch(() => undefined);
    throw error;
  }
}
