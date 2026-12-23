import { randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import type { PermissionKey } from "../../../lib/auth/permissions";
import {
  instrumentContextForEvidence,
  instrumentPageForEvidence,
} from "./evidence";
import {
  createPatientResponseBooking,
  getE2eAdminClient,
  getFutureManilaDate,
  hasE2eDatabase,
  removeClinicFixtures,
} from "./supabase";

export type SeededClinicWorld = {
  clinicId: string;
  clinicName: string;
  branchId: string;
  branchName: string;
  secondBranchId: string;
  secondBranchName: string;
  serviceId: string;
  serviceName: string;
  secondServiceId: string;
  secondServiceName: string;
  doctorId: string;
  doctorName: string;
  secondDoctorId: string;
  secondDoctorName: string;
  availableDate: string;
  unscheduledDate: string;
  seedPendingBooking: (params: {
    doctorId: string;
    serviceId: string;
    serviceName: string;
    appointmentTime: string;
    servicePrice?: number;
    serviceDuration?: number;
  }) => Promise<string>;
};

export type PatientResponseBookingFactory = (
  status: "Approved" | "Cancelled" | "Pending",
  isUpdated: boolean,
  options?: { servicesCount?: 1 | 2 },
) => Promise<Awaited<ReturnType<typeof createPatientResponseBooking>>>;

export type SeededRbacWorld = {
  tag: string;
  clinicId: string;
  clinicName: string;
  ownerEmail: string;
  ownerPassword: string;
  ownerId: string;
  staffEmail: string;
  staffPassword: string;
  staffId: string;
  staffName: string;
  targetStaffId: string;
  targetStaffName: string;
  targetStaffEmail: string;
  existingRoleId: string;
  existingRoleName: string;
  secondRoleName: string;
  deletableRoleName: string;
  branchId: string;
  branchName: string;
  deletableBranchName: string;
  doctorId: string;
  doctorName: string;
  secondDoctorId: string;
  secondDoctorName: string;
  deletableDoctorName: string;
  serviceId: string;
  serviceName: string;
  secondServiceId: string;
  secondServiceName: string;
  deletableServiceName: string;
  bookingId: string;
  patientName: string;
  availableDate: string;
  emailTemplateCode: string;
  emailTemplateName: string;
  foreignClinicId: string;
  foreignBranchId: string;
  foreignBranchName: string;
  foreignBranchAddress: string;
  setStaffPermissions: (permissions: PermissionKey[]) => Promise<void>;
  assignDisjointRoles: (rolePermissionSets: PermissionKey[][]) => Promise<void>;
  assignExistingRoleToTargetStaff: (roleId: string) => Promise<void>;
};

export type SeededPlatformAdminWorld = {
  tag: string;
  adminId: string;
  adminEmail: string;
  adminPassword: string;
  clinicId: string;
  clinicName: string;
};

export const test = base.extend<{
  activeClinicWorld: SeededClinicWorld;
  platformAdminWorld: SeededPlatformAdminWorld;
  inactiveClinicId: string;
  rbacClinicWorld: SeededRbacWorld;
  seedPatientResponseBooking: PatientResponseBookingFactory;
  e2eDatabaseReady: true;
  instrumentActorPage: (actorPage: Page) => Page;
}>({
  context: async ({ context }, provide, testInfo) => {
    await provide(instrumentContextForEvidence(context, testInfo));
  },

  page: async ({ page }, provide, testInfo) => {
    await provide(instrumentPageForEvidence(page, testInfo));
  },

  instrumentActorPage: async ({}, provide, testInfo) => {
    await provide((actorPage: Page) =>
      instrumentPageForEvidence(actorPage, testInfo),
    );
  },

  e2eDatabaseReady: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );
    await provide(true);
  },

  seedPatientResponseBooking: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );

    const cleanups: Array<() => Promise<void>> = [];
    try {
      await provide(async (status, isUpdated, options) => {
        const fixture = await createPatientResponseBooking(
          status,
          isUpdated,
          options,
        );
        cleanups.push(fixture.cleanup);
        return fixture;
      });
    } finally {
      const cleanupErrors: string[] = [];
      for (const cleanup of cleanups) {
        try {
          await cleanup();
        } catch (error) {
          cleanupErrors.push(
            error instanceof Error ? error.message : String(error),
          );
        }
      }
      if (cleanupErrors.length > 0) {
        throw new Error(cleanupErrors.join("; "));
      }
    }
  },

  activeClinicWorld: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );

    const db = getE2eAdminClient();
    const ids = {
      clinicId: randomUUID(),
      branchId: randomUUID(),
      secondBranchId: randomUUID(),
      serviceId: randomUUID(),
      secondServiceId: randomUUID(),
      doctorId: randomUUID(),
      secondDoctorId: randomUUID(),
      assignmentId: randomUUID(),
      secondAssignmentId: randomUUID(),
    };
    const tag = ids.clinicId.slice(0, 8);
    const availableDate = getFutureManilaDate(1); // Future Monday
    const unscheduledDate = getFutureManilaDate(2); // Future Tuesday (no working hours)
    const clinicName = `E2E Harbor ${tag}`;
    const branchName = `E2E Central ${tag}`;
    const secondBranchName = `E2E North ${tag}`;
    const serviceName = `E2E Consult ${tag}`;
    const secondServiceName = `E2E Follow-up ${tag}`;
    const doctorName = `Dr Mira ${tag}`;
    const secondDoctorName = `Dr Liam ${tag}`;

    try {
      const { error: clinicErr } = await db.from("clinics").insert({
        id: ids.clinicId,
        name: clinicName,
        contact_email: `harbor-${tag}@example.invalid`,
        status: "active",
      });
      if (clinicErr) throw new Error(clinicErr.message);

      const { error: branchErr } = await db.from("branches").insert([
        {
          id: ids.branchId,
          clinic_id: ids.clinicId,
          name: branchName,
          code: `C-${tag}`,
          address: "10 Test St",
          phone: "09170000000",
          status: "Active",
        },
        {
          id: ids.secondBranchId,
          clinic_id: ids.clinicId,
          name: secondBranchName,
          code: `N-${tag}`,
          address: "20 North Ave",
          phone: "09170000099",
          status: "Active",
        },
      ]);
      if (branchErr) throw new Error(branchErr.message);

      const { error: serviceErr } = await db.from("services").insert([
        {
          id: ids.serviceId,
          clinic_id: ids.clinicId,
          name: serviceName,
          duration: 30,
          rate: 850,
          status: "Active",
        },
        {
          id: ids.secondServiceId,
          clinic_id: ids.clinicId,
          name: secondServiceName,
          duration: 45,
          rate: 1200,
          status: "Active",
        },
      ]);
      if (serviceErr) throw new Error(serviceErr.message);

      const { error: doctorErr } = await db.from("doctors").insert([
        {
          id: ids.doctorId,
          clinic_id: ids.clinicId,
          name: doctorName,
          specialty: "General Medicine",
          email: `mira-${tag}@example.invalid`,
          status: "Active",
        },
        {
          id: ids.secondDoctorId,
          clinic_id: ids.clinicId,
          name: secondDoctorName,
          specialty: "Family Medicine",
          email: `liam-${tag}@example.invalid`,
          status: "Active",
        },
      ]);
      if (doctorErr) throw new Error(doctorErr.message);

      const { error: assignErr } = await db.from("doctor_branches").insert([
        {
          id: ids.assignmentId,
          clinic_id: ids.clinicId,
          doctor_id: ids.doctorId,
          branch_id: ids.branchId,
        },
        {
          id: ids.secondAssignmentId,
          clinic_id: ids.clinicId,
          doctor_id: ids.secondDoctorId,
          branch_id: ids.branchId,
        },
      ]);
      if (assignErr) throw new Error(assignErr.message);

      const { error: dbsErr } = await db.from("doctor_branch_services").insert([
        {
          doctor_branch_id: ids.assignmentId,
          service_id: ids.serviceId,
          price_override: 1000,
          duration_override: 45,
        },
        {
          doctor_branch_id: ids.assignmentId,
          service_id: ids.secondServiceId,
          price_override: null,
          duration_override: null,
        },
        {
          doctor_branch_id: ids.secondAssignmentId,
          service_id: ids.serviceId,
          price_override: null,
          duration_override: null,
        },
        {
          doctor_branch_id: ids.secondAssignmentId,
          service_id: ids.secondServiceId,
          price_override: null,
          duration_override: null,
        },
      ]);
      if (dbsErr) throw new Error(dbsErr.message);

      const { error: hoursErr } = await db.from("doctor_working_hours").insert([
        {
          doctor_branch_id: ids.assignmentId,
          day_of_week: 1, // Monday
          start_time: "09:00:00",
          end_time: "12:00:00",
        },
        {
          doctor_branch_id: ids.secondAssignmentId,
          day_of_week: 1, // Monday
          start_time: "09:00:00",
          end_time: "12:00:00",
        },
      ]);
      if (hoursErr) throw new Error(hoursErr.message);

      await provide({
        clinicId: ids.clinicId,
        clinicName,
        branchId: ids.branchId,
        branchName,
        secondBranchId: ids.secondBranchId,
        secondBranchName,
        serviceId: ids.serviceId,
        serviceName,
        secondServiceId: ids.secondServiceId,
        secondServiceName,
        doctorId: ids.doctorId,
        doctorName,
        secondDoctorId: ids.secondDoctorId,
        secondDoctorName,
        availableDate,
        unscheduledDate,
        seedPendingBooking: async ({
          doctorId: targetDoctorId,
          serviceId: targetServiceId,
          serviceName: targetServiceName,
          appointmentTime,
          servicePrice = 1000,
          serviceDuration = 45,
        }) => {
          const bookingId = randomUUID();
          const { error: bErr } = await db.from("bookings").insert({
            id: bookingId,
            clinic_id: ids.clinicId,
            branch_id: ids.branchId,
            patient_full_name: `Occupied Patient ${tag}`,
            patient_email: `occupied-${bookingId.slice(0, 8)}@example.invalid`,
            patient_phone: "09170000077",
            appointment_date: availableDate,
            status: "Pending",
            is_updated: false,
          });
          if (bErr) throw new Error(bErr.message);

          const { error: bsErr } = await db.from("booking_services").insert({
            booking_id: bookingId,
            service_id: targetServiceId,
            doctor_id: targetDoctorId,
            appointment_time: appointmentTime,
            service_name: targetServiceName,
            service_price: servicePrice,
            service_duration: serviceDuration,
          });
          if (bsErr) throw new Error(bsErr.message);

          return bookingId;
        },
      });
    } finally {
      await removeClinicFixtures([ids.clinicId]);
    }
  },

  inactiveClinicId: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );

    const db = getE2eAdminClient();
    const clinicId = randomUUID();
    const tag = clinicId.slice(0, 8);

    try {
      const { error } = await db.from("clinics").insert({
        id: clinicId,
        name: `E2E Suspended ${tag}`,
        contact_email: `suspended-${tag}@example.invalid`,
        status: "inactive",
      });
      if (error) throw new Error(error.message);

      await provide(clinicId);
    } finally {
      await removeClinicFixtures([clinicId]);
    }
  },

  platformAdminWorld: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );

    const db = getE2eAdminClient();
    const clinicId = randomUUID();
    const planId = randomUUID();
    const tag = clinicId.slice(0, 8);
    const adminEmail = `platform-admin-${tag}@example.invalid`;
    const adminPassword = `AdminPass-${tag}!1`;
    const clinicName = `E2E Admin Target Clinic ${tag}`;
    let adminId = "";

    try {
      const { error: planErr } = await db.from("subscription_plans").insert({
        id: planId,
        name: `E2E Platform Admin Plan ${tag}`,
        price: 0,
        billing_interval: "monthly",
        features: [],
        max_doctors: -1,
        max_branches: -1,
        is_active: true,
      });
      if (planErr) throw new Error(planErr.message);

      const { error: clinicErr } = await db.from("clinics").insert({
        id: clinicId,
        name: clinicName,
        contact_email: `admin-target-${tag}@example.invalid`,
        status: "active",
        subscription_plan_id: planId,
      });
      if (clinicErr) throw new Error(clinicErr.message);

      const { data: adminAuth, error: adminAuthErr } =
        await db.auth.admin.createUser({
          email: adminEmail,
          password: adminPassword,
          email_confirm: true,
        });
      if (adminAuthErr || !adminAuth.user) {
        throw new Error(
          adminAuthErr?.message ?? "Failed to create platform admin user",
        );
      }
      adminId = adminAuth.user.id;

      const { error: adminStaffErr } = await db.from("staff").insert({
        id: adminId,
        clinic_id: null,
        first_name: "Pia",
        last_name: "Platform",
        role: "platform_admin",
        clinic_role: null,
      });
      if (adminStaffErr) throw new Error(adminStaffErr.message);

      await provide({
        tag,
        adminId,
        adminEmail,
        adminPassword,
        clinicId,
        clinicName,
      });
    } finally {
      const cleanupErrors: string[] = [];

      if (adminId) {
        // Platform admin staff rows have clinic_id = null, so the
        // clinic-scoped cleanup below does not remove them.
        const { error: adminStaffDeleteErr } = await db
          .from("staff")
          .delete()
          .eq("id", adminId);
        if (adminStaffDeleteErr) cleanupErrors.push(adminStaffDeleteErr.message);
      }

      try {
        await removeClinicFixtures([clinicId], adminId ? [adminId] : []);
      } catch (error) {
        cleanupErrors.push(error instanceof Error ? error.message : String(error));
      }

      const { error: planDeleteErr } = await db
        .from("subscription_plans")
        .delete()
        .eq("id", planId);
      if (planDeleteErr) cleanupErrors.push(planDeleteErr.message);

      if (cleanupErrors.length > 0) {
        throw new Error(
          `platformAdminWorld cleanup failed: ${cleanupErrors.join("; ")}`,
        );
      }
    }
  },

  rbacClinicWorld: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );

    const db = getE2eAdminClient();
    const clinicId = randomUUID();
    const foreignClinicId = randomUUID();
    const foreignBranchId = randomUUID();
    const planId = randomUUID();
    const tag = clinicId.slice(0, 8);
    const ownerEmail = `rbac-owner-${tag}@example.invalid`;
    const ownerPassword = `OwnerPass-${tag}!1`;
    const staffEmail = `rbac-staff-${tag}@example.invalid`;
    const staffPassword = `StaffPass-${tag}!1`;
    const targetStaffEmail = `rbac-target-${tag}@example.invalid`;
    const targetStaffPassword = `TargetPass-${tag}!1`;
    const branchId = randomUUID();
    const deletableBranchId = randomUUID();
    const doctorId = randomUUID();
    const secondDoctorId = randomUUID();
    const deletableDoctorId = randomUUID();
    const serviceId = randomUUID();
    const secondServiceId = randomUUID();
    const deletableServiceId = randomUUID();
    const assignmentId = randomUUID();
    const secondAssignmentId = randomUUID();
    const bookingId = randomUUID();
    const role1Id = randomUUID();
    const role2Id = randomUUID();
    const role3Id = randomUUID();
    const existingRoleName = `Existing Role ${tag}`;
    const secondRoleName = `Branch Creator ${tag}`;
    const deletableRoleName = `Removable Role ${tag}`;
    const branchName = `E2E Branch ${tag}`;
    const deletableBranchName = `E2E Removable Branch ${tag}`;
    const foreignBranchName = `Foreign Branch ${tag}`;
    const foreignBranchAddress = `777 Cross Tenant Ave ${tag}`;
    const doctorName = `Dr E2E ${tag}`;
    const secondDoctorName = `Dr Second ${tag}`;
    const deletableDoctorName = `Dr Removable ${tag}`;
    const serviceName = `E2E Consult ${tag}`;
    const secondServiceName = `E2E Dental ${tag}`;
    const deletableServiceName = `E2E Removable Service ${tag}`;
    const patientName = `Patient ${tag}`;
    const availableDate = getFutureManilaDate(1);
    const emailTemplateCode = "booking_approved";
    const emailTemplateName = "Booking Approved";
    let ownerId = "";
    let staffId = "";
    let targetStaffId = "";

    try {
      const { error: planErr } = await db.from("subscription_plans").insert({
        id: planId,
        name: `E2E RBAC Plan ${tag}`,
        price: 0,
        billing_interval: "monthly",
        features: [],
        max_doctors: -1,
        max_branches: -1,
        is_active: true,
      });
      if (planErr) throw new Error(planErr.message);

      const { error: clinicErr } = await db.from("clinics").insert([
        {
          id: clinicId,
          name: `E2E RBAC Clinic ${tag}`,
          contact_email: `rbac-${tag}@example.invalid`,
          status: "active",
          subscription_plan_id: planId,
        },
        {
          id: foreignClinicId,
          name: `E2E Foreign Clinic ${tag}`,
          contact_email: `foreign-${tag}@example.invalid`,
          status: "active",
          subscription_plan_id: planId,
        },
      ]);
      if (clinicErr) throw new Error(clinicErr.message);

      const { data: ownerAuth, error: ownerAuthErr } =
        await db.auth.admin.createUser({
          email: ownerEmail,
          password: ownerPassword,
          email_confirm: true,
        });
      if (ownerAuthErr || !ownerAuth.user) {
        throw new Error(ownerAuthErr?.message ?? "Failed to create owner user");
      }
      ownerId = ownerAuth.user.id;

      const { error: ownerStaffErr } = await db.from("staff").insert({
        id: ownerId,
        clinic_id: clinicId,
        first_name: "Ana",
        last_name: "Owner",
        role: "clinic_user",
        clinic_role: "owner",
      });
      if (ownerStaffErr) throw new Error(ownerStaffErr.message);

      const { data: staffAuth, error: staffAuthErr } =
        await db.auth.admin.createUser({
          email: staffEmail,
          password: staffPassword,
          email_confirm: true,
        });
      if (staffAuthErr || !staffAuth.user) {
        throw new Error(staffAuthErr?.message ?? "Failed to create staff user");
      }
      staffId = staffAuth.user.id;

      const { error: staffErr } = await db.from("staff").insert({
        id: staffId,
        clinic_id: clinicId,
        first_name: "Elena",
        last_name: `Staff ${tag}`,
        role: "clinic_user",
        clinic_role: "staff",
      });
      if (staffErr) throw new Error(staffErr.message);

      const { data: targetAuth, error: targetAuthErr } =
        await db.auth.admin.createUser({
          email: targetStaffEmail,
          password: targetStaffPassword,
          email_confirm: true,
        });
      if (targetAuthErr || !targetAuth.user) {
        throw new Error(
          targetAuthErr?.message ?? "Failed to create target staff user",
        );
      }
      targetStaffId = targetAuth.user.id;

      const { error: targetStaffErr } = await db.from("staff").insert({
        id: targetStaffId,
        clinic_id: clinicId,
        first_name: "Carlos",
        last_name: `Target ${tag}`,
        role: "clinic_user",
        clinic_role: "staff",
      });
      if (targetStaffErr) throw new Error(targetStaffErr.message);

      const { error: branchesErr } = await db.from("branches").insert([
        {
          id: branchId,
          clinic_id: clinicId,
          name: branchName,
          code: `B-${tag}`,
          address: "10 RBAC St",
          phone: "09170000001",
          status: "Active",
        },
        {
          id: deletableBranchId,
          clinic_id: clinicId,
          name: deletableBranchName,
          code: `DEL-${tag}`,
          address: "11 RBAC St",
          phone: "09170000002",
          status: "Active",
        },
        {
          id: foreignBranchId,
          clinic_id: foreignClinicId,
          name: foreignBranchName,
          code: `FRN-${tag}`,
          address: foreignBranchAddress,
          phone: "09170000088",
          status: "Active",
        },
      ]);
      if (branchesErr) throw new Error(branchesErr.message);

      const { error: servicesErr } = await db.from("services").insert([
        {
          id: serviceId,
          clinic_id: clinicId,
          name: serviceName,
          duration: 30,
          rate: 850,
          status: "Active",
        },
        {
          id: secondServiceId,
          clinic_id: clinicId,
          name: secondServiceName,
          duration: 45,
          rate: 1200,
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
      if (servicesErr) throw new Error(servicesErr.message);

      const { error: doctorsErr } = await db.from("doctors").insert([
        {
          id: doctorId,
          clinic_id: clinicId,
          name: doctorName,
          specialty: "General Medicine",
          email: `dr-${tag}@example.invalid`,
          status: "Active",
        },
        {
          id: secondDoctorId,
          clinic_id: clinicId,
          name: secondDoctorName,
          specialty: "Dental Care",
          email: `dr-sec-${tag}@example.invalid`,
          status: "Active",
        },
        {
          id: deletableDoctorId,
          clinic_id: clinicId,
          name: deletableDoctorName,
          specialty: "Pediatrics",
          email: `dr-rem-${tag}@example.invalid`,
          status: "Active",
        },
      ]);
      if (doctorsErr) throw new Error(doctorsErr.message);

      const { error: assignErr } = await db.from("doctor_branches").insert([
        {
          id: assignmentId,
          clinic_id: clinicId,
          doctor_id: doctorId,
          branch_id: branchId,
        },
        {
          id: secondAssignmentId,
          clinic_id: clinicId,
          doctor_id: secondDoctorId,
          branch_id: branchId,
        },
      ]);
      if (assignErr) throw new Error(assignErr.message);

      const { error: dbsErr } = await db.from("doctor_branch_services").insert([
        {
          doctor_branch_id: assignmentId,
          service_id: serviceId,
        },
        {
          doctor_branch_id: assignmentId,
          service_id: secondServiceId,
        },
        {
          doctor_branch_id: secondAssignmentId,
          service_id: serviceId,
        },
        {
          doctor_branch_id: secondAssignmentId,
          service_id: secondServiceId,
        },
      ]);
      if (dbsErr) throw new Error(dbsErr.message);

      const { error: hoursErr } = await db.from("doctor_working_hours").insert([
        {
          doctor_branch_id: assignmentId,
          day_of_week: 1, // Monday
          start_time: "09:00:00",
          end_time: "12:00:00",
        },
        {
          doctor_branch_id: secondAssignmentId,
          day_of_week: 1, // Monday
          start_time: "09:00:00",
          end_time: "12:00:00",
        },
      ]);
      if (hoursErr) throw new Error(hoursErr.message);

      const { error: bookingErr } = await db.from("bookings").insert({
        id: bookingId,
        clinic_id: clinicId,
        branch_id: branchId,
        patient_full_name: patientName,
        patient_email: `patient-${tag}@example.invalid`,
        patient_phone: "09170000003",
        appointment_date: availableDate,
        status: "Pending",
        is_updated: false,
      });
      if (bookingErr) throw new Error(bookingErr.message);

      const { error: bookingServiceErr } = await db
        .from("booking_services")
        .insert({
          booking_id: bookingId,
          service_id: serviceId,
          doctor_id: doctorId,
          appointment_time: "09:30:00",
          service_name: serviceName,
          service_price: 850,
          service_duration: 30,
        });
      if (bookingServiceErr) throw new Error(bookingServiceErr.message);

      const { error: rolesErr } = await db.from("roles").insert([
        { id: role1Id, clinic_id: clinicId, name: existingRoleName },
        { id: role2Id, clinic_id: clinicId, name: secondRoleName },
        { id: role3Id, clinic_id: clinicId, name: deletableRoleName },
      ]);
      if (rolesErr) throw new Error(rolesErr.message);

      const { error: rpErr } = await db.from("role_permissions").insert([
        { role_id: role1Id, permission_key: "branch.view" },
        { role_id: role2Id, permission_key: "branch.create" },
        { role_id: role3Id, permission_key: "service.view" },
      ]);
      if (rpErr) throw new Error(rpErr.message);

      const assignDisjointRoles = async (
        rolePermissionSets: PermissionKey[][],
      ) => {
        const { error: clearErr } = await db
          .from("staff_roles")
          .delete()
          .eq("staff_id", staffId);
        if (clearErr) throw new Error(clearErr.message);

        for (const perms of rolePermissionSets) {
          if (perms.length === 0) continue;
          const grantRoleId = randomUUID();
          const { error: roleInsertErr } = await db.from("roles").insert({
            id: grantRoleId,
            clinic_id: clinicId,
            name: `Test Grant ${grantRoleId.slice(0, 8)}`,
          });
          if (roleInsertErr) throw new Error(roleInsertErr.message);

          const { error: permsInsertErr } = await db
            .from("role_permissions")
            .insert(
              perms.map((permission_key) => ({
                role_id: grantRoleId,
                permission_key,
              })),
            );
          if (permsInsertErr) throw new Error(permsInsertErr.message);

          const { error: assignRoleErr } = await db.from("staff_roles").insert({
            staff_id: staffId,
            role_id: grantRoleId,
          });
          if (assignRoleErr) throw new Error(assignRoleErr.message);
        }
      };

      const setStaffPermissions = async (permissions: PermissionKey[]) => {
        await assignDisjointRoles(permissions.length > 0 ? [permissions] : []);
      };

      const assignExistingRoleToTargetStaff = async (roleId: string) => {
        const { error: assignErr2 } = await db.from("staff_roles").insert({
          staff_id: targetStaffId,
          role_id: roleId,
        });
        if (assignErr2) throw new Error(assignErr2.message);
      };

      await provide({
        tag,
        clinicId,
        clinicName: `E2E RBAC Clinic ${tag}`,
        ownerEmail,
        ownerPassword,
        ownerId,
        staffEmail,
        staffPassword,
        staffId,
        staffName: `Elena Staff ${tag}`,
        targetStaffId,
        targetStaffName: `Carlos Target ${tag}`,
        targetStaffEmail,
        existingRoleId: role1Id,
        existingRoleName,
        secondRoleName,
        deletableRoleName,
        branchId,
        branchName,
        deletableBranchName,
        doctorId,
        doctorName,
        secondDoctorId,
        secondDoctorName,
        deletableDoctorName,
        serviceId,
        serviceName,
        secondServiceId,
        secondServiceName,
        deletableServiceName,
        bookingId,
        patientName,
        availableDate,
        emailTemplateCode,
        emailTemplateName,
        foreignClinicId,
        foreignBranchId,
        foreignBranchName,
        foreignBranchAddress,
        setStaffPermissions,
        assignDisjointRoles,
        assignExistingRoleToTargetStaff,
      });
    } finally {
      const cleanupErrors: string[] = [];

      const { data: clinicStaffRows, error: staffLookupErr } = await db
        .from("staff")
        .select("id")
        .eq("clinic_id", clinicId);
      if (staffLookupErr) {
        cleanupErrors.push(staffLookupErr.message);
      }

      const userIdsToDelete = Array.from(
        new Set(
          [
            ownerId,
            staffId,
            targetStaffId,
            ...(clinicStaffRows ?? []).map((row) => row.id),
          ].filter(Boolean),
        ),
      );

      try {
        await removeClinicFixtures([clinicId, foreignClinicId], userIdsToDelete);
      } catch (error) {
        cleanupErrors.push(
          error instanceof Error ? error.message : String(error),
        );
      }

      const { error: planDeleteErr } = await db
        .from("subscription_plans")
        .delete()
        .eq("id", planId);
      if (planDeleteErr) {
        cleanupErrors.push(planDeleteErr.message);
      }

      if (cleanupErrors.length > 0) {
        throw new Error(`rbacClinicWorld cleanup failed: ${cleanupErrors.join("; ")}`);
      }
    }
  },
});

export { expect };
