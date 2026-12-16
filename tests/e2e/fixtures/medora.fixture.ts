import { randomUUID } from "node:crypto";
import { test as base, expect } from "@playwright/test";
import {
  getE2eAdminClient,
  hasE2eDatabase,
  removeClinicFixtures,
} from "./supabase";

export type SeededClinicWorld = {
  clinicId: string;
  clinicName: string;
  branchId: string;
  branchName: string;
  serviceId: string;
  serviceName: string;
  doctorId: string;
  doctorName: string;
  availableDate: string;
};

export const test = base.extend<{
  activeClinicWorld: SeededClinicWorld;
  inactiveClinicId: string;
}>({
  activeClinicWorld: async ({}, provide) => {
    base.skip(
      !hasE2eDatabase(),
      "Set E2E_TEST_DATABASE=1 and isolated E2E Supabase credentials to run database-backed E2E cases.",
    );

    const db = getE2eAdminClient();
    const ids = {
      clinicId: randomUUID(),
      branchId: randomUUID(),
      serviceId: randomUUID(),
      doctorId: randomUUID(),
      assignmentId: randomUUID(),
    };
    const tag = ids.clinicId.slice(0, 8);

    try {
      const { error: clinicErr } = await db.from("clinics").insert({
        id: ids.clinicId,
        name: `E2E Harbor ${tag}`,
        contact_email: `harbor-${tag}@example.invalid`,
        status: "active",
      });
      if (clinicErr) throw new Error(clinicErr.message);

      const { error: branchErr } = await db.from("branches").insert({
        id: ids.branchId,
        clinic_id: ids.clinicId,
        name: `E2E Central ${tag}`,
        code: `C-${tag}`,
        address: "10 Test St",
        phone: "09170000000",
        status: "Active",
      });
      if (branchErr) throw new Error(branchErr.message);

      const { error: serviceErr } = await db.from("services").insert({
        id: ids.serviceId,
        clinic_id: ids.clinicId,
        name: `E2E Consult ${tag}`,
        duration: 30,
        rate: 850,
        status: "Active",
      });
      if (serviceErr) throw new Error(serviceErr.message);

      const { error: doctorErr } = await db.from("doctors").insert({
        id: ids.doctorId,
        clinic_id: ids.clinicId,
        name: `Dr Mira ${tag}`,
        specialty: "General Medicine",
        email: `mira-${tag}@example.invalid`,
        status: "Active",
      });
      if (doctorErr) throw new Error(doctorErr.message);

      const { error: assignErr } = await db.from("doctor_branches").insert({
        id: ids.assignmentId,
        clinic_id: ids.clinicId,
        doctor_id: ids.doctorId,
        branch_id: ids.branchId,
      });
      if (assignErr) throw new Error(assignErr.message);

      const { error: dbsErr } = await db.from("doctor_branch_services").insert({
        doctor_branch_id: ids.assignmentId,
        service_id: ids.serviceId,
      });
      if (dbsErr) throw new Error(dbsErr.message);

      const { error: hoursErr } = await db.from("doctor_working_hours").insert({
        doctor_branch_id: ids.assignmentId,
        day_of_week: 1, // Monday 2030-01-07
        start_time: "09:00:00",
        end_time: "12:00:00",
      });
      if (hoursErr) throw new Error(hoursErr.message);

      await provide({
        ...ids,
        clinicName: `E2E Harbor ${tag}`,
        branchName: `E2E Central ${tag}`,
        serviceName: `E2E Consult ${tag}`,
        doctorName: `Dr Mira ${tag}`,
        availableDate: "2030-01-07",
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
});

export { expect };
