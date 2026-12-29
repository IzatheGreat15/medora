// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/get-current-staff", () => ({ getCurrentStaff: vi.fn() }));
vi.mock("@/lib/auth/require-clinic-user", () => ({ requireClinicUser: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: vi.fn() }));

import { getCurrentStaff } from "@/lib/auth/get-current-staff";
import { requireClinicUser } from "@/lib/auth/require-clinic-user";
import {
  createDoctor,
  deleteDoctor,
  getDoctors,
} from "@/app/(dashboard)/doctors/actions";
import { saveDoctorEdit } from "@/app/(dashboard)/doctors/[id]/edit/actions";
import {
  createService,
  deleteService,
  getServices,
  setServiceStatus,
  updateService,
} from "@/app/(dashboard)/services/actions";
import { installInMemorySupabase } from "@/tests/helpers/supabase-double";
import { callAction } from "@/tests/helpers/action-result";

const CLINIC_A = "11111111-1111-1111-1111-111111111111";
const STAFF_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ROLE_DOC_SVC = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const DOC_1 = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const SVC_1 = "dddddddd-dddd-dddd-dddd-dddddddddddd";

function mockStaffA() {
  const staff = {
    id: STAFF_A,
    clinic_id: CLINIC_A,
    clinic_name: "Clinic A",
    first_name: "Elena",
    last_name: "Santos",
    role: "clinic_user" as const,
    clinic_role: "staff" as const,
  };
  const user = { id: STAFF_A } as never;
  vi.mocked(getCurrentStaff).mockResolvedValue({ user, staff });
  vi.mocked(requireClinicUser).mockResolvedValue({
    user,
    staff,
    clinicId: CLINIC_A,
  });
}

describe("Doctor & Service RBAC enforcement (S9.2.1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStaffA();
  });

  it("S9.2.1:T1 [OK] — staff holding doctor.* permissions can list, create, edit, and delete doctors within clinic_id", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_DOC_SVC, clinic_id: CLINIC_A, name: "Doctor Manager" }],
      role_permissions: [
        { role_id: ROLE_DOC_SVC, permission_key: "doctor.view" },
        { role_id: ROLE_DOC_SVC, permission_key: "doctor.create" },
        { role_id: ROLE_DOC_SVC, permission_key: "doctor.update" },
        { role_id: ROLE_DOC_SVC, permission_key: "doctor.delete" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_DOC_SVC }],
      doctors: [
        {
          id: DOC_1,
          clinic_id: CLINIC_A,
          name: "Dr. Mateo",
          specialty: "Cardiology",
          email: "mateo@clinic.test",
          phone: "09170000001",
          status: "Active",
        },
      ],
      branches: [],
      doctor_branches: [],
      doctor_working_hours: [],
      doctor_branch_services: [],
    });

    const list = await callAction(getDoctors());
    expect(list).toHaveLength(1);

    const created = await callAction(createDoctor({
      name: "Dr. Sofia Lim",
      specialty: "Pediatrics",
      email: "sofia@clinic.test",
      phone: "09170000002",
      status: "Active",
      branchIds: [],
    }));
    expect(created.success).toBe(true);

    await callAction(saveDoctorEdit({
      doctor: {
        id: DOC_1,
        name: "Dr. Mateo",
        specialty: "Interventional Cardiology",
        email: "mateo@clinic.test",
        phone: "09170000001",
        licenseNumber: "",
        status: "Active",
        bio: "",
      },
      schedules: [],
      assignments: [],
    }));
    expect(db.tables.doctors.find((d) => d.id === DOC_1)?.specialty).toBe(
      "Interventional Cardiology",
    );

    await callAction(deleteDoctor(DOC_1));
    expect(db.tables.doctors.some((d) => d.id === DOC_1)).toBe(false);
  });

  it("S9.2.1:T2 [OK] — staff holding service.* permissions can list, create, update, toggle, and delete services", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_DOC_SVC, clinic_id: CLINIC_A, name: "Service Manager" }],
      role_permissions: [
        { role_id: ROLE_DOC_SVC, permission_key: "service.view" },
        { role_id: ROLE_DOC_SVC, permission_key: "service.create" },
        { role_id: ROLE_DOC_SVC, permission_key: "service.update" },
        { role_id: ROLE_DOC_SVC, permission_key: "service.delete" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_DOC_SVC }],
      services: [
        {
          id: SVC_1,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
        },
      ],
    });

    expect(await callAction(getServices())).toHaveLength(1);

    await callAction(createService({ name: "Follow-up", duration: 15, rate: 500 }));
    expect(db.tables.services).toHaveLength(2);

    await callAction(updateService(SVC_1, {
      name: "General Consultation",
      duration: 30,
      rate: 900,
    }));
    await callAction(setServiceStatus(SVC_1, "Inactive"));
    await callAction(deleteService(SVC_1));
    expect(db.tables.services.some((s) => s.id === SVC_1)).toBe(false);
  });

  it("S9.2.1:T3 [NG] — staff with 0 roles is denied across doctor actions with DB unchanged", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      doctors: [
        {
          id: DOC_1,
          clinic_id: CLINIC_A,
          name: "Dr. Mateo",
          specialty: "Cardiology",
          email: "mateo@clinic.test",
          phone: "09170000001",
          status: "Active",
        },
      ],
      doctor_branches: [],
    });

    await expect(callAction(getDoctors())).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(createDoctor({
        name: "Dr. Blocked",
        specialty: "ENT",
        email: "blocked@clinic.test",
        phone: "09170000003",
        status: "Active",
        branchIds: [],
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(saveDoctorEdit({
        doctor: {
          id: DOC_1,
          name: "Dr. Mateo",
          specialty: "Blocked Specialty",
          email: "mateo@clinic.test",
          phone: "09170000001",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [],
        assignments: [],
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(deleteDoctor(DOC_1))).rejects.toThrow(/authorized|permission/i);
    expect(db.tables.doctors).toHaveLength(1);
    expect(db.tables.doctors[0].specialty).toBe("Cardiology");
  });

  it("S9.2.1:T4 [NG] — staff with 0 roles is denied across service actions with DB unchanged", async () => {
    const db = installInMemorySupabase({
      roles: [],
      role_permissions: [],
      staff_roles: [],
      services: [
        {
          id: SVC_1,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
        },
      ],
    });

    await expect(callAction(getServices())).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(createService({ name: "Blocked", duration: 30, rate: 500 })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(
      callAction(updateService(SVC_1, {
        name: "Blocked",
        duration: 30,
        rate: 800,
      })),
    ).rejects.toThrow(/authorized|permission/i);
    await expect(callAction(setServiceStatus(SVC_1, "Inactive"))).rejects.toThrow(
      /authorized|permission/i,
    );
    await expect(callAction(deleteService(SVC_1))).rejects.toThrow(/authorized|permission/i);
    expect(db.tables.services).toHaveLength(1);
    expect(db.tables.services[0].status).toBe("Active");
  });

  it("S9.2.1:T22 [NG] — view-only staff (doctor.view / service.view) are denied create, update, and delete mutations", async () => {
    const db = installInMemorySupabase({
      roles: [{ id: ROLE_DOC_SVC, clinic_id: CLINIC_A, name: "Viewer" }],
      role_permissions: [
        { role_id: ROLE_DOC_SVC, permission_key: "doctor.view" },
        { role_id: ROLE_DOC_SVC, permission_key: "service.view" },
      ],
      staff_roles: [{ staff_id: STAFF_A, role_id: ROLE_DOC_SVC }],
      doctors: [
        {
          id: DOC_1,
          clinic_id: CLINIC_A,
          name: "Dr. Mateo",
          specialty: "Cardiology",
          email: "mateo@clinic.test",
          phone: "09170000001",
          status: "Active",
        },
      ],
      services: [
        {
          id: SVC_1,
          clinic_id: CLINIC_A,
          name: "Consultation",
          duration: 30,
          rate: 800,
          status: "Active",
        },
      ],
      doctor_branches: [],
    });

    await expect(
      callAction(createDoctor({
        name: "Dr. Blocked",
        specialty: "ENT",
        email: "blocked@clinic.test",
        phone: "09170000003",
        status: "Active",
        branchIds: [],
      })),
    ).rejects.toThrow(/doctor\.create/);
    await expect(
      callAction(saveDoctorEdit({
        doctor: {
          id: DOC_1,
          name: "Dr. Mateo",
          specialty: "Blocked Specialty",
          email: "mateo@clinic.test",
          phone: "09170000001",
          licenseNumber: "",
          status: "Active",
          bio: "",
        },
        schedules: [],
        assignments: [],
      })),
    ).rejects.toThrow(/doctor\.update/);
    await expect(callAction(deleteDoctor(DOC_1))).rejects.toThrow(/doctor\.delete/);

    await expect(
      callAction(createService({ name: "Blocked", duration: 30, rate: 500 })),
    ).rejects.toThrow(/service\.create/);
    await expect(
      callAction(updateService(SVC_1, { name: "Blocked", duration: 30, rate: 900 })),
    ).rejects.toThrow(/service\.update/);
    await expect(callAction(setServiceStatus(SVC_1, "Inactive"))).rejects.toThrow(
      /service\.update/,
    );
    await expect(callAction(deleteService(SVC_1))).rejects.toThrow(/service\.delete/);

    expect(db.tables.doctors).toHaveLength(1);
    expect(db.tables.doctors[0].specialty).toBe("Cardiology");
    expect(db.tables.services).toHaveLength(1);
    expect(db.tables.services[0].rate).toBe(800);
  });
});
